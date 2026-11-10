import { createViewStore } from "../state/viewStore";

type WorkspaceMode = "home" | "single" | "batch";
type ShellView = {
  mode: WorkspaceMode;
  editOpen: boolean;
  exportOptionsOpen: boolean;
};

export const shellView = createViewStore<ShellView>({
  mode: "home",
  editOpen: false,
  exportOptionsOpen: false,
});

export function setExportOptionsOpen(open: boolean) {
  const view = shellView.getSnapshot();
  if (open !== view.exportOptionsOpen) shellView.setSnapshot({ ...view, exportOptionsOpen: open });
}

export function setEditOpen(open: boolean, restoreFocus = false) {
  const view = shellView.getSnapshot();
  if (open !== view.editOpen) {
    shellView.setSnapshot({
      ...view,
      editOpen: open,
      exportOptionsOpen: open ? false : view.exportOptionsOpen,
    });
  }
  if (restoreFocus) {
    document.querySelector<HTMLButtonElement>("[data-workspace-toolbar]:not(.hidden) [data-edit-toggle]")?.focus();
  }
}

export function closeEditIfOpen(restoreFocus = false): boolean {
  if (!shellView.getSnapshot().editOpen) return false;
  setEditOpen(false, restoreFocus);
  return true;
}

export function showWorkspace(mode: WorkspaceMode) {
  if (mode !== "batch") document.querySelector<HTMLDialogElement>("#batchPreview")?.close();
  document.body.dataset.page = mode === "home" ? "home" : "editor";
  shellView.setSnapshot({ mode, editOpen: false, exportOptionsOpen: false });
}
