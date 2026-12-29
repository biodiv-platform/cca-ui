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

  useEffect(() => {
    if (!shouldTranslate || !resolvedSource || !text || clientTranslationCache.has(cacheKey)) {
      return;
    }

    const controller = new AbortController();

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
        if (!res.ok) return;
        const data = await res.json();
        const result = data?.translations?.[0];
        if (typeof result === "string" && result.trim() && !controller.signal.aborted) {
          clientTranslationCache.set(cacheKey, result);
          setEntry({ key: cacheKey, value: result });
        }
      } catch (error: any) {
        if (error?.name !== "AbortError") {
          console.warn("Client on-the-fly translation failed:", error);
        }
      }
    });

    return () => controller.abort();
  }, [cacheKey, isHtml, resolvedSource, shouldTranslate, targetLang, text]);

  if (!shouldTranslate) {
    return { text: text || "", isAiTranslated: false };
  }

  const cached = clientTranslationCache.get(cacheKey);
  if (cached) {
    return {
      text: cached,
      isAiTranslated: cached.trim() !== (text || "").trim()
    };
  }

  if (entry?.key === cacheKey) {
    return {
      text: entry.value,
      isAiTranslated: entry.value.trim() !== (text || "").trim()
    };
  }

  return { text: text || "", isAiTranslated: false };
}

export function useOnTheFlyTranslate(options: UseOnTheFlyTranslateOptions): string {
  return useOnTheFlyTranslateResult(options).text;
}
