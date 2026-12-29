import { GMAPS_LIBRARIES } from "@biodiv-platform/naksha-commons";
import { Box, Heading, HStack, Spinner, Stack, Text } from "@chakra-ui/react";
import SITE_CONFIG from "@configs/site-config";
import { GoogleMap, InfoWindow, LoadScriptNext } from "@react-google-maps/api";
import { axGetGBIFOccurrenceLocations, GBIFSearchBuffers } from "@services/cca.service";
import useTranslation from "next-translate/useTranslation";
import { useEffect, useMemo, useState } from "react";

import { getCcaGeometry, getGeometryKinds } from "./cca-geometry";
import GBIFSearchDistance from "./gbif-search-distance";
import useTemplateResponseShow from "./use-template-response-show";

interface OccurrenceLocation {
  latitude: number;
  longitude: number;
  recordCount: number;
  speciesCount: number;
  /** Any record here is inside the search area (the CCA grown by the buffer) */
  insideGeometry: boolean;
  /** Any record here is inside the CCA's own polygon(s) */
  insidePolygon: boolean;
}

interface OccurrenceLocationResponse {
  bbox: [number, number, number, number] | null;
  /** The exact area the records were counted in, as a GeoJSON geometry */
  searchArea: any | null;
  /** Buffer around points, in km */
  pointBufferKm: number;
  /** Buffer around lines and polygons, in km */
  bufferKm: number;
  totalRecords: number;
  /** Records inside the search area */
  insideRecords: number;
  /** Records inside the CCA's own polygon(s) */
  polygonRecords: number;
  totalLocations: number;
  truncated: boolean;
  locations: OccurrenceLocation[];
}

interface GBIFOccurrenceMapProps {
  ccaId: number;
  /** How far around the CCA GBIF records are searched */
  buffers: GBIFSearchBuffers;
  /** Applies new search distances, refreshing all the biodiversity panels */
  onBuffersChange: (buffers: GBIFSearchBuffers) => void;
  selectedSpeciesGroup?: string | null;
  selectedIucnCategory?: string | null;
}

type Tier = "cca" | "buffer";

interface ClassifiedLocation extends OccurrenceLocation {
  tier: Tier;
}

// High-contrast colours that stand out on the satellite basemap
const COLORS = {
  CCA_STROKE: "#FFEA00",
  CCA_HALO: "#000000",
  SEARCH_AREA: "#FFFFFF",
  TIER: { cca: "#00E5FF", buffer: "#FF9100" } as Record<Tier, string>
};

const TIER_Z_INDEX: Record<Tier, number> = { cca: 6, buffer: 5 };

const toPath = (line): google.maps.LatLngLiteral[] => line.map(([lng, lat]) => ({ lat, lng }));

/** Polygon rings and lines of any GeoJSON geometry as google.maps paths (points have no outline) */
const toPaths = (geometry): google.maps.LatLngLiteral[][] => {
  switch (geometry?.type) {
    case "Polygon":
    case "MultiLineString":
      return geometry.coordinates.map(toPath);
    case "MultiPolygon":
      return geometry.coordinates.flatMap((rings) => rings.map(toPath));
    case "LineString":
      return [toPath(geometry.coordinates)];
    case "GeometryCollection":
      return geometry.geometries.flatMap(toPaths);
    default:
      return [];
  }
};

const tierOf = (location: OccurrenceLocation): Tier => (location.insidePolygon ? "cca" : "buffer");

const markerScale = (recordCount: number) => Math.min(4 + Math.log10(recordCount + 1) * 2.5, 14);

const LegendItem = ({ swatch, label }) => (
  <HStack gap={2}>
    {swatch}
    <Text fontSize="sm">{label}</Text>
  </HStack>
);

const Dot = ({ color, opacity = 1 }) => (
  <Box
    w="12px"
    h="12px"
    borderRadius="full"
    bg={color}
    opacity={opacity}
    border="1.5px solid"
    borderColor="gray.800"
    flexShrink={0}
  />
);

