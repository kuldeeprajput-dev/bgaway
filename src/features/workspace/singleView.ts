import { updateWorkspaceControls } from "../../state/workspaceView";
import { createStatusView, type StatusKind } from "../../ui/StatusText";
import { getSelectedModel } from "../settings/settingsDrawer";
import { closeEditIfOpen, setExportOptionsOpen, shellView, showWorkspace } from "../appShell";
import { convertFileSrc } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { tauriApi } from "../../services/tauriBridge";
import { saveExportOptions, studioState } from "../../state/studioState";
import { extOf, fileNameOf, fileStemOf, readableError, showToast, SUPPORTED_EXTENSIONS } from "../../utils/format";
import { FORMAT_DIALOG_NAMES, FORMAT_LABELS } from "../inspector/presets";
import {
  effectiveBackground,
  effectiveBackgroundImage,
  effectParams,
  hasResultEffects,
  publishExportControls,
  refreshResultPreview,
  registerInspectorCallbacks,
} from "../inspector/exportInspector";
import { endTouchup, finishTouchup, registerTouchupCallbacks, startTouchup } from "./touchupBrush";

const MIN_ZOOM = 1;
const MAX_ZOOM = 16;

export const singleStatus = createStatusView();

export function setStatus(message: string, kind: StatusKind = "") {
  singleStatus.show(message, kind);
}

export function applyZoom() {
  const originalImg = document.getElementById("originalImg") as HTMLImageElement;
  const resultImg = document.getElementById("resultImg") as HTMLImageElement;
  const touchupCanvas = document.getElementById("touchupCanvas") as HTMLCanvasElement;
  const compareImg = document.getElementById("compareImg") as HTMLImageElement;
  const zoomResetBtn = document.getElementById("zoomResetBtn")!;
  const originalFrame = document.getElementById("originalFrame")!;
  const resultFrame = document.getElementById("resultFrame")!;

  const t = `translate(${studioState.panX}px, ${studioState.panY}px) scale(${studioState.zoom})`;
  originalImg.style.transform = t;
  resultImg.style.transform = t;
  touchupCanvas.style.transform = t;
  compareImg.style.transform = t;
  zoomResetBtn.textContent = studioState.zoom === 1 ? "1:1" : `${Math.round(studioState.zoom * 100)}%`;
  originalFrame.classList.toggle("zoomed", studioState.zoom > 1);
  resultFrame.classList.toggle("zoomed", studioState.zoom > 1);
}

export function resetZoom() {
  studioState.zoom = 1;
  studioState.panX = 0;
  studioState.panY = 0;
  applyZoom();
}

function setZoom(next: number, anchorX = 0, anchorY = 0) {
  const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
  if (clamped === studioState.zoom) return;
  const ratio = clamped / studioState.zoom;
  studioState.panX = anchorX - (anchorX - studioState.panX) * ratio;
  studioState.panY = anchorY - (anchorY - studioState.panY) * ratio;
  studioState.zoom = clamped;
  if (studioState.zoom === 1) {
    studioState.panX = 0;
    studioState.panY = 0;
  }
  applyZoom();
}

export function showResultFile(path: string): Promise<void> {
  const resultImg = document.getElementById("resultImg") as HTMLImageElement;
  return new Promise((resolve) => {
    resultImg.onload = () => {
      resultImg.onload = null;
      resolve();
    };
    resultImg.onerror = () => {
      resultImg.onerror = null;
      resolve();
    };
    resultImg.src = `${convertFileSrc(path)}?t=${Date.now()}`;
  });
}

export function setCompare(on: boolean) {
  const compareImg = document.getElementById("compareImg") as HTMLImageElement;
  const compareSlider = document.getElementById("compareSlider") as HTMLInputElement;
  const originalImg = document.getElementById("originalImg") as HTMLImageElement;

  studioState.compareActive = on && !!studioState.currentResultPath;
  updateWorkspaceControls({ compare: studioState.compareActive });
  if (studioState.compareActive) {
    compareImg.src = originalImg.src;
    compareImg.style.clipPath = `inset(0 ${100 - Number(compareSlider.value)}% 0 0)`;
    applyZoom();
  }
}

