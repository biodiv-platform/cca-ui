import SITE_CONFIG from "@configs/site-config";
import {
  buildClientCacheKey,
  getCachedClientTranslation,
  translateTextsClient
} from "@utils/translate-client";
import { getAllowedSourceLangs, isTargetLangEnabled } from "@utils/translate-config";
import {
  inferSourceLang,
  isAllowedSourceLang,
  shouldSkipTranslation
} from "@utils/translate-script";
import useTranslation from "next-translate/useTranslation";
import { useEffect, useRef, useState } from "react";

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

const resolveSourceLang = (
  text: string,
  targetLang: string,
  sourceLang: string | undefined,
  allowedLocales: string[],
  allowedSourceLangs: string[]
): string | null => {
  if (sourceLang !== undefined) {
    return isAllowedSourceLang(sourceLang, allowedSourceLangs) && sourceLang !== targetLang
      ? sourceLang
      : null;
  }

  return inferSourceLang(
    text,
    targetLang,
    allowedLocales,
    SITE_CONFIG.LANG.DEFAULT,
    allowedSourceLangs
  );
};

/**
 * Translates missing dynamic text on the client via the shared cache & dedup queue,
 * returning a loading state while pending and falling back to source text on errors.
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

  const shouldConsider = Boolean(
    enabled && targetEnabled && typeof text === "string" && !shouldSkipTranslation(text, targetLang)
  );
  const resolvedSource = shouldConsider
    ? resolveSourceLang(text as string, targetLang, sourceLang, allowedLocales, allowedSourceLangs)
    : null;
  const shouldTranslate = Boolean(shouldConsider && resolvedSource);
  const cacheKey = buildClientCacheKey(resolvedSource || "none", targetLang, isHtml, text || "");

  const [, setVersion] = useState(0);
  const [failedKeys, setFailedKeys] = useState<Record<string, true>>({});
  const failedSetRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (
      !shouldTranslate ||
      !resolvedSource ||
      !text ||
      getCachedClientTranslation(resolvedSource, targetLang, isHtml, text) !== undefined ||
      failedSetRef.current.has(cacheKey)
    ) {
      return;
    }

    let cancelled = false;

    translateTextsClient({
      texts: [text],
      sourceLang: resolvedSource,
      targetLang,
      isHtml
    }).then((resultMap) => {
      if (cancelled) return;
      if (resultMap.has(text)) {
        setVersion((v) => v + 1);
      } else {
        failedSetRef.current.add(cacheKey);
        setFailedKeys((prev) => (prev[cacheKey] ? prev : { ...prev, [cacheKey]: true }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, isHtml, resolvedSource, shouldTranslate, targetLang, text]);

  if (!shouldTranslate || !resolvedSource) {
    return { text: text || "", isAiTranslated: false, isTranslating: false };
  }

  const cached = getCachedClientTranslation(resolvedSource, targetLang, isHtml, text || "");
  if (cached !== undefined) {
    return {
      text: cached,
      isAiTranslated: cached.trim() !== (text || "").trim(),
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

export interface BatchOnTheFlyTranslateResult {
  translateText: (text: string) => string;
  isTextTranslating: (text: string) => boolean;
  isTranslating: boolean;
}

/**
 * Batch-translates multiple dynamic strings on the client via the shared cache & dedup queue,
 * tracking per-item loading state so callers can render skeletons only for uncached entries.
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
      if (typeof raw !== "string" || metaByText.has(raw) || shouldSkipTranslation(raw, targetLang)) {
        continue;
      }

      const resolvedSource = resolveSourceLang(
        raw.trim(),
        targetLang,
        sourceLang,
        allowedLocales,
        allowedSourceLangs
      );
      if (!resolvedSource) continue;

      const cacheKey = buildClientCacheKey(resolvedSource, targetLang, false, raw);
      metaByText.set(raw, { sourceLang: resolvedSource, cacheKey });

      if (
        getCachedClientTranslation(resolvedSource, targetLang, false, raw) === undefined &&
        !failedKeys[cacheKey]
      ) {
        const list = pendingBySource.get(resolvedSource);
        if (list) {
          list.push({ text: raw, cacheKey });
        } else {
          pendingBySource.set(resolvedSource, [{ text: raw, cacheKey }]);
        }
      }
    }
  }

  // Only serialize when there are actually uncached items pending (empty string once cached).
  const pendingPayload =
    pendingBySource.size === 0 ? "" : JSON.stringify(Array.from(pendingBySource.entries()));

  useEffect(() => {
    if (!pendingPayload) return;

    let cancelled = false;
    const groups = JSON.parse(pendingPayload) as [string, { text: string; cacheKey: string }[]][];

    (async () => {
      let updated = false;
      const newlyFailed: string[] = [];

      for (const [src, items] of groups) {
        if (cancelled) return;
        const resultMap = await translateTextsClient({
          texts: items.map((item) => item.text),
          sourceLang: src,
          targetLang,
          isHtml: false
        });
        if (cancelled) return;

        for (const item of items) {
          if (resultMap.has(item.text)) {
            updated = true;
          } else {
            newlyFailed.push(item.cacheKey);
          }
        }
      }

      if (cancelled) return;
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
    })();

    return () => {
      cancelled = true;
    };
  }, [pendingPayload, targetLang]);

  const translateText = (raw: string) => {
    const meta = metaByText.get(raw);
    if (!meta) return raw;
    return getCachedClientTranslation(meta.sourceLang, targetLang, false, raw) || raw;
  };

  const isTextTranslating = (raw: string) => {
    const meta = metaByText.get(raw);
    if (!meta) return false;
    return (
      getCachedClientTranslation(meta.sourceLang, targetLang, false, raw) === undefined &&
      !failedKeys[meta.cacheKey]
    );
  };

  return {
    translateText,
    isTextTranslating,
    isTranslating: pendingBySource.size > 0
  };
}
