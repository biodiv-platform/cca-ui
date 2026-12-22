import {
  Badge,
  Box,
  Button,
  Heading,
  HStack,
  Link,
  Spinner,
  Stack,
  Table,
  Text
} from "@chakra-ui/react";
import SitePreview from "@components/@core/site-preview";
import { axGetGBIFObservations, GBIFSearchBuffers } from "@services/cca.service";
import { useEffect, useState } from "react";
import { LuExternalLink } from "react-icons/lu";

interface SpeciesAggregation {
  scientificName: string;
  count: number;
  iucnRedListCategory: string;
  speciesGroup: string;
  taxonKey: number;
  iucnLink: string;
  /** IBP species page matched to the GBIF name, null when there is none */
  speciesId: number | null;
}

interface GBIFObservationsProps {
  ccaId: number;
  /** How far around the CCA GBIF records are searched */
  buffers: GBIFSearchBuffers;
  selectedSpeciesGroup?: string | null;
  selectedIucnCategory?: string | null;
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

const IBP_SPECIES_PAGE_URL = "https://indiabiodiversity.org/species/show";
const GBIF_TAXON_URL = "https://www.gbif.org/taxon";

export default function GBIFObservations({
  ccaId,
  buffers,
  selectedSpeciesGroup,
  selectedIucnCategory
}: GBIFObservationsProps) {
  const [aggregations, setAggregations] = useState<SpeciesAggregation[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalOccurrenceRecords, setTotalOccurrenceRecords] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const limit = 20;

  const fetchObservations = async (currentOffset: number, isInitial = false) => {
    setLoading(true);
    try {
      const { success, data } = await axGetGBIFObservations(
        ccaId,
        currentOffset,
        limit,
        selectedSpeciesGroup,
        selectedIucnCategory,
        buffers
      );

      if (success && data) {
        setTotalCount(data.totalCount);
        setTotalOccurrenceRecords(data.totalOccurrenceRecords);

        if (currentOffset === 0 || isInitial) {
          // Initial load
          setAggregations(data.aggregations || []);
        } else {
          // Load more - append to existing data
          setAggregations((prev) => [...prev, ...(data.aggregations || [])]);
        }

        // Check if there are more records
        const loadedCount = currentOffset + (data.aggregations?.length || 0);
        setHasMore(loadedCount < data.totalCount);
      }
    } catch (error) {
      console.error("Error fetching GBIF observations:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setOffset(0);
    fetchObservations(0, true);
  }, [ccaId, selectedSpeciesGroup, selectedIucnCategory, buffers.pointBufferKm, buffers.bufferKm]);

  const handleLoadMore = () => {
    const newOffset = offset + limit;
    setOffset(newOffset);
    fetchObservations(newOffset);
  };

  const getIUCNColor = (category: string) => {
    return IUCN_COLORS[category] || "gray";
  };

  return (
    <Stack gap={4} minW={0}>
      {/* GBIF Observations Table */}
      <Box
        borderRadius="md"
        border="1px solid var(--chakra-colors-gray-300)"
        boxShadow="sm"
        overflow="hidden"
      >
        {/* Header Panel */}
        <Box bg="white" px={6} py={4} borderBottom="1px solid var(--chakra-colors-gray-300)">
          <Heading size="md" color="gray.800">
            GBIF Species Observations{" "}
            {totalCount > 0 &&
              `(${totalCount} species, ${totalOccurrenceRecords} occurrence records)`}
            {selectedSpeciesGroup && (
              <Badge ml={3} colorPalette="yellow">
                Species: {selectedSpeciesGroup}
              </Badge>
            )}
            {selectedIucnCategory && (
              <Badge ml={3} colorPalette="orange">
                IUCN: {selectedIucnCategory}
              </Badge>
            )}
          </Heading>
        </Box>

        {/* Content Panel */}
        <Box bg="white" p={6}>
          {loading && aggregations.length === 0 ? (
            <Box textAlign="center" py={8}>
              <Spinner size="lg" />
              <Text mt={4} color="gray.500">
                Loading species data...
              </Text>
            </Box>
          ) : (
            <>
              <Table.ScrollArea
                maxH="500px"
                borderWidth="1px"
                borderColor="gray.200"
                borderRadius="md"
              >
                <Table.Root size="sm" minW="640px" stickyHeader>
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeader
                        fontWeight="bold"
                        whiteSpace="nowrap"
                        data-sticky
                        bg="white"
                      >
                        Scientific Name
                      </Table.ColumnHeader>
                      <Table.ColumnHeader fontWeight="bold" whiteSpace="nowrap">
                        Species Group
                      </Table.ColumnHeader>
                      <Table.ColumnHeader fontWeight="bold" whiteSpace="nowrap">
                        Observations
                      </Table.ColumnHeader>
                      <Table.ColumnHeader fontWeight="bold" whiteSpace="nowrap">
                        IUCN Status
                      </Table.ColumnHeader>
                      <Table.ColumnHeader fontWeight="bold" whiteSpace="nowrap">
                        IBP Species Page
                      </Table.ColumnHeader>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {aggregations.length === 0 ? (
                      <Table.Row>
                        <Table.Cell colSpan={5} textAlign="center" py={8}>
                          <Text color="gray.500">No observations found</Text>
                        </Table.Cell>
                      </Table.Row>
                    ) : (
                      aggregations.map((agg, index) => (
                        <Table.Row key={`${agg.scientificName}-${index}`}>
                          <Table.Cell fontStyle="italic" whiteSpace="nowrap" data-sticky bg="white">
                            <SitePreview
                              url={`${GBIF_TAXON_URL}/${agg.taxonKey}`}
                              name={agg.scientificName}
                            >
                              <Link
                                href={`${GBIF_TAXON_URL}/${agg.taxonKey}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                color="teal.600"
                                _hover={{ textDecoration: "underline" }}
                              >
                                <HStack gap={1} display="inline-flex" alignItems="center">
                                  <Text as="span">{agg.scientificName}</Text>
                                  <LuExternalLink size={16} />
                                </HStack>
                              </Link>
                            </SitePreview>
                          </Table.Cell>
                          <Table.Cell whiteSpace="nowrap">
                            {agg.speciesGroup ? (
                              <Text>{agg.speciesGroup}</Text>
                            ) : (
                              <Text color="gray.400" fontSize="sm">
                                -
                              </Text>
                            )}
                          </Table.Cell>
                          <Table.Cell whiteSpace="nowrap">{agg.count.toLocaleString()}</Table.Cell>
                          <Table.Cell whiteSpace="nowrap">
                            {agg.iucnRedListCategory ? (
                              agg.iucnLink ? (
                                <SitePreview url={agg.iucnLink} name={agg.scientificName}>
                                  <Link href={agg.iucnLink} target="_blank" rel="noopener noreferrer">
                                    <HStack gap={1} display="inline-flex" alignItems="center">
                                      <Badge colorPalette={getIUCNColor(agg.iucnRedListCategory)}>
                                        {agg.iucnRedListCategory}
                                      </Badge>
                                      <LuExternalLink size={16} />
                                    </HStack>
                                  </Link>
                                </SitePreview>
                              ) : (
                                <Badge colorPalette={getIUCNColor(agg.iucnRedListCategory)}>
                                  {agg.iucnRedListCategory}
                                </Badge>
                              )
                            ) : (
                              <Text color="gray.400" fontSize="sm">
                                -
                              </Text>
                            )}
                          </Table.Cell>
                          <Table.Cell whiteSpace="nowrap">
                            {agg.speciesId ? (
                              <SitePreview
                                url={`${IBP_SPECIES_PAGE_URL}/${agg.speciesId}`}
                                name={agg.scientificName}
                              >
                                <Link
                                  href={`${IBP_SPECIES_PAGE_URL}/${agg.speciesId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <HStack gap={1} display="inline-flex" alignItems="center">
                                    <Badge colorPalette="teal">IBP</Badge>
                                    <LuExternalLink size={16} />
                                  </HStack>
                                </Link>
                              </SitePreview>
                            ) : (
                              <Text color="gray.400" fontSize="sm">
                                -
                              </Text>
                            )}
                          </Table.Cell>
                        </Table.Row>
                      ))
                    )}
                  </Table.Body>
                </Table.Root>
              </Table.ScrollArea>

              {loading && aggregations.length > 0 && (
                <Box textAlign="center" py={4}>
                  <Spinner size="md" />
                </Box>
              )}

              {hasMore && !loading && (
                <Box textAlign="center" mt={4}>
                  <Button onClick={handleLoadMore} colorPalette="blue" variant="outline" size="sm">
                    Load More
                  </Button>
                </Box>
              )}

              {!hasMore && aggregations.length > 0 && (
                <Box textAlign="center" mt={4}>
                  <Text fontSize="sm" color="gray.500">
                    All species loaded
                  </Text>
                </Box>
              )}
            </>
          )}
        </Box>
      </Box>
    </Stack>
  );
}