export function updateExportActionButton() {
  if (studioState.mode === "batch") {
    const hasResults = studioState.batchItems.some((item) => item.status === "done" && item.resultPath);
    const busy = studioState.isBatchProcessing || studioState.isBatchExporting;
    const disabled = !hasResults || busy;
    updateWorkspaceControls({
      exportLabel: "Export All",
      exportDisabled: disabled,
      exportZipDisabled: disabled,
      batchStartDisabled: busy,
      batchPreviewAgainDisabled: busy,
      batchBackDisabled: studioState.isBatchProcessing,
    });
  } else {
    updateWorkspaceControls({
      exportLabel: `Export ${FORMAT_LABELS[studioState.exportOptions.format]}`,
      exportDisabled: !studioState.currentResultPath || studioState.isProcessing,
    });
  }
}

function setResultActionsEnabled(enabled: boolean) {
  updateWorkspaceControls({ resultActionsEnabled: enabled, copyDisabled: !enabled });
  updateExportActionButton();
  if (!enabled) {
    setCompare(false);
    if (studioState.touchupActive) endTouchup();
    void tauriApi.resetBrushEdits().catch(() => {});
  }
}

export function resetWorkspace() {
  resetZoom();
  studioState.mode = "home";
  studioState.currentImagePath = null;
  studioState.currentImageWidth = 0;
  studioState.currentImageHeight = 0;
  studioState.currentResultPath = null;
  studioState.isProcessing = false;

  const originalImg = document.getElementById("originalImg") as HTMLImageElement;
  const resultImg = document.getElementById("resultImg") as HTMLImageElement;
  originalImg.src = "";
  resultImg.src = "";
  resultImg.classList.add("hidden");
  document.getElementById("resultPlaceholder")!.classList.remove("hidden");
  document.getElementById("processingOverlay")!.classList.add("hidden");

  setResultActionsEnabled(false);
  const removeBgBtn = document.getElementById("removeBgBtn") as HTMLButtonElement;
  updateWorkspaceControls({ removeDisabled: false });
  removeBgBtn.classList.remove("hidden");
  document.getElementById("cancelBtn")!.classList.add("hidden");
  setStatus("");

  showWorkspace("home");
}

export async function loadImageFromPath(path: string) {
  if (studioState.isBatchProcessing) {
    showToast("Cancel the current batch before opening another image.");
    return;
  }
  const ext = extOf(path);
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    showToast(`Unsupported file type: .${ext || "?"}. Use PNG, JPG, or WebP.`, true);
    return;
  }

  setStatus("Loading image…");
  try {
    const info = await tauriApi.openSourceImage(path);
    studioState.mode = "single";
    studioState.currentImagePath = info.path;
    studioState.currentImageWidth = info.width;
    studioState.currentImageHeight = info.height;
    studioState.currentResultPath = null;

    const originalImg = document.getElementById("originalImg") as HTMLImageElement;
    const resultImg = document.getElementById("resultImg") as HTMLImageElement;
    resultImg.src = "";
    resetZoom();

    const loadedPath = info.path;
    originalImg.onerror = async () => {
      originalImg.onerror = null;
      if (studioState.currentImagePath !== loadedPath) return;
      try {
        const previewPath = await tauriApi.createFallbackPreview(loadedPath);
        if (studioState.currentImagePath === loadedPath) originalImg.src = convertFileSrc(previewPath);
      } catch (err) {
        console.error("create_fallback_preview failed:", err);
        showToast("Couldn't show a preview of this image, but you can still extract its subject.", true);
      }
    };
    originalImg.src = convertFileSrc(info.path);
    resultImg.classList.add("hidden");
    document.getElementById("resultPlaceholder")!.classList.remove("hidden");

    document.getElementById("fileName")!.textContent = fileNameOf(info.path);
    document.getElementById("fileDims")!.textContent = `${info.width} × ${info.height}`;

    setResultActionsEnabled(false);
    updateWorkspaceControls({ removeDisabled: false });
    setStatus("");
    showWorkspace("single");
  } catch (err) {
    console.error("open_source_image failed:", err);
    showToast(readableError(err), true);
    setStatus("Failed to load image.", "error");
  }
}

