import { Flex } from "@chakra-ui/react";
import useTranslation from "next-translate/useTranslation";

import Cards from "../cards";
import CardHeader from "../cards/header";
import Filters from "../filters";
import { FiltersHeader } from "../filters/header";
import Map from "../map";
import { CollapsablePane, NonCollapsablePane } from "./panes";

export default function ResponseListContainer() {
  const { t } = useTranslation();

  return (
    <Flex
      width="full"
      height="calc(100vh - var(--heading-height))"
      direction={{ base: "column", md: "row" }}
    >
      <CollapsablePane
        top="4.4rem"
        header={<FiltersHeader />}
        title={t("template:filters")}
        iconType="filters"
        mobileTop="6.4rem"
      >
        <Filters />
      </CollapsablePane>
      <CollapsablePane
        top="7.5rem"
        header={<CardHeader />}
        title={t("common:list.title")}
        iconType="list"
        mobileTop="13.4rem"
      >
        <Cards />
      </CollapsablePane>
      <NonCollapsablePane>
        <Map />
      </NonCollapsablePane>
    </Flex>
  );
}
