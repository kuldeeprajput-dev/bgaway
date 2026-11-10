import { createViewStore } from "../../state/viewStore";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { tauriApi } from "../../services/tauriBridge";
import { STORAGE_KEYS } from "../../state/studioState";
import type { ThemeBase, ThemeChoice, ThemeColors, ThemeDef } from "../../types/studio";
import { brightnessOf, hexToRgb, mixHex, normalizeStrictHex, rgbaOf } from "../../utils/color";
import { clampInt, readableError, showToast } from "../../utils/format";
import { createDropdown, type DropdownOption } from "./dropdown";

const THEME_BASE_COLORS: Record<ThemeBase, ThemeColors> = {
  dark: { accent: "#edede8", background: "#111110", panel: "#111110", text: "#edede8" },
  light: { accent: "#272725", background: "#f5f5f1", panel: "#fafaf7", text: "#222220" },
};

function builtinTheme(name: string, dark: ThemeColors, light: ThemeColors): ThemeDef {
  return {
    name, base: "dark", ...dark, alternate: light,
    image: null, fit: "cover", blur: 0, dim: 30, seeThrough: 20,
  };
}

const BUILTIN_THEMES = [
  builtinTheme("Obsidian Copper",
    { accent: "#df7443", background: "#121110", panel: "#191816", text: "#f3efe8" },
    { accent: "#a34b29", background: "#f4efeb", panel: "#fcf8f4", text: "#2d211c" },
  ),
  builtinTheme("Deep Forest",
    { accent: "#5ba87b", background: "#0f1512", panel: "#161f1a", text: "#e8f2ec" },
    { accent: "#336847", background: "#edf2ed", panel: "#f8faf7", text: "#1e3025" },
  ),
  builtinTheme("Warm Slate",
    { accent: "#d19a47", background: "#141517", panel: "#1c1d20", text: "#edeae4" },
    { accent: "#855b25", background: "#efeeea", panel: "#f8f7f3", text: "#282723" },
  ),
  builtinTheme("Parchment",
    { accent: "#dd9468", background: "#191511", panel: "#241e18", text: "#f3e9db" },
    { accent: "#b85525", background: "#f4f0e8", panel: "#fcfaf5", text: "#1b1917" },
  ),
  builtinTheme("Studio Chalk",
    { accent: "#8db8a2", background: "#151b18", panel: "#212a25", text: "#e8f0eb" },
    { accent: "#3f6a58", background: "#eef2ef", panel: "#ffffff", text: "#1a221e" },
  ),
];

const THEME_VAR_NAMES = [
  "--bg-0",
  "--home-bg",
  "--bg-1",
  "--bg-2",
  "--bg-3",
  "--border",
  "--border-hover",
  "--text-0",
  "--text-1",
  "--text-2",
  "--accent",
  "--accent-hover",
  "--accent-dim",
  "--on-accent",
  "--panel",
];

let activeTheme: ThemeDef | null = null;
let selectedThemeValue = "";
let savedThemes: ThemeDef[] = [];
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
export const themeChoiceView = createViewStore(loadStoredTheme());
export const themeNameView = createViewStore("");
export const themeEditorView = createViewStore({ theme: editableTheme(), canDelete: false });
export const themeBackdrop = createViewStore<{ theme: ThemeDef; imageUrl: string } | null>(null);

function applyTheme(choice: ThemeChoice) {
  if (choice === "system") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", choice);
  }
  themeChoiceView.setSnapshot(choice);
}

function loadStoredTheme(): ThemeChoice {
  const stored = window.localStorage.getItem(STORAGE_KEYS.themeChoice);
  return stored === "dark" || stored === "light" || stored === "system" ? stored : "system";
}

function currentBase(choice = loadStoredTheme()): ThemeBase {
  if (choice !== "system") return choice;
  return systemTheme.matches ? "dark" : "light";
}

