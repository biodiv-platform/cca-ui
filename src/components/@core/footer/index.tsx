import { Box, Flex, Image, Link, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import SITE_CONFIG from "@configs/site-config";
import useGlobalState from "@hooks/use-global-state";
import GithubIcon from "@icons/github";
import InstagramIcon from "@icons/instagram";
import MailIcon from "@icons/mail";
import YouTubeIcon from "@icons/youtube";
import { containerMaxW } from "@static/navmenu";
import useTranslation from "next-translate/useTranslation";

import { APP_VERSION } from "@/static/constants";

import ExternalBlueLink from "../blue-link/external";
import { Container } from "../container";
import LocalLink from "../local-link";

const SocialButton = ({ children, label, href }) => (
  <Link href={href} aria-label={label} title={label} target="_blank" rel="noreferrer noopener">
    <Box
      as="span"
      bg="blackAlpha.100"
      rounded="full"
      w={10}
      h={10}
      cursor="pointer"
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      transition="background 0.3s ease"
      _hover={{ bg: "blackAlpha.200" }}
    >
      {children}
    </Box>
  </Link>
);

export default function Footer() {
  const { t } = useTranslation();
  const { pages } = useGlobalState();

  return (
    <Box bg="gray.100" colorPalette="gray.700" className="footer no-print">
      <Container as={Stack} maxW={containerMaxW} py={20}>
        <SimpleGrid templateColumns={{ md: "4fr 2fr" }} gap={8}>
          <Stack gap={4}>
            <Flex gap={6}>
              <Image alt={t("common:site.title")} src="/next-assets/logo.png" />
            </Flex>
            <Text fontSize="sm">
              <ExternalBlueLink color="gray.700" href="https://github.com/biodiv-platform">
                {t("common:powered_by")} Biodiversity Informatics Platform - v{APP_VERSION}
              </ExternalBlueLink>
            </Text>
            <Text fontSize="sm">
              <ExternalBlueLink
                color="gray.700"
                href="https://creativecommons.org/licenses/by/4.0/"
              >
                {t("common:license")}
              </ExternalBlueLink>
            </Text>
            <Text fontSize="sm">
              <ExternalBlueLink
                color="gray.700"
                href="https://github.com/AI4Bharat/IndicTrans2"
              >
                {t("common:translation_attribution")}
              </ExternalBlueLink>
            </Text>
            <Stack direction="row" gap={6}>
              <SocialButton
                label="Mail"
                href={SITE_CONFIG.FOOTER.MAIL}
                children={<MailIcon size={"sm"} />}
              />
              <SocialButton
                label="YouTube"
                href={SITE_CONFIG.FOOTER.YOUTUBE}
                children={<YouTubeIcon size={"sm"} />}
              />
              <SocialButton
                label="Instagram"
                href={SITE_CONFIG.FOOTER.INSTAGRAM}
                children={<InstagramIcon size={"sm"} />}
              />
              <SocialButton
                label="GitHub"
                href={SITE_CONFIG.FOOTER.GITHUB}
                children={<GithubIcon size={"sm"} />}
              />
            </Stack>
          </Stack>
          <Stack gap={4}>
            <SimpleGrid columns={{ base: 1, md: 2 }} gap={4}>
              {pages
                .flatMap((page) => [page, ...page.children])
                .filter((page) => page.showInFooter !== false)
                .map((page) => (
                  <LocalLink href={`/page/show/${page.id}`} key={page.id} prefixGroup={true}>
                    {page.title}
                  </LocalLink>
                ))}
            </SimpleGrid>
          </Stack>
        </SimpleGrid>
      </Container>
    </Box>
  );
}
