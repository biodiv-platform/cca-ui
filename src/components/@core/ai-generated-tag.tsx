import { Badge } from "@chakra-ui/react";

interface AiGeneratedTagProps {
  variant?: "subtle" | "solid" | "outline" | "surface";
  ml?: number | string;
}

export default function AiGeneratedTag({ variant = "subtle", ml = 1.5 }: AiGeneratedTagProps) {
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
      AI Translated
    </Badge>
  );
}
