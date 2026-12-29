import { SimpleGrid, Skeleton, SkeletonText, Stack } from "@chakra-ui/react";
import BlueLink from "@components/@core/blue-link";
import ExternalBlueLinkList from "@components/@core/blue-link/external-list";
import useGlobalState from "@hooks/use-global-state";
import { useBatchOnTheFlyTranslate } from "@hooks/use-on-the-fly-translate";
import { timeAgoUTC } from "@utils/date";

import { UserProfileProps } from "../../";
import { ResponsiveInfo } from "./responsive-info";

export default function UserAbout({ user }: UserProfileProps) {
  const { isLoggedIn } = useGlobalState();
  const { translateText, isTextTranslating } = useBatchOnTheFlyTranslate([
    user.aboutMe,
    user.location,
    user.occupation,
    user.institution
  ]);

  const renderTranslated = (raw?: string, multiline = false) => {
    if (!raw) return raw;
    if (isTextTranslating(raw)) {
      return multiline ? (
        <SkeletonText noOfLines={2} gap="2" maxW="md" />
      ) : (
        <Skeleton h="4" w="32" borderRadius="sm" />
      );
    }
    return translateText(raw);
  };

  const aboutLinks = [
    {
      title: "user:about",
      value: user.aboutMe,
      cell: renderTranslated(user.aboutMe, true)
    },
    {
      title: "user:location",
      value: user.location,
      cell: renderTranslated(user.location)
    },
    {
      title: "user:website",
      value: user.website,
      cell: (
        <Stack direction={"row"}>
          <ExternalBlueLinkList hrefs={user?.website?.split(",")} />
        </Stack>
      )
    },
    {
      title: "user:email",
      value: isLoggedIn,
      cell: <BlueLink href={`mailto:${user.email}`}>{user.email}</BlueLink>
    },
    {
      title: "user:occupation",
      value: user.occupation,
      cell: renderTranslated(user.occupation)
    },
    {
      title: "user:institution",
      value: user.institution,
      cell: renderTranslated(user.institution)
    },

    {
      title: "user:joined",
      value: timeAgoUTC(user.dateCreated)
    },
    {
      title: "user:last_active",
      value: timeAgoUTC(user.lastLoginDate)
    }
  ];

  return (
    <SimpleGrid className="white-box" columns={[1, 1, 5, 5]} gap={2} p={4}>
      {aboutLinks.map(({ title, value, cell }) =>
        value ? (
          <ResponsiveInfo key={title} title={title}>
            {cell || value}
          </ResponsiveInfo>
        ) : null
      )}
    </SimpleGrid>
  );
}
