import { isTauri } from "@tauri-apps/api/core";
import { appDataDir, dataDir, join, sep } from "@tauri-apps/api/path";

export const STORAGE_KEYS = {
  exportOptions: "bgaway-export-settings",
  presets: "bgaway-saved-presets",
  themeChoice: "bgaway-color-mode",
  activeTheme: "bgaway-active-theme",
  savedThemes: "bgaway-saved-themes",
  gpuMode: "bgaway-gpu-pref",
  selectedModel: "bgaway-selected-model",
} as const;

const IMAGE_SETTINGS: readonly string[] = [
  STORAGE_KEYS.activeTheme,
  STORAGE_KEYS.savedThemes,
  STORAGE_KEYS.exportOptions,
  STORAGE_KEYS.presets,
];

export async function migrateStorage() {
  const storage = window.localStorage;
  const legacySettings = Object.values(STORAGE_KEYS)
    .map((key) => ({ key, legacyKey: key.replace("bgaway-", "cm-") }))
    .filter(({ legacyKey }) => storage.getItem(legacyKey) !== null);
  if (!legacySettings.length) return;

  let updateImages = (value: string) => value;
  if (isTauri() && legacySettings.some(({ key }) => IMAGE_SETTINGS.includes(key))) {
    const [data, appData] = await Promise.all([dataDir(), appDataDir()]);
    const separator = sep();
    const [oldImages, newImages] = await Promise.all([
      join(data, "app.clearmatte.studio", "themes", "images"),
      join(appData, "themes", "images"),
    ]);
    const normalize = (path: string) =>
      separator === "\\" ? path.replaceAll("/", "\\").toLowerCase() : path;
    const oldPrefix = oldImages + separator;
    const normalizedPrefix = normalize(oldPrefix);

    updateImages = (value) => {
      try {
        const decoded = JSON.parse(value, (key, path) => {
          if ((key !== "image" && key !== "bgImagePath") || typeof path !== "string") return path;
          if (!normalize(path).startsWith(normalizedPrefix)) return path;
          const filename = path.slice(oldPrefix.length);
          return filename && !/[\\/]/.test(filename) && filename !== "." && filename !== ".."
            ? newImages + separator + filename
            : path;
        });
        return JSON.stringify(decoded);
      } catch {
        return value;
      }
    };
  }

  for (const { key, legacyKey } of legacySettings) {
    const value = storage.getItem(legacyKey);
    if (value !== null && storage.getItem(key) === null) {
      storage.setItem(key, IMAGE_SETTINGS.includes(key) ? updateImages(value) : value);
    }
    storage.removeItem(legacyKey);
  }
}
