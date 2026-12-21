import { Box, Flex, Heading, Text } from "@chakra-ui/react";
import AiGeneratedTag from "@components/@core/ai-generated-tag";

interface PageHeadingProps {
  children;
  description?;
  isDescriptionAiTranslated?: boolean;
}

export const PageHeading = ({
  children,
  description,
  isDescriptionAiTranslated = false
}: PageHeadingProps) => (
  <Box position="absolute" top={0} left={0} bottom={0} right={0}>
    <Flex className="container" boxSize="full" alignItems="center">
      <div>
        <Heading as="h1" size="4xl" mb={2} fontWeight="bolder">
          {children}
        </Heading>
        {description && (
          <Text fontSize="xl" maxLines={2} fontWeight="semibold">
            {description}
            {isDescriptionAiTranslated && <AiGeneratedTag variant="solid" />}
          </Text>
        )}
      </div>
    </Flex>
  </Box>
);
