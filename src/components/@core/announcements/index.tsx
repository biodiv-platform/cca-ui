import { Box, Button, CloseButton, Flex, Skeleton } from "@chakra-ui/react";
import SITE_CONFIG from "@configs/site-config";
import { useEffect, useRef, useState } from "react";
import { LuBell, LuChevronLeft, LuChevronRight } from "react-icons/lu";

import AiGeneratedTag from "@/components/@core/ai-generated-tag";
import useGlobalState from "@/hooks/use-global-state";
import { useOnTheFlyTranslateResult } from "@/hooks/use-on-the-fly-translate";
import { AnnouncementType } from "@/interfaces/custom";
import { getInjectableHTML } from "@/utils/text";

export default function Announcement() {
  const { open, setOpen, announcement, languageId } = useGlobalState();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  // Initialize synchronously from SSR announcement so the banner renders in initial HTML without CLS
  const [filteredAnnouncements, setFilteredAnnouncements] = useState<AnnouncementType[]>(() =>
    open && Array.isArray(announcement) ? announcement : []
  );
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const CYCLE_SPEED = 5000;

  // Sync filtered announcements when announcement prop or open state changes
  useEffect(() => {
    if (Array.isArray(announcement) && open == true) {
      setFilteredAnnouncements((prev) => (prev === announcement ? prev : announcement));
      setCurrentIndex(0);
    }
  }, [announcement, open]);

  // Auto-rotation effect
  useEffect(() => {
    if (open && filteredAnnouncements && filteredAnnouncements.length > 1 && !isPaused) {
      intervalRef.current = setInterval(() => {
        setCurrentIndex((prev) => (prev + 1) % filteredAnnouncements.length);
      }, CYCLE_SPEED);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [open, filteredAnnouncements, isPaused]);

  const nextAnnouncement = () => {
    setCurrentIndex((prev) => (prev + 1) % filteredAnnouncements.length);
  };

  const prevAnnouncement = () => {
    setCurrentIndex(
      (prev) => (prev - 1 + filteredAnnouncements.length) % filteredAnnouncements.length
    );
  };

  const handleCloseCurrent = () => {
    if (filteredAnnouncements.length === 1) {
      // If this is the last announcement, close the entire banner
      setOpen(false);
    } else {
      // Remove current announcement from the filtered list
      const newAnnouncements = filteredAnnouncements.filter((_, index) => index !== currentIndex);
      setFilteredAnnouncements(newAnnouncements);
      // Adjust current index if needed
      if (currentIndex >= newAnnouncements.length) {
        setCurrentIndex(newAnnouncements.length - 1);
      }
    }
  };

  const handleMouseEnter = () => setIsPaused(true);
  const handleMouseLeave = () => setIsPaused(false);

  const currentAnnouncement = filteredAnnouncements[currentIndex];
  const hasNativeTranslation = Boolean(currentAnnouncement?.translations?.[languageId]);
  const firstAvailableTranslation = Object.values(currentAnnouncement?.translations || {}).find(
    (val) => typeof val === "string" && val.trim()
  );
  const fallbackText =
    currentAnnouncement?.translations?.[languageId] ||
    currentAnnouncement?.translations?.[SITE_CONFIG.LANG.DEFAULT_ID] ||
    firstAvailableTranslation ||
    "";
  const {
    text: displayAnnouncementHtml,
    isAiTranslated,
    isTranslating
  } = useOnTheFlyTranslateResult({
    text: fallbackText,
    enabled: Boolean(open && currentAnnouncement && !hasNativeTranslation),
    isHtml: true
  });

  if (!open || !filteredAnnouncements || filteredAnnouncements.length === 0) {
    return null;
  }

  return (
    <Box
      borderLeft="4px solid"
      bg={currentAnnouncement.bgColor}
      p={3}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <Flex justify="space-between" align="center" gap={2} minW={0}>
        {filteredAnnouncements.length > 1 && (
          <Box width="40px" flexShrink={0}>
            {currentIndex !== 0 && (
              <Button
                aria-label="Previous announcement"
                size="sm"
                color={currentAnnouncement.color}
                onClick={prevAnnouncement}
                bgColor={currentAnnouncement.bgColor}
                _hover={{ bg: "rgba(255,255,255,0.2)" }}
              >
                <LuChevronLeft />
              </Button>
            )}
          </Box>
        )}

        <Flex align="center" flex="1" gap={3} minW={0}>
          <Box flexShrink={0}>
            <LuBell color={currentAnnouncement.color} size={18} />
          </Box>
          <Box
            fontSize="sm"
            fontWeight="medium"
            color={currentAnnouncement.color}
            flex={isTranslating ? "1" : undefined}
            minW={0}
            overflowWrap="anywhere"
          >
            {isTranslating ? (
              <Skeleton h="4" w="full" maxW="360px" borderRadius="sm" />
            ) : (
              <>
                <Box
                  as="span"
                  css={{ "& > p": { display: "inline" } }}
                  dangerouslySetInnerHTML={{
                    __html: getInjectableHTML(displayAnnouncementHtml)
                  }}
                />
                {isAiTranslated && <AiGeneratedTag />}
              </>
            )}
          </Box>
        </Flex>

        {filteredAnnouncements.length > 1 && (
          <Box width="40px" flexShrink={0}>
            {currentIndex !== filteredAnnouncements.length - 1 && (
              <Button
                aria-label="Next announcement"
                size="sm"
                color={currentAnnouncement.color}
                onClick={nextAnnouncement}
                bgColor={currentAnnouncement.bgColor}
                _hover={{ bg: "rgba(255,255,255,0.2)" }}
              >
                <LuChevronRight />
              </Button>
            )}
          </Box>
        )}

        <CloseButton
          size="sm"
          flexShrink={0}
          onClick={handleCloseCurrent}
          color={currentAnnouncement.color}
          _hover={{ bg: "rgba(255,255,255,0.2)" }}
          aria-label={`Close this announcement (${currentIndex + 1} of ${
            filteredAnnouncements.length
          })`}
        />
      </Flex>
    </Box>
  );
}
