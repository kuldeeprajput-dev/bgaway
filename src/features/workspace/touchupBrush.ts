import { createViewStore } from "../../state/viewStore";
import { tauriApi } from "../../services/tauriBridge";
import { studioState } from "../../state/studioState";
import type { BrushStroke, OverlayStroke } from "../../types/studio";
import { readableError, showToast } from "../../utils/format";
import { refreshResultPreview } from "../inspector/exportInspector";

let touchupBusy = false;
let touchupHistory: string[] = [];
let touchupRedo: string[] = [];
let pendingStrokes: BrushStroke[] = [];
let overlayStrokes: OverlayStroke[] = [];
let activeStroke: BrushStroke | null = null;
let activeOverlay: OverlayStroke | null = null;
let flushTimer: number | undefined;

let onSetStatus: ((msg: string, kind?: "" | "error" | "success") => void) | null = null;
let onShowResultFile: ((path: string) => Promise<void>) | null = null;
let onDisableCompare: (() => void) | null = null;

export function registerTouchupCallbacks(cbs: {
  setStatus: (msg: string, kind?: "" | "error" | "success") => void;
  showResultFile: (path: string) => Promise<void>;
  disableCompare: () => void;
}) {
  onSetStatus = cbs.setStatus;
  onShowResultFile = cbs.showResultFile;
  onDisableCompare = cbs.disableCompare;
}

export const brushView = createViewStore({
  active: false,
  erase: false,
  diameter: 30,
  undoDisabled: true,
  redoDisabled: true,
});

export function setBrushMode(erase: boolean) {
  brushView.setSnapshot({ ...brushView.getSnapshot(), erase });
}

export function setBrushDiameter(diameter: number) {
  const value = Math.max(6, Math.min(120, diameter));
  brushView.setSnapshot({ ...brushView.getSnapshot(), diameter: value });
}

function updateUndoButtons() {
  const painting = pendingStrokes.length > 0 || !!activeStroke;
  brushView.setSnapshot({
    ...brushView.getSnapshot(),
    undoDisabled: touchupBusy || (touchupHistory.length <= 1 && !painting),
    redoDisabled: touchupBusy || painting || touchupRedo.length === 0,
  });
}

export function positionTouchupCanvas() {
  const touchupCanvas = document.getElementById("touchupCanvas") as HTMLCanvasElement;
  const resultImg = document.getElementById("resultImg") as HTMLImageElement;
  touchupCanvas.style.left = `${resultImg.offsetLeft}px`;
  touchupCanvas.style.top = `${resultImg.offsetTop}px`;
  touchupCanvas.style.width = `${resultImg.offsetWidth}px`;
  touchupCanvas.style.height = `${resultImg.offsetHeight}px`;
  touchupCanvas.width = Math.max(1, resultImg.offsetWidth);
  touchupCanvas.height = Math.max(1, resultImg.offsetHeight);
  redrawOverlay();
}

function redrawOverlay() {
  const touchupCanvas = document.getElementById("touchupCanvas") as HTMLCanvasElement;
  const ctx = touchupCanvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, touchupCanvas.width, touchupCanvas.height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const stroke of overlayStrokes) {
    const color = stroke.erase ? "rgba(217, 92, 80, 0.58)" : "rgba(100, 168, 116, 0.58)";
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = stroke.width;
    if (stroke.points.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke.points[0][0], stroke.points[0][1], stroke.width / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(stroke.points[0][0], stroke.points[0][1]);
      for (const p of stroke.points.slice(1)) ctx.lineTo(p[0], p[1]);
      ctx.stroke();
    }
  }
}

export async function startTouchup() {
  if (!studioState.currentResultPath || studioState.isProcessing || studioState.touchupActive) return;

  if (onDisableCompare) onDisableCompare();
  studioState.touchupActive = true;
  touchupHistory = [studioState.currentResultPath];
  touchupRedo = [];
  pendingStrokes = [];
  overlayStrokes = [];
  activeStroke = null;
  activeOverlay = null;

  brushView.setSnapshot({ ...brushView.getSnapshot(), active: true });

  if (onShowResultFile) await onShowResultFile(studioState.currentResultPath);
  positionTouchupCanvas();
  updateUndoButtons();
  onSetStatus?.("Touch up: Restore brings back removed pixels; Erase removes kept pixels.");
}

export function endTouchup() {
  window.clearTimeout(flushTimer);
  studioState.touchupActive = false;
  touchupRedo = [];
  pendingStrokes = [];
  overlayStrokes = [];
  activeStroke = null;
  activeOverlay = null;
  brushView.setSnapshot({ ...brushView.getSnapshot(), active: false });
  document.getElementById("brushCursor")!.classList.add("hidden");
  redrawOverlay();
}

async function flushTouchups() {
  if (touchupBusy || pendingStrokes.length === 0 || !studioState.currentResultPath) return;

  touchupBusy = true;
  updateUndoButtons();
  const strokes = pendingStrokes;
  pendingStrokes = [];
  onSetStatus?.("Applying touch-up\u2026");
  try {
    const newPath = await tauriApi.applyBrushEdits(studioState.currentResultPath, strokes);
    touchupHistory.push(newPath);
    touchupRedo = [];
    studioState.currentResultPath = newPath;
    if (onShowResultFile) await onShowResultFile(newPath);
    overlayStrokes = [];
    redrawOverlay();
    onSetStatus?.("Touch up: keep painting, or press Done.");
  } catch (err) {
    console.error("apply_brush_edits failed:", err);
    showToast(readableError(err), true);
    onSetStatus?.("Touch-up failed.", "error");
    overlayStrokes = [];
    redrawOverlay();
  } finally {
    touchupBusy = false;
    updateUndoButtons();
  }
}

