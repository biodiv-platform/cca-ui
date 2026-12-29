import { Skeleton } from "@chakra-ui/react";
import { ResponsiveContainer } from "@components/@core/basic-table";
import BlueLink from "@components/@core/blue-link";
import LocalLink from "@components/@core/local-link";
import { useBatchOnTheFlyTranslate } from "@hooks/use-on-the-fly-translate";
import { axGetUserParticipations } from "@services/cca.service";
import { timeAgoUTC } from "@utils/date";
import { findTitleFromHeader } from "@utils/field";
import useTranslation from "next-translate/useTranslation";
import { useEffect, useState } from "react";
import DataTable from "react-data-table-component";
import { LuMoveRight } from "react-icons/lu";

export default function UserParticipations({ user }) {
  const { t } = useTranslation();
  const [particiapations, setParticipations] = useState<any[]>([]);
  const { translateText, isTextTranslating } = useBatchOnTheFlyTranslate(
    particiapations.flatMap((row) => [findTitleFromHeader(row), row.shortName])
  );

  useEffect(() => {
    axGetUserParticipations({ userId: user.id }).then(
      ({ success, data }) => success && setParticipations(data.reverse())
    );
  }, [user.id]);

  const userParticipationColumns = [
    {
      name: t("user:name"),
      selector: (row) => findTitleFromHeader(row),
      cell: (row) => {
        const title = findTitleFromHeader(row);
        if (!title) return null;
        return isTextTranslating(title) ? (
          <Skeleton h="4" w="36" borderRadius="sm" />
        ) : (
          translateText(title)
        );
      }
    },
    {
      name: t("user:template"),
      selector: (row) => row.shortName,
      cell: (row) => {
        if (!row.shortName) return null;
        return isTextTranslating(row.shortName) ? (
          <Skeleton h="4" w="24" borderRadius="sm" />
        ) : (
          translateText(row.shortName)
        );
      }
    },
    {
      name: t("form:created_on"),
      selector: (row) => timeAgoUTC(row.createdOn)
    },
    {
      name: t("form:updated_on"),
      selector: (row) => timeAgoUTC(row.updatedOn)
    },
    {
      name: t("common:actions.title"),
      selector: (row) => row.id,
      cell: ({ id }) => (
        <LocalLink href={`/data/show/${id}`} prefixGroup={true}>
          <BlueLink>
            {t("user:view")} <LuMoveRight />
          </BlueLink>
        </LocalLink>
      )
    }
  ];

  return (
    <ResponsiveContainer>
      <DataTable columns={userParticipationColumns} data={particiapations} pagination={true} />
    </ResponsiveContainer>
  );
}
