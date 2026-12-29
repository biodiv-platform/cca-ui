import SITE_CONFIG from "@configs/site-config";

import { ALLOWED_SOURCE_LANGS } from "./translate-script";

const DEFAULT_TIMEOUT_MS = 25000;

interface TranslationSiteConfig {
  ACTIVE?: boolean;
  URL?: string;
  TIMEOUT_MS?: number;
  SOURCE_LANGS?: string[];
  TARGET_LANGS?: string[];
}

const getRawTranslationConfig = (): TranslationSiteConfig =>
  (SITE_CONFIG as { TRANSLATION?: TranslationSiteConfig }).TRANSLATION || {};

const getConfiguredLocales = (): string[] => Object.keys(SITE_CONFIG.LANG.LIST || {});

export const isTranslationActive = (): boolean => getRawTranslationConfig().ACTIVE !== false;

export const getTranslationServiceUrl = (): string =>
  (getRawTranslationConfig().URL || process.env.INDICTRANS_URL || "").replace(/\/+$/, "");

export const getTranslationTimeoutMs = (override?: number): number =>
  override ||
  Number(getRawTranslationConfig().TIMEOUT_MS) ||
  Number(process.env.INDICTRANS_TIMEOUT_MS) ||
  DEFAULT_TIMEOUT_MS;

export const getAllowedSourceLangs = (): string[] => {
  const configuredLocales = getConfiguredLocales();
  const rawSources = getRawTranslationConfig().SOURCE_LANGS;
  const sources = Array.isArray(rawSources) ? rawSources : [...ALLOWED_SOURCE_LANGS];
  return sources.filter((lang) => configuredLocales.includes(lang));
};

export const getEnabledTargetLangs = (): string[] => {
  const configuredLocales = getConfiguredLocales();
  const rawTargets = getRawTranslationConfig().TARGET_LANGS;
  if (!Array.isArray(rawTargets)) {
    return configuredLocales;
  }
  return rawTargets.filter((lang) => configuredLocales.includes(lang));
};

export const isTargetLangEnabled = (targetLang?: string): boolean =>
  Boolean(targetLang && isTranslationActive() && getEnabledTargetLangs().includes(targetLang));
