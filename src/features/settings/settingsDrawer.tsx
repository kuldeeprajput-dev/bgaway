import { useSyncExternalStore } from "react";
import { createViewStore } from "../../state/viewStore";
import { toastDialog } from "../../state/toast";
import { setExportOptionsOpen } from "../appShell";
import { createDropdown, type DropdownOption } from "./dropdown";
import { getVersion } from "@tauri-apps/api/app";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { tauriApi, unlistenOnAbort } from "../../services/tauriBridge";
import { STORAGE_KEYS } from "../../state/studioState";
import type { BundledModelStatus, CustomModelInfo, GpuMode, ModelAvailability, ModelDownloadProgress } from "../../types/studio";
import { fileNameOf, megabytes, readableError, showToast } from "../../utils/format";

const customModelListClasses = "flex flex-col gap-1 [&:empty]:[display:none] [.settings-models_>_&]:[margin-top:4px]";

const MODEL_NAMES: Record<string, string> = {
  fast: "Fast (U2Netp)",
  balanced: "Balanced (IS-Net)",
  best: "Best (BiRefNet Lite)",
  "best-plus": "Best+ (BiRefNet Full)",
};

const MODEL_ARCHITECTURES = [
  { key: "standard", label: "BiRefNet (1024)", inputSize: 1024 },
  { key: "isnet", label: "IS-Net style (1024)", inputSize: 1024 },
  { key: "u2net", label: "U2-Net style (320)", inputSize: 320 },
];
const MORE_MODELS_KEY = "__more__";

let modelOptions: DropdownOption[] = [];
let currentModelKey: string | null = null;
let modelPickerRequest = 0;
let pendingModelFile: string | null = null;
let bundledStatus: BundledModelStatus[] = [];
let downloadingKey: string | null = null;
let downloadProgress: ModelDownloadProgress | null = null;
let downloadMessage: { key: string; text: string; isError: boolean } | null = null;

let gpuMode: GpuMode = (() => {
  const saved = window.localStorage.getItem(STORAGE_KEYS.gpuMode);
  return saved === "on" || saved === "off" ? saved : "auto";
})();

export const gpuView = createViewStore<GpuMode>(gpuMode);

export async function selectGpu(mode: GpuMode) {
  gpuMode = mode;
  window.localStorage.setItem(STORAGE_KEYS.gpuMode, mode);
  gpuView.setSnapshot(mode);
  try {
    await tauriApi.updateGpuPreference(mode);
  } catch (err) {
    showToast(readableError(err), true);
  }
}

export const modelDropdowns = ["modelSelect", "batchModelSelect"].map(() =>
  createDropdown("Model", (key) => {
    if (key === MORE_MODELS_KEY) {
      openModelDownloads();
      return;
    }
    currentModelKey = key;
    window.localStorage.setItem(STORAGE_KEYS.selectedModel, key);
    renderModelDropdowns();
  }),
);

let architecture = MODEL_ARCHITECTURES[0];
export const architectureDropdown = createDropdown("Architecture preset", (key) => {
  const selected = MODEL_ARCHITECTURES.find((option) => option.key === key);
  if (!selected || selected === architecture) return;
  architecture = selected;
  const input = document.getElementById("addModelSize") as HTMLInputElement;
  input.value = String(selected.inputSize);
  architectureDropdown.render(MODEL_ARCHITECTURES, selected.key);
});

function renderModelDropdowns() {
  for (const dropdown of modelDropdowns) dropdown.render(modelOptions, currentModelKey);
}

export function getSelectedModel() {
  return currentModelKey;
}

export async function initModelPicker() {
  const request = ++modelPickerRequest;
  currentModelKey = null;
  modelOptions = [];
  renderModelDropdowns();

  let models: ModelAvailability[] = [];
  try {
    models = await tauriApi.getAvailableModels();
  } catch (err) {
    console.error("get_available_models failed:", err);
  }

  const usable = models.filter((m) => m.available);
  const options: ModelAvailability[] =
    usable.length > 0 ? usable : [{ key: "fast", available: true, sizeMb: null, description: "" }];

  const stored = window.localStorage.getItem(STORAGE_KEYS.selectedModel);
  const selected = options.some((m) => m.key === stored)
    ? stored!
    : options.some((m) => m.key === "fast")
      ? "fast"
      : options[0].key;
  let someMissing = false;
  try {
    const status = await tauriApi.getBundledModelStatus();
    someMissing = status.some((s) => !s.installed);
  } catch {
    // ignore
  }

  if (request !== modelPickerRequest) return;
  currentModelKey = selected;
  modelOptions = options.map((model) => ({
    key: model.key,
    label: model.name ?? MODEL_NAMES[model.key] ?? model.key,
    description: model.sizeMb == null ? model.description : `${model.description} (${model.sizeMb} MB)`,
  }));
  if (someMissing) {
    modelOptions.push({
      key: MORE_MODELS_KEY,
      label: "More models…",
      description: "Manage or add ONNX models",
    });
  }
  renderModelDropdowns();
}

