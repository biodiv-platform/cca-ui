import SITE_CONFIG from "@configs/site-config";
import { axGetMapAndAggregation, axSearchCCAData, axSearchMapCCAData } from "@services/cca.service";
import {
  FORM_TYPE,
  isBrowser,
  LIST_PAGINATION_LIMIT,
  OPTION_FORM_TYPES,
  OPTION_SEPRATOR
} from "@static/constants";
import { stringify } from "@utils/query-string";
import { getCachedClientTranslation, translateTextsClient } from "@utils/translate-client";
import { getAllowedSourceLangs, isTargetLangEnabled } from "@utils/translate-config";
import { inferSourceLang, shouldSkipTranslation } from "@utils/translate-script";
import useTranslation from "next-translate/useTranslation";
import NProgress from "nprogress";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useImmer } from "use-immer";

const MAX_TRANSLATE_CHUNK = 20;

interface CardSlot {
  text: string;
  apply: (translated: string) => void;
  mark?: () => void;
}

const collectOptionLabelSlots = (option: any, slots: CardSlot[], mark?: () => void) => {
  if (!option || typeof option !== "object" || typeof option.label !== "string") {
    return;
  }

  if (option.label.includes(OPTION_SEPRATOR)) {
    const parts = option.label.split(OPTION_SEPRATOR);
    parts.forEach((part: string, idx: number) => {
      slots.push({
        text: part,
        apply: (v) => {
          parts[idx] = v;
          option.label = parts.join(OPTION_SEPRATOR);
        },
        mark
      });
    });
    return;
  }

  slots.push({
    text: option.label,
    apply: (v) => {
      option.label = v;
    },
    mark
  });
};

const translateCardsBatch = async (
  cards: any[],
  targetLang: string,
  onUpdate?: (updatedCards: any[]) => void
): Promise<any[] | null> => {
  if (!Array.isArray(cards) || !cards.length || !isTargetLangEnabled(targetLang)) {
    return null;
  }

  const allowedLocales = Object.keys(SITE_CONFIG.LANG.LIST || {});
  const allowedSourceLangs = getAllowedSourceLangs();
  const cloned = cards.map((card) => structuredClone(card));
  const groups = new Map<string, { sourceLang: string; slots: CardSlot[] }>();
  let changed = false;

  const enqueue = (text: unknown, apply: (translated: string) => void, mark?: () => void) => {
    if (typeof text !== "string" || shouldSkipTranslation(text, targetLang)) {
      return;
    }
    const trimmed = text.trim();

    const sourceLang = inferSourceLang(
      trimmed,
      targetLang,
      allowedLocales,
      SITE_CONFIG.LANG.DEFAULT,
      allowedSourceLangs
    );
    if (!sourceLang || sourceLang === targetLang) {
      return;
    }

    const cached = getCachedClientTranslation(sourceLang, targetLang, false, text);
    if (cached !== undefined) {
      if (cached.trim() !== trimmed) {
        apply(cached);
        mark?.();
        changed = true;
      }
      return;
    }

    const group = groups.get(sourceLang);
    const slot: CardSlot = { text, apply, mark };
    if (group) {
      group.slots.push(slot);
    } else {
      groups.set(sourceLang, { sourceLang, slots: [slot] });
    }
  };

  cloned.forEach((card) => {
    if (Array.isArray(card.titlesValues)) {
      card.titlesValues.forEach((field: any) => {
        if (field && typeof field.value === "string") {
          enqueue(field.value, (v) => {
            field.value = v;
          });
        }
      });
    }

    if (Array.isArray(card.values)) {
      card.values.forEach((field: any) => {
        if (!field || typeof field !== "object") return;

        if (typeof field.name === "string") {
          enqueue(field.name, (v) => {
            field.name = v;
          });
        }

        const markValue = () => {
          field._aiTranslated = { ...(field._aiTranslated || {}), value: true };
        };

        if (
          (field.type === FORM_TYPE.TEXT ||
            field.type === FORM_TYPE.TEXT_AREA ||
            field.type === FORM_TYPE.RICHTEXT) &&
          typeof field.value === "string"
        ) {
          enqueue(
            field.value,
            (v) => {
              field.value = v;
            },
            markValue
          );
        } else if (OPTION_FORM_TYPES.includes(field.type)) {
          const optSlots: CardSlot[] = [];
          if (Array.isArray(field.value)) {
            field.value.forEach((opt: any) => collectOptionLabelSlots(opt, optSlots, markValue));
          } else {
            collectOptionLabelSlots(field.value, optSlots, markValue);
          }
          optSlots.forEach((slot) => enqueue(slot.text, slot.apply, slot.mark));
        }
      });
    }
  });

  if (changed && onUpdate) {
    onUpdate([...cloned]);
  }

  for (const group of groups.values()) {
    const uniqueTexts = Array.from(new Set(group.slots.map((s) => s.text)));

    for (let offset = 0; offset < uniqueTexts.length; offset += MAX_TRANSLATE_CHUNK) {
      const chunk = uniqueTexts.slice(offset, offset + MAX_TRANSLATE_CHUNK);
      const resultMap = await translateTextsClient({
        texts: chunk,
        sourceLang: group.sourceLang,
        targetLang,
        isHtml: false
      });
      let chunkChanged = false;

      group.slots.forEach((slot) => {
        const translated = resultMap.get(slot.text);
        if (translated && translated.trim() !== slot.text.trim()) {
          slot.apply(translated);
          slot.mark?.();
          changed = true;
          chunkChanged = true;
        }
      });

      if (chunkChanged && onUpdate) {
        onUpdate([...cloned]);
      }
    }
  }

  return changed ? cloned : null;
};

