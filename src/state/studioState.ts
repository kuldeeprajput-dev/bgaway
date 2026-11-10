import type { BatchItem, ExportOptions, Preset } from "../types/studio";
import { isExportFormat, SIZE_PRESETS } from "../features/inspector/presets";
import { normalizeHex } from "../utils/color";
import { clampInt } from "../utils/format";

export const STORAGE_KEYS = {
  exportOptions: "cm-export-settings",
  presets: "cm-saved-presets",
  themeChoice: "cm-color-mode",
  activeTheme: "cm-active-theme",
  savedThemes: "cm-saved-themes",
  gpuMode: "cm-gpu-pref",
  selectedModel: "cm-selected-model",
} as const;

export function defaultExportOptions(): ExportOptions {
  return {
    format: "png",
    bgMode: "transparent",
    color: "#ffffff",
    bgImagePath: null,
    edge: 0,
    size: "original",
    shadow: 0,
    defringe: 0,
    grow: 0,
    autoCrop: false,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    flipH: false,
    flipV: false,
    rotate: 0,
    outline: 0,
    outlineColor: "#ffffff",
    gradientFrom: "#df7443",
    gradientTo: "#2d2a26",
    gradientAngle: 135,
    blurBg: 50,
    customW: 1080,
    customH: 1080,
    padding: 6,
    subjectSize: 100,
    subjectX: 0,
    subjectY: 0,
  };
}

export function loadExportOptions(): ExportOptions {
  const fallback = defaultExportOptions();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.exportOptions);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const format = parsed.format === "jpeg" ? "jpg" : parsed.format;
    return {
      format: isExportFormat(format) ? format : fallback.format,
      bgMode:
        parsed.bgMode === "color" ||
        parsed.bgMode === "image" ||
        parsed.bgMode === "gradient" ||
        parsed.bgMode === "blur"
          ? parsed.bgMode
          : "transparent",
      color: normalizeHex(parsed.color) ?? fallback.color,
      bgImagePath: typeof parsed.bgImagePath === "string" && parsed.bgImagePath ? parsed.bgImagePath : null,
      edge: clampInt(parsed.edge, -100, 100, 0),
      size: SIZE_PRESETS.some((p) => p.key === parsed.size) ? parsed.size : "original",
      shadow: clampInt(parsed.shadow, 0, 100, 0),
      defringe: clampInt(parsed.defringe, 0, 100, 0),
      grow: clampInt(parsed.grow, -100, 100, 0),
      autoCrop: parsed.autoCrop === true,
      brightness: clampInt(parsed.brightness, -100, 100, 0),
      contrast: clampInt(parsed.contrast, -100, 100, 0),
      saturation: clampInt(parsed.saturation, -100, 100, 0),
      flipH: parsed.flipH === true,
      flipV: parsed.flipV === true,
      rotate: clampInt(parsed.rotate, 0, 3, 0),
      outline: clampInt(parsed.outline, 0, 100, 0),
      outlineColor: normalizeHex(parsed.outlineColor) ?? fallback.outlineColor,
      gradientFrom: normalizeHex(parsed.gradientFrom) ?? fallback.gradientFrom,
      gradientTo: normalizeHex(parsed.gradientTo) ?? fallback.gradientTo,
      gradientAngle: clampInt(parsed.gradientAngle, 0, 360, 135),
      blurBg: clampInt(parsed.blurBg, 5, 100, 50),
      customW: clampInt(parsed.customW, 1, 10000, 1080),
      customH: clampInt(parsed.customH, 1, 10000, 1080),
      padding: clampInt(parsed.padding, 0, 30, 6),
      subjectSize: clampInt(parsed.subjectSize, 20, 200, 100),
      subjectX: clampInt(parsed.subjectX, -100, 100, 0),
      subjectY: clampInt(parsed.subjectY, -100, 100, 0),
    };
  } catch {
    return fallback;
  }
}

export function saveExportOptions(options: ExportOptions) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.exportOptions, JSON.stringify(options));
  } catch (err) {
    console.warn("couldn't save export options:", err);
  }
}

export function loadPresets(): Preset[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.presets);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((p) => p && typeof p.name === "string" && p.options && typeof p.options === "object")
      : [];
  } catch {
    return [];
  }
}

export function storePresets(list: Preset[]) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.presets, JSON.stringify(list));
  } catch (err) {
    console.warn("couldn't save presets:", err);
  }
}

export const studioState = {
  mode: "home" as "home" | "single" | "batch",
  currentImagePath: null as string | null,
  currentImageWidth: 0,
  currentImageHeight: 0,
  currentResultPath: null as string | null,
  isProcessing: false,
  lastExportDir: null as string | null,
  batchItems: [] as BatchItem[],
  isBatchProcessing: false,
  isBatchExporting: false,
  touchupActive: false,
  compareActive: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  exportOptions: loadExportOptions(),
};