const modelsView = createViewStore<{
  bundledStatus: BundledModelStatus[];
  downloadingKey: string | null;
  downloadProgress: ModelDownloadProgress | null;
  downloadMessage: { key: string; text: string; isError: boolean } | null;
}>({
  bundledStatus,
  downloadingKey,
  downloadProgress,
  downloadMessage,
});
const customModelsView = createViewStore<CustomModelInfo[]>([]);

async function removeDownloadedModel(key: string) {
  try {
    await tauriApi.removeDownloadedModel(key);
    await refreshModelDownloads();
  } catch (err) {
    showToast(readableError(err), true);
  }
}

function ModelDownloadRow({ model, view }: {
  model: BundledModelStatus;
  view: ReturnType<typeof modelsView.getSnapshot>;
}) {
  const { key, installed, downloaded } = model;
  const { downloadingKey, downloadProgress, downloadMessage } = view;
  const downloading = downloadingKey === key;
  const progress = downloadProgress;
  const message = downloadMessage?.key === key ? downloadMessage : null;
  const progressText = !progress || progress.phase === "starting"
    ? "Connecting..."
    : progress.phase === "verifying"
      ? "Verifying checksum..."
      : `${megabytes(progress.downloaded)} of ${megabytes(progress.total)} MB`;
  const status = downloading
    ? progressText
    : message?.text ?? (!installed ? "Not installed" : downloaded ? "Downloaded" : "Installed");

  return (
    <div className="model-dl-row flex flex-col gap-1 p-2 rounded-[var(--radius-sm)] [background:var(--bg-2)]">
      <div className="model-dl-top flex items-center justify-between gap-2 text-[12.5px] text-[color:var(--text-0)]">
        <span>{MODEL_NAMES[key] ?? key}</span>
        <div className="model-dl-actions flex gap-1 shrink-0">
          {downloading ? (
            <button className="edge-reset" onClick={() => void tauriApi.abortModelDownload()}>Cancel</button>
          ) : !installed ? (
            <button className="edge-reset" disabled={downloadingKey !== null} onClick={() => void startModelDownload(key)}>
              {message?.isError ? "Retry" : "Download"}
            </button>
          ) : downloaded ? (
            <button className="edge-reset" disabled={downloadingKey !== null} onClick={() => void removeDownloadedModel(key)}>Remove</button>
          ) : null}
        </div>
      </div>
      {downloading && (
        <div className="model-progress h-[5px] rounded-[3px] [background:var(--bg-3)] overflow-hidden">
          <div className="model-progress-bar h-full w-0 [background:var(--accent)] [transition:width_0.15s_linear]" style={{ width: `${progress && progress.total > 0 ? Math.min(100, (progress.downloaded / progress.total) * 100) : 0}%` }} />
        </div>
      )}
      <div className={(!downloading && message?.isError ? "model-dl-status error" : "model-dl-status") + " " + "text-[11px] text-[color:var(--text-2)] [&.error]:text-[color:var(--danger)]"}>{status}</div>
    </div>
  );
}

function downloadsVisible(view: ReturnType<typeof modelsView.getSnapshot>) {
  const nothingToDo = view.bundledStatus.every((model) => model.installed && !model.downloaded) && !view.downloadingKey;
  return view.bundledStatus.length > 0 && !nothingToDo;
}

export function ModelDownloads() {
  const view = useSyncExternalStore(modelsView.subscribe, modelsView.getSnapshot);
  return (
    <section id="modelsSection" className={(downloadsVisible(view) ? "bundled-models" : "bundled-models hidden") + " " + "[margin-top:4px] [&_h3]:m-0 [&_h3]:text-[16px]"} aria-labelledby="bundledModelsTitle">
      <h3 id="bundledModelsTitle">Built-in Models</h3>
      <div id="modelDownloadList" className={`custom-model-list ${customModelListClasses}`}>
        {view.bundledStatus.map((model) => <ModelDownloadRow key={model.key} model={model} view={view} />)}
      </div>
    </section>
  );
}

function renderModelDownloads() {
  modelsView.setSnapshot({ bundledStatus, downloadingKey, downloadProgress, downloadMessage });
}

