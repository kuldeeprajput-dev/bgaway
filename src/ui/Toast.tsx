import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { toastDialog, toastView } from "../state/toast";

const toastClasses =
  "fixed bottom-5 [left:50%] [transform:translateX(-50%)] [background:var(--bg-3)]" +
  " [border:1px_solid_var(--border-hover)] text-[color:var(--text-0)] [max-width:calc(100%_-_24px)]" +
  " [overflow-wrap:anywhere] [padding:10px_16px] rounded-[var(--radius-md)] text-[13px]" +
  " [box-shadow:var(--shadow-lg)] z-[300] [&.toast-bottom-right]:[right:var(--workspace-gutter)]" +
  " [&.toast-bottom-right]:[left:auto] [&.toast-bottom-right]:[transform:none]" +
  " [&.error]:border-[color:var(--danger)] [.settings-drawer_&]:absolute [.settings-drawer_&]:w-max" +
  " [.settings-drawer_&]:[max-width:calc(100%_-_32px)]";

export function Toast() {
  const toast = useSyncExternalStore(toastView.subscribe, toastView.getSnapshot);
  const drawer = useSyncExternalStore(toastDialog.subscribe, toastDialog.getSnapshot);
  const placement = toast.placement === "bottom-right" ? " toast-bottom-right" : "";
  const visibility = toast.visible ? "" : " hidden";
  const error = toast.isError ? " error" : "";
  const notification = (
    <div id="toast" className={("toast" + placement + visibility + error) + " " + toastClasses} role="status">{toast.message}</div>
  );
  return drawer ? createPortal(notification, drawer) : notification;
}
