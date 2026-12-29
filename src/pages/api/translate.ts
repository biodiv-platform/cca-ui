import SITE_CONFIG from "@configs/site-config";
import {
  getAllowedSourceLangs,
  getEnabledTargetLangs,
  isTranslationActive
} from "@utils/translate-config";
import { isAllowedSourceLang } from "@utils/translate-script";
import type { NextApiRequest, NextApiResponse } from "next";

import { translateBatch } from "@/utils/translate.server";

const MAX_ITEMS = 50;
const MAX_TOTAL_CHARS = 80000;
const API_TRANSLATE_TIMEOUT_MS = 180000;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const { texts, sourceLang, targetLang, isHtml } = req.body || {};

  if (!Array.isArray(texts) || texts.length === 0 || texts.length > MAX_ITEMS) {
    return res.status(400).json({ error: `texts must be a non-empty array (max ${MAX_ITEMS})` });
  }

  if (!texts.every((item) => typeof item === "string")) {
    return res.status(400).json({ error: "All items in texts must be strings" });
  }

  const totalChars = texts.reduce((sum, item) => sum + item.length, 0);
  if (totalChars > MAX_TOTAL_CHARS) {
    return res.status(400).json({ error: `Total character count exceeds ${MAX_TOTAL_CHARS}` });
  }

  if (!isTranslationActive()) {
    return res.status(200).json({ translations: texts });
  }

  const enabledTargetLangs = getEnabledTargetLangs();
  if (typeof targetLang !== "string" || !enabledTargetLangs.includes(targetLang)) {
    return res.status(400).json({ error: "Unsupported or disabled targetLang" });
  }

  const allowedSourceLangs = getAllowedSourceLangs();
  if (
    typeof sourceLang === "string" &&
    !isAllowedSourceLang(sourceLang, allowedSourceLangs)
  ) {
    return res
      .status(400)
      .json({ error: `Unsupported sourceLang (allowed: ${allowedSourceLangs.join(", ")})` });
  }

  const resolvedSource =
    typeof sourceLang === "string" ? sourceLang : SITE_CONFIG.LANG.DEFAULT;

  const translations = await translateBatch({
    texts,
    sourceLang: resolvedSource,
    targetLang,
    isHtml: Boolean(isHtml),
    timeoutMs: API_TRANSLATE_TIMEOUT_MS
  });

  return res.status(200).json({ translations });
}
