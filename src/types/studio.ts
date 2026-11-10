export interface LoadedImageInfo {
  path: string;
  width: number;
  height: number;
}

export interface RemoveBackgroundResult {
  resultPath: string;
  width: number;
  height: number;
  elapsedMs: number;
}

export interface ExportInfo {
  originalSizeBytes: number | null;
  exportedSizeBytes: number;
}

export interface ModelAvailability {
  key: string;
  available: boolean;
  sizeMb: number | null;
  description: string;
  name?: string | null;
}

export type BatchItemResult =
  | {
      status: "success";
      sourcePath: string;
      resultPath: string;
      width: number;
      height: number;
      elapsedMs: number;
    }
  | {
      status: "failed";
      sourcePath: string;
      error: string;
    };

export interface BatchItem {
  sourcePath: string;
  fileName: string;
  status: "pending" | "processing" | "done" | "failed";
  resultPath?: string;
  error?: string;
  thumbPath?: string;
  model?: string;
  attempts?: number;
  startedAt?: number;
  elapsedMs?: number;
  edits?: Partial<Omit<ExportOptions, "format">>;
}

export type ExportFormat = "png" | "jpg" | "webp";
export type BackgroundMode = "transparent" | "color" | "image" | "gradient" | "blur";

export interface ExportOptions {
  format: ExportFormat;
  bgMode: BackgroundMode;
  color: string;
  bgImagePath: string | null;
  edge: number;
  size: string;
  shadow: number;
  defringe: number;
  grow: number;
  autoCrop: boolean;
  brightness: number;
  contrast: number;
  saturation: number;
  flipH: boolean;
  flipV: boolean;
  rotate: number;
  outline: number;
  outlineColor: string;
  gradientFrom: string;
  gradientTo: string;
  gradientAngle: number;
  blurBg: number;
  customW: number;
  customH: number;
  padding: number;
  subjectSize: number;
  subjectX: number;
  subjectY: number;
}

export interface Preset {
  name: string;
  options: ExportOptions;
}

export interface SizePreset {
  key: string;
  label: string;
  w: number;
  h: number;
}

export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export interface BrushStroke {
  erase: boolean;
  radius: number;
  points: [number, number][];
}

export interface OverlayStroke {
  erase: boolean;
  width: number;
  points: [number, number][];
}

export interface CustomModelInfo {
  id: string;
  name: string;
  description: string;
  file: string;
  kind: string;
  inputSize: number;
}

export interface GpuAdapterInfo {
  name: string;
  dedicated: boolean;
  memoryMb: number;
}

export interface GpuStatus {
  technology: string | null;
  experimental: boolean;
  mode: "auto" | "on" | "off";
  usingGpu: boolean;
  card: string | null;
  adapters: GpuAdapterInfo[];
  lastBackend: string | null;
}

export type GpuMode = "auto" | "on" | "off";
export type ThemeChoice = "dark" | "light" | "system";
export type ThemeBase = "dark" | "light";
export type ThemeFit = "cover" | "contain" | "tile";

export interface ThemeColors {
  accent: string;
  background: string;
  panel: string;
  text: string;
}

export interface ThemeDef extends ThemeColors {
  name: string;
  base: ThemeBase;
  /** Colors for the other appearance mode, when explicitly defined. */
  alternate?: ThemeColors;
  image: string | null;
  fit: ThemeFit;
  blur: number;
  dim: number;
  seeThrough: number;
}

export interface UpdateInfo {
  current: string;
  latest: string;
  updateAvailable: boolean;
  url: string;
}

export interface BundledModelStatus {
  key: string;
  installed: boolean;
  downloaded: boolean;
}

export interface ModelDownloadProgress {
  key: string;
  phase: "starting" | "downloading" | "verifying" | "done";
  downloaded: number;
  total: number;
}
