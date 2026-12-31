import { Badge } from "@chakra-ui/react";
import useTranslation from "next-translate/useTranslation";

interface AiGeneratedTagProps {
  variant?: "subtle" | "solid" | "outline" | "surface";
  ml?: number | string;
}

export default function AiGeneratedTag({ variant = "subtle", ml = 1.5 }: AiGeneratedTagProps) {
  const { t } = useTranslation();

  return (
    <Badge
      colorPalette="teal"
      variant={variant}
      size="sm"
      borderRadius="full"
      px={2}
      ml={ml}
      fontWeight="medium"
      textTransform="none"
      letterSpacing="normal"
      whiteSpace="nowrap"
      verticalAlign="middle"
      className="no-print"
    >
      {t("common:ai_translated")}
    </Badge>
  );
}
