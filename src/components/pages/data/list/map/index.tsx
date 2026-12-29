import { Box } from "@chakra-ui/react";
import ExternalBlueLink from "@components/@core/blue-link/external";
import SITE_CONFIG from "@configs/site-config";
import useGlobalState from "@hooks/use-global-state";
import { Role } from "@interfaces/custom";
import { axGetDataSummaryById } from "@services/cca.service";
import { ENDPOINT, isBrowser, mapStyles, OPTION_SEPRATOR } from "@static/constants";
import { hasAccess } from "@utils/auth";
import { getMapDataProps } from "@utils/location";
import { getAllowedSourceLangs, isTargetLangEnabled } from "@utils/translate-config";
import { alreadyInTargetScript, inferSourceLang } from "@utils/translate-script";
import dynamic from "next/dynamic";
import useTranslation from "next-translate/useTranslation";
import { useCallback, useEffect, useState } from "react";

import { toaster } from "@/components/ui/toaster";

import useResponseList from "../use-response-list";

const markerTranslationCache = new globalThis.Map<string, string>();
const URL_OR_NUMERIC_RE = /^(?:https?:\/\/\S+|[\d\s.,:/%+-]+)$/i;

const translateMarkerSummary = async (summary: any, targetLang: string) => {
  if (!summary || typeof summary !== "object" || !isTargetLangEnabled(targetLang)) {
    return summary;
  }

  const allowedLocales = Object.keys(SITE_CONFIG.LANG.LIST || {});
  const allowedSourceLangs = getAllowedSourceLangs();
  const cloned = structuredClone(summary);
  const pendingBySource = new globalThis.Map<
    string,
    { text: string; apply: (v: string) => void }[]
  >();

  const enqueue = (raw: unknown, apply: (v: string) => void) => {
    if (typeof raw !== "string") return;
    const trimmed = raw.trim();
    if (!trimmed || URL_OR_NUMERIC_RE.test(trimmed) || alreadyInTargetScript(trimmed, targetLang)) {
      return;
    }

    const sourceLang = inferSourceLang(
      trimmed,
      targetLang,
      allowedLocales,
      SITE_CONFIG.LANG.DEFAULT,
      allowedSourceLangs
    );
    if (!sourceLang || sourceLang === targetLang) return;

    const cacheKey = `${sourceLang}:${targetLang}:${raw}`;
    const cached = markerTranslationCache.get(cacheKey);
    if (cached) {
      apply(cached);
      return;
    }

    const list = pendingBySource.get(sourceLang);
    if (list) {
      list.push({ text: raw, apply });
    } else {
      pendingBySource.set(sourceLang, [{ text: raw, apply }]);
    }
  };

  if (Array.isArray(cloned.titlesValues)) {
    cloned.titlesValues.forEach((field: any) => {
      if (field && typeof field.value === "string") {
        enqueue(field.value, (v) => {
          field.value = v;
        });
      }
    });
  }

  if (Array.isArray(cloned.values)) {
    cloned.values.forEach((field: any) => {
      if (!field || typeof field !== "object") return;
      if (typeof field.name === "string") {
        enqueue(field.name, (v) => {
          field.name = v;
        });
      }
      if (typeof field.value === "string") {
        enqueue(field.value, (v) => {
          field.value = v;
        });
      } else if (Array.isArray(field.value)) {
        field.value.forEach((opt: any) => {
          if (!opt || typeof opt.label !== "string") return;
          if (opt.label.includes(OPTION_SEPRATOR)) {
            const parts = opt.label.split(OPTION_SEPRATOR);
            parts.forEach((part: string, idx: number) => {
              enqueue(part, (v) => {
                parts[idx] = v;
                opt.label = parts.join(OPTION_SEPRATOR);
              });
            });
          } else {
            enqueue(opt.label, (v) => {
              opt.label = v;
            });
          }
        });
      } else if (field.value && typeof field.value.label === "string") {
        const opt = field.value;
        enqueue(opt.label, (v) => {
          opt.label = v;
        });
      }
    });
  }

  for (const [sourceLang, slots] of pendingBySource.entries()) {
    const uniqueTexts = Array.from(new Set(slots.map((s) => s.text)));
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texts: uniqueTexts,
          sourceLang,
          targetLang,
          isHtml: false
        })
      });
      if (!res.ok) continue;
      const data = await res.json();
      const translations = data?.translations;
      if (!Array.isArray(translations) || translations.length !== uniqueTexts.length) continue;

      const map = new globalThis.Map<string, string>();
      uniqueTexts.forEach((src, idx) => {
        const dst = translations[idx];
        if (typeof dst === "string" && dst.trim()) {
          markerTranslationCache.set(`${sourceLang}:${targetLang}:${src}`, dst);
          map.set(src, dst);
        }
      });

      slots.forEach((slot) => {
        const translated = map.get(slot.text);
        if (translated) slot.apply(translated);
      });
    } catch (error) {
      console.warn("Map popup translation failed:", error);
    }
  }

  return cloned;
};

