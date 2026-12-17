import PageShowPageComponent from "@components/pages/page/show";
import { axGetPageByID } from "@services/pages.service";
import React from "react";

import { translatePageData } from "@/utils/translate.server";

import Error from "../../_error";

export default function PageShowPage({ success, data }) {
  return success ? <PageShowPageComponent page={data} /> : <Error statusCode={404} />;
}

export const getServerSideProps = async (ctx) => {
  const props = await axGetPageByID(ctx.query.pageId, "full");
  if (!props.success || props.data?.isDeleted) return { notFound: true };

  if (props.data.url) {
    return {
      redirect: {
        permanant: false,
        destination: props.data.url
      },
      props: {}
    };
  }

  const translatedData = await translatePageData(props.data, ctx.locale);

  return { props: { ...props, data: translatedData } };
};
