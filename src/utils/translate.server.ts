import SITE_CONFIG from "@configs/site-config";
import { FORM_TYPE, OPTION_FORM_TYPES, OPTION_SEPRATOR } from "@static/constants";
import crypto from "crypto";

import {
  getAllowedSourceLangs,
  getTranslationServiceUrl,
  getTranslationTimeoutMs,
  isTargetLangEnabled,
  isTranslationActive
} from "./translate-config";
import { alreadyInTargetScript, inferSourceLang, isAllowedSourceLang } from "./translate-script";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_NODE_CACHE_ENTRIES = 2000;
const MAX_PLAIN_ITEMS = 20;
const MAX_HTML_ITEMS = 10;
const SSR_LONG_TEXT_LIMIT = 300;
const URL_OR_NUMERIC_RE = /^(?:https?:\/\/\S+|[\d\s.,:/%+-]+)$/i;

const CONTROL_TITLES = new Set(["stats", "cta"]);

// Bounded in-memory LRU cache so Node heap stays small (biodiv-translate keeps the full disk cache).
const nodeCache = new Map<string, { value: string; expiresAt: number }>();
const inFlightBatches = new Map<string, Promise<string[]>>();

const cacheGet = (key: string): string | undefined => {
  const entry = nodeCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    nodeCache.delete(key);
    return undefined;
  }
  nodeCache.delete(key);
  nodeCache.set(key, entry);
  return entry.value;
};

const cachePut = (key: string, value: string) => {
  if (nodeCache.has(key)) nodeCache.delete(key);
  nodeCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  while (nodeCache.size > MAX_NODE_CACHE_ENTRIES) {
    const oldestKey = nodeCache.keys().next().value;
    if (!oldestKey) break;
    nodeCache.delete(oldestKey);
  }
};

export interface TranslateBatchOptions {
  texts: string[];
  sourceLang?: string;
  targetLang: string;
  isHtml?: boolean;
  timeoutMs?: number;
}

export const shouldSkipTranslation = (text: unknown, targetLang: string): boolean => {
  if (typeof text !== "string") return true;
  const trimmed = text.trim();
  if (!trimmed || URL_OR_NUMERIC_RE.test(trimmed)) return true;

  return alreadyInTargetScript(trimmed, targetLang);
};

const buildCacheKey = (sourceLang: string, targetLang: string, isHtml: boolean, text: string) => {
  const hash = crypto.createHash("sha256").update(text).digest("hex");
  return `tx:${sourceLang}:${targetLang}:${isHtml ? "1" : "0"}:${hash}`;
};

/**
 * Translates an array of plain-text or HTML strings via the self-hosted IndicTrans2 service,
 * caching each entry in `memory-cache` and failing open to the original strings on errors/timeouts.
 */
