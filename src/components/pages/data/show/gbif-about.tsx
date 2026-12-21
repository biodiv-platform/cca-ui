import { Box, Link, Text } from "@chakra-ui/react";
import useTranslation from "next-translate/useTranslation";

import {
  AccordionItem,
  AccordionItemContent,
  AccordionItemTrigger,
  AccordionRoot
} from "@/components/ui/accordion";

/** Where the GBIF data comes from and how occurrences are matched to the CCA */
export default function GBIFAbout() {
  const { t } = useTranslation();

  return (
    <AccordionRoot collapsible defaultValue={["info"]}>
      <AccordionItem
        bg="white"
        borderRadius="md"
        border="1px solid var(--chakra-colors-gray-300)"
        boxShadow="sm"
        value="info"
      >
        <h3>
          <AccordionItemTrigger
            px={4}
            py={3}
            _hover={{ bg: "gray.100" }}
            _expanded={{ bg: "gray.100" }}
          >
            <Box flex="1" textAlign="left">
              {t("template:gbif.about_title")}
            </Box>
          </AccordionItemTrigger>
        </h3>
        <AccordionItemContent bg="white" p={4}>
          <Text>
            {t("template:gbif.about_p1_before_link")}{" "}
            <Link
              href="https://doi.org/10.15468/dl.48c69g"
              target="_blank"
              rel="noopener noreferrer"
              color="blue.600"
              textDecoration="underline"
            >
              {t("template:gbif.about_download_link")}
            </Link>
            {t("template:gbif.about_p1_after_link")}
          </Text>
          <Text mt={3}>{t("template:gbif.about_p2")}</Text>
        </AccordionItemContent>
      </AccordionItem>
    </AccordionRoot>
  );
}
