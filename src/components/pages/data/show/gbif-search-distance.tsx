import { Box, Button, HStack, Stack, Text } from "@chakra-ui/react";
import { GBIFSearchBuffers } from "@services/cca.service";
import useTranslation from "next-translate/useTranslation";
import { useEffect, useState } from "react";
import { IoInformationCircleOutline } from "react-icons/io5";

import { NumberInputField, NumberInputRoot } from "@/components/ui/number-input";
import { Tooltip } from "@/components/ui/tooltip";

export const DEFAULT_GBIF_SEARCH_BUFFERS: GBIFSearchBuffers = { pointBufferKm: 10, bufferKm: 1 };

/** Largest distance externalOccurrences accepts (gbif_max_buffer_km) */
const MAX_BUFFER_KM = 100;

interface GBIFSearchDistanceProps {
  value: GBIFSearchBuffers;
  onApply: (value: GBIFSearchBuffers) => void;
  hasPoint: boolean;
  hasShape: boolean;
}

const isValid = (km: string) => km.trim() !== "" && Number(km) >= 0 && Number(km) <= MAX_BUFFER_KM;

const DistanceInput = ({ label, value, onChange, unitLabel }) => (
  <HStack gap={2}>
    <Text fontSize="sm" color="gray.600" whiteSpace="nowrap">
      {label}
    </Text>
    <NumberInputRoot
      value={value}
      onValueChange={(e) => onChange(e.value)}
      min={0}
      max={MAX_BUFFER_KM}
      step={1}
      size="xs"
      w="5rem"
      bg="white"
      invalid={!isValid(value)}
    >
      <NumberInputField aria-label={`${label} (${unitLabel})`} />
    </NumberInputRoot>
    <Text fontSize="sm" color="gray.600">
      {unitLabel}
    </Text>
  </HStack>
);

/**
 * Lets the user choose how far around the CCA GBIF records are searched. Edits are
 * kept as a draft and only applied (refreshing the biodiversity panels) on Apply.
 */
export default function GBIFSearchDistance({
  value,
  onApply,
  hasPoint,
  hasShape
}: GBIFSearchDistanceProps) {
  const { t } = useTranslation();
  const [pointKm, setPointKm] = useState(String(value.pointBufferKm));
  const [shapeKm, setShapeKm] = useState(String(value.bufferKm));

  // Keep the draft in step when the applied value changes (e.g. on reset)
  useEffect(() => {
    setPointKm(String(value.pointBufferKm));
    setShapeKm(String(value.bufferKm));
  }, [value.pointBufferKm, value.bufferKm]);

  if (!hasPoint && !hasShape) {
    return null;
  }

  const valid = (!hasPoint || isValid(pointKm)) && (!hasShape || isValid(shapeKm));
  const draft: GBIFSearchBuffers = {
    pointBufferKm: hasPoint && isValid(pointKm) ? Number(pointKm) : value.pointBufferKm,
    bufferKm: hasShape && isValid(shapeKm) ? Number(shapeKm) : value.bufferKm
  };
  const changed = draft.pointBufferKm !== value.pointBufferKm || draft.bufferKm !== value.bufferKm;
  const isDefault =
    value.pointBufferKm === DEFAULT_GBIF_SEARCH_BUFFERS.pointBufferKm &&
    value.bufferKm === DEFAULT_GBIF_SEARCH_BUFFERS.bufferKm;

  return (
    <Stack gap={1}>
      <HStack gap={{ base: 3, md: 5 }} wrap="wrap" rowGap={2}>
        <HStack gap={1}>
          <Text fontSize="sm" fontWeight="semibold" color="gray.700">
            {t("template:gbif.buffered_distance")}
          </Text>
          <Tooltip content={t("template:gbif.buffered_distance_tooltip")}>
            <Box color="gray.500" cursor="help" display="flex" alignItems="center">
              <IoInformationCircleOutline size={16} />
            </Box>
          </Tooltip>
        </HStack>
        {hasShape && (
          <DistanceInput
            label={
              hasPoint ? t("template:gbif.around_boundary") : t("template:gbif.around_cca")
            }
            value={shapeKm}
            onChange={setShapeKm}
            unitLabel={t("template:gbif.km")}
          />
        )}
        {hasPoint && (
          <DistanceInput
            label={
              hasShape
                ? t("template:gbif.around_point")
                : t("template:gbif.around_cca_location")
            }
            value={pointKm}
            onChange={setPointKm}
            unitLabel={t("template:gbif.km")}
          />
        )}
        <HStack gap={1} ml={{ md: "auto" }}>
          <Button
            size="xs"
            colorPalette="teal"
            disabled={!valid || !changed}
            onClick={() => onApply(draft)}
          >
            {t("template:gbif.apply")}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            colorPalette="gray"
            disabled={isDefault && !changed}
            onClick={() => {
              setPointKm(String(DEFAULT_GBIF_SEARCH_BUFFERS.pointBufferKm));
              setShapeKm(String(DEFAULT_GBIF_SEARCH_BUFFERS.bufferKm));
              onApply(DEFAULT_GBIF_SEARCH_BUFFERS);
            }}
          >
            {t("template:gbif.reset")}
          </Button>
        </HStack>
      </HStack>
      {!valid && (
        <Text fontSize="xs" color="red.600">
          {t("template:gbif.distance_error", { max: MAX_BUFFER_KM })}
        </Text>
      )}
    </Stack>
  );
}