export async function refreshModelDownloads(rebuildPicker = true) {
  try {
    bundledStatus = await tauriApi.getBundledModelStatus();
  } catch {
    bundledStatus = [];
  }
  renderModelDownloads();
  if (rebuildPicker) await initModelPicker();
}

async function startModelDownload(key: string) {
  if (downloadingKey) return;
  downloadingKey = key;
  downloadMessage = null;
  downloadProgress = { key, phase: "starting", downloaded: 0, total: 0 };
  renderModelDownloads();
  try {
    await tauriApi.fetchBundledModel(key);
    downloadMessage = null;
    showToast(`${MODEL_NAMES[key] ?? key} is ready.`);
  } catch (err) {
    const message = readableError(err);
    downloadMessage =
      message === "Cancelled."
        ? { key, text: "Download cancelled.", isError: false }
        : { key, text: message, isError: true };
  } finally {
    downloadingKey = null;
    downloadProgress = null;
    await refreshModelDownloads();
  }
}

async function removeCustomModel(id: string) {
  try {
    await tauriApi.removeCustomModel(id);
    await refreshCustomModels();
    await initModelPicker();
  } catch (err) {
    showToast(readableError(err), true);
  }
}

export async function refreshCustomModels() {
  let list: CustomModelInfo[] = [];
  try {
    list = await tauriApi.getCustomModels();
  } catch {
    // ignore
  }
  customModelsView.setSnapshot(list);
}

export function CustomModelList() {
  const list = useSyncExternalStore(customModelsView.subscribe, customModelsView.getSnapshot);
  return (
    <div id="customModelList" className={`custom-model-list ${customModelListClasses}`}>
      {list.map((model) => (
        <div className={`
          custom-model-row flex items-center justify-between gap-2 [padding:5px_8px] rounded-[var(--radius-sm)]
          [background:var(--bg-2)] text-[12.5px] text-[color:var(--text-1)]
        `} key={model.id}>
          <span className="custom-model-name min-w-0 whitespace-nowrap overflow-hidden text-ellipsis" title={model.description || model.name}>{model.name}</span>
          <button className="edge-reset" onClick={() => void removeCustomModel(model.id)}>Remove</button>
        </div>
      ))}
    </div>
  );
}

let drawer: HTMLDialogElement;
let resizeHandle: HTMLElement;
const minDrawerWidth = 440;

function maxDrawerWidth() {
  return Math.min(720, window.innerWidth - 24);
}

function syncDrawerWidth() {
  const maxWidth = maxDrawerWidth();
  resizeHandle.setAttribute("aria-valuemin", String(Math.min(minDrawerWidth, maxWidth)));
  resizeHandle.setAttribute("aria-valuemax", String(maxWidth));
  resizeHandle.setAttribute("aria-valuenow", String(Math.round(drawer.getBoundingClientRect().width)));
}

function setDrawerWidth(width: number) {
  const clampedWidth = Math.min(maxDrawerWidth(), Math.max(minDrawerWidth, Math.round(width)));
  drawer.style.setProperty("--settings-width", `${clampedWidth}px`);
  resizeHandle.setAttribute("aria-valuenow", String(clampedWidth));
}

function initDrawerResize(signal: AbortSignal) {
  let drag: { id: number; startX: number; startWidth: number } | null = null;

  resizeHandle.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    resizeHandle.focus({ preventScroll: true });
    resizeHandle.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, startX: event.clientX, startWidth: drawer.getBoundingClientRect().width };
  }, { signal });
  resizeHandle.addEventListener("pointermove", (event) => {
    if (drawer.open && drag?.id === event.pointerId) {
      setDrawerWidth(drag.startWidth + drag.startX - event.clientX);
    }
  }, { signal });
  resizeHandle.addEventListener("lostpointercapture", () => { drag = null; }, { signal });
  resizeHandle.addEventListener("keydown", (event) => {
    const width = drawer.getBoundingClientRect().width;
    switch (event.key) {
      case "ArrowLeft": setDrawerWidth(width + 24); break;
      case "ArrowRight": setDrawerWidth(width - 24); break;
      case "Home": setDrawerWidth(minDrawerWidth); break;
      case "End": setDrawerWidth(maxDrawerWidth()); break;
      default: return;
    }
    event.preventDefault();
  }, { signal });
  window.addEventListener("resize", () => {
    if (drawer.open) syncDrawerWidth();
  }, { signal });
}

function openSettings() {
  if (drawer.open) return;
  setExportOptionsOpen(false);
  drawer.showModal();
  syncDrawerWidth();
  document.getElementById("settingsContent")!.scrollTo({ top: 0, behavior: "instant" });
  toastDialog.setSnapshot(drawer);
}

