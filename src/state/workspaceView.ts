import { createViewStore } from "./viewStore";

type WorkspaceControls = {
  compare: boolean;
  resultActionsEnabled: boolean;
  copyDisabled: boolean;
  removeDisabled: boolean;
  cancellingSingle: boolean;
  cancellingBatch: boolean;
  exportLabel: string;
  exportDisabled: boolean;
  exportZipDisabled: boolean;
  batchStartDisabled: boolean;
  batchBackDisabled: boolean;
  batchPreviewAgainDisabled: boolean;
};

export const workspaceControls = createViewStore<WorkspaceControls>({
  compare: false,
  resultActionsEnabled: false,
  copyDisabled: true,
  removeDisabled: false,
  cancellingSingle: false,
  cancellingBatch: false,
  exportLabel: "Export PNG",
  exportDisabled: true,
  exportZipDisabled: true,
  batchStartDisabled: false,
  batchBackDisabled: false,
  batchPreviewAgainDisabled: true,
});

export function updateWorkspaceControls(changes: Partial<WorkspaceControls>) {
  workspaceControls.setSnapshot({ ...workspaceControls.getSnapshot(), ...changes });
}
