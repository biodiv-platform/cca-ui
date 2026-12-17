import SITE_CONFIG from "@configs/site-config";
import { FORM_TYPE, OPTION_FORM_TYPES, OPTION_SEPRATOR } from "@static/constants";
import crypto from "crypto";
import cacheData from "memory-cache";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 25000;
const MAX_PLAIN_ITEMS = 20;
const MAX_HTML_ITEMS = 3;
const SSR_LONG_TEXT_LIMIT = 300;
const URL_OR_NUMERIC_RE = /^(?:https?:\/\/\S+|[\d\s.,:/%+-]+)$/i;

// Non-Latin script detectors so existing manual translations are never re-translated.
const TARGET_SCRIPT_RE: Record<string, RegExp> = {
  hi: /[\u0900-\u097F]/,
  mr: /[\u0900-\u097F]/,
  ta: /[\u0B80-\u0BFF]/,
  te: /[\u0C00-\u0C7F]/,
  kn: /[\u0C80-\u0CFF]/,
  ml: /[\u0D00-\u0D7F]/,
  bn: /[\u0980-\u09FF]/,
  as: /[\u0980-\u09FF]/,
  gu: /[\u0A80-\u0AFF]/,
  pa: /[\u0A00-\u0A7F]/,
  or: /[\u0B00-\u0B7F]/,
  ur: /[\u0600-\u06FF]/
};

const CONTROL_TITLES = new Set(["stats", "cta"]);

export interface TranslateBatchOptions {
  texts: string[];
  sourceLang?: string;
  targetLang: string;
  isHtml?: boolean;
  timeoutMs?: number;
}

const getIndicTransBaseUrl = (): string => (process.env.INDICTRANS_URL || "").replace(/\/+$/, "");

export const shouldSkipTranslation = (text: unknown, targetLang: string): boolean => {
  if (typeof text !== "string") return true;
  const trimmed = text.trim();
  if (!trimmed || URL_OR_NUMERIC_RE.test(trimmed)) return true;

  const scriptRegex = TARGET_SCRIPT_RE[targetLang];
  if (scriptRegex && scriptRegex.test(trimmed)) {
    return true;
  }

  return false;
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

  const baseUrl = getIndicTransBaseUrl();
  if (!baseUrl || !targetLang || targetLang === sourceLang) {
    return texts;
  }

  const results = [...texts];
  const missIndicesByText = new Map<string, number[]>();

  texts.forEach((raw, idx) => {
    if (shouldSkipTranslation(raw, targetLang)) {
      return;
    }

    const key = buildCacheKey(sourceLang, targetLang, isHtml, raw);
    const cached = cacheData.get(key);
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
  const timeoutMs =
    customTimeoutMs || Number(process.env.INDICTRANS_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  const maxItemsPerRequest = isHtml ? MAX_HTML_ITEMS : MAX_PLAIN_ITEMS;

  try {
    for (let offset = 0; offset < uniqueMisses.length; offset += maxItemsPerRequest) {
      const chunk = uniqueMisses.slice(offset, offset + maxItemsPerRequest);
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
        continue;
      }

      const data = await response.json();
      const translatedList: unknown = data?.translations;
      if (!Array.isArray(translatedList) || translatedList.length !== chunk.length) {
        console.warn("IndicTrans2 returned unexpected payload shape");
        continue;
      }

      chunk.forEach((sourceText, missIdx) => {
        const translated = translatedList[missIdx];
        if (typeof translated !== "string" || !translated.trim()) {
          return;
        }

        const key = buildCacheKey(sourceLang, targetLang, isHtml, sourceText);
        cacheData.put(key, translated, CACHE_TTL_MS);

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
}

const applyTranslatedSlots = async (slots: PendingSlot[], targetLang: string) => {
  if (!slots.length || !getIndicTransBaseUrl() || targetLang === SITE_CONFIG.LANG.DEFAULT) {
    return;
  }

  const plainSlots = slots.filter((s) => !s.isHtml);
  const htmlSlots = slots.filter((s) => s.isHtml);

  // Run plain and HTML sequentially so CPU-bound IndicTrans2 doesn't contend across parallel requests.
  const plainOut = plainSlots.length
    ? await translateBatch({
        texts: plainSlots.map((s) => s.text),
        targetLang,
        isHtml: false
      })
    : [];

  const htmlOut = htmlSlots.length
    ? await translateBatch({
        texts: htmlSlots.map((s) => s.text),
        targetLang,
        isHtml: true
      })
    : [];

  plainSlots.forEach((slot, idx) => {
    if (plainOut[idx]) slot.apply(plainOut[idx]);
  });
  htmlSlots.forEach((slot, idx) => {
    if (htmlOut[idx]) slot.apply(htmlOut[idx]);
  });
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
        }
      });
    }
  }

  if (typeof item.customDescripition === "string") {
    slots.push({
      text: item.customDescripition,
      isHtml: true,
      apply: (v) => {
        item.customDescripition = v;
      }
    });
  }

  if (typeof item.readMoreText === "string") {
    slots.push({
      text: item.readMoreText,
      isHtml: false,
      apply: (v) => {
        item.readMoreText = v;
      }
    });
  }
};

export const translateHomeInfo = async (homeInfo: any, targetLang?: string) => {
  if (!homeInfo || !targetLang || targetLang === SITE_CONFIG.LANG.DEFAULT) {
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
      }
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
            }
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

const collectOptionLabelSlots = (option: any, slots: PendingSlot[]) => {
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
        }
      });
    });
    return;
  }

  slots.push({
    text: option.label,
    isHtml: false,
    apply: (v) => {
      option.label = v;
    }
  });
};

const hasCachedTranslation = (targetLang: string, isHtml: boolean, text: string): boolean => {
  const key = buildCacheKey(SITE_CONFIG.LANG.DEFAULT, targetLang, isHtml, text);
  return typeof cacheData.get(key) === "string";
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
      }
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
        }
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
        }
      });
    }
  } else if (fieldType === FORM_TYPE.TEXT && typeof val === "string") {
    slots.push({
      text: val,
      isHtml: false,
      apply: (v) => {
        entry.value = v;
      }
    });
  } else if (OPTION_FORM_TYPES.includes(fieldType)) {
    if (Array.isArray(val)) {
      val.forEach((opt) => collectOptionLabelSlots(opt, slots));
    } else {
      collectOptionLabelSlots(val, slots);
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
        }
      });
    }

    if (typeof field.question === "string") {
      slots.push({
        text: field.question,
        isHtml: false,
        apply: (v) => {
          field.question = v;
        }
      });
    }

    if (typeof field.helpText === "string") {
      slots.push({
        text: field.helpText,
        isHtml: true,
        apply: (v) => {
          field.helpText = v;
        }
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
  if (!targetLang || targetLang === SITE_CONFIG.LANG.DEFAULT) {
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

export const translatePageData = async (page: any, targetLang?: string) => {
  if (!page || !targetLang || targetLang === SITE_CONFIG.LANG.DEFAULT) {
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
      }
    });
  }

  if (typeof cloned.description === "string") {
    slots.push({
      text: cloned.description,
      isHtml: false,
      apply: (v) => {
        cloned.description = v;
      }
    });
  }

  if (typeof cloned.content === "string") {
    slots.push({
      text: cloned.content,
      isHtml: true,
      apply: (v) => {
        cloned.content = v;
      }
    });
  }

  await applyTranslatedSlots(slots, targetLang);
  return cloned;
};