export const translateBatch = async ({
  texts,
  sourceLang = SITE_CONFIG.LANG.DEFAULT,
  targetLang,
  isHtml = false,
  timeoutMs: customTimeoutMs
}: TranslateBatchOptions): Promise<string[]> => {
  if (!Array.isArray(texts) || texts.length === 0) {
    return texts || [];
  }

  const baseUrl = getTranslationServiceUrl();
  const allowedSourceLangs = getAllowedSourceLangs();
  if (
    !isTranslationActive() ||
    !baseUrl ||
    !targetLang ||
    !isTargetLangEnabled(targetLang) ||
    !isAllowedSourceLang(sourceLang, allowedSourceLangs) ||
    targetLang === sourceLang
  ) {
    return texts;
  }

  const results = [...texts];
  const missIndicesByText = new Map<string, number[]>();

  texts.forEach((raw, idx) => {
    if (shouldSkipTranslation(raw, targetLang)) {
      return;
    }

    const key = buildCacheKey(sourceLang, targetLang, isHtml, raw);
    const cached = cacheGet(key);
    if (typeof cached === "string") {
      results[idx] = cached;
      return;
    }

    const existing = missIndicesByText.get(raw);
    if (existing) {
      existing.push(idx);
    } else {
      missIndicesByText.set(raw, [idx]);
    }
  });

  if (missIndicesByText.size === 0) {
    return results;
  }

  const uniqueMisses = Array.from(missIndicesByText.keys());
  const timeoutMs = getTranslationTimeoutMs(customTimeoutMs);
  const maxItemsPerRequest = isHtml ? MAX_HTML_ITEMS : MAX_PLAIN_ITEMS;

  try {
    for (let offset = 0; offset < uniqueMisses.length; offset += maxItemsPerRequest) {
      const chunk = uniqueMisses.slice(offset, offset + maxItemsPerRequest);
      const dedupKey = `${sourceLang}:${targetLang}:${isHtml ? "1" : "0"}:${chunk.join("\u0000")}`;
      let reqPromise = inFlightBatches.get(dedupKey);
      if (!reqPromise) {
        reqPromise = (async () => {
          const response = await fetch(`${baseUrl}/translate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              texts: chunk,
              source: sourceLang,
              target: targetLang,
              is_html: isHtml
            }),
            signal: AbortSignal.timeout(timeoutMs)
          });

          if (!response.ok) {
            console.warn(`IndicTrans2 returned HTTP ${response.status}`);
            return [];
          }

          const data = await response.json();
          const translatedList: unknown = data?.translations;
          if (!Array.isArray(translatedList) || translatedList.length !== chunk.length) {
            console.warn("IndicTrans2 returned unexpected payload shape");
            return [];
          }
          return translatedList as string[];
        })().finally(() => {
          inFlightBatches.delete(dedupKey);
        });
        inFlightBatches.set(dedupKey, reqPromise);
      }

      const translatedList = await reqPromise;
      if (translatedList.length !== chunk.length) {
        continue;
      }

      chunk.forEach((sourceText, missIdx) => {
        const translated = translatedList[missIdx];
        if (typeof translated !== "string" || !translated.trim()) {
          return;
        }

        const key = buildCacheKey(sourceLang, targetLang, isHtml, sourceText);
        cachePut(key, translated);

        const targetIndices = missIndicesByText.get(sourceText) || [];
        targetIndices.forEach((idx) => {
          results[idx] = translated;
        });
      });
    }
  } catch (error) {
    console.warn("IndicTrans2 translation skipped (fallback to source text):", error);
  }

  return results;
};

interface PendingSlot {
  text: string;
  isHtml: boolean;
  apply: (translated: string) => void;
  mark?: () => void;
}

const markAiTranslated = (obj: any, field: string) => {
  if (!obj || typeof obj !== "object") return;
  if (!obj._aiTranslated || typeof obj._aiTranslated !== "object") {
    obj._aiTranslated = {};
  }
  obj._aiTranslated[field] = true;
};

const applyTranslatedSlots = async (slots: PendingSlot[], targetLang: string) => {
  if (!slots.length || !getTranslationServiceUrl() || !isTargetLangEnabled(targetLang)) {
    return;
  }

  const allowedLocales = Object.keys(SITE_CONFIG.LANG.LIST || {});
  const allowedSourceLangs = getAllowedSourceLangs();
  const groups = new Map<string, { sourceLang: string; isHtml: boolean; slots: PendingSlot[] }>();

  slots.forEach((slot) => {
    if (shouldSkipTranslation(slot.text, targetLang)) {
      return;
    }

    const sourceLang = inferSourceLang(
      slot.text,
      targetLang,
      allowedLocales,
      SITE_CONFIG.LANG.DEFAULT,
      allowedSourceLangs
    );
    if (!sourceLang || sourceLang === targetLang) {
      return;
    }

    const groupKey = `${sourceLang}:${slot.isHtml ? "1" : "0"}`;
    const existing = groups.get(groupKey);
    if (existing) {
      existing.slots.push(slot);
    } else {
      groups.set(groupKey, { sourceLang, isHtml: slot.isHtml, slots: [slot] });
    }
  });

  // Run plain before HTML and sequentially so CPU-bound IndicTrans2 doesn't contend across parallel requests.
  const orderedGroups = Array.from(groups.values()).sort(
    (a, b) => Number(a.isHtml) - Number(b.isHtml)
  );

  for (const group of orderedGroups) {
    const translated = await translateBatch({
      texts: group.slots.map((s) => s.text),
      sourceLang: group.sourceLang,
      targetLang,
      isHtml: group.isHtml
    });

    group.slots.forEach((slot, idx) => {
      const value = translated[idx];
      if (value && value.trim() !== slot.text.trim()) {
        slot.apply(value);
        slot.mark?.();
      }
    });
  }
};

const collectGalleryItemSlots = (item: any, slots: PendingSlot[], skipControlTitles = false) => {
  if (!item || typeof item !== "object") return;

  if (typeof item.title === "string") {
    const isControl = skipControlTitles && CONTROL_TITLES.has(item.title.trim().toLowerCase());
    if (!isControl) {
      slots.push({
        text: item.title,
        isHtml: false,
        apply: (v) => {
          item.title = v;
        },
        mark: () => markAiTranslated(item, "title")
      });
    }
  }

  if (typeof item.customDescripition === "string") {
    slots.push({
      text: item.customDescripition,
      isHtml: true,
      apply: (v) => {
        item.customDescripition = v;
      },
      mark: () => markAiTranslated(item, "customDescripition")
    });
  }

  if (typeof item.readMoreText === "string") {
    slots.push({
      text: item.readMoreText,
      isHtml: false,
      apply: (v) => {
        item.readMoreText = v;
      },
      mark: () => markAiTranslated(item, "readMoreText")
    });
  }
};

export const translateHomeInfo = async (homeInfo: any, targetLang?: string) => {
  if (!homeInfo || !targetLang) {
    return homeInfo;
  }

  const cloned = structuredClone(homeInfo);
  const slots: PendingSlot[] = [];

  if (typeof cloned.description === "string") {
    slots.push({
      text: cloned.description,
      isHtml: true,
      apply: (v) => {
        cloned.description = v;
      },
      mark: () => markAiTranslated(cloned, "description")
    });
  }

  if (Array.isArray(cloned.gallerySlider)) {
    cloned.gallerySlider.forEach((item: any) => collectGalleryItemSlots(item, slots, false));
  }

  if (Array.isArray(cloned.miniGallery)) {
    cloned.miniGallery.forEach((section: any) => {
      if (typeof section?.title === "string") {
        const isControl = CONTROL_TITLES.has(section.title.trim().toLowerCase());
        if (!isControl) {
          slots.push({
            text: section.title,
            isHtml: false,
            apply: (v) => {
              section.title = v;
            },
            mark: () => markAiTranslated(section, "title")
          });
        }
      }

      if (Array.isArray(section?.gallerySlider)) {
        section.gallerySlider.forEach((item: any) => collectGalleryItemSlots(item, slots, true));
      }
    });
  }

  await applyTranslatedSlots(slots, targetLang);
  return cloned;
};

const collectOptionLabelSlots = (option: any, slots: PendingSlot[], markOwner?: () => void) => {
  if (!option || typeof option !== "object" || typeof option.label !== "string") {
    return;
  }

  if (option.label.includes(OPTION_SEPRATOR)) {
    const parts = option.label.split(OPTION_SEPRATOR);
    parts.forEach((part: string, idx: number) => {
      slots.push({
        text: part,
        isHtml: false,
        apply: (v) => {
          parts[idx] = v;
          option.label = parts.join(OPTION_SEPRATOR);
        },
        mark: markOwner
      });
    });
    return;
  }

  slots.push({
    text: option.label,
    isHtml: false,
    apply: (v) => {
      option.label = v;
    },
    mark: markOwner
  });
};

const hasCachedTranslation = (targetLang: string, isHtml: boolean, text: string): boolean => {
  const allowedLocales = Object.keys(SITE_CONFIG.LANG.LIST || {});
  const sourceLang = inferSourceLang(
    text,
    targetLang,
    allowedLocales,
    SITE_CONFIG.LANG.DEFAULT,
    getAllowedSourceLangs()
  );
  if (!sourceLang || sourceLang === targetLang) return true;
  const key = buildCacheKey(sourceLang, targetLang, isHtml, text);
  return typeof cacheGet(key) === "string";
};

const collectFieldValueSlots = (
  entry: any,
  slots: PendingSlot[],
  targetLang: string,
  deferLongRichText = false
) => {
  if (!entry || typeof entry !== "object") return;

  if (typeof entry.name === "string") {
    slots.push({
      text: entry.name,
      isHtml: false,
      apply: (v) => {
        entry.name = v;
      },
      mark: () => markAiTranslated(entry, "name")
    });
  }

  const fieldType = entry.type;
  const val = entry.value;

  if (fieldType === FORM_TYPE.RICHTEXT && typeof val === "string") {
    const isDeferred =
      deferLongRichText &&
      val.length > SSR_LONG_TEXT_LIMIT &&
      !hasCachedTranslation(targetLang, true, val);
    if (!isDeferred) {
      slots.push({
        text: val,
        isHtml: true,
        apply: (v) => {
          entry.value = v;
        },
        mark: () => markAiTranslated(entry, "value")
      });
    }
  } else if (fieldType === FORM_TYPE.TEXT_AREA && typeof val === "string") {
    const isDeferred =
      deferLongRichText &&
      val.length > SSR_LONG_TEXT_LIMIT &&
      !hasCachedTranslation(targetLang, false, val);
    if (!isDeferred) {
      slots.push({
        text: val,
        isHtml: false,
        apply: (v) => {
          entry.value = v;
        },
        mark: () => markAiTranslated(entry, "value")
      });
    }
  } else if (fieldType === FORM_TYPE.TEXT && typeof val === "string") {
    slots.push({
      text: val,
      isHtml: false,
      apply: (v) => {
        entry.value = v;
      },
      mark: () => markAiTranslated(entry, "value")
    });
  } else if (OPTION_FORM_TYPES.includes(fieldType)) {
    const markValue = () => markAiTranslated(entry, "value");
    if (Array.isArray(val)) {
      val.forEach((opt) => collectOptionLabelSlots(opt, slots, markValue));
    } else {
      collectOptionLabelSlots(val, slots, markValue);
    }
  }
};

const collectTemplateFieldsSlots = (fields: any[], slots: PendingSlot[]) => {
  if (!Array.isArray(fields)) return;

  fields.forEach((field) => {
    if (!field || typeof field !== "object") return;

    if (typeof field.name === "string") {
      slots.push({
        text: field.name,
        isHtml: false,
        apply: (v) => {
          field.name = v;
        },
        mark: () => markAiTranslated(field, "name")
      });
    }

    if (typeof field.question === "string") {
      slots.push({
        text: field.question,
        isHtml: false,
        apply: (v) => {
          field.question = v;
        },
        mark: () => markAiTranslated(field, "question")
      });
    }

    if (typeof field.helpText === "string") {
      slots.push({
        text: field.helpText,
        isHtml: true,
        apply: (v) => {
          field.helpText = v;
        },
        mark: () => markAiTranslated(field, "helpText")
      });
    }

    if (Array.isArray(field.children) && field.children.length > 0) {
      collectTemplateFieldsSlots(field.children, slots);
    }
  });
};

export const translateDataShowProps = async (
  { template, response, header }: { template: any; response: any; header: any },
  targetLang?: string
) => {
  if (!targetLang) {
    return { template, response, header };
  }

  const clonedTemplate = template ? structuredClone(template) : template;
  const clonedResponse = response ? structuredClone(response) : response;
  const clonedHeader = header ? structuredClone(header) : header;
  const slots: PendingSlot[] = [];

  if (Array.isArray(clonedTemplate?.fields)) {
    collectTemplateFieldsSlots(clonedTemplate.fields, slots);
  }

  if (clonedResponse?.ccaFieldValues && typeof clonedResponse.ccaFieldValues === "object") {
    Object.values(clonedResponse.ccaFieldValues).forEach((entry) =>
      collectFieldValueSlots(entry, slots, targetLang, true)
    );
  }

  if (Array.isArray(clonedHeader?.values)) {
    clonedHeader.values.forEach((entry: any) =>
      collectFieldValueSlots(entry, slots, targetLang, false)
    );
  }

  await applyTranslatedSlots(slots, targetLang);
  return { template: clonedTemplate, response: clonedResponse, header: clonedHeader };
};

export const translateDataListFilters = async (filtersList: any[], targetLang?: string) => {
  if (!Array.isArray(filtersList) || !filtersList.length || !targetLang) {
    return filtersList;
  }

  const cloned = structuredClone(filtersList);
  const slots: PendingSlot[] = [];

  cloned.forEach((field: any) => {
    if (!field || typeof field !== "object") return;

    if (typeof field.name === "string") {
      slots.push({
        text: field.name,
        isHtml: false,
        apply: (v) => {
          field.name = v;
        },
        mark: () => markAiTranslated(field, "name")
      });
    }

    if (Array.isArray(field.valueOptions)) {
      field.valueOptions.forEach((option: any) => collectOptionLabelSlots(option, slots));
    }
  });

  await applyTranslatedSlots(slots, targetLang);
  return cloned;
};

export const translatePageData = async (page: any, targetLang?: string) => {
  if (!page || !targetLang) {
    return page;
  }

  const targetLangId = SITE_CONFIG.LANG.LIST?.[targetLang]?.ID;
  if (targetLangId && Number(page.languageId) === Number(targetLangId)) {
    return page;
  }

  const cloned = structuredClone(page);
  const slots: PendingSlot[] = [];

  if (typeof cloned.title === "string") {
    slots.push({
      text: cloned.title,
      isHtml: false,
      apply: (v) => {
        cloned.title = v;
      },
      mark: () => markAiTranslated(cloned, "title")
    });
  }

  if (typeof cloned.description === "string") {
    slots.push({
      text: cloned.description,
      isHtml: false,
      apply: (v) => {
        cloned.description = v;
      },
      mark: () => markAiTranslated(cloned, "description")
    });
  }

  if (typeof cloned.content === "string") {
    slots.push({
      text: cloned.content,
      isHtml: true,
      apply: (v) => {
        cloned.content = v;
      },
      mark: () => markAiTranslated(cloned, "content")
    });
  }

  await applyTranslatedSlots(slots, targetLang);
  return cloned;
};