function openModelDownloads() {
  openSettings();
  void refreshModelDownloads(false).then(() => {
    if (!drawer.open) return;
    const downloads = document.getElementById("modelsSection")!;
    const section = !downloadsVisible(modelsView.getSnapshot()) ? document.getElementById("modelManagement")! : downloads;
    section.scrollIntoView({ block: "nearest" });
  });
}

export function showSettings() {
  openSettings();
  void refreshModelDownloads(false);
}

export function closeSettings() {
  drawer.close();
}

export function initSettingsDrawer(signal: AbortSignal) {
  drawer = document.getElementById("settingsDrawer") as HTMLDialogElement;
  resizeHandle = document.getElementById("settingsResizeHandle")!;
  initDrawerResize(signal);

  architectureDropdown.render(MODEL_ARCHITECTURES, architecture.key);

  void tauriApi.onModelFetchProgress((payload) => {
    if (signal.aborted || payload.key !== downloadingKey) return;
    downloadProgress = payload;
    renderModelDownloads();
  }).then((unlisten) => unlistenOnAbort(signal, unlisten)).catch(() => {});

  getVersion()
    .then((version) => { if (!signal.aborted) appVersionView.setSnapshot(version); })
    .catch(() => {});

  void tauriApi
    .updateGpuPreference(gpuMode)
    .catch(() => {});
}

export const appVersionView = createViewStore("");
export const customModelForm = createViewStore({ fileName: "No file chosen", adding: false });

export async function chooseCustomModel() {
  try {
    const selected = await open({
      multiple: false,
      title: "Choose an ONNX model file",
      filters: [{ name: "ONNX model", extensions: ["onnx"] }],
    });
    if (typeof selected !== "string") return;
    pendingModelFile = selected;
    const fileName = fileNameOf(selected);
    customModelForm.setSnapshot({ ...customModelForm.getSnapshot(), fileName });
    const name = document.getElementById("addModelName") as HTMLInputElement;
    if (!name.value.trim()) name.value = fileName.replace(/\.onnx$/i, "");
  } catch (err) {
    showToast(readableError(err), true);
  }
}

export async function addCustomModel() {
  const initial = customModelForm.getSnapshot();
  if (initial.adding) return;
  if (!pendingModelFile) return showToast("Choose a .onnx file first.", true);
  const nameInput = document.getElementById("addModelName") as HTMLInputElement;
  const description = document.getElementById("addModelDesc") as HTMLInputElement;
  const size = document.getElementById("addModelSize") as HTMLInputElement;
  const name = nameInput.value.trim();
  if (!name) return showToast("Give the model a name.", true);
  const inputSize = Math.round(Number(size.value));
  if (!Number.isFinite(inputSize) || inputSize < 64 || inputSize > 4096) {
    return showToast("Input size must be between 64 and 4096.", true);
  }
  customModelForm.setSnapshot({ ...initial, adding: true });
  try {
    await tauriApi.registerCustomModel({
      sourcePath: pendingModelFile,
      name,
      description: description.value.trim(),
      kind: architecture.key,
      inputSize,
    });
    pendingModelFile = null;
    customModelForm.setSnapshot({ fileName: "No file chosen", adding: true });
    nameInput.value = "";
    description.value = "";
    showToast(`Added "${name}" to model list.`);
    await refreshCustomModels();
    await initModelPicker();
  } catch (err) {
    showToast(readableError(err), true);
  } finally {
    customModelForm.setSnapshot({ ...customModelForm.getSnapshot(), adding: false });
  }
}

export const updatesView = createViewStore<{ checking: boolean; status: string; url: string | null }>({
  checking: false, status: "", url: null,
});

export async function checkForUpdates() {
  if (updatesView.getSnapshot().checking) return;
  updatesView.setSnapshot({ checking: true, status: "Checking for updates…", url: null });
  try {
    const info = await tauriApi.fetchLatestRelease();
    updatesView.setSnapshot({
      checking: false,
      url: info.updateAvailable ? info.url : null,
      status: info.updateAvailable
        ? `Version ${info.latest} is available (current: ${info.current}).`
        : `Up to date (version ${info.current}).`,
    });
  } catch (err) {
    const unavailable = readableError(err).includes("Remote update repository is not configured");
    if (!unavailable) console.error("Update check failed:", err);
    updatesView.setSnapshot({
      checking: false,
      url: null,
      status: unavailable ? "Update checks are unavailable in this build." : "Couldn’t check for updates. Try again.",
    });
  }
}

export async function openUpdatePage() {
  const { url } = updatesView.getSnapshot();
  if (!url) return;
  try {
    await openUrl(url);
  } catch {
    showToast("Couldn't open link in browser.", true);
  }
}
