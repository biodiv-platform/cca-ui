import { Button, Menu, Portal } from "@chakra-ui/react";
import SITE_CONFIG from "@configs/site-config";
import useGlobalState from "@hooks/use-global-state";
import TranslateIcon from "@icons/translate";
import { getClientCookies, setClientCookie } from "@utils/auth";
import { isTargetLangEnabled } from "@utils/translate-config";
import setLanguage from "next-translate/setLanguage";
import useTranslation from "next-translate/useTranslation";
import { useEffect } from "react";

import { topToaster } from "@/components/ui/toaster";

const LOCALE_COOKIE = "NEXT_LOCALE";
const DISCLAIMER_TOAST_ID = "ai-translation-disclaimer";
let pendingDisclaimerLang: string | null = null;

export default function LanguageSwitcher() {
  const { lang, t } = useTranslation();
  const { isPreviewMode } = useGlobalState();

  const changeLanguage = (language, force?) => {
    setClientCookie(LOCALE_COOKIE, language, {
      maxAge: 100 * 24 * 60 * 60,
      path: "/"
    });

    if (force) {
      if (language !== lang && isTargetLangEnabled(language)) {
        pendingDisclaimerLang = language;
      }
      setLanguage(language);
    }
  };

  useEffect(() => {
    const cookies = getClientCookies();
    if (!cookies[LOCALE_COOKIE]) {
      changeLanguage(lang);
    }
  }, []);

  useEffect(() => {
    if (pendingDisclaimerLang === lang) {
      pendingDisclaimerLang = null;
      topToaster.create({
        id: DISCLAIMER_TOAST_ID,
        description: t("common:notifications.ai_translation_disclaimer"),
        type: "info",
        duration: 5000,
        closable: true
      });
    }
  }, [lang, t]);

  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button
          size="xl"
          variant="plain"
          hidden={isPreviewMode}
          role="button"
          aria-label="Switch Language"
        >
          <TranslateIcon />
        </Button>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content>
            {Object.entries(SITE_CONFIG.LANG.LIST).map(([langCode, info]: any) => (
              <Menu.Item
                value={langCode}
                key={langCode}
                onClick={() => changeLanguage(langCode, true)}
              >
                <span>{info.NAME}</span>
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}
