import { createViewStore } from "../../state/viewStore";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { tauriApi } from "../../services/tauriBridge";
import { loadExportOptions, loadPresets, saveExportOptions, storePresets, studioState } from "../../state/studioState";
import type { ExportFormat, ExportOptions, Hsv, Preset } from "../../types/studio";
import { hexToHsv, hsvToHex, normalizeHex } from "../../utils/color";
import { showToast } from "../../utils/format";
import { FORMAT_LABELS, SIZE_PRESETS } from "./presets";
import { createDropdown } from "../settings/dropdown";

const WHEEL_RADIUS = 80;

let hsv: Hsv = hexToHsv(studioState.exportOptions.color);
let previewTimer: number | undefined;
let previewRequestId = 0;

let onExportBtnUpdate: (() => void) | null = null;
let onShowResultFile: ((path: string) => Promise<void>) | null = null;
let onApplyZoom: (() => void) | null = null;

export function registerInspectorCallbacks(cbs: {
  updateExportButton: () => void;
  showResultFile: (path: string) => Promise<void>;
  applyZoom: () => void;
}) {
  onExportBtnUpdate = cbs.updateExportButton;
  onShowResultFile = cbs.showResultFile;
  onApplyZoom = cbs.applyZoom;
}

export function effectParams(opts = studioState.exportOptions) {
  const preset = SIZE_PRESETS.find((p) => p.key === opts.size);
  let canvasWidth: number | null = null;
  let canvasHeight: number | null = null;
  if (opts.size === "custom") {
    canvasWidth = opts.customW;
    canvasHeight = opts.customH;
  } else if (preset && preset.w > 0 && preset.h > 0) {
    canvasWidth = preset.w;
    canvasHeight = preset.h;
  }
  return {
    effects: {
      edge: opts.edge,
      grow: opts.grow,
      defringe: opts.defringe,
      canvasWidth,
      canvasHeight,
      padding: opts.padding,
      subjectSize: opts.subjectSize,
      subjectX: opts.subjectX,
      subjectY: opts.subjectY,
      shadow: opts.shadow,
      autoCrop: opts.autoCrop,
      brightness: opts.brightness,
      contrast: opts.contrast,
      saturation: opts.saturation,
      flipH: opts.flipH,
      flipV: opts.flipV,
      rotate: opts.rotate,
      outline: opts.outline,
      outlineColor: opts.outlineColor,
      gradient:
        opts.bgMode === "gradient"
          ? { from: opts.gradientFrom, to: opts.gradientTo, angle: opts.gradientAngle }
          : null,
      blurBg: opts.bgMode === "blur" ? opts.blurBg : 0,
    },
  };
}

export function hasResultEffects(opts = studioState.exportOptions): boolean {
  const e = effectParams(opts).effects;
  return (
    e.edge !== 0 ||
    e.grow !== 0 ||
    e.defringe !== 0 ||
    e.canvasWidth !== null ||
    e.shadow !== 0 ||
    e.autoCrop ||
    e.brightness !== 0 ||
    e.contrast !== 0 ||
    e.saturation !== 0 ||
    e.flipH ||
    e.flipV ||
    e.rotate !== 0 ||
    e.outline !== 0 ||
    e.blurBg !== 0
  );
}

export function effectiveBackground(opts = studioState.exportOptions): string | null {
  return opts.bgMode === "color" ? opts.color : null;
}

export function effectiveBackgroundImage(opts = studioState.exportOptions): string | null {
  return opts.bgMode === "image" ? opts.bgImagePath : null;
}

function previewBackground(): string | null {
  const opts = studioState.exportOptions;
  if (opts.bgMode === "color") return opts.color;
  if (effectiveBackgroundImage()) return null;
  if (opts.bgMode === "gradient" || opts.bgMode === "blur") return null;
  return opts.format === "jpg" ? "#ffffff" : null;
}

export async function refreshResultPreview() {
  const path = studioState.currentResultPath;
  if (!path || studioState.touchupActive) return;

  const requestId = ++previewRequestId;
  try {
    const shown = !hasResultEffects()
      ? path
      : await tauriApi.renderEffectPreview({
          resultPath: path,
          originalPath: studioState.currentImagePath,
          ...effectParams(),
        });
    if (requestId !== previewRequestId || studioState.currentResultPath !== path) return;
    if (onShowResultFile) await onShowResultFile(shown);
    if (onApplyZoom) onApplyZoom();
  } catch (err) {
    console.error("render_effect_preview failed:", err);
  }
}

export function scheduleResultPreview() {
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(() => void refreshResultPreview(), 250);
}

export const exportControls = createViewStore({
  options: { ...studioState.exportOptions },
  hsv,
  sizeRevision: 0,
});
export const hexDraft = createViewStore(studioState.exportOptions.color.toUpperCase());
export const exportSummary = createViewStore({
  label: "",
  transparent: true,
  color: "",
  image: "",
  size: "",
});

export function publishExportControls(resetSizeDrafts = false) {
  const { sizeRevision } = exportControls.getSnapshot();
  exportControls.setSnapshot({
    options: { ...studioState.exportOptions },
    hsv,
    sizeRevision: resetSizeDrafts ? sizeRevision + 1 : sizeRevision,
  });
}