interface ResponseListContextProps {
  filtersList;
  nextPage;
  isLoading;
  responses;
  setResponses;
  aggregation;
  map;

  filter;
  addFilter;
  removeFilter;
  resetFilter;

  currentCard;
  setCurrentCard;
  list_results;
  setListResults;
  map_results;
  setMapResults;
  isSearching;
  setIsSearching;
  query;
  setQuery;
}

interface ResponseListProviderProps {
  filtersList;
  initialFilters;
  initialAggregation;
  initialResponses;
  children;
}

const ResponseListContext = createContext<ResponseListContextProps>({} as ResponseListContextProps);

export const ResponseListProvider = ({
  filtersList,
  initialFilters,
  initialAggregation,
  children
}: ResponseListProviderProps) => {
  const [responsesI, setResponsesI] = useImmer({ l: [] as any, hasMore: true, totalCount: 0 });
  const [filter, setFilter] = useImmer<{ f: any }>({ f: initialFilters as any });
  const [currentCard, setCurrentCard] = useState();
  const [aggregation, setAggregation] = useState(initialAggregation || {});
  const [map, setMap] = useState([]);
  const { lang } = useTranslation();
  const [isLoading, setIsLoading] = useState(false);
  const [list_results, setListResults] = useState([]);
  const [map_results, setMapResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [query, setQuery] = useState("");
  const resetSeqRef = useRef(0);
  const queryKeyRef = useRef("");
  const prevLangRef = useRef(lang);

  const fetchListData = async () => {
    const offset = Number(filter.f.offset || 0);
    const { offset: _ignoredOffset, ...restFilters } = filter.f;
    const queryKey = JSON.stringify({ ...restFilters, query, lang });
    if (offset === 0 && queryKey !== queryKeyRef.current) {
      queryKeyRef.current = queryKey;
      resetSeqRef.current += 1;
    }
    const currentResetSeq = resetSeqRef.current;

    NProgress.start();
    setIsLoading(true);
    const payload = { ...filter.f, language: lang, limit: LIST_PAGINATION_LIMIT, query };
    const ccaDataResponse = await axSearchCCAData(payload);
    const ccaMapResponse = await axSearchMapCCAData(payload);
    if (offset === 0) {
      const dataMapAggregation = await axGetMapAndAggregation(payload);
      setAggregation(dataMapAggregation.aggregation);
      setMap(dataMapAggregation.map);
    }

    if (currentResetSeq !== resetSeqRef.current) {
      NProgress.done();
      setIsLoading(false);
      return;
    }

    if (ccaDataResponse.success) {
      setResponsesI((_draft) => {
        _draft.l = offset === 0 ? ccaDataResponse.data : [..._draft.l, ...ccaDataResponse.data];
        _draft.hasMore = ccaDataResponse.data.length === LIST_PAGINATION_LIMIT;
        _draft.totalCount = ccaMapResponse.data.length;
        setMap(ccaMapResponse.data);
      });

      const applyTranslatedCards = (translatedCards: any[]) => {
        if (currentResetSeq !== resetSeqRef.current) return;
        const byId = new Map(translatedCards.map((c) => [c.id, c]));
        setResponsesI((_draft) => {
          _draft.l = _draft.l.map((item: any) => byId.get(item.id) || item);
        });
      };

      translateCardsBatch(
        ccaDataResponse.data,
        lang || SITE_CONFIG.LANG.DEFAULT,
        applyTranslatedCards
      );
    }

    NProgress.done();
    setIsLoading(false);
  };

  useEffect(() => {
    if (isBrowser) {
      window.history.pushState("", "", `?${stringify(filter.f)}`);
    }
  }, [filter]);

  useEffect(() => {
    setFilter((_draft) => {
      _draft.f.offset = 0;
    });
  }, [map_results]);

  useEffect(() => {
    if (prevLangRef.current !== lang) {
      prevLangRef.current = lang;
      if (Number(filter.f.offset || 0) !== 0 || filter.f.language !== lang) {
        setFilter((_draft) => {
          _draft.f.offset = 0;
          _draft.f.language = lang;
        });
        return;
      }
    }
    fetchListData();
  }, [filter, isSearching, lang]);

  const addFilter = (key, value) => {
    if (value?.length === 0) {
      removeFilter(key);
      return;
    }

    setFilter((_draft) => {
      _draft.f.offset = 0;
      _draft.f[key] = value;
    });
  };

  const removeFilter = (key) => {
    setFilter((_draft) => {
      _draft.f.offset = 0;
      delete _draft.f[key];
    });
  };

  const resetFilter = () => {
    setFilter((_draft) => {
      _draft.f = { offset: 0 };
    });
  };

  const nextPage = () => {
    setFilter((_draft) => {
      _draft.f.offset = Number(_draft.f.offset) + LIST_PAGINATION_LIMIT;
    });
  };

  return (
    <ResponseListContext.Provider
      value={{
        filtersList,
        nextPage,
        isLoading,

        responses: responsesI,
        setResponses: setResponsesI,
        aggregation,
        map,

        filter,
        addFilter,
        removeFilter,
        resetFilter,

        currentCard,
        setCurrentCard,
        list_results,
        setListResults,
        map_results,
        setMapResults,
        isSearching,
        setIsSearching,
        query,
        setQuery
      }}
    >
      {children}
    </ResponseListContext.Provider>
  );
};

export default function useResponseList() {
  return useContext(ResponseListContext);
}
