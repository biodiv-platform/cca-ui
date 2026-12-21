import { Box, Button, Center, Heading, Text } from "@chakra-ui/react";
import BlurBox from "@components/@core/blur-box";
import { RESOURCE_SIZE } from "@static/constants";
import { getNextResourceThumbnail, RESOURCE_CTX } from "@utils/media";
import useTranslation from "next-translate/useTranslation";
import { useMemo } from "react";
import { LuMoveRight } from "react-icons/lu";

import AiGeneratedTag from "@/components/@core/ai-generated-tag";
import NoSSR from "@/components/@core/no-ssr";
import { preProcessContent } from "@/utils/pages.util";

const ReadMore = ({ resource, readMoreButtonText, readMoreUIType }) => {
  const isButtonWithArrow = readMoreUIType?.toLowerCase() === "button_with_arrow";
  return (
    <Box>
      {resource.moreLinks && isButtonWithArrow ? (
        <Button colorPalette="blue" variant="solid" size="lg" fontSize="xl" asChild>
          <a href={resource.moreLinks}>
            {readMoreButtonText} <LuMoveRight />
          </a>
        </Button>
      ) : (
        <Button colorPalette="blue" variant="solid" size="lg" fontSize="xl" asChild>
          <a href={resource.moreLinks}>{readMoreButtonText}</a>
        </Button>
      )}
    </Box>
  );
};

export default function Sidebar({ resource }) {
  const { t } = useTranslation();

  const readMoreButtonText =
    resource?.readMoreText == null ? t("common:read_more") : resource.readMoreText;

  const readMoreUIType = resource.readMoreUIType;

  const bgThumb = useMemo(() => {
    const resourceType = RESOURCE_CTX.USERGROUPS;
    return getNextResourceThumbnail(resourceType, resource?.fileName, RESOURCE_SIZE.THUMBNAIL);
  }, [resource?.fileName]);

  const bg = resource.gallerySidebar === "translucent" ? bgThumb : "";

  return (
    <BlurBox bg={bg} fallbackColor="var(--chakra-colors-gray-800)">
      <Center h="full" p={{ base: 6, lg: 8 }}>
        <div>
          <Heading
            as="h1"
            fontWeight={500}
            mb={2}
            fontSize={{ base: "1.2rem", lg: "2.2rem" }}
            lineHeight="1.3em"
          >
            {resource.title}
          </Heading>
          <NoSSR>
            <Box fontSize={{ md: "sm", lg: "lg" }} mb={4} maxH="14rem" overflow="auto">
              <Text
                as="span"
                css={{ "& > p:last-child": { display: "inline" } }}
                dangerouslySetInnerHTML={{ __html: preProcessContent(resource.customDescripition) }}
              />
              {resource?._aiTranslated?.customDescripition && <AiGeneratedTag variant="solid" />}
            </Box>
          </NoSSR>
          {readMoreUIType != "none" && (
            <ReadMore
              resource={resource}
              readMoreButtonText={readMoreButtonText}
              readMoreUIType={readMoreUIType}
            />
          )}
        </div>
      </Center>
    </BlurBox>
  );
}