export function updateExportUi(updateHexField = true) {
  const opts = studioState.exportOptions;
  publishExportControls(true);
  if (updateHexField && opts.bgMode === "color") hexDraft.setSnapshot(hsvToHex(hsv).toUpperCase());
  if (opts.size !== displayedSize) {
    displayedSize = opts.size;
    sizeDropdown.render(sizeOptions, displayedSize);
  }

  const gradient = opts.bgMode === "gradient"
    ? `linear-gradient(${opts.gradientAngle}deg, ${opts.gradientFrom}, ${opts.gradientTo})`
    : null;
  const backdropImage = effectiveBackgroundImage();
  const preview = previewBackground();
  const summaryColor = backdropImage
    ? "Image"
    : opts.bgMode === "color"
      ? opts.color.toUpperCase()
      : opts.bgMode === "gradient"
        ? "Gradient"
        : opts.bgMode === "blur"
          ? "Blurred"
          : preview
            ? "White"
            : "Transparent";
  const image = backdropImage ? `url("${convertFileSrc(backdropImage)}")` : (gradient ?? "");
  exportSummary.setSnapshot({
    label: `${FORMAT_LABELS[opts.format]} · ${summaryColor}`,
    transparent: !backdropImage && !gradient && preview === null && opts.bgMode !== "blur",
    color: preview ?? "",
    image,
    size: backdropImage ? "cover" : "",
  });
  onExportBtnUpdate?.();

  // Keep preview styling with canvas transforms and pointer-driven panning.
  const resultFrame = document.getElementById("resultFrame")!;
  const resultImg = document.getElementById("resultImg") as HTMLImageElement;
  const layered = !!backdropImage || !!gradient;
  resultFrame.classList.toggle("subject-draggable", opts.size !== "original");
  resultFrame.classList.toggle("checkerboard", !layered && preview === null);
  resultFrame.style.backgroundColor = layered ? "" : (preview ?? "");
  resultImg.style.backgroundImage = image;
  resultImg.style.backgroundSize = "cover";
  resultImg.style.backgroundPosition = "center";
}

export function wheelVisuals(color: Hsv) {
  const angle = (color.h * Math.PI) / 180;
  return {
    left: WHEEL_RADIUS + Math.sin(angle) * color.s * WHEEL_RADIUS,
    top: WHEEL_RADIUS - Math.cos(angle) * color.s * WHEEL_RADIUS,
    shade: 1 - color.v,
    value: Math.round(color.v * 100),
    gradient: `linear-gradient(to right, #000000, ${hsvToHex({ h: color.h, s: color.s, v: 1 })})`,
    color: hsvToHex(color),
  };
}

const sizeOptions = SIZE_PRESETS.map(({ key, label }) => ({ key, label }));
let displayedSize: string | undefined;
let selectedPresetName = "";

export const sizeDropdown = createDropdown("Output size", (size) => {
  studioState.exportOptions.size = size;
  saveExportOptions(studioState.exportOptions);
  updateExportUi();
  scheduleResultPreview();
});

export const presetDropdown = createDropdown("Saved presets", (name) => {
  const preset = loadPresets().find((p) => p.name === name);
  if (preset) applyPreset(preset);
  renderPresetSelect(name);
});

function renderPresetSelect(selectedName = "") {
  const presets = loadPresets();
  selectedPresetName = presets.some((preset) => preset.name === selectedName) ? selectedName : "";
  const items = presets.map(({ name }) => ({ key: name, label: name }));
  if (items.length > 0) items.unshift({ key: "", label: "Choose a preset" });
  presetDropdown.render(items, selectedPresetName);
}

function applyPreset(preset: Preset) {
  try {
    window.localStorage.setItem("cm-export-settings", JSON.stringify(preset.options));
  } catch {
    // fallback in memory below
  }
  Object.assign(studioState.exportOptions, loadExportOptions());
  hsv = hexToHsv(studioState.exportOptions.color);
  saveExportOptions(studioState.exportOptions);
  updateExportUi();
  scheduleResultPreview();
}

function setColorFromHsv() {
  studioState.exportOptions.color = hsvToHex(hsv);
  studioState.exportOptions.bgMode = "color";
  saveExportOptions(studioState.exportOptions);
  updateExportUi(false);
}

function setColorFromHex(hex: string) {
  hsv = hexToHsv(hex);
  studioState.exportOptions.color = hex;
  studioState.exportOptions.bgMode = "color";
  saveExportOptions(studioState.exportOptions);
  updateExportUi(false);
}

export function pickFromWheel(wheel: HTMLElement, clientX: number, clientY: number) {
  const rect = wheel.getBoundingClientRect();
  const radius = rect.width / 2;
  const dx = clientX - rect.left - radius;
  const dy = clientY - rect.top - radius;
  let h = (Math.atan2(dx, -dy) * 180) / Math.PI;
  if (h < 0) h += 360;
  hsv = { h, s: Math.min(1, Math.hypot(dx, dy) / radius), v: hsv.v };
  setColorFromHsv();
}

