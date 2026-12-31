import { Badge, Box, Button, Heading, HStack, Spinner, Table, Text } from "@chakra-ui/react";
import { axGetIUCNAggregation, GBIFSearchBuffers } from "@services/cca.service";
import useTranslation from "next-translate/useTranslation";
import { useEffect, useState } from "react";
import { IoInformationCircleOutline } from "react-icons/io5";

import { Tooltip } from "@/components/ui/tooltip";

interface IUCNAggregation {
  iucnRedListCategory: string;
  totalCount: number;
  uniqueSpeciesCount: number;
}

interface IUCNAggregationProps {
  ccaId: number;
  /** How far around the CCA GBIF records are searched */
  buffers: GBIFSearchBuffers;
  onSelectIucnCategory: (category: string | null) => void;
  selectedIucnCategory: string | null;
}

const IUCN_COLORS = {
  CR: "red", // Critically Endangered
  EN: "orange", // Endangered
  VU: "yellow", // Vulnerable
  NT: "blue", // Near Threatened
  LC: "green", // Least Concern
  DD: "gray", // Data Deficient
  NE: "gray" // Not Evaluated
};

export default function IUCNAggregation({
  ccaId,
  buffers,
  onSelectIucnCategory,
  selectedIucnCategory
}: IUCNAggregationProps) {
  const { t } = useTranslation();
  const [aggregations, setAggregations] = useState<IUCNAggregation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAggregations = async () => {
      setLoading(true);
      try {
        const { success, data } = await axGetIUCNAggregation(ccaId, buffers);
        if (success && data) {
          setAggregations(data.aggregations || []);
        }
      } catch (error) {
        console.error("Error fetching IUCN aggregations:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchAggregations();
  }, [ccaId, buffers.pointBufferKm, buffers.bufferKm]);

  const getIUCNColor = (category: string) => {
    return IUCN_COLORS[category] || "gray";
  };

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
            {t("template:gbif.iucn_title")}
          </Heading>
          <Tooltip content={t("template:gbif.iucn_tooltip")}>
            <Box color="white" cursor="help" display="flex" alignItems="center">
              <IoInformationCircleOutline size={20} />
            </Box>
          </Tooltip>
        </HStack>
        {selectedIucnCategory && (
          <Button
            size="xs"
            colorPalette="white"
            variant="outline"
            onClick={() => onSelectIucnCategory(null)}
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
              {t("template:gbif.loading_iucn")}
            </Text>
          </Box>
        ) : (
          <Box overflowX="auto">
            <Table.Root size="sm">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader fontWeight="bold">
                    {t("template:gbif.iucn_status")}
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
                    key={`${agg.iucnRedListCategory}-${index}`}
                    onClick={() => onSelectIucnCategory(agg.iucnRedListCategory)}
                    cursor="pointer"
                    bg={selectedIucnCategory === agg.iucnRedListCategory ? "teal.50" : undefined}
                    _hover={{
                      bg: selectedIucnCategory === agg.iucnRedListCategory ? "teal.100" : "gray.50"
                    }}
                  >
                    <Table.Cell>
                      <Badge
                        colorPalette={getIUCNColor(agg.iucnRedListCategory)}
                        fontWeight={
                          selectedIucnCategory === agg.iucnRedListCategory ? "bold" : "normal"
                        }
                      >
                        {agg.iucnRedListCategory}
                      </Badge>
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
