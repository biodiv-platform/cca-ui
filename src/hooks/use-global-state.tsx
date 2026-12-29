import SITE_CONFIG from "@configs/site-config";
import { UserGroupCCAExtended } from "@interfaces/custom";
import { axCheckUserGroupMember } from "@services/app.service";
import { axGetTree } from "@services/pages.service";
import { AUTHWALL } from "@static/events";
import { getParsedUser, removeCookies } from "@utils/auth";
import {
  getAllowedSourceLangs,
  isTargetLangEnabled,
  isTranslationActive
} from "@utils/translate-config";
import { alreadyInTargetScript, inferSourceLang } from "@utils/translate-script";
import { useRouter } from "next/router";
import { DefaultSeo } from "next-seo";
import useTranslation from "next-translate/useTranslation";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useListener } from "react-gbus";
import { useDeepCompareMemo } from "use-deep-compare";

const pageTitleTranslationCache = new Map<string, string>();
const MAX_TITLE_CHUNK = 50;

const collectPageNodes = (nodes: any[], acc: any[] = []): any[] => {
  if (!Array.isArray(nodes)) return acc;
  nodes.forEach((node) => {
    if (!node || typeof node !== "object") return;
    acc.push(node);
    if (Array.isArray(node.children) && node.children.length > 0) {
      collectPageNodes(node.children, acc);
    }
  });
  return acc;
};

const translatePageTree = async (tree: any[], targetLang: string): Promise<any[] | null> => {
  if (!Array.isArray(tree) || !tree.length || !isTargetLangEnabled(targetLang)) {
    return null;
  }

  const allowedLocales = Object.keys(SITE_CONFIG.LANG.LIST || {});
  const allowedSourceLangs = getAllowedSourceLangs();
  const cloned = structuredClone(tree);
  const nodes = collectPageNodes(cloned);
  const pendingBySource = new Map<string, { node: any; title: string }[]>();
  let changed = false;

  nodes.forEach((node) => {
    if (typeof node.title !== "string" || !node.title.trim()) return;
    const title = node.title;
    if (alreadyInTargetScript(title, targetLang)) return;

    const sourceLang = inferSourceLang(
      title,
      targetLang,
      allowedLocales,
      SITE_CONFIG.LANG.DEFAULT,
      allowedSourceLangs
    );
    if (!sourceLang || sourceLang === targetLang) return;

    const cacheKey = `${sourceLang}:${targetLang}:${title}`;
    const cached = pageTitleTranslationCache.get(cacheKey);
    if (cached) {
      if (cached.trim() !== title.trim()) {
        node.title = cached;
        changed = true;
      }
      return;
    }

    const list = pendingBySource.get(sourceLang);
    if (list) {
      list.push({ node, title });
    } else {
      pendingBySource.set(sourceLang, [{ node, title }]);
    }
  });

  for (const [sourceLang, entries] of pendingBySource.entries()) {
    const uniqueTitles = Array.from(new Set(entries.map((e) => e.title)));
    const resultMap = new Map<string, string>();

    for (let offset = 0; offset < uniqueTitles.length; offset += MAX_TITLE_CHUNK) {
      const chunk = uniqueTitles.slice(offset, offset + MAX_TITLE_CHUNK);
      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            texts: chunk,
            sourceLang,
            targetLang,
            isHtml: false
          })
        });
        if (!res.ok) continue;
        const data = await res.json();
        const translations = data?.translations;
        if (!Array.isArray(translations) || translations.length !== chunk.length) continue;

        chunk.forEach((src, idx) => {
          const dst = translations[idx];
          if (typeof dst === "string" && dst.trim()) {
            pageTitleTranslationCache.set(`${sourceLang}:${targetLang}:${src}`, dst);
            resultMap.set(src, dst);
          }
        });
      } catch (error) {
        console.warn("Page menu translation failed:", error);
      }
    }

    entries.forEach(({ node, title }) => {
      const translated = resultMap.get(title);
      if (translated && translated.trim() !== title.trim()) {
        node.title = translated;
        changed = true;
      }
    });
  }

  return changed ? cloned : null;
};

interface GlobalStateContextProps {
  user?;
  setUser;
  isLoggedIn: boolean;
  logOut;

