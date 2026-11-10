import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  BatchItemResult,
  BrushStroke,
  BundledModelStatus,
  CustomModelInfo,
  ExportInfo,
  GpuMode,
  GpuStatus,
  LoadedImageInfo,
  ModelAvailability,
  ModelDownloadProgress,
  RemoveBackgroundResult,
  UpdateInfo,
} from "../types/studio";

export const tauriApi = {
  openSourceImage: (path: string) => invoke<LoadedImageInfo>("open_source_image", { path }),

  processSingleImage: (path: string, model: string | null) =>
    invoke<RemoveBackgroundResult>("process_single_image", { path, model }),

  processBatchImages: (paths: string[], model: string | null, itemModels?: Record<string, string>) =>
    invoke<BatchItemResult[]>("process_batch_images", { paths, model, itemModels }),

  collectFolderImages: (folderPath: string) =>
    invoke<string[]>("collect_folder_images", { folderPath }),

  expandDroppedImages: (paths: string[]) => invoke<string[]>("expand_dropped_images", { paths }),

  getAvailableModels: () => invoke<ModelAvailability[]>("get_available_models"),
  createBatchThumb: (path: string) => invoke<string>("create_batch_thumb", { path }),
  createFallbackPreview: (path: string) => invoke<string>("create_fallback_preview", { path }),
  abortProcessing: () => invoke<void>("abort_processing"),

  saveExportedImage: (payload: Record<string, unknown>) =>
    invoke<ExportInfo>("save_exported_image", payload),

  saveBatchExport: (payload: Record<string, unknown>) =>
    invoke<string[]>("save_batch_export", payload),

  saveBatchZip: (payload: Record<string, unknown>) =>
    invoke<string[]>("save_batch_zip", payload),

  renderEffectPreview: (payload: Record<string, unknown>) =>
    invoke<string>("render_effect_preview", payload),

  storeClipboardImage: (bytes: ArrayBuffer) =>
    invoke<string>("store_clipboard_image", bytes),

  applyBrushEdits: (resultPath: string, strokes: BrushStroke[]) =>
    invoke<string>("apply_brush_edits", { resultPath, strokes }),

  resetBrushEdits: () => invoke<void>("reset_brush_edits"),

  renderClipboardPng: (payload: Record<string, unknown>) =>
    invoke<ArrayBuffer>("render_clipboard_png", payload),

  getCustomModels: () => invoke<CustomModelInfo[]>("get_custom_models"),

  registerCustomModel: (payload: {
    sourcePath: string;
    name: string;
    description: string;
    kind: string;
    inputSize: number;
  }) => invoke<CustomModelInfo>("register_custom_model", payload),

  removeCustomModel: (id: string) => invoke<void>("remove_custom_model", { id }),
  updateGpuPreference: (mode: GpuMode) => invoke<void>("update_gpu_preference", { mode }),
  getGpuStatus: () => invoke<GpuStatus>("get_gpu_status"),
  fetchLatestRelease: () => invoke<UpdateInfo>("fetch_latest_release"),
  getBundledModelStatus: () => invoke<BundledModelStatus[]>("get_bundled_model_status"),
  fetchBundledModel: (key: string) => invoke<void>("fetch_bundled_model", { key }),
  abortModelDownload: () => invoke<void>("abort_model_download"),
  removeDownloadedModel: (key: string) => invoke<void>("remove_downloaded_model", { key }),

  importBackdropAsset: (sourcePath: string) =>
    invoke<string>("import_backdrop_asset", { sourcePath }),

  cleanupUnusedBackdrops: (keep: string[]) =>
    invoke<void>("cleanup_unused_backdrops", { keep }),

  onBatchProgress: (cb: (payload: BatchItemResult) => void) =>
    listen<BatchItemResult>("batch-item-progress", (e) => cb(e.payload)),

  onBatchItemStarted: (cb: (sourcePath: string) => void) =>
    listen<string>("batch-item-started", (e) => cb(e.payload)),

  onModelFetchProgress: (cb: (payload: ModelDownloadProgress) => void) =>
    listen<ModelDownloadProgress>("model-fetch-progress", (e) => cb(e.payload)),
};


// Tauri returns the unsubscribe function asynchronously.
export function unlistenOnAbort(signal: AbortSignal, unlisten: () => void) {
  if (signal.aborted) unlisten();
  else signal.addEventListener("abort", unlisten, { once: true });
}