function alternateColors(theme: ThemeDef): ThemeColors {
  const base = theme.base === "dark" ? "light" : "dark";
  const defaults = THEME_BASE_COLORS[base];
  return {
    accent: mixHex(theme.accent, base === "light" ? "#000000" : "#ffffff", 0.36),
    background: mixHex(defaults.background, theme.background, 0.06),
    panel: mixHex(defaults.panel, theme.panel, 0.06),
    text: defaults.text,
  };
}

function themeForBase(theme: ThemeDef, base: ThemeBase): ThemeDef {
  const alternate = theme.alternate ?? alternateColors(theme);
  if (theme.base === base) return { ...theme, alternate };
  const { accent, background, panel, text } = theme;
  return { ...theme, ...alternate, base, alternate: { accent, background, panel, text } };
}

function accentTextColor(accent: string): string {
  const [red, green, blue] = hexToRgb(accent).map((component) => {
    const channel = component / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return luminance > 0.179 ? "#000000" : "#ffffff";
}

function themeVariables(t: ThemeDef): Record<string, string> {
  const bg2 = mixHex(t.panel, t.text, 0.06);
  const accentHover = brightnessOf(t.background) < 0.5 ? mixHex(t.accent, "#ffffff", 0.15) : mixHex(t.accent, "#000000", 0.15);
  return {
    "--bg-0": t.background,
    "--home-bg": t.image ? "transparent" : t.background,
    "--bg-1": t.panel,
    "--bg-2": bg2,
    "--bg-3": mixHex(t.panel, t.text, 0.12),
    "--border": mixHex(t.panel, t.text, 0.14),
    "--border-hover": mixHex(t.panel, t.text, 0.26),
    "--text-0": t.text,
    "--text-1": mixHex(t.text, t.panel, 0.25),
    "--text-2": mixHex(t.text, t.panel, 0.5),
    "--accent": t.accent,
    "--accent-hover": accentHover,
    "--accent-dim": rgbaOf(t.accent, 0.14),
    "--on-accent": accentTextColor(t.accent),
    "--panel": t.image ? rgbaOf(t.panel, 1 - t.seeThrough / 100) : t.panel,
  };
}

function applyCustomTheme(selected: ThemeDef | null) {
  const choice = loadStoredTheme();
  const theme = selected && themeForBase(selected, currentBase(choice));

  activeTheme = selected;
  applyTheme(choice);
  for (const name of THEME_VAR_NAMES) document.documentElement.style.removeProperty(name);

  if (!theme) {
    themeBackdrop.setSnapshot(null);
    return;
  }

  document.documentElement.setAttribute("data-theme", theme.base);
  for (const [name, value] of Object.entries(themeVariables(theme))) {
    document.documentElement.style.setProperty(name, value);
  }
  themeBackdrop.setSnapshot(theme.image ? { theme, imageUrl: convertFileSrc(theme.image) } : null);
}

function sanitizeThemeColors(raw: Record<string, unknown>, defaults: ThemeColors): ThemeColors {
  return {
    accent: normalizeStrictHex(raw.accent) ?? defaults.accent,
    background: normalizeStrictHex(raw.background) ?? defaults.background,
    panel: normalizeStrictHex(raw.panel) ?? defaults.panel,
    text: normalizeStrictHex(raw.text) ?? defaults.text,
  };
}

function sanitizeTheme(raw: unknown, fallbackName = "My theme"): ThemeDef | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const base: ThemeBase = obj.base === "light" ? "light" : "dark";
  const defaults = THEME_BASE_COLORS[base];
  const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim().slice(0, 40) : fallbackName;
  const theme: ThemeDef = {
    name,
    base,
    ...sanitizeThemeColors(obj, defaults),
    image: typeof obj.image === "string" && obj.image ? obj.image : null,
    fit: obj.fit === "contain" || obj.fit === "tile" ? obj.fit : "cover",
    blur: clampInt(obj.blur, 0, 40, 0),
    dim: clampInt(obj.dim, 0, 90, 30),
    seeThrough: clampInt(obj.seeThrough, 0, 80, 20),
  };
  if (obj.alternate && typeof obj.alternate === "object") {
    theme.alternate = sanitizeThemeColors(obj.alternate as Record<string, unknown>, alternateColors(theme));
  }
  return theme;
}

function editableTheme(): ThemeDef {
  const base = currentBase();
  if (activeTheme) return themeForBase(activeTheme, base);
  const alternate = THEME_BASE_COLORS[base === "dark" ? "light" : "dark"];
  return {
    name: "My theme", base, ...THEME_BASE_COLORS[base], alternate,
    image: null, fit: "cover", blur: 0, dim: 30, seeThrough: 20,
  };
}

function loadSavedThemes(): ThemeDef[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.savedThemes) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.map((t) => sanitizeTheme(t)).filter((t): t is ThemeDef => t !== null);
  } catch {
    return [];
  }
}

