import { updateWorkspaceControls, workspaceControls } from "../../state/workspaceView";
import { createStatusView, type StatusKind } from "../../ui/StatusText";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createViewStore } from "../../state/viewStore";
import { getSelectedModel, modelDropdowns } from "../settings/settingsDrawer";
import { createDropdown } from "../settings/dropdown";
import { showWorkspace } from "../appShell";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { tauriApi, unlistenOnAbort } from "../../services/tauriBridge";
import { studioState } from "../../state/studioState";
import type { BatchItem, BatchItemResult } from "../../types/studio";
import { extOf, fileNameOf, readableError, showToast, SUPPORTED_EXTENSIONS } from "../../utils/format";
import { effectiveBackground, effectiveBackgroundImage, effectParams } from "../inspector/exportInspector";
import { updateExportActionButton } from "./singleView";

const batchRowClasses =
  "grid [grid-template-columns:42px_20px_1fr_auto] items-center gap-2.5 [padding:7px_10px] [border:0]" +
  " rounded-[var(--radius-sm)] [background:transparent] [font:inherit] [&]:text-[13px] text-left cursor-pointer" +
  " hover:[background:var(--bg-2)] [&:focus-visible]:[outline-offset:-2px]";

const batchRowIconClasses =
  "w-5 h-5 rounded-[50%] flex items-center justify-center text-[11px] font-bold shrink-0" +
  " text-[color:var(--bg-0)] [&.batch-row-icon-pending]:[background:var(--bg-3)]" +
  " [&.batch-row-icon-processing]:[background:var(--accent)]" +
  " [&.batch-row-icon-processing]:animate-batch-pulse" +
  " [&.batch-row-icon-done]:[background:var(--success)]" +
  " [&.batch-row-icon-failed]:[background:var(--danger)]" +
  " motion-reduce:[&.batch-row-icon-processing]:animate-none";

let previewDialog: HTMLDialogElement;
let previewOriginal: HTMLImageElement;
let previewItem: BatchItem | null = null;
let retryingItem: BatchItem | null = null;

export const batchPreviewItem = createViewStore<BatchItem | null>(null);
const batchProgress = createViewStore<{ completed: number; total: number } | null>(null);
export const batchPreviewStatus = createStatusView();
export const batchStatus = createStatusView();

const defaultModelOption = { key: "__batch_default__", label: "Use batch model" };
export const batchPreviewModel = createDropdown("Image model", (key) => {
  if (!previewItem || studioState.isBatchProcessing || studioState.isBatchExporting) return;
  previewItem.model = key === defaultModelOption.key ? undefined : key;
  updateBatchRow(previewItem.sourcePath);
  syncPreviewModel();
});

function syncPreviewModel() {
  const { options, selectedKey } = modelDropdowns[1].getSnapshot();
  const models = options.filter(({ key }) => key !== "__more__");
  const defaultModelLabel = models.find(({ key }) => key === selectedKey)?.label;
  const selectedModel = models.find(({ key }) => key === previewItem?.model);
  batchPreviewModel.render(
    [{ ...defaultModelOption, description: defaultModelLabel }, ...models],
    selectedModel?.key ?? defaultModelOption.key,
  );
}

export function updateBatchImageEdits(edits: BatchItem["edits"]) {
  if (!previewItem || studioState.isBatchProcessing || studioState.isBatchExporting) return;
  previewItem.edits = edits ? { ...previewItem.edits, ...edits } : undefined;
  updateBatchRow(previewItem.sourcePath);
}

export function batchImageAppearance(edits: BatchItem["edits"]) {
  const options = { ...studioState.exportOptions, ...edits };
  return {
    background: effectiveBackground(options),
    backgroundImage: effectiveBackgroundImage(options),
    ...effectParams(options),
  };
}

function setPreviewStatus(message: string, kind: StatusKind = "") {
  batchPreviewStatus.show(message, kind);
}

