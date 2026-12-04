import "../styles/globals.scss";
import "react-datepicker/dist/react-datepicker.css";

import { Box, ChakraProvider } from "@chakra-ui/react";
import Metadata from "@components/@core/container/metadata";
import Footer from "@components/@core/footer";
import NavBar from "@components/@core/navbar";
import NavigationMenuLight from "@components/@core/navigation-menu/light";
import SITE_CONFIG from "@configs/site-config";
import { GlobalStateProvider } from "@hooks/use-global-state";
import { axGroupList } from "@services/app.service";
import { getParsedUser } from "@utils/auth";
import { absoluteUrl } from "@utils/basic";
import App, { AppContext } from "next/app";
import dynamic from "next/dynamic";
import Router, { useRouter } from "next/router";
import NProgress from "nprogress";
import React, { useEffect, useRef } from "react";

import Announcement from "@/components/@core/announcements";
import { Toaster } from "@/components/ui/toaster";
import { customTheme } from "@/configs/theme";
import { axGetActiveAnnouncement } from "@/services/utility.service";

const AuthWall = dynamic(() => import("@components/@core/container/authwall"), {
  ssr: false
});

function MainApp({ Component, pageProps, user, groups, currentGroup, languageId, announcement }) {
  const config = { header: true, footer: true, ...Component?.config };
  const router = useRouter();
  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const start = () => NProgress.start();
    const done = () => NProgress.done();

    Router.events.on("routeChangeStart", start);
    Router.events.on("routeChangeComplete", done);
    Router.events.on("routeChangeError", done);

    return () => {
      Router.events.off("routeChangeStart", start);
      Router.events.off("routeChangeComplete", done);
      Router.events.off("routeChangeError", done);
    };
  }, []);

  useEffect(() => {
    const ensureAccessibility = () => {
      document.querySelectorAll("select:not([aria-label]):not([title])").forEach((el) => {
        const isMap = el.closest("#mapv") || el.closest(".naksha") || el.closest(".map-container");
        el.setAttribute(
          "aria-label",
          isMap ? "Map style" : el.getAttribute("name") || "Select option"
        );
      });

      document.querySelectorAll("iframe:not([title])").forEach((el) => {
        el.setAttribute("title", el.getAttribute("aria-label") || "Embedded content");
      });

      document.querySelectorAll("button:not([aria-label])").forEach((el) => {
        if (!el.textContent?.trim() && !el.getAttribute("title")) {
          el.setAttribute("aria-label", "Action");
        }
      });

      document.querySelectorAll("img:not([alt])").forEach((el) => {
        el.setAttribute("alt", el.getAttribute("title") || "Image");
      });
    };

    let timeoutId: any;
    let idleId: any;

    if (typeof (window as any).requestIdleCallback === "function") {
      idleId = (window as any).requestIdleCallback(ensureAccessibility, { timeout: 1000 });
    } else {
      timeoutId = setTimeout(ensureAccessibility, 200);
    }

    const throttledEnsure = () => {
      if (timeoutId) return;
      timeoutId = setTimeout(() => {
        timeoutId = null;
        ensureAccessibility();
      }, 300);
    };

    const observer = new MutationObserver(throttledEnsure);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      if (idleId && typeof (window as any).cancelIdleCallback === "function") {
        (window as any).cancelIdleCallback(idleId);
      }
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const setHeight = () => {
      document.documentElement.style.setProperty("--heading-height", `${el.offsetHeight}px`);
    };

    setHeight();

    const ro = new ResizeObserver(setHeight);
    ro.observe(el);

    return () => ro.disconnect();
  }, [config.header]);

  const hasAnnouncement = Array.isArray(announcement) && announcement.length > 0;

  return (
    <ChakraProvider value={customTheme}>
      <Toaster />
      <GlobalStateProvider initialState={{ user, groups, currentGroup, languageId, announcement }}>
        <Metadata />
        <div
          className="content"
          style={hasAnnouncement ? ({ "--heading-height": "204px" } as any) : undefined}
        >
          {config.header && (
            <div ref={headerRef}>
              <NavBar />
              <NavigationMenuLight />
              <Announcement />
            </div>
          )}
          <Box as="main" id="main" minH="calc(100vh - var(--heading-height))">
            <Component {...pageProps} />
          </Box>
        </div>
        {config?.footer && router.pathname != "/data/list" && <Footer />}
        <AuthWall />
      </GlobalStateProvider>
    </ChakraProvider>
  );
}

MainApp.getInitialProps = async (appContext: AppContext) => {
  if (appContext.ctx.res && !appContext.ctx.res.headersSent) {
    appContext.ctx.res.setHeader(
      "Cache-Control",
      "private, no-cache, no-store, max-age=0, must-revalidate"
    );
    appContext.ctx.res.setHeader("Pragma", "no-cache");
    appContext.ctx.res.setHeader("Expires", "0");
    appContext.ctx.res.setHeader("Vary", "Cookie");
  }

  const { pageProps } = await App.getInitialProps(appContext);

  const aReq = absoluteUrl(appContext.ctx, appContext.router.asPath);
  const domain = aReq.hostname.split(".").slice(-2).join(".");

  const parsedUser = getParsedUser(appContext.ctx);
  // Avoid serializing raw auth tokens into __NEXT_DATA__ HTML
  const { accessToken: _accessToken, refreshToken: _refreshToken, ...user } = parsedUser || {};
  const languageId = SITE_CONFIG.LANG.LIST[appContext.ctx.locale]?.ID;

  const { currentGroup, groups } = await axGroupList(
    aReq.href,
    languageId ? languageId : SITE_CONFIG.LANG.DEFAULT_ID,
    appContext.ctx.locale
  );

  const { data: announcement } = await axGetActiveAnnouncement();

  return { pageProps, user, groups, domain, currentGroup, languageId, announcement };
};

export default MainApp;
