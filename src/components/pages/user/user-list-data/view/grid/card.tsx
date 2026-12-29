import { Box, Image } from "@chakra-ui/react";
import LocalLink from "@components/@core/local-link";
import ShadowedUser from "@components/pages/common/shadowed-user";
import { getUserImage } from "@utils/media";

import { Checkbox } from "@/components/ui/checkbox";

export default function GridViewCard({
  user: { user },
  getItemProps,
  canEdit,
  displayName,
  isNameTranslating
}) {
  return (
    <Box className="hover-box fade">
      <Box w="full" position="relative" h="16rem">
        {canEdit && getItemProps && (
          <Checkbox
            position="absolute"
            bg="white"
            m={2}
            size={"lg"}
            {...getItemProps({ value: String(user?.id) })}
          />
        )}
        <LocalLink href={`/user/show/${user?.id}`} prefixGroup={true}>
          <Image
            fit="cover"
            bg="gray.100"
            width="full"
            height="full"
            src={getUserImage(user?.profilePic, user?.name, 400)}
          />
        </LocalLink>
        <ShadowedUser
          user={user}
          avatar={false}
          displayName={displayName}
          isNameTranslating={isNameTranslating}
        />
      </Box>
    </Box>
  );
}