function storeSavedThemes(themes: ThemeDef[]) {
  window.localStorage.setItem(STORAGE_KEYS.savedThemes, JSON.stringify(themes));
  savedThemes = themes;
}

function persistActiveTheme() {
  try {
    if (activeTheme) {
      window.localStorage.setItem(STORAGE_KEYS.activeTheme, JSON.stringify({ theme: activeTheme, selected: selectedThemeValue }));
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.activeTheme);
    }
  } catch (err) {
    console.warn("couldn't save active theme:", err);
  }
}

function pruneThemeImages() {
  const keep = [activeTheme?.image, ...savedThemes.map((t) => t.image)].filter((p): p is string => !!p);
  void tauriApi.cleanupUnusedBackdrops(keep).catch(() => {});
}

export const themeDropdown = createDropdown("Custom theme", (value) => {
  if (value === "") leaveCustomTheme();
  else if (value.startsWith("b:")) {
    const theme = BUILTIN_THEMES.find((t) => `b:${t.name}` === value);
    if (theme) useTheme(theme, value);
  } else if (value.startsWith("s:")) {
    const theme = savedThemes.find((t) => `s:${t.name}` === value);
    if (theme) useTheme(theme, value);
  }
});

function renderThemeSelect() {
  const options: DropdownOption[] = [{ key: "", label: "Default" }];
  if (selectedThemeValue === "__custom__") options.push({ key: "__custom__", label: "Custom (not saved)" });
  options.push(
    ...BUILTIN_THEMES.map((theme) => ({ key: `b:${theme.name}`, label: theme.name, group: "Studio Presets" })),
    ...savedThemes.map((theme) => ({ key: `s:${theme.name}`, label: theme.name, group: "Saved" })),
  );
  const selected = options.some((option) => option.key === selectedThemeValue) ? selectedThemeValue : "";
  themeDropdown.render(options, selected);
}

const pictureFitOptions: DropdownOption[] = [
  { key: "cover", label: "Fill window" },
  { key: "contain", label: "Fit inside window" },
  { key: "tile", label: "Tile" },
];

export const pictureFitDropdown = createDropdown("Picture fit", (fit) => {
  if (fit === "cover" || fit === "contain" || fit === "tile") editTheme((theme) => (theme.fit = fit));
});

function fillThemeEditor() {
  const theme = editableTheme();
  themeEditorView.setSnapshot({ theme, canDelete: selectedThemeValue.startsWith("s:") });
  pictureFitDropdown.render(pictureFitOptions, theme.fit);
}

function syncThemeName() {
  themeNameView.setSnapshot(selectedThemeValue.startsWith("s:") ? activeTheme?.name ?? "" : "");
}

function editTheme(change: (t: ThemeDef) => void) {
  const working = editableTheme();
  const prevImg = working.image;
  change(working);
  if (selectedThemeValue === "" || selectedThemeValue.startsWith("b:")) selectedThemeValue = "__custom__";
  applyCustomTheme(working);
  persistActiveTheme();
  renderThemeSelect();
  fillThemeEditor();
  if (working.image !== prevImg) pruneThemeImages();
}