function openBatchPreview(item: BatchItem) {
  previewItem = item;
  syncPreviewModel();
  batchPreviewItem.setSnapshot({ ...item });
  // Set the title before showModal moves focus into the dialog.
  document.getElementById("batchPreviewTitle")!.textContent = item.fileName;
  setPreviewStatus(item.error ?? "", item.error ? "error" : "");
  const error = document.getElementById("batchPreviewError")!;
  error.classList.add("hidden");
  previewOriginal.classList.remove("hidden");
  const unavailable = () => {
    previewOriginal.classList.add("hidden");
    error.classList.remove("hidden");
  };

  previewOriginal.onerror = async () => {
    previewOriginal.onerror = null;
    try {
      const fallback = await tauriApi.createFallbackPreview(item.sourcePath);
      if (previewItem !== item) return;
      previewOriginal.onerror = unavailable;
      previewOriginal.src = convertFileSrc(fallback);
    } catch {
      if (previewItem === item) unavailable();
    }
  };
  previewOriginal.src = convertFileSrc(item.sourcePath);
  previewDialog.showModal();
}

export async function retryBatchImage() {
  const item = previewItem;
  if (!item || !previewDialog.open || studioState.isBatchProcessing || studioState.isBatchExporting) return;

  const previousStatus = item.status;
  const previousResult = item.resultPath;
  const report = (message: string, kind: "" | "error" | "success" = "") => {
    if (previewItem === item && previewDialog.open) setPreviewStatus(message, kind);
    setBatchStatus(message, kind);
  };

  retryingItem = item;
  studioState.isBatchProcessing = true;
  markBatchItemStarted(item);
  updateExportActionButton();
  setPreviewStatus("");
  setBatchStatus(`Removing background from ${item.fileName}…`);
  try {
    const [result] = await tauriApi.processBatchImages([item.sourcePath], item.model ?? getSelectedModel());
    if (!result) {
      report("Cancelled.");
    } else if (result.status === "success") {
      applyBatchResult(result);
      report(`Background removed in ${formatElapsed(result.elapsedMs)}.`, "success");
    } else {
      if (!previousResult) applyBatchResult(result);
      else item.error = result.error;
      report(result.error, "error");
    }
  } catch (err) {
    report(readableError(err), "error");
  } finally {
    if (item.status === "processing") item.status = previousStatus;
    item.startedAt = undefined;
    updateBatchRow(item.sourcePath);
    retryingItem = null;
    studioState.isBatchProcessing = false;
    updateExportActionButton();
  }
}

function applyBatchResult(payload: BatchItemResult) {
  const item = studioState.batchItems.find((entry) => entry.sourcePath === payload.sourcePath);
  if (!item) return;
  item.startedAt = undefined;
  if (payload.status === "success") {
    item.status = "done";
    item.resultPath = payload.resultPath;
    item.elapsedMs = payload.elapsedMs;
    item.error = undefined;
  } else {
    item.status = "failed";
    item.resultPath = undefined;
    item.elapsedMs = undefined;
    item.error = payload.error;
  }
  updateBatchRow(item.sourcePath);
}

function setBatchStatus(message: string, kind: StatusKind = "") {
  batchStatus.show(message, kind);
}

function batchRowDetail(item: BatchItem) {
  switch (item.status) {
    case "failed": return item.error ?? "Failed";
    case "processing": return "Processing…";
    case "done": return item.elapsedMs === undefined ? "Done" : `Done · ${formatElapsed(item.elapsedMs)}`;
    default: return "Pending";
  }
}

