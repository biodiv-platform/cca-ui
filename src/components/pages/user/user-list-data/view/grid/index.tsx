import Loading from "@components/pages/common/loading";
import useUserListFilter from "@components/pages/user/common/use-user-filter";
import styled from "@emotion/styled";
import useGlobalState from "@hooks/use-global-state";
import { useBatchOnTheFlyTranslate } from "@hooks/use-on-the-fly-translate";
import { axCheckUserGroupFounderOrAdmin } from "@services/usergroup.service";
import { useRouter } from "next/router";
import useTranslation from "next-translate/useTranslation";
import { useEffect, useState } from "react";
import InfiniteScroll from "react-infinite-scroll-component";

import GridViewCard from "./card";

const GridViewBox = styled.div`
  .grid-card {
    margin-top: 2px;
    display: grid;
    grid-gap: 1.25rem;
    margin-bottom: 1rem;

    @media (min-width: 1441px) {
      grid-template-columns: repeat(5, 1fr);
    }

    @media (max-width: 1440px) {
      grid-template-columns: repeat(4, 1fr);
    }

    @media (max-width: 1024px) {
      grid-template-columns: repeat(3, 1fr);
    }

    @media (max-width: 600px) {
      grid-template-columns: repeat(1, 1fr);
    }
  }
`;

export default function GridView() {
  const { userListData, getItemProps, nextPage } = useUserListFilter();
  const {
    currentGroup: { id }
  } = useGlobalState();
  const { t } = useTranslation();
  const { pathname } = useRouter();
  const [canEdit, setCanEdit] = useState(false);
  const users = Array.isArray(userListData?.l) ? userListData.l : [];
  const { translateText, isTextTranslating } = useBatchOnTheFlyTranslate(
    users.map((entry) => entry?.user?.name)
  );
  useEffect(() => {
    if (id) {
      axCheckUserGroupFounderOrAdmin(id).then((data) => {
        setCanEdit(data && !pathname.endsWith("edit"));
      });
    }
  }, [pathname]);

  return userListData && Array.isArray(userListData.l) ? (
    <GridViewBox className="view_list_minimal">
      <InfiniteScroll
        dataLength={userListData?.l?.length}
        next={nextPage}
        hasMore={userListData?.l?.length > 0 && userListData.hasMore}
        loader={<Loading key={0} />}
        scrollableTarget="items-container"
      >
        <div className="grid-card">
          {userListData?.l?.map((user) => {
            const rawName = user?.user?.name || "";
            return (
              <GridViewCard
                key={user?.user?.id}
                user={user}
                canEdit={canEdit}
                getItemProps={getItemProps}
                displayName={rawName ? translateText(rawName) : rawName}
                isNameTranslating={rawName ? isTextTranslating(rawName) : false}
              />
            );
          })}
        </div>
      </InfiniteScroll>
    </GridViewBox>
  ) : (
    <p>{t("user:users_not_found")}</p>
  );
}
