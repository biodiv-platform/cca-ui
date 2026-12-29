import SITE_CONFIG from "@configs/site-config";
import { getAllowedSourceLangs, isTargetLangEnabled } from "@utils/translate-config";
import {
  alreadyInTargetScript,
  inferSourceLang,
  isAllowedSourceLang
} from "@utils/translate-script";
import useTranslation from "next-translate/useTranslation";
import { useEffect, useState } from "react";

const clientTranslationCache = new Map<string, string>();

let translateQueue: Promise<void> = Promise.resolve();

const enqueueTranslate = (task: () => Promise<void>) => {
  const next = translateQueue.then(task, task);
  translateQueue = next.catch(() => undefined);
  return next;
};

interface UseOnTheFlyTranslateOptions {
  text?: string;
  enabled?: boolean;
  isHtml?: boolean;
  sourceLang?: string;
}

export interface OnTheFlyTranslateResult {
  text: string;
  isAiTranslated: boolean;
  isTranslating: boolean;
}

/**
 * Translates missing dynamic text on the client via `/api/translate`,
 * returning the source text immediately and upgrading in place when ready.
 */
export function useOnTheFlyTranslateResult({
  text,
  enabled = true,
  isHtml = false,
  sourceLang
}: UseOnTheFlyTranslateOptions): OnTheFlyTranslateResult {
  const { lang } = useTranslation();
  const targetLang = lang || SITE_CONFIG.LANG.DEFAULT;
  const targetEnabled = isTargetLangEnabled(targetLang);
  const allowedLocales = Object.keys(SITE_CONFIG.LANG.LIST || {});
  const allowedSourceLangs = getAllowedSourceLangs();
  const resolvedSource = !targetEnabled
    ? null
    : sourceLang !== undefined
      ? isAllowedSourceLang(sourceLang, allowedSourceLangs)
        ? sourceLang
        : null
      : typeof text === "string"
        ? inferSourceLang(
            text,
            targetLang,
            allowedLocales,
            SITE_CONFIG.LANG.DEFAULT,
            allowedSourceLangs
          )
        : null;

  const shouldTranslate = Boolean(
    enabled &&
    resolvedSource &&
    typeof text === "string" &&
    text.trim() &&
    targetLang !== resolvedSource &&
    !alreadyInTargetScript(text, targetLang)
  );
  const cacheKey = `${resolvedSource || "none"}:${targetLang}:${isHtml ? "1" : "0"}:${text || ""}`;

  const [entry, setEntry] = useState<{ key: string; value: string } | null>(null);
  const [failedKeys, setFailedKeys] = useState<Record<string, true>>({});

  useEffect(() => {
    if (
      !shouldTranslate ||
      !resolvedSource ||
      !text ||
      clientTranslationCache.has(cacheKey) ||
      failedKeys[cacheKey]
    ) {
      return;
    }

    const controller = new AbortController();
    const markFailed = () => {
      if (!controller.signal.aborted) {
        setFailedKeys((prev) => (prev[cacheKey] ? prev : { ...prev, [cacheKey]: true }));
      }
    };

    enqueueTranslate(async () => {
      if (controller.signal.aborted || clientTranslationCache.has(cacheKey)) {
        return;
      }

      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            texts: [text],
            sourceLang: resolvedSource,
            targetLang,
            isHtml
          }),
          signal: controller.signal
        });
        if (!res.ok) {
          markFailed();
          return;
        }
        const data = await res.json();
        const result = data?.translations?.[0];
        if (typeof result === "string" && result.trim() && !controller.signal.aborted) {
          clientTranslationCache.set(cacheKey, result);
          setEntry({ key: cacheKey, value: result });
        } else {
          markFailed();
        }
      } catch (error: any) {
        if (error?.name !== "AbortError") {
          console.warn("Client on-the-fly translation failed:", error);
          markFailed();
        }
      }
    });

    return () => controller.abort();
  }, [cacheKey, failedKeys, isHtml, resolvedSource, shouldTranslate, targetLang, text]);

  if (!shouldTranslate) {
    return { text: text || "", isAiTranslated: false, isTranslating: false };
  }

  const cached = clientTranslationCache.get(cacheKey);
  if (cached) {
    return {
      text: cached,
      isAiTranslated: cached.trim() !== (text || "").trim(),
      isTranslating: false
    };
  }

  if (entry?.key === cacheKey) {
    return {
      text: entry.value,
      isAiTranslated: entry.value.trim() !== (text || "").trim(),
      isTranslating: false
    };
  }

  return {
    text: text || "",
    isAiTranslated: false,
    isTranslating: !failedKeys[cacheKey]
  };
}

export function useOnTheFlyTranslate(options: UseOnTheFlyTranslateOptions): string {
  return useOnTheFlyTranslateResult(options).text;
}

const MAX_BATCH_CHUNK = 20;

export interface BatchOnTheFlyTranslateResult {
  translateText: (text: string) => string;
  isTextTranslating: (text: string) => boolean;
  isTranslating: boolean;
}

