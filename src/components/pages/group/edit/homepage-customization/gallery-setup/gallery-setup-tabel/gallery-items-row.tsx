import { Box, Button, Image, Link } from "@chakra-ui/react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import useGlobalState from "@hooks/use-global-state";
import { RESOURCE_SIZE } from "@static/constants";
import { getNextResourceThumbnail, RESOURCE_CTX } from "@utils/media";
import useTranslation from "next-translate/useTranslation";
import * as React from "react";
import { LuCheck, LuDelete, LuGripVertical, LuLink, LuPencil, LuX } from "react-icons/lu";

import { getInjectableHTML } from "@/utils/text";

const GalleryItemsRow = ({ id, itemDetails, onDelete, onEdit }: any) => {
  const { t } = useTranslation();
  const { title, customDescripition, moreLinks, fileName, truncated } = itemDetails;
  const { currentGroup } = useGlobalState();
  const imgUrl = getNextResourceThumbnail(
    RESOURCE_CTX.USERGROUPS,
    fileName,
    RESOURCE_SIZE.LIST_THUMBNAIL
  );

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1
  };

  return (
    <tr ref={setNodeRef} style={style}>
      <Box as="td" w="16rem">
        <Box as="span" display="inline-flex" alignItems="center" gap={2}>
          <Box
            as="span"
            display="inline-flex"
            cursor="grab"
            style={{ touchAction: "none" }}
            {...attributes}
            {...listeners}
          >
            <LuGripVertical />
          </Box>
          {title}
        </Box>
      </Box>
      <td>
        <Image src={imgUrl} alt={title || "Gallery image"} />
      </td>
      <td>
        <Box
          dangerouslySetInnerHTML={{
            __html: getInjectableHTML(customDescripition)
          }}
        ></Box>
      </td>

      {currentGroup.id ? (
        <td>
          <Link target="_blank" href={moreLinks}>
            <LuLink />
          </Link>
        </td>
      ) : (
        <td>{truncated ? <LuCheck color={"blue"} /> : <LuX color={"red"} />}</td>
      )}
      <td>
        <Button onClick={onDelete} colorPalette="red" ml={2}>
          <LuDelete />
          {t("common:delete")}
        </Button>
      </td>
      <td>
        <Button onClick={onEdit} colorPalette="blue" ml={2}>
          <LuPencil />
          {t("common:edit")}
        </Button>
      </td>
    </tr>
  );
};

export default GalleryItemsRow;
