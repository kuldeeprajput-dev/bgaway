import { createViewStore } from "./viewStore";

type Toast = {
  message: string;
  isError: boolean;
  placement: "center" | "bottom-right";
  visible: boolean;
};

export const toastView = createViewStore<Toast>({
  message: "",
  isError: false,
  placement: "center",
  visible: false,
});

export const toastDialog = createViewStore<HTMLDialogElement | null>(null);
let dismissTimer: number;

export function showToast(message: string, isError = false, placement: Toast["placement"] = "center") {
  const toast = { message, isError, placement, visible: true };
  window.clearTimeout(dismissTimer);
  toastView.setSnapshot(toast);
  dismissTimer = window.setTimeout(() => {
    toastView.setSnapshot({ ...toast, visible: false });
  }, 3200);
}
