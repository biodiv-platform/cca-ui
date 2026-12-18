import { Box, BoxProps } from "@chakra-ui/react";
import { containerMaxW } from "@static/navmenu";

export const Container = ({ children, ...props }: BoxProps) => (
  <Box w="full" mx="auto" maxW={containerMaxW} px={4} {...props}>
    {children}
  </Box>
);
