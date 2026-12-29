import { defaultViewState } from "@biodiv-platform/naksha-commons";
import { NakshaGmapsView } from "@biodiv-platform/naksha-gmaps-view";
import { AspectRatio, Box, Heading, List, SimpleGrid, SkeletonText } from "@chakra-ui/react";
import AiGeneratedTag from "@components/@core/ai-generated-tag";
import { getMediaElementFromPath } from "@components/form/multimedia";
import SITE_CONFIG from "@configs/site-config";
import { useOnTheFlyTranslateResult } from "@hooks/use-on-the-fly-translate";
import { FORM_TYPE } from "@static/constants";
import { formatDate, formatDateRange, formatYear } from "@utils/date";
import { optionLabelShow } from "@utils/field";
import { getInjectableHTML } from "@utils/text";
import useTranslation from "next-translate/useTranslation";
import { ErrorBoundary } from "react-error-boundary";

const RenderText = ({
  value,
  isHtml = false,
  translateOnTheFly = false,
  isSsrAiTranslated = false
}) => {
  const {
    text: displayValue,
    isAiTranslated,
    isTranslating
  } = useOnTheFlyTranslateResult({
    text: typeof value === "string" ? value : "",
    enabled: translateOnTheFly,
    isHtml
  });
  const showAiTag = isAiTranslated || isSsrAiTranslated;

  if (isTranslating) {
    return <SkeletonText noOfLines={isHtml ? 2 : 1} gap="2" maxW="md" />;
  }

  return (
    <Box className="no-br-print" whiteSpace="pre-line">
      <Box
        as={isHtml ? "div" : "span"}
        css={isHtml ? { "& > p:last-child": { display: "inline" } } : undefined}
        dangerouslySetInnerHTML={{ __html: getInjectableHTML(displayValue) }}
      />
      {showAiTag && <AiGeneratedTag />}
    </Box>
  );
};

const RenderOption = ({ value, isSsrAiTranslated = false }) => (
  <div>
    {optionLabelShow(value?.label)}
    {isSsrAiTranslated && <AiGeneratedTag />}
  </div>
);

const RenderOptionMulti = ({ value, isSsrAiTranslated = false }) => (
  <List.Root pl={1}>
    {Array.isArray(value) &&
      value?.map((o, index) => <List.Item key={index}>{optionLabelShow(o?.label)}</List.Item>)}
    {isSsrAiTranslated && <AiGeneratedTag ml={0} />}
  </List.Root>
);

const RenderNumber = ({ value }) => <div>{value?.join(" - ")}</div>;

const RenderDate = ({ value }) => <div>{value ? formatDate(value) : null}</div>;

const RenderYear = ({ value }) => <div>{value ? formatYear(value) : null}</div>;

const RenderDateRange = ({ value }) => (
  <div>{value ? formatDateRange(value).join(" - ") : null}</div>
);

const RenderFile = ({ value }) => {
  const { t } = useTranslation();

  return (
    <SimpleGrid columns={{ base: 1, sm: 2, md: 3, lg: 4 }} gap={4} mt={2}>
      {value?.map((resource) => (
        <Box
          bg="white"
          border="1px solid"
          borderColor="gray.300"
          borderRadius="md"
          overflow="hidden"
          key={resource?.path}
        >
          <a href={resource?.path} target="_blank" rel="noreferrer">
            <AspectRatio ratio={1}>{getMediaElementFromPath(resource?.path)}</AspectRatio>
          </a>
          <Box fontSize="sm" fontWeight="normal" p={2}>
            {t("form:attribution")}: {resource?.attribution || "NA"}
            <br />
            {t("form:license")}: {resource?.license}
          </Box>
        </Box>
      ))}
    </SimpleGrid>
  );
};

const RenderGeometry = ({ value }) => (
  <Box pt={2} className="avoid-break">
    <ErrorBoundary fallback={<div>GeoJson Invalid/Unavailable!</div>}>
      <NakshaGmapsView
        defaultViewState={defaultViewState}
        features={value}
        gmapRegion={SITE_CONFIG.MAP.COUNTRY}
        gmapAccessToken={SITE_CONFIG.TOKENS.GMAP}
        maxZoom={14}
        mapStyle={{
          height: "30rem",
          width: "100%",
          borderRadius: ".25rem",
          overflow: "hidden"
        }}
      />
    </ErrorBoundary>
  </Box>
);

export default function FieldShow({ field, response, translateOnTheFly = false }) {
  const fieldEntry = response?.ccaFieldValues?.[field.fieldId];
  const value = fieldEntry?.value;
  const isValueAiTranslated = Boolean(fieldEntry?._aiTranslated?.value);

  switch (field.type) {
    case FORM_TYPE.HEADING:
      return (
        <Heading id={field.fieldId} css={{ scrollMarginTop: "var(--content-top)" }} size="lg">
          {field.name}
        </Heading>
      );

    case FORM_TYPE.RICHTEXT:
      return (
        <RenderText
          value={value}
          isHtml={true}
          translateOnTheFly={translateOnTheFly}
          isSsrAiTranslated={isValueAiTranslated}
        />
      );

    case FORM_TYPE.TEXT:
    case FORM_TYPE.TEXT_AREA:
      return (
        <RenderText
          value={value}
          isHtml={false}
          translateOnTheFly={translateOnTheFly}
          isSsrAiTranslated={isValueAiTranslated}
        />
      );

    case FORM_TYPE.SINGLE_SELECT_DROPDOWN:
    case FORM_TYPE.SINGLE_SELECT_RADIO:
      return <RenderOption value={value} isSsrAiTranslated={isValueAiTranslated} />;

    case FORM_TYPE.MULTI_SELECT_DROPDOWN:
    case FORM_TYPE.MULTI_SELECT_CHECKBOX:
      return <RenderOptionMulti value={value} isSsrAiTranslated={isValueAiTranslated} />;

    case FORM_TYPE.NUMBER_RANGE:
      return <RenderNumber value={value} />;

    case FORM_TYPE.DATE:
      return <RenderDate value={value} />;

    case FORM_TYPE.YEAR:
      return <RenderYear value={value} />;

    case FORM_TYPE.DATE_RANGE:
      return <RenderDateRange value={value} />;

    case FORM_TYPE.FILE:
      return <RenderFile value={value} />;

    case FORM_TYPE.GEOMETRY:
      return <RenderGeometry value={value} />;

    default:
      return <div>{JSON.stringify(value)}</div>;
  }
}