export async function runSingleExport() {
  if (!studioState.currentResultPath || !studioState.currentImagePath || studioState.isProcessing) return;

  studioState.isProcessing = true;
  updateWorkspaceControls({ removeDisabled: true });

  const baseName = fileStemOf(studioState.currentImagePath);
  const format = studioState.exportOptions.format;

  try {
    const destination = await save({
      defaultPath: studioState.lastExportDir
        ? `${studioState.lastExportDir}/${baseName}-bgaway.${format}`
        : `${baseName}-bgaway.${format}`,
      filters: [{ name: FORMAT_DIALOG_NAMES[format], extensions: [format] }],
    });
    if (!destination) return;

    const dir = destination.slice(0, Math.max(destination.lastIndexOf("\\"), destination.lastIndexOf("/")));
    if (dir) studioState.lastExportDir = dir;

    setStatus("Exporting…");
    const info = await tauriApi.saveExportedImage({
      originalPath: studioState.currentImagePath,
      resultPath: studioState.currentResultPath,
      destination,
      format,
      background: effectiveBackground(),
      backgroundImage: effectiveBackgroundImage(),
      ...effectParams(),
    });

    const exportedKb = Math.round(info.exportedSizeBytes / 1024);
    const sizeNote =
      info.originalSizeBytes != null
        ? `${exportedKb} KB (original ${Math.round(info.originalSizeBytes / 1024)} KB)`
        : `${exportedKb} KB`;

    setStatus(`Saved to ${destination} \u00b7 ${sizeNote}`, "success");
    showToast(`Exported \u00b7 ${sizeNote}`);

    try {
      await revealItemInDir(destination);
    } catch {
      // non-fatal
    }
  } catch (err) {
    console.error("save_exported_image failed:", err);
    showToast(readableError(err), true);
    setStatus("Export failed.", "error");
  } finally {
    studioState.isProcessing = false;
    updateWorkspaceControls({ removeDisabled: false });
    updateExportActionButton();
  }
}

export function backFromSingle() {
  if (!closeEditIfOpen()) resetWorkspace();
}

export function zoomIn() { setZoom(studioState.zoom * 1.5); }
export function zoomOut() { setZoom(studioState.zoom / 1.5); }

export async function removeBackground() {
  const removeBgBtn = document.getElementById("removeBgBtn") as HTMLButtonElement;
  const cancelBtn = document.getElementById("cancelBtn") as HTMLButtonElement;
  const resultImg = document.getElementById("resultImg") as HTMLImageElement;
  if (!studioState.currentImagePath || studioState.isProcessing) return;

  studioState.isProcessing = true;
  updateWorkspaceControls({ removeDisabled: true });
  removeBgBtn.classList.add("hidden");
  cancelBtn.classList.remove("hidden");
  setResultActionsEnabled(false);
  document.getElementById("resultPlaceholder")!.classList.add("hidden");
  resultImg.classList.add("hidden");
  document.getElementById("processingOverlay")!.classList.remove("hidden");
  document.getElementById("processingLabel")!.textContent = "Extracting subject…";
  setStatus("Processing…");

  try {
    const result = await tauriApi.processSingleImage(studioState.currentImagePath, getSelectedModel());
    studioState.currentResultPath = result.resultPath;
    resultImg.src = `${convertFileSrc(result.resultPath)}?t=${Date.now()}`;
    resultImg.classList.remove("hidden");
    document.getElementById("resultPlaceholder")!.classList.add("hidden");
    if (hasResultEffects()) void refreshResultPreview();

    setResultActionsEnabled(true);
    setStatus(`Done in ${(result.elapsedMs / 1000).toFixed(1)}s`, "success");
  } catch (err) {
    const message = readableError(err);
    if (message === "Cancelled.") {
      setStatus("Cancelled.");
    } else {
      console.error("process_single_image failed:", err);
      showToast(message, true);
      setStatus("Extraction failed.", "error");
    }
    document.getElementById("resultPlaceholder")!.classList.remove("hidden");
  } finally {
    studioState.isProcessing = false;
    updateWorkspaceControls({ removeDisabled: false });
    removeBgBtn.classList.remove("hidden");
    cancelBtn.classList.add("hidden");
    document.getElementById("processingOverlay")!.classList.add("hidden");
    updateExportActionButton();
  }
}

