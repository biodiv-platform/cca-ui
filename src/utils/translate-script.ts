// Non-Latin script detectors so existing translations aren't re-translated and allowed source scripts can be identified.
export const TARGET_SCRIPT_RE: Record<string, RegExp> = {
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

// Only English and Hindi are translated from (e.g. en->ta, hi->ta, en->hi, hi->en; never ta->en/hi).
export const ALLOWED_SOURCE_LANGS = ["en", "hi"] as const;

const stripHtmlTags = (text: string): string => text.replace(/<[^>]+>/g, " ").trim();

export const isAllowedSourceLang = (lang: string): boolean =>
  (ALLOWED_SOURCE_LANGS as readonly string[]).includes(lang);

/**
 * Returns the locale code of any Indic script found in `text`, preferring `preferredLocales`.
 */
export const detectIndicScriptLocale = (
  text: string,
  preferredLocales: string[] = []
): string | null => {
  const visible = stripHtmlTags(text);
  if (!visible) return null;

  for (const locale of preferredLocales) {
    const regex = TARGET_SCRIPT_RE[locale];
    if (regex && regex.test(visible)) {
      return locale;
    }
  }

  for (const [locale, regex] of Object.entries(TARGET_SCRIPT_RE)) {
    if (regex.test(visible)) {
      return locale;
    }
  }

  return null;
};

/**
 * Checks whether visible text already matches the target language script.
 * For Latin targets (like `en`), text without any Indic script is treated as already matching.
 */
export const alreadyInTargetScript = (text: string, targetLang: string): boolean => {
  const visible = stripHtmlTags(text);
  if (!visible) return true;

  const targetRegex = TARGET_SCRIPT_RE[targetLang];
  if (targetRegex) {
    return targetRegex.test(visible);
  }

  return detectIndicScriptLocale(visible) === null;
};

/**
 * Infers an allowed source locale (`en` or `hi`) for translating `text` into `targetLang`.
 * Returns `null` if `text` is already in `targetLang`'s script or uses a non-source Indic script (e.g. Tamil).
 */
export const inferSourceLang = (
  text: string,
  targetLang: string,
  preferredLocales: string[] = [],
  defaultSource = "en"
): string | null => {
  const visible = stripHtmlTags(text);
  if (!visible || alreadyInTargetScript(visible, targetLang)) {
    return null;
  }

  // Prioritize Hindi (`hi`) over Marathi (`mr`) for Devanagari since `hi` is an allowed source.
  const prioritized = [
    ...ALLOWED_SOURCE_LANGS.filter((l) => l !== "en"),
    ...preferredLocales.filter((l) => l !== "hi")
  ];
  const detectedIndic = detectIndicScriptLocale(visible, prioritized);

  if (detectedIndic) {
    return isAllowedSourceLang(detectedIndic) && detectedIndic !== targetLang
      ? detectedIndic
      : null;
  }

  return isAllowedSourceLang(defaultSource) && defaultSource !== targetLang ? defaultSource : null;
};
