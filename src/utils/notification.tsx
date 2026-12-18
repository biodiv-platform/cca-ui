import { isBrowser } from "@static/constants";

import { toaster } from "@/components/ui/toaster";

export enum NotificationType {
  Success = "success",
  Info = "info",
  Warning = "warning",
  Error = "error"
}

const notification = (message, type = NotificationType.Error) => {
  if (!message) {
    return;
  }

  if (isBrowser) {
    toaster.create({
      description: message,
      type,
      closable: true
    });
  }
};

export default notification;