export async function cancelSingleProcessing() {
  updateWorkspaceControls({ cancellingSingle: true });
  document.getElementById("processingLabel")!.textContent = "Cancelling…";
  try {
    await tauriApi.abortProcessing();
  } finally {
    updateWorkspaceControls({ cancellingSingle: false });
  }
}

export async function copyResult() {
  if (!studioState.currentResultPath || studioState.isProcessing) return;
  updateWorkspaceControls({ copyDisabled: true });
  setStatus("Copying…");
  try {
    const bytes = await tauriApi.renderClipboardPng({
      resultPath: studioState.currentResultPath,
      originalPath: studioState.currentImagePath,
      background: effectiveBackground(),
      backgroundImage: effectiveBackgroundImage(),
      ...effectParams(),
    });
    const blob = new Blob([bytes], { type: "image/png" });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    setStatus("Copied to clipboard.", "success");
    showToast("Copied to clipboard.", false, "bottom-right");
  } catch (err) {
    console.error("copy failed:", err);
    showToast(readableError(err), true);
    setStatus("Couldn't copy to clipboard.", "error");
  } finally {
    updateWorkspaceControls({ copyDisabled: !studioState.currentResultPath });
  }
}

let switchingTool = false;
async function toggleTool(tool: "compare" | "touchup" | "format", opening: boolean) {
  if (switchingTool) return;
  switchingTool = true;
  const mode = studioState.mode;
  try {
    setCompare(false);
    setExportOptionsOpen(false);
    if (studioState.touchupActive) await finishTouchup();
    if (!opening || studioState.mode !== mode) return;
    if (tool === "compare") setCompare(true);
    else if (tool === "touchup") await startTouchup();
    else setExportOptionsOpen(true);
  } finally {
    switchingTool = false;
  }
}

export function toggleCompare() { return toggleTool("compare", !studioState.compareActive); }
export function toggleTouchup() { return toggleTool("touchup", !studioState.touchupActive); }
export function toggleFormat() { return toggleTool("format", !shellView.getSnapshot().exportOptionsOpen); }