  groups?: UserGroupCCAExtended[];

  currentGroup: UserGroupCCAExtended;
  isCurrentGroupMember?: boolean;
  setIsCurrentGroupMember;
  languageId?;

  open?;
  setOpen?;

  announcement?;
  setAnnouncement?;

  pages;
  setPages;
  getPageTree?;
  fetchPages?;

  isPreviewMode;
}

interface GlobalStateProviderProps {
  initialState;
  children;
}

const GlobalStateContext = createContext<GlobalStateContextProps>({} as GlobalStateContextProps);

export const GlobalStateProvider = ({ initialState, children }: GlobalStateProviderProps) => {
  const [user, setUser] = useState<any>(initialState.user || {});
  const [pages, setPages] = useState<any[]>([]);
  const [isCurrentGroupMember, setIsCurrentGroupMember] = useState<boolean>();

  const [open, setOpen] = useState(true);
  const [announcement, setAnnouncement] = useState(initialState.announcement || {});
  const pageTreeReqSeqRef = useRef(0);

  const router = useRouter();
  const { lang, t } = useTranslation();

  const isLoggedIn = useMemo(() => !!user.id, [user]);

  const isPreviewMode = useMemo(() => router?.query?.preview !== undefined, [router.query]);

  const fetchIsCurrentGroupMember = async () => {
    if (!isLoggedIn) return;

    const isCurrentGroupMember = await axCheckUserGroupMember(initialState.currentGroup?.id);
    setIsCurrentGroupMember(isCurrentGroupMember);
  };

  useEffect(() => {
    fetchIsCurrentGroupMember();
  }, [initialState.currentGroup, user]);

  const getPageTree = async () => {
    const seq = ++pageTreeReqSeqRef.current;
    const useTranslate = isTranslationActive();
    const treeLanguageId = useTranslate ? SITE_CONFIG.LANG.DEFAULT_ID : initialState.languageId;
    const targetLang = lang || SITE_CONFIG.LANG.DEFAULT;

    try {
      const { data } = await axGetTree({
        userGroupId: initialState.currentGroup?.id,
        languageId: treeLanguageId
      });
      if (seq !== pageTreeReqSeqRef.current) return;

      const rawPages = Array.isArray(data) ? data : [];
      setPages(rawPages);

      if (useTranslate && isTargetLangEnabled(targetLang)) {
        const translated = await translatePageTree(rawPages, targetLang);
        if (translated && seq === pageTreeReqSeqRef.current) {
          setPages(translated);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    getPageTree();
  }, [initialState.currentGroup?.id, initialState.languageId, lang]);

  useEffect(() => {
    // Reconcile client state with actual browser auth cookies (restores accessToken client-side)
    setUser(getParsedUser());
  }, [initialState.user?.id]);

  useListener(() => {
    setUser(getParsedUser());
  }, [AUTHWALL.SUCCESS]);

  const logOut = () => {
    try {
      removeCookies();
      setUser({});
    } catch (e) {
      console.error(e);
    }
    router.push("/");
  };

  const value = {};

  // to avoid unnecessary re-renders
  const valueMemo = useDeepCompareMemo(
    () => ({
      groups: initialState.groups,
      currentGroup: initialState.currentGroup,
      isCurrentGroupMember,
      setIsCurrentGroupMember,

      pages,
      setPages,
      getPageTree,

      user,
      setUser,
      isLoggedIn,
      logOut,

      languageId: initialState.languageId,

      open,
      setOpen,

      announcement,
      setAnnouncement,

      isPreviewMode
    }),
    [
      value,
      initialState,
      pages,
      user,
      isLoggedIn,
      isCurrentGroupMember,
      initialState.languageId,
      open,
      setOpen,
      announcement,
      setAnnouncement
    ]
  );

  return (
    <GlobalStateContext.Provider value={valueMemo}>
      <DefaultSeo
        titleTemplate={`%s - ${t("common:site.title")}`}
        defaultTitle={t("common:site.title")}
        openGraph={{
          type: "website",
          locale: lang,
          site_name: t("common:site.title")
        }}
      />
      {children}
    </GlobalStateContext.Provider>
  );
};

export default function useGlobalState() {
  return useContext(GlobalStateContext);
}
