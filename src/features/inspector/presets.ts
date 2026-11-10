import type { ExportFormat, SizePreset } from "../../types/studio";

export const FORMAT_LABELS: Record<ExportFormat, string> = {
  png: "PNG",
  jpg: "JPG",
  webp: "WebP",
};

export const FORMAT_DIALOG_NAMES: Record<ExportFormat, string> = {
  png: "PNG Image",
  jpg: "JPEG Image",
  webp: "WebP Image",
};

export function isExportFormat(value: unknown): value is ExportFormat {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(FORMAT_LABELS, value);
}

export const SIZE_PRESETS: SizePreset[] = [
  { key: "original", label: "Original size", w: 0, h: 0 },
  { key: "square", label: "Square 1:1 (1080 \u00d7 1080)", w: 1080, h: 1080 },
  { key: "portrait", label: "Portrait 4:5 (1080 \u00d7 1350)", w: 1080, h: 1350 },
  { key: "story", label: "Story 9:16 (1080 \u00d7 1920)", w: 1080, h: 1920 },
  { key: "thumbnail", label: "Thumbnail 16:9 (1280 \u00d7 720)", w: 1280, h: 720 },
  { key: "id", label: "ID photo 35 \u00d7 45 mm (413 \u00d7 531)", w: 413, h: 531 },
  { key: "avatar", label: "Profile picture (512 \u00d7 512)", w: 512, h: 512 },
  { key: "banner", label: "Wide banner 3:1 (1500 \u00d7 500)", w: 1500, h: 500 },
  { key: "custom", label: "Custom size...", w: 0, h: 0 },
];