export function initSingleView(signal: AbortSignal) {
  registerInspectorCallbacks({
    updateExportButton: updateExportActionButton,
    showResultFile,
    applyZoom,
  });

  registerTouchupCallbacks({
    setStatus,
    showResultFile,
    disableCompare: () => setCompare(false),
  });

  const removeBgBtn = document.getElementById("removeBgBtn") as HTMLButtonElement;
  const cancelBtn = document.getElementById("cancelBtn") as HTMLButtonElement;
  const resultImg = document.getElementById("resultImg") as HTMLImageElement;

  // Compare slider
  const compareImg = document.getElementById("compareImg") as HTMLImageElement;
  const compareSlider = document.getElementById("compareSlider") as HTMLInputElement;
  compareSlider.addEventListener("input", () => {
    compareImg.style.clipPath = `inset(0 ${100 - Number(compareSlider.value)}% 0 0)`;
  }, { signal });

  // Subject drag-to-reposition inside Result preview
  let subjectDrag: { startX: number; startY: number; baseX: number; baseY: number; width: number; height: number } | null = null;
  resultImg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || studioState.touchupActive || studioState.compareActive || studioState.zoom !== 1) return;
    if (studioState.exportOptions.size === "original" || !studioState.currentResultPath || studioState.isProcessing) return;
    e.preventDefault();
    resultImg.setPointerCapture(e.pointerId);
    subjectDrag = {
      startX: e.clientX,
      startY: e.clientY,
      baseX: studioState.exportOptions.subjectX,
      baseY: studioState.exportOptions.subjectY,
      width: Math.max(1, resultImg.offsetWidth),
      height: Math.max(1, resultImg.offsetHeight),
    };
  }, { signal });
  resultImg.addEventListener("pointermove", (e) => {
    if (!subjectDrag || !resultImg.hasPointerCapture(e.pointerId)) return;
    const d = subjectDrag;
    const x = Math.max(-100, Math.min(100, Math.round(d.baseX + ((e.clientX - d.startX) / (d.width / 2)) * 100)));
    const y = Math.max(-100, Math.min(100, Math.round(d.baseY + ((e.clientY - d.startY) / (d.height / 2)) * 100)));
    studioState.exportOptions.subjectX = x;
    studioState.exportOptions.subjectY = y;
    publishExportControls();
    const shiftX = ((x - d.baseX) / 100) * (d.width / 2);
    const shiftY = ((y - d.baseY) / 100) * (d.height / 2);
    resultImg.style.transform = `translate(${shiftX}px, ${shiftY}px)`;
  }, { signal });
  const endSubjectDrag = () => {
    if (!subjectDrag) return;
    subjectDrag = null;
    saveExportOptions(studioState.exportOptions);
    void refreshResultPreview();
  };
  resultImg.addEventListener("pointerup", endSubjectDrag, { signal });
  resultImg.addEventListener("pointercancel", endSubjectDrag, { signal });
  resultImg.addEventListener("dragstart", (e) => e.preventDefault(), { signal });

  // Zoom & Pan
  const originalFrame = document.getElementById("originalFrame")!;
  const resultFrame = document.getElementById("resultFrame")!;
  for (const frame of [originalFrame, resultFrame]) {
    frame.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = frame.getBoundingClientRect();
        setZoom(studioState.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2);
      },
      { signal, passive: false },
    );
    frame.addEventListener("dblclick", () => {
      if (!studioState.touchupActive) resetZoom();
    }, { signal });

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startPanX = 0;
    let startPanY = 0;
    frame.addEventListener("mousedown", (e) => {
      if (studioState.zoom <= 1 || studioState.touchupActive) return;
      if ((e.target as HTMLElement).id === "compareSlider") return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      startPanX = studioState.panX;
      startPanY = studioState.panY;
      frame.classList.add("panning");
      e.preventDefault();
    }, { signal });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      studioState.panX = startPanX + (e.clientX - startX);
      studioState.panY = startPanY + (e.clientY - startY);
      applyZoom();
    }, { signal });
    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false;
      frame.classList.remove("panning");
    }, { signal });
  }

  // Keyboard shortcuts for workspace
  window.addEventListener("keydown", (e) => {
    if (document.body.dataset.page !== "editor" || document.querySelector("dialog[open]")) return;
    const target = e.target as HTMLElement | null;
    if (e.key === "Escape" && shellView.getSnapshot().exportOptionsOpen) {
      setExportOptionsOpen(false);
      document.getElementById("exportOptionsBtn")!.focus();
      return;
    }
    if (e.key === "Escape" && !studioState.touchupActive && closeEditIfOpen(true)) return;
    if (target?.closest("input, textarea, select") || (e.key === "Enter" && target?.closest("button"))) return;
    if (e.key === "Enter") {
      if (studioState.touchupActive) return;
      if (studioState.mode === "single" && !removeBgBtn.disabled) removeBgBtn.click();
      else if (studioState.mode === "batch") {
        const batchStartBtn = document.getElementById("batchStartBtn") as HTMLButtonElement;
        if (!batchStartBtn.disabled) batchStartBtn.click();
      }
    } else if (e.key === "Escape") {
      if (studioState.touchupActive) {
        void finishTouchup();
      } else if (studioState.isProcessing && !cancelBtn.classList.contains("hidden")) {
        cancelBtn.click();
      } else if (studioState.isBatchProcessing) {
        document.getElementById("batchCancelBtn")!.click();
      } else if (studioState.mode === "single") {
        resetWorkspace();
      } else if (studioState.mode === "batch") {
        document.getElementById("batchBackBtn")!.click();
      }
    }
  }, { signal });
}