const NakshaMaplibreLayers: any = dynamic(
  () => import("naksha-components-react").then((mod: any) => mod.NakshaMaplibreLayers),
  {
    ssr: false,
    loading: () => <p>Loading...</p>
  }
);

export default function Map() {
  const { t, lang } = useTranslation();
  const { user } = useGlobalState();
  const isAdmin = hasAccess([Role.Admin]);

  const { addFilter, filter, map } = useResponseList();

  const [selectedLayers, setSelectedLayers] = useState(filter.f.layers);
  const [mapData, setMapData] = useState([]);

  const handleOnDownload = async (layerId) => {
    console.debug(`Layer download requested ${layerId}`);
    toaster.create({
      title: t("common:success"),
      description: (
        <div>
          {t("page:mail.sent")}{" "}
          <ExternalBlueLink href="/user/download-logs">
            {t("page:mail.download_logs")}
          </ExternalBlueLink>
        </div>
      ),
      type: "success",
      duration: 9000,
      closable: true
    });
  };

  useEffect(() => {
    if (isBrowser) {
      addFilter("layers", selectedLayers?.toString());
    }
  }, [selectedLayers]);

  useEffect(() => {
    if (map.length > 0) {
      setMapData(map);
    }
  }, [map]);

  const fetchMarkerInfo = useCallback(
    async (markerId) => {
      const res = await axGetDataSummaryById(markerId);
      if (!res.data) return res.data;
      return translateMarkerSummary(res.data, lang || SITE_CONFIG.LANG.DEFAULT);
    },
    [lang]
  );

  const { bounds, zoom, geoJSON } = getMapDataProps(mapData);

  const defaultViewState = {
    longitude: (bounds[0][0] + bounds[1][0]) / 2,
    latitude: (bounds[0][1] + bounds[1][1]) / 2,
    zoom,
    bearing: 0,
    pitch: 0
  };

  return (
    <Box
      boxSize="full"
      width="full"
      height="calc(100vh - var(--heading-height))"
      position="relative"
    >
      {mapData.length > 0 ? (
        <NakshaMaplibreLayers
          lang={lang}
          defaultLang={SITE_CONFIG.LANG.DEFAULT}
          clusterMarkers={geoJSON}
          hoverFunction={fetchMarkerInfo}
          defaultViewState={defaultViewState}
          minZoom={3}
          loadToC={true}
          showToC={false}
          showLayerHoverPopup={false}
          selectedLayers={selectedLayers}
          onSelectedLayersChange={setSelectedLayers}
          nakshaEndpointToken={user?.accessToken ? `Bearer ${user.accessToken}` : ""}
          mapStyles={mapStyles}
          nakshaApiEndpoint={ENDPOINT.NAKSHA}
          onLayerDownload={handleOnDownload}
          canLayerShare={true}
          geoserver={{
            endpoint: ENDPOINT.GEOSERVER,
            store: SITE_CONFIG.GEOSERVER.STORE,
            workspace: SITE_CONFIG.GEOSERVER.WORKSPACE
          }}
          managePublishing={isAdmin}
          collapseAttribution={true}
        />
      ) : (
        <p>No data available</p>
      )}
    </Box>
  );
}