export async function finishTouchup() {
  if (!studioState.touchupActive) return;
  window.clearTimeout(flushTimer);
  while (touchupBusy) await new Promise((r) => window.setTimeout(r, 50));
  await flushTouchups();
  const changed = touchupHistory.length > 1;
  endTouchup();
  onSetStatus?.(changed ? "Touch-up applied." : "", changed ? "success" : "");
  void refreshResultPreview();
}

export async function undoTouchup() {
  if (!studioState.touchupActive || touchupBusy) return;
  if (pendingStrokes.length > 0) {
    window.clearTimeout(flushTimer);
    pendingStrokes = [];
    overlayStrokes = [];
    redrawOverlay();
    updateUndoButtons();
    return;
  }
  if (touchupHistory.length <= 1) return;
  touchupRedo.push(touchupHistory.pop()!);
  studioState.currentResultPath = touchupHistory[touchupHistory.length - 1];
  if (onShowResultFile) await onShowResultFile(studioState.currentResultPath);
  updateUndoButtons();
}

export async function redoTouchup() {
  if (!studioState.touchupActive || touchupBusy || touchupRedo.length === 0) return;
  const next = touchupRedo.pop()!;
  touchupHistory.push(next);
  studioState.currentResultPath = next;
  if (onShowResultFile) await onShowResultFile(next);
  updateUndoButtons();
}

export function initTouchupBrush(signal: AbortSignal) {
  const touchupCanvas = document.getElementById("touchupCanvas") as HTMLCanvasElement;
  const resultImg = document.getElementById("resultImg") as HTMLImageElement;
  const brushCursor = document.getElementById("brushCursor")!;

  touchupCanvas.addEventListener("pointerdown", (e) => {
    if (!studioState.touchupActive || touchupBusy || e.button !== 0) return;
    touchupCanvas.setPointerCapture(e.pointerId);

    const rect = touchupCanvas.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = (e.clientY - rect.top) / rect.height;
    const { diameter, erase } = brushView.getSnapshot();
    const radius = (diameter / 2 / studioState.zoom) * (resultImg.naturalWidth / Math.max(1, resultImg.offsetWidth));

    activeStroke = { erase, radius, points: [[fx * resultImg.naturalWidth, fy * resultImg.naturalHeight]] };
    activeOverlay = { erase, width: diameter / studioState.zoom, points: [[fx * touchupCanvas.width, fy * touchupCanvas.height]] };
    overlayStrokes.push(activeOverlay);
    window.clearTimeout(flushTimer);
    redrawOverlay();
    updateUndoButtons();
  }, { signal });

  touchupCanvas.addEventListener("pointermove", (e) => {
    brushCursor.classList.remove("hidden");
    brushCursor.style.left = `${e.clientX}px`;
    brushCursor.style.top = `${e.clientY}px`;

    if (!activeStroke || !activeOverlay || !touchupCanvas.hasPointerCapture(e.pointerId)) return;
    const rect = touchupCanvas.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = (e.clientY - rect.top) / rect.height;
    const cx = fx * touchupCanvas.width;
    const cy = fy * touchupCanvas.height;
    const last = activeOverlay.points[activeOverlay.points.length - 1];
    if (Math.hypot(cx - last[0], cy - last[1]) < 0.5) return;

    activeStroke.points.push([fx * resultImg.naturalWidth, fy * resultImg.naturalHeight]);
    activeOverlay.points.push([cx, cy]);
    redrawOverlay();
  }, { signal });

  const endStroke = () => {
    if (!activeStroke) return;
    pendingStrokes.push(activeStroke);
    activeStroke = null;
    activeOverlay = null;
    updateUndoButtons();
    window.clearTimeout(flushTimer);
    flushTimer = window.setTimeout(() => void flushTouchups(), 350);
  };

  touchupCanvas.addEventListener("pointerup", endStroke, { signal });
  touchupCanvas.addEventListener("pointercancel", endStroke, { signal });
  touchupCanvas.addEventListener("pointerleave", () => brushCursor.classList.add("hidden"), { signal });

  const observer = new ResizeObserver(() => {
    if (studioState.touchupActive) positionTouchupCanvas();
  });
  observer.observe(document.getElementById("resultFrame")!);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });

  window.addEventListener("keydown", (e) => {
    if (!studioState.touchupActive || document.querySelector("#settingsDrawer[open]")) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "TEXTAREA" || (target.tagName === "INPUT" && (target as HTMLInputElement).type !== "range"))) {
      return;
    }

    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === "z") {
      e.preventDefault();
      if (e.shiftKey) void redoTouchup();
      else void undoTouchup();
    } else if ((e.ctrlKey || e.metaKey) && key === "y") {
      e.preventDefault();
      void redoTouchup();
    } else if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    } else if (e.key === "[" || e.key === "]") {
      setBrushDiameter(brushView.getSnapshot().diameter + (e.key === "]" ? 6 : -6));
    } else if (key === "e") {
      setBrushMode(!brushView.getSnapshot().erase);
    }
  }, { signal });
}
