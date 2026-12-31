"use client";
import {
  createToaster,
  Portal,
  Spinner,
  Stack,
  Toast,
  Toaster as ChakraToaster
} from "@chakra-ui/react";

export const toaster = createToaster({
  placement: "bottom-end",
  pauseOnPageIdle: true
});

export const topToaster = createToaster({
  placement: "top",
  pauseOnPageIdle: true
});

const renderToast = (toast) => (
  <Toast.Root width={{ md: "sm" }}>
    {toast.type === "loading" ? (
      <Spinner size="sm" color="blue.solid" />
    ) : (
      <Toast.Indicator />
    )}
    <Stack gap="1" flex="1" maxWidth="100%">
      {toast.title && <Toast.Title>{toast.title}</Toast.Title>}
      {toast.description && <Toast.Description>{toast.description}</Toast.Description>}
    </Stack>
    {toast.action && <Toast.ActionTrigger>{toast.action.label}</Toast.ActionTrigger>}
    {toast.closable && <Toast.CloseTrigger />}
  </Toast.Root>
);

export const Toaster = () => {
  return (
    <Portal>
      <ChakraToaster toaster={toaster} insetInline={{ mdDown: "4" }}>
        {renderToast}
      </ChakraToaster>
      <ChakraToaster toaster={topToaster} insetInline={{ mdDown: "4" }}>
        {renderToast}
      </ChakraToaster>
    </Portal>
  );
};
