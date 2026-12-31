const MAX_CLIENT_CACHE_ENTRIES = 1000;
const MAX_CLIENT_BATCH_CHUNK = 20;

// Bounded LRU cache shared across all client translation callers (hooks, list cards, map popups, navbar).
const clientCache = new Map<string, string>();
// Per-entry in-flight promises so simultaneous callers requesting the same text never duplicate requests.
const inFlightEntries = new Map<string, Promise<string | null>>();

let requestQueue: Promise<void> = Promise.resolve();

const enqueueRequest = (task: () => Promise<void>) => {
  const next = requestQueue.then(task, task);
  requestQueue = next.catch(() => undefined);
  return next;
};

export const buildClientCacheKey = (
  sourceLang: string,
  targetLang: string,
  isHtml: boolean,
  text: string
) => `${sourceLang}:${targetLang}:${isHtml ? "1" : "0"}:${text}`;

export const getCachedClientTranslation = (
  sourceLang: string,
  targetLang: string,
  isHtml: boolean,
  text: string
): string | undefined => {
  const key = buildClientCacheKey(sourceLang, targetLang, isHtml, text);
  const value = clientCache.get(key);
  if (value === undefined) return undefined;
  // Refresh insertion order for LRU eviction.
  clientCache.delete(key);
  clientCache.set(key, value);
  return value;
};

const setCachedClientTranslation = (key: string, value: string) => {
  if (clientCache.has(key)) clientCache.delete(key);
  clientCache.set(key, value);
  while (clientCache.size > MAX_CLIENT_CACHE_ENTRIES) {
    const oldestKey = clientCache.keys().next().value;
    if (oldestKey === undefined) break;
    clientCache.delete(oldestKey);
  }
};

export interface TranslateTextsClientOptions {
  texts: string[];
  sourceLang: string;
  targetLang: string;
  isHtml?: boolean;
}

/**
 * Shared client-side batch translator with bounded LRU caching, per-string in-flight
 * deduplication, chunking (max 20), and a global serial queue so CPU-bound
 * `biodiv-translate` is never flooded by concurrent UI sections.
 *
 * Returns a Map of source text -> translated text for entries that succeeded.
 * Requests are intentionally not aborted on component unmount so in-flight CPU work
 * still warms the shared cache and satisfies any sibling callers awaiting the same keys.
 */
export const translateTextsClient = async ({
  texts,
  sourceLang,
  targetLang,
  isHtml = false
}: TranslateTextsClientOptions): Promise<Map<string, string>> => {
  const resultMap = new Map<string, string>();
  const pendingPromises = new Map<string, Promise<string | null>>();
  const misses: { text: string; key: string }[] = [];
  const seen = new Set<string>();

  for (const raw of texts) {
    if (seen.has(raw)) continue;
    seen.add(raw);

    const cached = getCachedClientTranslation(sourceLang, targetLang, isHtml, raw);
    if (cached !== undefined) {
      resultMap.set(raw, cached);
      continue;
    }

    const key = buildClientCacheKey(sourceLang, targetLang, isHtml, raw);
    const inFlight = inFlightEntries.get(key);
    if (inFlight) {
      pendingPromises.set(raw, inFlight);
    } else {
      misses.push({ text: raw, key });
    }
  }

  for (let offset = 0; offset < misses.length; offset += MAX_CLIENT_BATCH_CHUNK) {
    const chunk = misses.slice(offset, offset + MAX_CLIENT_BATCH_CHUNK);
    const resolvers = new Map<string, (value: string | null) => void>();

    for (const item of chunk) {
      const promise = new Promise<string | null>((resolve) => {
        resolvers.set(item.key, resolve);
      });
      inFlightEntries.set(item.key, promise);
      pendingPromises.set(item.text, promise);
    }

    enqueueRequest(async () => {
      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            texts: chunk.map((item) => item.text),
            sourceLang,
            targetLang,
            isHtml
          })
        });

        if (!res.ok) {
          for (const item of chunk) resolvers.get(item.key)?.(null);
          return;
        }

        const data = await res.json();
        const translations = data?.translations;
        if (!Array.isArray(translations) || translations.length !== chunk.length) {
          for (const item of chunk) resolvers.get(item.key)?.(null);
          return;
        }

        chunk.forEach((item, idx) => {
          const translated = translations[idx];
          if (typeof translated === "string" && translated.trim()) {
            setCachedClientTranslation(item.key, translated);
            resolvers.get(item.key)?.(translated);
          } else {
            resolvers.get(item.key)?.(null);
          }
        });
      } catch (error) {
        console.warn("Client translation request failed:", error);
        for (const item of chunk) resolvers.get(item.key)?.(null);
      } finally {
        for (const item of chunk) inFlightEntries.delete(item.key);
      }
    });
  }

  if (pendingPromises.size > 0) {
    const entries = Array.from(pendingPromises.entries());
    const values = await Promise.all(entries.map(([, p]) => p));
    entries.forEach(([text], idx) => {
      const value = values[idx];
      if (value !== null) {
        resultMap.set(text, value);
      }
    });
  }

  return resultMap;
};
