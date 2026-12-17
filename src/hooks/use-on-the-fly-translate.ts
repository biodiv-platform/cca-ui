import SITE_CONFIG from "@configs/site-config";
import useTranslation from "next-translate/useTranslation";
import { useEffect, useState } from "react";

const clientTranslationCache = new Map<string, string>();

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

let translateQueue: Promise<void> = Promise.resolve();

const enqueueTranslate = (task: () => Promise<void>) => {
  const next = translateQueue.then(task, task);
  translateQueue = next.catch(() => undefined);
  return next;
};

const alreadyInTargetScript = (text: string, targetLang: string): boolean => {
  const regex = TARGET_SCRIPT_RE[targetLang];
  if (!regex) return false;
  // Ignore HTML tag attributes when checking whether visible text is already in target script.
  const visible = text.replace(/<[^>]+>/g, " ").trim();
  return !visible || regex.test(visible);
};

interface UseOnTheFlyTranslateOptions {
  text?: string;
  enabled?: boolean;
  isHtml?: boolean;
  sourceLang?: string;
}

/**
 * Translates missing dynamic text on the client via `/api/translate`,
 * returning the source text immediately and upgrading in place when ready.
 */
export function useOnTheFlyTranslate({
  text,
  enabled = true,
  isHtml = false,
  sourceLang = SITE_CONFIG.LANG.DEFAULT
}: UseOnTheFlyTranslateOptions): string {
  const { lang } = useTranslation();
  const targetLang = lang || SITE_CONFIG.LANG.DEFAULT;
  const shouldTranslate = Boolean(
    enabled &&
    typeof text === "string" &&
    text.trim() &&
    targetLang !== sourceLang &&
    !alreadyInTargetScript(text, targetLang)
  );
  const cacheKey = `${sourceLang}:${targetLang}:${isHtml ? "1" : "0"}:${text || ""}`;

  const [entry, setEntry] = useState<{ key: string; value: string } | null>(null);

  useEffect(() => {
    if (!shouldTranslate || !text || clientTranslationCache.has(cacheKey)) {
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
            sourceLang,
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
  }, [cacheKey, isHtml, shouldTranslate, sourceLang, targetLang, text]);

  if (!shouldTranslate) {
    return text || "";
  }

  const cached = clientTranslationCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  return entry?.key === cacheKey ? entry.value : text || "";
}