export function setColorValue(value: string) {
  hsv = { ...hsv, v: Number(value) / 100 };
  setColorFromHsv();
}

export function editHex(value: string) {
  hexDraft.setSnapshot(value);
  const digits = value.trim().replace(/^#/, "");
  if (digits.length !== 6) return;
  const hex = normalizeHex(digits);
  if (hex) setColorFromHex(hex);
}

export function finishHex(value: string) {
  const hex = normalizeHex(value);
  if (hex) setColorFromHex(hex);
  hexDraft.setSnapshot(studioState.exportOptions.color.toUpperCase());
}

export function chooseSwatch(value: string) {
  const hex = normalizeHex(value);
  if (!hex) return;
  setColorFromHex(hex);
  hexDraft.setSnapshot(hex.toUpperCase());
}

export function selectExportFormat(format: ExportFormat) {
  studioState.exportOptions.format = format;
  saveExportOptions(studioState.exportOptions);
  updateExportUi();
  if (format === "jpg") {
    showToast("JPG doesn’t support transparency. White is the default background.", false, "bottom-right");
  }
}

export function selectBackground(mode: ExportOptions["bgMode"]) {
  studioState.exportOptions.bgMode = mode;
  saveExportOptions(studioState.exportOptions);
  updateExportUi();
  scheduleResultPreview();
}

export async function chooseBackgroundImage() {
  try {
    const selected = await open({
      multiple: false,
      title: "Choose a background picture",
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "bmp", "gif"] }],
    });
    if (typeof selected !== "string") return;
    studioState.exportOptions.bgImagePath = selected;
    studioState.exportOptions.bgMode = "image";
    saveExportOptions(studioState.exportOptions);
    updateExportUi();
  } catch (err) {
    console.error("background image dialog failed:", err);
  }
}

export async function pickScreenColor() {
  try {
    const result = await new (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex?: string }> } }).EyeDropper().open();
    if (result.sRGBHex) chooseSwatch(result.sRGBHex);
  } catch {
    // cancelled
  }
}

type EffectSlider = "edge" | "shadow" | "grow" | "defringe" | "blurBg" | "outline"
  | "brightness" | "contrast" | "saturation" | "subjectSize" | "padding" | "subjectX" | "subjectY";

export function setEffectSlider(key: EffectSlider, value: string) {
  studioState.exportOptions[key] = Number(value);
  saveExportOptions(studioState.exportOptions);
  publishExportControls();
  scheduleResultPreview();
}

export function resetEdge() {
  setEffectSlider("edge", "0");
}

function updatePreviewOptions(changes: Partial<ExportOptions>) {
  Object.assign(studioState.exportOptions, changes);
  saveExportOptions(studioState.exportOptions);
  updateExportUi();
  scheduleResultPreview();
}

export function resetColorAdjustments() {
  updatePreviewOptions({ brightness: 0, contrast: 0, saturation: 0 });
}

export function resetSubject() {
  updatePreviewOptions({ subjectSize: 100, padding: 6, subjectX: 0, subjectY: 0 });
}

export function setGradientColor(key: "gradientFrom" | "gradientTo", value: string) {
  studioState.exportOptions[key] = normalizeHex(value) ?? studioState.exportOptions[key];
  saveExportOptions(studioState.exportOptions);
  updateExportUi();
}

export function setGradientAngle(value: string) {
  studioState.exportOptions.gradientAngle = Number(value);
  saveExportOptions(studioState.exportOptions);
  updateExportUi();
}

export function setOutlineColor(value: string) {
  studioState.exportOptions.outlineColor = normalizeHex(value) ?? studioState.exportOptions.outlineColor;
  saveExportOptions(studioState.exportOptions);
  scheduleResultPreview();
}

export function setAutoCrop(on: boolean) {
  updatePreviewOptions({ autoCrop: on });
}

export function flipImage(axis: "flipH" | "flipV") {
  updatePreviewOptions({ [axis]: !studioState.exportOptions[axis] });
}

export function rotateImage() {
  updatePreviewOptions({ rotate: (studioState.exportOptions.rotate + 1) % 4 });
}

export function setCustomSize(key: "customW" | "customH", value: string) {
  const size = Math.round(Number(value));
  if (!Number.isFinite(size) || size < 1) return;
  updatePreviewOptions({ [key]: Math.min(10000, size) });
}

export function savePreset(value: string) {
  const name = value.trim();
  if (!name) {
    showToast("Type a name for the preset first.", true);
    return false;
  }
  const list = loadPresets().filter((preset) => preset.name.toLowerCase() !== name.toLowerCase());
  list.push({ name, options: JSON.parse(JSON.stringify(studioState.exportOptions)) });
  storePresets(list);
  renderPresetSelect(name);
  showToast(`Saved preset "${name}".`);
  return true;
}

export function deletePreset() {
  const name = selectedPresetName;
  if (!name) {
    showToast("Choose a preset to delete first.", true);
    return;
  }
  storePresets(loadPresets().filter((preset) => preset.name !== name));
  renderPresetSelect();
  showToast(`Deleted preset "${name}".`);
}

export function initExportInspector() {
  renderPresetSelect();
  updateExportUi();
}