/**
 * Batch-translates multiple dynamic strings on the client via `/api/translate`,
 * tracking per-item loading state so callers can render skeletons while pending.
 */
export function useBatchOnTheFlyTranslate(
  texts: (string | null | undefined)[],
  sourceLang?: string
): BatchOnTheFlyTranslateResult {
  const { lang } = useTranslation();
  const targetLang = lang || SITE_CONFIG.LANG.DEFAULT;
  const targetEnabled = isTargetLangEnabled(targetLang);
  const allowedLocales = Object.keys(SITE_CONFIG.LANG.LIST || {});
  const allowedSourceLangs = getAllowedSourceLangs();

  const [, setVersion] = useState(0);
  const [failedKeys, setFailedKeys] = useState<Record<string, true>>({});

  const metaByText = new Map<string, { sourceLang: string; cacheKey: string }>();
  const pendingBySource = new Map<string, { text: string; cacheKey: string }[]>();

  if (targetEnabled) {
    for (const raw of texts) {
      if (typeof raw !== "string") continue;
      const trimmed = raw.trim();
      if (!trimmed || metaByText.has(raw) || alreadyInTargetScript(trimmed, targetLang)) {
        continue;
      }

      const resolvedSource =
        sourceLang !== undefined
          ? isAllowedSourceLang(sourceLang, allowedSourceLangs)
            ? sourceLang
            : null
          : inferSourceLang(
              trimmed,
              targetLang,
              allowedLocales,
              SITE_CONFIG.LANG.DEFAULT,
              allowedSourceLangs
            );

      if (!resolvedSource || resolvedSource === targetLang) continue;

      const cacheKey = `${resolvedSource}:${targetLang}:0:${raw}`;
      metaByText.set(raw, { sourceLang: resolvedSource, cacheKey });

      if (!clientTranslationCache.has(cacheKey) && !failedKeys[cacheKey]) {
        const list = pendingBySource.get(resolvedSource);
        if (list) {
          list.push({ text: raw, cacheKey });
        } else {
          pendingBySource.set(resolvedSource, [{ text: raw, cacheKey }]);
        }
      }
    }
  }

  const pendingPayload =
    pendingBySource.size === 0 ? "" : JSON.stringify(Array.from(pendingBySource.entries()));

  useEffect(() => {
    if (!pendingPayload) return;

    const controller = new AbortController();
    const groups = JSON.parse(pendingPayload) as [string, { text: string; cacheKey: string }[]][];

    enqueueTranslate(async () => {
      let updated = false;
      const newlyFailed: string[] = [];

      for (const [src, items] of groups) {
        if (controller.signal.aborted) return;

        const uncached = items.filter((item) => !clientTranslationCache.has(item.cacheKey));
        for (let i = 0; i < uncached.length; i += MAX_BATCH_CHUNK) {
          if (controller.signal.aborted) return;
          const chunk = uncached.slice(i, i + MAX_BATCH_CHUNK);
          try {
            const res = await fetch("/api/translate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                texts: chunk.map((item) => item.text),
                sourceLang: src,
                targetLang,
                isHtml: false
              }),
              signal: controller.signal
            });
            if (!res.ok) {
              newlyFailed.push(...chunk.map((item) => item.cacheKey));
              continue;
            }
            const data = await res.json();
            const translations = data?.translations;
            if (!Array.isArray(translations) || translations.length !== chunk.length) {
              newlyFailed.push(...chunk.map((item) => item.cacheKey));
              continue;
            }

            chunk.forEach((item, idx) => {
              const result = translations[idx];
              if (typeof result === "string" && result.trim()) {
                clientTranslationCache.set(item.cacheKey, result);
                updated = true;
              } else {
                newlyFailed.push(item.cacheKey);
              }
            });
          } catch (error: any) {
            if (error?.name !== "AbortError") {
              console.warn("Client batch translation failed:", error);
              newlyFailed.push(...chunk.map((item) => item.cacheKey));
            }
          }
        }
      }

      if (!controller.signal.aborted) {
        if (newlyFailed.length > 0) {
          setFailedKeys((prev) => {
            const next = { ...prev };
            for (const key of newlyFailed) next[key] = true;
            return next;
          });
        }
        if (updated) {
          setVersion((v) => v + 1);
        }
      }
    });

    return () => controller.abort();
  }, [pendingPayload, targetLang]);

  const translateText = (raw: string) => {
    const meta = metaByText.get(raw);
    if (!meta) return raw;
    return clientTranslationCache.get(meta.cacheKey) || raw;
  };

  const isTextTranslating = (raw: string) => {
    const meta = metaByText.get(raw);
    if (!meta) return false;
    return !clientTranslationCache.has(meta.cacheKey) && !failedKeys[meta.cacheKey];
  };

  return {
    translateText,
    isTextTranslating,
    isTranslating: pendingBySource.size > 0
  };
}
