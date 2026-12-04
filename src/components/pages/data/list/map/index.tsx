import { Box, Flex, Text } from "@chakra-ui/react";
import { axGetDataSummaryById } from "@services/cca.service";
import { mapStyles } from "@static/constants";
import { getMapDataProps } from "@utils/location";
import dynamic from "next/dynamic";
import React, { useCallback, useEffect, useRef, useState } from "react";

import useResponseList from "../use-response-list";

const CLUSTER_LAYER_ID = "clusters";
const CLUSTER_COUNT_LAYER_ID = "cluster-count";
const UNCLUSTERED_POINT_LAYER_ID = "unclustered-point";

const ClusterMapView = dynamic(
  () =>
    import("react-map-gl/maplibre").then((mod) => {
      const { Layer, Map: MapLibreMap, NavigationControl, Popup, Source } = mod;

      return function ClusterMapInner({
        geoJSON,
        defaultViewState,
        fetchMarkerInfo
      }: {
        geoJSON: any;
        defaultViewState: any;
        fetchMarkerInfo: (id: any) => Promise<any>;
      }) {
        const mapRef = useRef<any>(null);
        const [hoveredMarker, setHoveredMarker] = useState<{
          lngLat: [number, number];
          id: any;
        } | null>(null);
        const [markerCache, setMarkerCache] = useState<Record<string, any>>({});

        const handleClick = useCallback(
          async (event: any) => {
            const feature = event.features?.[0];
            if (!feature) return;

            if (feature.layer.id === CLUSTER_LAYER_ID) {
              const clusterId = feature.properties.cluster_id;
              const source = mapRef.current?.getSource("points");
              if (source?.getClusterExpansionZoom) {
                try {
                  const zoom = await source.getClusterExpansionZoom(clusterId);
                  mapRef.current?.easeTo({
                    center: feature.geometry.coordinates,
                    zoom,
                    duration: 500
                  });
                } catch (e) {
                  console.error(e);
                }
              }
            } else if (feature.layer.id === UNCLUSTERED_POINT_LAYER_ID) {
              const id = feature.properties.id;
              setHoveredMarker({
                lngLat: feature.geometry.coordinates,
                id
              });
              if (!markerCache[id]) {
                try {
                  const data = await fetchMarkerInfo(id);
                  setMarkerCache((prev) => ({ ...prev, [id]: data }));
                } catch (e) {
                  console.error("Error fetching marker details:", e);
                }
              }
            }
          },
          [fetchMarkerInfo, markerCache]
        );

        const handleMouseMove = useCallback(
          async (event: any) => {
            const canvas = mapRef.current?.getCanvas?.();
            const feature = event.features?.[0];

            if (!feature) {
              if (canvas) canvas.style.cursor = "default";
              setHoveredMarker(null);
              return;
            }

            if (canvas) canvas.style.cursor = "pointer";

            if (feature.layer.id === UNCLUSTERED_POINT_LAYER_ID) {
              const id = feature.properties.id;
              setHoveredMarker({
                lngLat: feature.geometry.coordinates,
                id
              });
              if (!markerCache[id]) {
                try {
                  const data = await fetchMarkerInfo(id);
                  setMarkerCache((prev) => ({ ...prev, [id]: data }));
                } catch (e) {
                  console.error("Error fetching marker details:", e);
                }
              }
            }
          },
          [fetchMarkerInfo, markerCache]
        );

        const hoveredData = hoveredMarker ? markerCache[hoveredMarker.id] : null;
        const popupTitle = hoveredData?.titlesValues?.[0]?.value || "Details";

        return (
          <MapLibreMap
            ref={mapRef}
            id="cca-data-map"
            workerUrl="/maplibre-gl-worker.mjs"
            initialViewState={defaultViewState}
            minZoom={3}
            style={{ width: "100%", height: "100%" }}
            mapStyle={mapStyles[0].style}
            interactiveLayerIds={[CLUSTER_LAYER_ID, UNCLUSTERED_POINT_LAYER_ID]}
            onClick={handleClick}
            onMouseMove={handleMouseMove}
          >
            <NavigationControl position="bottom-right" showZoom showCompass />

            <Source
              id="points"
              type="geojson"
              data={geoJSON}
              cluster={true}
              clusterMaxZoom={14}
              clusterRadius={50}
            >
              <Layer
                id={CLUSTER_LAYER_ID}
                type="circle"
                filter={["has", "point_count"]}
                paint={{
                  "circle-color": [
                    "step",
                    ["get", "point_count"],
                    "#008cff",
                    50,
                    "#ffbf00",
                    100,
                    "#ff0000"
                  ],
                  "circle-radius": ["step", ["get", "point_count"], 20, 100, 30, 750, 40]
                }}
              />
              <Layer
                id={CLUSTER_COUNT_LAYER_ID}
                type="symbol"
                filter={["has", "point_count"]}
                layout={{
                  "text-field": "{point_count_abbreviated}",
                  "text-size": 12
                }}
              />
              <Layer
                id={UNCLUSTERED_POINT_LAYER_ID}
                type="circle"
                filter={["!", ["has", "point_count"]]}
                paint={{
                  "circle-color": "#e53e3e",
                  "circle-radius": 7,
                  "circle-stroke-width": 2,
                  "circle-stroke-color": "#ffffff"
                }}
              />
            </Source>

            {hoveredMarker && hoveredData && (
              <Popup
                longitude={hoveredMarker.lngLat[0]}
                latitude={hoveredMarker.lngLat[1]}
                closeButton={false}
                offset={12}
              >
                <Box bg="white" p={1} maxW="260px">
                  <Text fontSize="sm" fontWeight="bold" mb={1}>
                    {popupTitle}
                  </Text>
                  <Flex direction="column" gap={0.5}>
                    {hoveredData.values?.map((item: any, idx: number) => (
                      <Flex key={idx} fontSize="xs" truncate>
                        <Text as="span" fontWeight="bold" mr={1}>
                          {item.name}:
                        </Text>
                        <Text as="span" truncate>
                          {Array.isArray(item.value)
                            ? item.value.map((v: any) => v.label).join(", ")
                            : item.value}
                        </Text>
                      </Flex>
                    ))}
                  </Flex>
                </Box>
              </Popup>
            )}
          </MapLibreMap>
        );
      };
    }),
  {
    ssr: false,
    loading: () => <p>Loading...</p>
  }
);

export default function Map() {
  const { map } = useResponseList();
  const [mapData, setMapData] = useState([]);

  useEffect(() => {
    if (map.length > 0) {
      setMapData(map);
    }
  }, [map]);

  async function fetchMarkerInfo(markerId) {
    const res = await axGetDataSummaryById(markerId);
    return res.data;
  }

  const { bounds, zoom, geoJSON } = getMapDataProps(mapData);

  const defaultViewState = {
    longitude: (bounds[0][0] + bounds[1][0]) / 2,
    latitude: (bounds[0][1] + bounds[1][1]) / 2,
    zoom,
    bearing: 0,
    pitch: 0
  };

  return (
    <Box boxSize="full" width="full" height="calc(100vh - var(--heading-height))">
      {mapData.length > 0 ? (
        <ClusterMapView
          geoJSON={geoJSON}
          defaultViewState={defaultViewState}
          fetchMarkerInfo={fetchMarkerInfo}
        />
      ) : (
        <p>No data available</p>
      )}
    </Box>
  );
}