function leaveCustomTheme() {
  selectedThemeValue = "";
  applyCustomTheme(null);
  persistActiveTheme();
  renderThemeSelect();
  fillThemeEditor();
  syncThemeName();
  pruneThemeImages();
}

function useTheme(theme: ThemeDef, selectedValue: string) {
  selectedThemeValue = selectedValue;
  applyCustomTheme({ ...theme });
  persistActiveTheme();
  renderThemeSelect();
  fillThemeEditor();
  syncThemeName();
  pruneThemeImages();
}

export function setThemeChoice(choice: ThemeChoice) {
  window.localStorage.setItem(STORAGE_KEYS.themeChoice, choice);
  applyCustomTheme(activeTheme);
  fillThemeEditor();
}

export function initThemeManager(signal: AbortSignal) {
  applyTheme(loadStoredTheme());

  systemTheme.addEventListener("change", () => {
    if (loadStoredTheme() !== "system") return;
    applyCustomTheme(activeTheme);
    fillThemeEditor();
  }, { signal });

  savedThemes = loadSavedThemes();
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.activeTheme) ?? "null");
    const theme = stored ? sanitizeTheme(stored.theme) : null;
    if (theme) {
      selectedThemeValue = typeof stored.selected === "string" ? stored.selected : "__custom__";
      const preset = BUILTIN_THEMES.find((candidate) => selectedThemeValue === `b:${candidate.name}`);
      applyCustomTheme(preset ?? theme);
    }
  } catch {
    // ignore
  }
  renderThemeSelect();
  fillThemeEditor();
  syncThemeName();
  pruneThemeImages();
}

export function setThemeColor(key: "accent" | "background" | "panel" | "text", value: string) {
  const hex = normalizeStrictHex(value);
  if (hex && hex !== editableTheme()[key]) editTheme((theme) => (theme[key] = hex));
}

export function setThemeSlider(key: "blur" | "dim" | "seeThrough", value: string) {
  editTheme((theme) => (theme[key] = Number(value)));
}

export async function chooseThemeImage() {
  try {
    const selected = await open({
      multiple: false,
      title: "Choose a background picture",
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "bmp", "gif"] }],
    });
    if (typeof selected !== "string") return;
    const stored = await tauriApi.importBackdropAsset(selected);
    editTheme((theme) => (theme.image = stored));
  } catch (err) {
    showToast(readableError(err), true);
  }
}

export function removeThemeImage() {
  if (activeTheme?.image) editTheme((theme) => (theme.image = null));
}

export function resetTheme() {
  editTheme((theme) => {
    Object.assign(theme, THEME_BASE_COLORS[theme.base]);
    theme.image = null;
    theme.fit = "cover";
    theme.blur = 0;
    theme.dim = 30;
    theme.seeThrough = 20;
  });
}

export function saveTheme(): boolean {
  let name = themeNameView.getSnapshot().trim().slice(0, 40);
  if (!name) {
    name = "My theme";
    for (let number = 2; savedThemes.some((theme) => theme.name.toLowerCase() === name.toLowerCase()); number++) {
      name = `My theme (${number})`;
    }
  }
  if (BUILTIN_THEMES.some((theme) => theme.name.toLowerCase() === name.toLowerCase())) {
    showToast("That name belongs to a studio preset.", true);
    return false;
  }
  const toSave: ThemeDef = { ...editableTheme(), name };
  try {
    storeSavedThemes([...savedThemes.filter((theme) => theme.name.toLowerCase() !== name.toLowerCase()), toSave]);
  } catch (err) {
    showToast(readableError(err), true);
    return false;
  }
  useTheme(toSave, `s:${name}`);
  showToast(`Saved theme "${name}".`);
  return true;
}

export function deleteTheme() {
  if (!selectedThemeValue.startsWith("s:")) return;
  const name = selectedThemeValue.slice(2);
  try {
    storeSavedThemes(savedThemes.filter((theme) => theme.name !== name));
  } catch (err) {
    showToast(readableError(err), true);
    return;
  }
  leaveCustomTheme();
  showToast(`Deleted theme "${name}".`);
}