export default function GBIFOccurrenceMap({
  ccaId,
  buffers,
  onBuffersChange,
  selectedSpeciesGroup,
  selectedIucnCategory
}: GBIFOccurrenceMapProps) {
  const { response } = useTemplateResponseShow();
  const { t } = useTranslation();
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [data, setData] = useState<OccurrenceLocationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ClassifiedLocation | null>(null);

  const ccaGeometry = useMemo(() => getCcaGeometry(response), [response]);

  // Only polygons have an inside; point CCAs just have the buffer around them. Points
  // and the other shapes are buffered by different distances.
  const { hasPolygon, hasPoint, hasShape } = useMemo(
    () => getGeometryKinds(ccaGeometry),
    [ccaGeometry]
  );

  // The server returns only locations inside the buffered area, and tested every raw record
  // against the exact shapes to set the tiers
  const locations = useMemo<ClassifiedLocation[]>(
    () => (data?.locations ?? []).map((location) => ({ ...location, tier: tierOf(location) })),
    [data]
  );

  useEffect(() => {
    const fetchLocations = async () => {
      setLoading(true);
      setSelected(null);
      const { success, data } = await axGetGBIFOccurrenceLocations(
        ccaId,
        selectedSpeciesGroup,
        selectedIucnCategory,
        buffers
      );
      if (success) {
        setData(data);
      }
      setLoading(false);
    };
    fetchLocations();
  }, [ccaId, selectedSpeciesGroup, selectedIucnCategory, buffers.pointBufferKm, buffers.bufferKm]);

  // Fit the map to the search area's bounding box, falling back to the CCA geometry
  useEffect(() => {
    if (!map) return;
    const bounds = new google.maps.LatLngBounds();
    if (data?.bbox) {
      const [minLon, minLat, maxLon, maxLat] = data.bbox;
      bounds.extend({ lat: minLat, lng: minLon });
      bounds.extend({ lat: maxLat, lng: maxLon });
    } else if (ccaGeometry) {
      const layer = new google.maps.Data();
      layer.addGeoJson(ccaGeometry);
      layer.forEach((f) => f.getGeometry()?.forEachLatLng((ll) => bounds.extend(ll)));
    }
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, 24);
    }
  }, [map, data?.bbox?.join(","), ccaGeometry]);

  // The exact search area the server counted in, as a dashed outline
  useEffect(() => {
    if (!map || !data?.searchArea) return;

    const outlines = toPaths(data.searchArea).map(
      (path) =>
        new google.maps.Polyline({
          map,
          path,
          strokeOpacity: 0,
          clickable: false,
          zIndex: 1,
          icons: [
            {
              icon: {
                path: "M 0,-1 0,1",
                strokeOpacity: 0.9,
                strokeColor: COLORS.SEARCH_AREA,
                strokeWeight: 2,
                scale: 3
              },
              offset: "0",
              repeat: "16px"
            }
          ]
        })
    );

    return () => outlines.forEach((o) => o.setMap(null));
  }, [map, data?.searchArea]);

  // CCA boundary: a thick black halo under a bright yellow outline so it reads on any basemap
  useEffect(() => {
    if (!map || !ccaGeometry) return;

    const halo = new google.maps.Data({ map });
    halo.addGeoJson(ccaGeometry);
    halo.setStyle((feature) => ({
      clickable: false,
      strokeColor: COLORS.CCA_HALO,
      strokeOpacity: 0.7,
      strokeWeight: 8,
      fillOpacity: 0,
      zIndex: 2,
      visible: feature.getGeometry()?.getType() !== "Point"
    }));

    const boundary = new google.maps.Data({ map });
    boundary.addGeoJson(ccaGeometry);
    boundary.setStyle({
      clickable: false,
      strokeColor: COLORS.CCA_STROKE,
      strokeOpacity: 1,
      strokeWeight: 4,
      fillColor: COLORS.CCA_STROKE,
      fillOpacity: 0.12,
      zIndex: 3,
      title: t("template:gbif.cca_location")
    });

    return () => {
      halo.setMap(null);
      boundary.setMap(null);
    };
  }, [map, ccaGeometry, t]);

  // Occurrence locations, sized by record count; CCA above buffer in draw order
  useEffect(() => {
    if (!map || !locations.length) return;

    const layer = new google.maps.Data({ map });
    locations.forEach((location) => {
      layer.add(
        new google.maps.Data.Feature({
          geometry: new google.maps.Data.Point({
            lat: location.latitude,
            lng: location.longitude
          }),
          properties: { location }
        })
      );
    });

    layer.setStyle((feature) => {
      const location = feature.getProperty("location") as ClassifiedLocation;
      return {
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: markerScale(location.recordCount),
          fillColor: COLORS.TIER[location.tier],
          fillOpacity: 0.9,
          strokeColor: "#111111",
          strokeWeight: 1
        },
        zIndex: TIER_Z_INDEX[location.tier],
        title: t("template:gbif.map_marker_records", { count: location.recordCount.toLocaleString() })
      };
    });

    const listener = layer.addListener("click", (e) =>
      setSelected(e.feature.getProperty("location"))
    );

    return () => {
      listener?.remove();
      layer.setMap(null);
    };
  }, [map, locations, t]);

  if (!ccaGeometry) {
    return null;
  }

  // Exact totals from the server, independent of how many locations were returned
  const bufferKm = data?.bufferKm ?? buffers.bufferKm;
  const pointBufferKm = data?.pointBufferKm ?? buffers.pointBufferKm;
  const nearCca =
    hasPoint && hasShape
      ? t("template:gbif.near_both", { bufferKm, pointBufferKm })
      : hasPoint
        ? t("template:gbif.near_point", { pointBufferKm })
        : t("template:gbif.near_shape", { bufferKm });
  const insideRecords = data?.insideRecords ?? 0;
  const ccaRecords = data?.polygonRecords ?? 0;
  const bufferRecords = insideRecords - ccaRecords;

  const TIER_LABELS: Record<Tier, string> = {
    cca: t("template:gbif.inside_cca_boundary"),
    buffer: nearCca.charAt(0).toUpperCase() + nearCca.slice(1)
  };

  return (
    <Box
      borderRadius="md"
      border="1px solid var(--chakra-colors-gray-300)"
      boxShadow="sm"
      overflow="hidden"
    >
      <Box bg="white" px={6} py={4} borderBottom="1px solid var(--chakra-colors-gray-300)">
        <Heading size="md" color="gray.800">
          {t("template:gbif.map_title")}
        </Heading>
        {insideRecords > 0 && (
          <Text fontSize="sm" color="gray.600" mt={1}>
            {hasPolygon
              ? t("template:gbif.map_summary_polygon", {
                  ccaRecords: ccaRecords.toLocaleString(),
                  bufferRecords: bufferRecords.toLocaleString(),
                  nearCca
                })
              : t("template:gbif.map_summary_simple", {
                  insideRecords: insideRecords.toLocaleString(),
                  nearCca
                })}
            {!data?.truncated &&
              ` ${t("template:gbif.map_summary_locations", { count: locations.length.toLocaleString() })}`}
          </Text>
        )}
      </Box>

      <Box position="relative" h={{ base: "22rem", md: "32rem" }}>
        <LoadScriptNext
          googleMapsApiKey={SITE_CONFIG.TOKENS.GMAP}
          region={SITE_CONFIG.MAP.COUNTRY}
          libraries={GMAPS_LIBRARIES.DEFAULT}
        >
          <GoogleMap
            mapContainerStyle={{ height: "100%", width: "100%" }}
            onLoad={setMap}
            onUnmount={() => setMap(null)}
            options={{
              mapTypeId: "hybrid",
              gestureHandling: "cooperative",
              streetViewControl: false,
              maxZoom: 18
            }}
          >
            {selected && (
              <InfoWindow
                position={{ lat: selected.latitude, lng: selected.longitude }}
                onCloseClick={() => setSelected(null)}
              >
                <Box color="gray.800" fontSize="sm">
                  <Text fontWeight="bold">
                    {t("template:gbif.map_info_records", {
                      count: selected.recordCount.toLocaleString()
                    })}
                  </Text>
                  <Text>
                    {t("template:gbif.map_info_species", {
                      count: selected.speciesCount.toLocaleString()
                    })}
                  </Text>
                  <Text>{TIER_LABELS[selected.tier]}</Text>
                  <Text color="gray.500">
                    {selected.latitude}, {selected.longitude}
                  </Text>
                </Box>
              </InfoWindow>
            )}
          </GoogleMap>
        </LoadScriptNext>

        {loading && (
          <Box
            position="absolute"
            top={3}
            right={14}
            bg="white"
            borderRadius="md"
            p={2}
            boxShadow="md"
          >
            <Spinner size="sm" />
          </Box>
        )}
      </Box>

      <Stack bg="white" px={6} py={3} gap={2} borderTop="1px solid var(--chakra-colors-gray-300)">
        <HStack gap={6} wrap="wrap">
          <LegendItem
            swatch={
              hasPolygon ? (
                <Box
                  w="18px"
                  h="12px"
                  bg="rgba(255, 234, 0, 0.25)"
                  border="3px solid"
                  borderColor={COLORS.CCA_STROKE}
                  outline="1px solid black"
                  flexShrink={0}
                />
              ) : (
                <Box as="span" color="red.500" fontSize="lg" lineHeight={1}>
                  ●
                </Box>
              )
            }
            label={hasPolygon ? t("template:gbif.cca_boundary") : t("template:gbif.cca_location")}
          />
          {hasPolygon && (
            <LegendItem swatch={<Dot color={COLORS.TIER.cca} />} label={TIER_LABELS.cca} />
          )}
          <LegendItem swatch={<Dot color={COLORS.TIER.buffer} />} label={TIER_LABELS.buffer} />
          <LegendItem
            swatch={<Box w="18px" borderTop="2px dashed" borderColor="gray.500" flexShrink={0} />}
            label={t("template:gbif.buffered_area")}
          />
        </HStack>
        <Text fontSize="xs" color="gray.500">
          {t("template:gbif.map_footer")}
          {data?.truncated &&
            ` ${t("template:gbif.map_truncated", { count: locations.length.toLocaleString() })}`}
        </Text>
      </Stack>

      <Box bg="gray.50" px={6} py={3} borderTop="1px solid var(--chakra-colors-gray-300)">
        <GBIFSearchDistance
          value={buffers}
          onApply={onBuffersChange}
          hasPoint={hasPoint}
          hasShape={hasShape}
        />
      </Box>
    </Box>
  );
}
