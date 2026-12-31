import { Box, Skeleton, Text } from "@chakra-ui/react";
import BlueLink from "@components/@core/blue-link";
import LinkTag from "@components/pages/document/common/link-tag";
import { ShowActivityIbp } from "@interfaces/activity";
import useTranslation from "next-translate/useTranslation";

import ACTIVITY_TYPE from "./activity-types";
import CommentRender from "./comment-render";

interface ContentBoxProps {
  activity: ShowActivityIbp;
  translateText?: (text: string) => string;
  isTextTranslating?: (text: string) => boolean;
}

const parseActivityJson = (raw?: string): Record<string, any> => {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
};

export const getActivityPlainTexts = (activity: ShowActivityIbp): (string | undefined)[] => {
  const at = activity?.activityIbp?.activityType;
  const desc = activity?.activityIbp?.activityDescription;

  switch (at) {
    case ACTIVITY_TYPE.POSTED_RESOURCE:
    case ACTIVITY_TYPE.REMOVED_RESOURCE: {
      const parsed = parseActivityJson(desc);
      return [
        typeof parsed?.userGroupName === "string" ? parsed.userGroupName : undefined,
        typeof parsed?.featured === "string" ? parsed.featured : undefined
      ];
    }
    case ACTIVITY_TYPE.ADDED_A_COMMENT:
    case ACTIVITY_TYPE.PERMISSION_ADDED:
    case ACTIVITY_TYPE.PERMISSION_REMOVED:
    case ACTIVITY_TYPE.FOLLOWER_ADDED:
    case ACTIVITY_TYPE.FOLLOWER_REMOVED:
    case ACTIVITY_TYPE.FLAGGED:
    case ACTIVITY_TYPE.FLAG_REMOVED:
      return [];
    case ACTIVITY_TYPE.DOCUMENT_TAG_UPDATED:
      return (desc || "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);
    default:
      return [desc];
  }
};

const ContentBox = ({
  activity,
  translateText = (text) => text,
  isTextTranslating = () => false
}: ContentBoxProps) => {
  const { t } = useTranslation();
  const at = activity.activityIbp?.activityType;

  const renderPlain = (raw?: string, width = "32") => {
    if (!raw) return raw;
    if (isTextTranslating(raw)) {
      return <Skeleton h="4" w={width} display="inline-block" borderRadius="sm" />;
    }
    return translateText(raw);
  };

  switch (at) {
    case ACTIVITY_TYPE.POSTED_RESOURCE:
    case ACTIVITY_TYPE.REMOVED_RESOURCE: {
      const ad1 = parseActivityJson(activity.activityIbp?.activityDescription);
      const groupName = typeof ad1?.userGroupName === "string" ? ad1.userGroupName : "";
      const featuredText = typeof ad1?.featured === "string" ? ad1.featured : ad1?.featured;
      return (
        <Box>
          <BlueLink href={ad1?.webAddress}>{renderPlain(groupName, "28")}</BlueLink>
          {at !== ACTIVITY_TYPE.UNFEATURED && featuredText && (
            <Text as="p">
              {typeof featuredText === "string" ? renderPlain(featuredText, "40") : featuredText}
            </Text>
          )}
        </Box>
      );
    }
    case ACTIVITY_TYPE.ADDED_A_COMMENT:
      return <CommentRender html={activity?.commentsIbp?.body} />;
    case ACTIVITY_TYPE.PERMISSION_ADDED:
    case ACTIVITY_TYPE.PERMISSION_REMOVED:
    case ACTIVITY_TYPE.FOLLOWER_ADDED:
    case ACTIVITY_TYPE.FOLLOWER_REMOVED:
      return <CommentRender html={activity?.activityIbp?.activityDescription} />;

    case ACTIVITY_TYPE.DOCUMENT_TAG_UPDATED: {
      const tags = (activity.activityIbp?.activityDescription || "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);
      return (
        <Box mt={2}>
          {tags.map((tag) =>
            isTextTranslating(tag) ? (
              <Skeleton
                key={tag}
                h="5"
                w="16"
                display="inline-block"
                mr={2}
                mb={1}
                borderRadius="sm"
              />
            ) : (
              <LinkTag key={tag} label={translateText(tag)} href={"/data/list"} />
            )
          )}
        </Box>
      );
    }

    case ACTIVITY_TYPE.FLAGGED:
    case ACTIVITY_TYPE.FLAG_REMOVED: {
      const desc = activity?.activityIbp?.activityDescription || ":";
      const [flagType, flagInfo]: any = desc.split(/:(.+)/);
      const prefix = `${t(`common:actions.flag.flags.${flagType.toLowerCase()}`)}:`;
      return <CommentRender prefix={prefix} html={flagInfo?.trim() || ""} />;
    }

    default:
      return (
        <Box>
          <Box whiteSpace="pre-line">
            {renderPlain(activity?.activityIbp?.activityDescription, "48")}
          </Box>
        </Box>
      );
  }
};

export default ContentBox;
