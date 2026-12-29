import { Box, SkeletonText } from "@chakra-ui/react";
import AiGeneratedTag from "@components/@core/ai-generated-tag";
import HTMLContainer from "@components/@core/html-container";
import { useOnTheFlyTranslateResult } from "@hooks/use-on-the-fly-translate";
import { getInjectableHTML } from "@utils/text";
import { useMemo } from "react";

const USER_MENTION_RE = /@\[([^\]]+?)\]\((\d+)\)/g;

const CommentRender = ({ html, prefix }: { html?: string; prefix?: string }) => {
  // Convert @[Name](id) mentions to <a> tags before translation so BeautifulSoup preserves links.
  const processedHtml = useMemo(() => {
    if (typeof html !== "string" || !html) return "";
    return html.replace(
      USER_MENTION_RE,
      (_, name, id) => `<a class="mention-link" href="/user/show/${id}">${name}</a>`
    );
  }, [html]);

  const {
    text: translatedHtml,
    isAiTranslated,
    isTranslating
  } = useOnTheFlyTranslateResult({
    text: processedHtml,
    enabled: Boolean(processedHtml),
    isHtml: true
  });

  if (isTranslating) {
    return (
      <Box>
        {prefix && (
          <Box as="span" mr={1}>
            {prefix}
          </Box>
        )}
        <SkeletonText noOfLines={1} maxW="sm" />
      </Box>
    );
  }

  return (
    <Box>
      {prefix && (
        <Box as="span" mr={1}>
          {prefix}
        </Box>
      )}
      <HTMLContainer
        as="span"
        dangerouslySetInnerHTML={{
          __html: getInjectableHTML(translatedHtml)
        }}
      />
      {isAiTranslated && <AiGeneratedTag />}
    </Box>
  );
};

export default CommentRender;