function formatElapsed(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function BatchImageProgress({ startedAt, inPreview = false }: { startedAt: number; inPreview?: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className={`flex items-center gap-2 text-[12px] text-[color:var(--text-1)] ${inPreview ? "mb-3 flex-wrap" : "max-[500px]:flex-col max-[500px]:items-end"}`}>
      {inPreview && <span role="status">Removing background…</span>}
      <progress aria-label="Removing background" className={`h-1.5 accent-[var(--accent)] ${inPreview ? "min-w-[80px] flex-1" : "w-[clamp(44px,12vw,144px)]"}`} />
      <span className="tabular-nums">{(Math.max(0, now - startedAt) / 1000).toFixed(1)} s</span>
    </div>
  );
}

export function BatchProgress() {
  const progress = useSyncExternalStore(batchProgress.subscribe, batchProgress.getSnapshot);
  return progress && (
    <progress className="h-1.5 w-[min(28vw,240px)] shrink-0 accent-[var(--accent)]" aria-label="Batch progress" value={progress.completed} max={progress.total} />
  );
}

function markBatchItemStarted(item: BatchItem) {
  item.status = "processing";
  item.attempts = (item.attempts ?? 0) + 1;
  item.startedAt = Date.now();
  item.error = undefined;
  updateBatchRow(item.sourcePath);
}

function batchRowIcon(item: BatchItem) {
  return item.status === "done" ? "✓" : item.status === "failed" ? "!" : "";
}

type BatchRowView = ReturnType<typeof createViewStore<BatchItem>>;

function BatchRow({ view, item: source }: { view: BatchRowView; item: BatchItem }) {
  const item = useSyncExternalStore(view.subscribe, view.getSnapshot);
  return (
    <button className={`batch-row ${batchRowClasses}`} type="button" aria-haspopup="dialog" title={`Preview ${item.fileName}`} data-path={item.sourcePath} onClick={() => openBatchPreview(source)}>
      <img className={`
        batch-row-thumb w-[42px] h-[42px] rounded-[7px] object-cover [background:var(--bg-2)]
        [border:1px_solid_var(--border)] shrink-0 text-[transparent]
      `} alt="" src={item.thumbPath ? convertFileSrc(item.thumbPath) : undefined} />
      <span className={(`batch-row-icon batch-row-icon-${item.status}`) + " " + batchRowIconClasses} aria-hidden="true">{batchRowIcon(item)}</span>
      <span className="batch-row-name text-[color:var(--text-0)] whitespace-nowrap overflow-hidden text-ellipsis min-w-0">{item.fileName}</span>
      {item.startedAt !== undefined
        ? <BatchImageProgress startedAt={item.startedAt} />
        : <span className="batch-row-detail text-[color:var(--text-2)] text-[12px] shrink-0 max-w-[min(32vw,220px)] whitespace-nowrap overflow-hidden text-ellipsis" title={item.error}>{batchRowDetail(item)}</span>}
    </button>
  );
}

const batchRows = createViewStore<{ item: BatchItem; view: BatchRowView }[]>([]);
let rowViews = new Map<BatchItem, BatchRowView>();

export function BatchList() {
  const rows = useSyncExternalStore(batchRows.subscribe, batchRows.getSnapshot);
  return (
    <div id="batchList" className={`
      batch-list flex-1 overflow-y-auto [border:1px_solid_var(--border)] rounded-[var(--radius-lg)]
      [background:var(--panel)] p-2 flex flex-col gap-1
    `}>
      {rows.map(({ item, view }, index) => <BatchRow key={index} view={view} item={item} />)}
    </div>
  );
}

function renderBatchList() {
  const rows = studioState.batchItems.map((item) => ({ item, view: createViewStore({ ...item }) }));
  rowViews = new Map(rows.map(({ item, view }) => [item, view]));
  batchRows.setSnapshot(rows);
}

function updateBatchRow(sourcePath: string) {
  const item = studioState.batchItems.find((entry) => entry.sourcePath === sourcePath);
  if (!item) return;
  const snapshot = { ...item };
  rowViews.get(item)?.setSnapshot(snapshot);
  if (previewItem === item) batchPreviewItem.setSnapshot(snapshot);
}

async function loadBatchThumbnails() {
  const items = studioState.batchItems;
  for (const item of items) {
    if (studioState.batchItems !== items) return;
    try {
      const thumbPath = await tauriApi.createBatchThumb(item.sourcePath);
      if (studioState.batchItems !== items) return;
      item.thumbPath = thumbPath;
      rowViews.get(item)?.setSnapshot({ ...item });
    } catch {
      // non-fatal
    }
  }
}

export function resetBatchWorkspace() {
  studioState.mode = "home";
  studioState.batchItems = [];
  studioState.isBatchProcessing = false;
  rowViews.clear();
  batchRows.setSnapshot([]);

  const startBtn = document.getElementById("batchStartBtn") as HTMLButtonElement;
  updateWorkspaceControls({ batchStartDisabled: false });
  startBtn.classList.remove("hidden");
  document.getElementById("batchCancelBtn")!.classList.add("hidden");
  setBatchStatus("");
  updateExportActionButton();

  showWorkspace("home");
}

export function loadBatchFromPaths(paths: string[]) {
  if (studioState.isBatchProcessing) {
    showToast("Cancel the current batch before opening more images.");
    return;
  }
  const supportedPaths = paths.filter((p) => SUPPORTED_EXTENSIONS.includes(extOf(p)));
  const supported = [...new Set(supportedPaths)];
  const skipped = paths.length - supportedPaths.length;

  if (supported.length === 0) {
    showToast("No supported images found (PNG, JPG, WebP, etc.).", true);
    return;
  }

  previewDialog.close();
  studioState.mode = "batch";
  studioState.batchItems = supported.map((p) => ({
    sourcePath: p,
    fileName: fileNameOf(p),
    status: "pending",
  }));

  renderBatchList();
  void loadBatchThumbnails();
  document.getElementById("batchSummary")!.textContent = `${supported.length} image${supported.length === 1 ? "" : "s"} queued`;
  if (skipped > 0) {
    showToast(`Skipped ${skipped} unsupported file${skipped === 1 ? "" : "s"}.`);
  }

  updateWorkspaceControls({ batchStartDisabled: false });
  setBatchStatus("Ready.");
  updateExportActionButton();

  showWorkspace("batch");
}

export async function runBatchExport(type: "folder" | "zip" = "folder") {
  if (studioState.mode !== "batch" || studioState.isBatchProcessing || studioState.isBatchExporting) return;
  const batch = studioState.batchItems;
  const succeededItems = batch.filter(
    (item): item is BatchItem & { resultPath: string } => item.status === "done" && !!item.resultPath,
  );
  if (succeededItems.length === 0) return;

  const zip = type === "zip";
  studioState.isBatchExporting = true;
  updateExportActionButton();

  try {
    const destination = zip
      ? await save({
          title: "Export images as ZIP",
          defaultPath: studioState.lastExportDir ? `${studioState.lastExportDir}/bgaway-images.zip` : "bgaway-images.zip",
          filters: [{ name: "ZIP archives", extensions: ["zip"] }],
        })
      : await open({
          directory: true,
          multiple: false,
          defaultPath: studioState.lastExportDir ?? undefined,
          title: "Choose a folder for exported images",
        });
    if (!destination || typeof destination !== "string") return;

    if (!zip) studioState.lastExportDir = destination;
    if (batch === studioState.batchItems) setBatchStatus(zip ? "Creating ZIP…" : "Exporting…");

    const options = {
      items: succeededItems.map((item) => ({
        sourcePath: item.sourcePath,
        resultPath: item.resultPath,
        appearance: item.edits ? batchImageAppearance(item.edits) : undefined,
      })),
      format: studioState.exportOptions.format,
      background: effectiveBackground(),
      backgroundImage: effectiveBackgroundImage(),
      ...effectParams(),
    };
    const failures = zip
      ? await tauriApi.saveBatchZip({ ...options, destination })
      : await tauriApi.saveBatchExport({ ...options, destinationDir: destination });

    const written = succeededItems.length - failures.length;
    const summary = `Exported ${written} image${written === 1 ? "" : "s"}${zip ? " as ZIP" : ""}`;
    if (failures.length === 0) {
      if (batch === studioState.batchItems) setBatchStatus(`${summary}.`, "success");
      showToast(`${summary}.`);
    } else if (batch === studioState.batchItems) {
      setBatchStatus(`${summary}. ${failures.length} failed.`, "error");
    }

    try {
      await revealItemInDir(destination);
    } catch {
      // non-fatal
    }
  } catch (err) {
    console.error("batch export failed:", err);
    showToast(readableError(err), true);
    if (batch === studioState.batchItems) setBatchStatus("Export failed.", "error");
  } finally {
    studioState.isBatchExporting = false;
    updateExportActionButton();
  }
}

export function closeBatchPreview() {
  previewDialog.close();
}

export function clearClosedBatchPreview() {
  if (previewDialog.open) return;
  previewItem = null;
  batchPreviewItem.setSnapshot(null);
  previewOriginal.onerror = null;
  previewOriginal.removeAttribute("src");
}

export function initBatchView(signal: AbortSignal) {
  previewDialog = document.getElementById("batchPreview") as HTMLDialogElement;
  previewOriginal = document.getElementById("batchPreviewOriginal") as HTMLImageElement;
  unlistenOnAbort(signal, modelDropdowns[1].subscribe(syncPreviewModel));

  void tauriApi.onBatchItemStarted((path) => {
    if (signal.aborted || !batchProgress.getSnapshot()) return;
    const item = studioState.batchItems.find((entry) => entry.sourcePath === path);
    if (!item || item.status !== "pending") return;
    markBatchItemStarted(item);
    if (previewItem === item) setPreviewStatus("");
  }).then((unlisten) => unlistenOnAbort(signal, unlisten))
    .catch((err) => console.warn("batch start listener failed:", err));

  void tauriApi.onBatchProgress((payload) => {
    if (signal.aborted || !batchProgress.getSnapshot() || retryingItem) return;
    applyBatchResult(payload);
    const done = studioState.batchItems.filter((i) => i.status === "done" || i.status === "failed").length;
    batchProgress.setSnapshot({ completed: done, total: studioState.batchItems.length });
    if (!workspaceControls.getSnapshot().cancellingBatch) setBatchStatus(`${done} of ${studioState.batchItems.length} processed`);
  }).then((unlisten) => unlistenOnAbort(signal, unlisten))
    .catch((err) => console.warn("batch progress listener failed:", err));

}

export function backFromBatch() {
  resetBatchWorkspace();
}

export async function processBatch() {
  const startBtn = document.getElementById("batchStartBtn") as HTMLButtonElement;
  const cancelBtn = document.getElementById("batchCancelBtn") as HTMLButtonElement;
  if (studioState.isBatchProcessing || studioState.isBatchExporting || studioState.batchItems.length === 0) return;

  const batch = studioState.batchItems;
  const previousStatuses = batch.map((item) => ({ status: item.status, error: item.error }));
  studioState.isBatchProcessing = true;
  updateWorkspaceControls({ batchStartDisabled: true });
  startBtn.classList.add("hidden");
  cancelBtn.classList.remove("hidden");
  studioState.batchItems.forEach((i) => (i.status = "pending"));
  renderBatchList();
  updateExportActionButton();
  batchProgress.setSnapshot({ completed: 0, total: batch.length });
  setBatchStatus(`0 of ${batch.length} processed`);

  try {
    const results = await tauriApi.processBatchImages(
      studioState.batchItems.map((i) => i.sourcePath),
      getSelectedModel(),
      Object.fromEntries(batch.flatMap(({ sourcePath, model }) => model ? [[sourcePath, model]] : [])),
    );

    if (batch !== studioState.batchItems) return;
    results.forEach(applyBatchResult);
    const succeeded = batch.filter((i) => i.status === "done").length;
    const failed = studioState.batchItems.filter((i) => i.status === "failed").length;
    if (results.length < studioState.batchItems.length) {
      setBatchStatus(`Cancelled after ${succeeded + failed} of ${studioState.batchItems.length}.`);
    } else {
      setBatchStatus(
        failed > 0 ? `Done — ${succeeded} succeeded, ${failed} failed.` : `Done — all ${succeeded} succeeded.`,
        failed > 0 ? "error" : "success",
      );
    }
  } catch (err) {
    if (batch !== studioState.batchItems) return;
    console.error("process_batch_images failed:", err);
    showToast(readableError(err), true);
    setBatchStatus("Batch processing failed.", "error");
  } finally {
    if (batch === studioState.batchItems) {
      batchProgress.setSnapshot(null);
      batch.forEach((item, index) => {
        if (item.status !== "pending" && item.status !== "processing") return;
        Object.assign(item, previousStatuses[index], { startedAt: undefined });
        updateBatchRow(item.sourcePath);
      });
      studioState.isBatchProcessing = false;
      startBtn.classList.remove("hidden");
      cancelBtn.classList.add("hidden");
      updateExportActionButton();
    }
  }
}

export async function cancelBatchProcessing() {
  updateWorkspaceControls({ cancellingBatch: true });
  setBatchStatus("Cancelling after the current image…");
  try {
    await tauriApi.abortProcessing();
  } finally {
    updateWorkspaceControls({ cancellingBatch: false });
  }
}
