import { Box, Button, Heading, HStack, Skeleton, Spinner, Table, Text } from "@chakra-ui/react";
import { useBatchOnTheFlyTranslate } from "@hooks/use-on-the-fly-translate";
import { axGetSpeciesGroupAggregation, GBIFSearchBuffers } from "@services/cca.service";
import useTranslation from "next-translate/useTranslation";
import { useEffect, useState } from "react";
import { IoInformationCircleOutline } from "react-icons/io5";

import { Tooltip } from "@/components/ui/tooltip";

interface SpeciesGroupAggregation {
  speciesGroup: string;
  totalCount: number;
  uniqueSpeciesCount: number;
}

interface SpeciesGroupAggregationProps {
  ccaId: number;
  /** How far around the CCA GBIF records are searched */
  buffers: GBIFSearchBuffers;
  onSelectSpeciesGroup: (speciesGroup: string | null) => void;
  selectedSpeciesGroup: string | null;
}

export default function SpeciesGroupAggregation({
  ccaId,
  buffers,
  onSelectSpeciesGroup,
  selectedSpeciesGroup
}: SpeciesGroupAggregationProps) {
  const { t } = useTranslation();
  const [aggregations, setAggregations] = useState<SpeciesGroupAggregation[]>([]);
  const [loading, setLoading] = useState(true);
  const { translateText, isTextTranslating } = useBatchOnTheFlyTranslate(
    aggregations.map((agg) => agg.speciesGroup)
  );

  useEffect(() => {
    const fetchAggregations = async () => {
      setLoading(true);
      try {
        const { success, data } = await axGetSpeciesGroupAggregation(ccaId, buffers);
        if (success && data) {
          setAggregations(data.aggregations || []);
        }
      } catch (error) {
        console.error("Error fetching species group aggregations:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchAggregations();
  }, [ccaId, buffers.pointBufferKm, buffers.bufferKm]);

  // Don't show anything if there are no aggregations and we're done loading
  if (aggregations.length === 0 && !loading) {
    return null;
  }

  return (
    <Box borderRadius="md" boxShadow="md" overflow="hidden">
      {/* Header Panel */}
      <Box
        bg="teal.500"
        px={6}
        py={4}
        display="flex"
        justifyContent="space-between"
        alignItems="center"
      >
        <HStack gap={2}>
          <Heading size="md" color="white">
            {t("template:gbif.species_groups_title")}
          </Heading>
          <Tooltip content={t("template:gbif.species_groups_tooltip")}>
            <Box color="white" cursor="help" display="flex" alignItems="center">
              <IoInformationCircleOutline size={20} />
            </Box>
          </Tooltip>
        </HStack>
        {selectedSpeciesGroup && (
          <Button
            size="xs"
            colorPalette="white"
            variant="outline"
            onClick={() => onSelectSpeciesGroup(null)}
          >
            {t("template:gbif.clear_filter")}
          </Button>
        )}
      </Box>

      {/* Content Panel */}
      <Box bg="white" p={6}>
        {loading ? (
          <Box textAlign="center" py={8}>
            <Spinner size="lg" />
            <Text mt={4} color="gray.500">
              {t("template:gbif.loading_species_groups")}
            </Text>
          </Box>
        ) : (
          <Box overflowX="auto">
            <Table.Root size="sm">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader fontWeight="bold">
                    {t("template:gbif.species_group")}
                  </Table.ColumnHeader>
                  <Table.ColumnHeader fontWeight="bold">
                    {t("template:gbif.total_observations")}
                  </Table.ColumnHeader>
                  <Table.ColumnHeader fontWeight="bold">
                    {t("template:gbif.unique_species")}
                  </Table.ColumnHeader>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {aggregations.map((agg, index) => (
                  <Table.Row
                    key={`${agg.speciesGroup}-${index}`}
                    onClick={() => onSelectSpeciesGroup(agg.speciesGroup)}
                    cursor="pointer"
                    bg={selectedSpeciesGroup === agg.speciesGroup ? "teal.50" : undefined}
                    _hover={{
                      bg: selectedSpeciesGroup === agg.speciesGroup ? "teal.100" : "gray.50"
                    }}
                  >
                    <Table.Cell
                      fontWeight={selectedSpeciesGroup === agg.speciesGroup ? "bold" : "normal"}
                    >
                      {isTextTranslating(agg.speciesGroup) ? (
                        <Skeleton h="4" w="20" borderRadius="sm" />
                      ) : (
                        translateText(agg.speciesGroup)
                      )}
                    </Table.Cell>
                    <Table.Cell>{agg.totalCount.toLocaleString()}</Table.Cell>
                    <Table.Cell>{agg.uniqueSpeciesCount.toLocaleString()}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Root>
          </Box>
        )}
      </Box>
    </Box>
  );
}
