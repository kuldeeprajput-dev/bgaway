import { useEffect, useState, useSyncExternalStore } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { workspaceControls } from "../state/workspaceView";
import { StatusText } from "./StatusText";
import {
  BatchImageProgress, batchImageAppearance, batchPreviewItem, batchPreviewModel, batchPreviewStatus,
  clearClosedBatchPreview, closeBatchPreview, retryBatchImage, updateBatchImageEdits,
} from "../features/workspace/batchView";
import { Dropdown, createDropdown, type DropdownOption } from "../features/settings/dropdown";
import { SIZE_PRESETS } from "../features/inspector/presets";
import { hasResultEffects } from "../features/inspector/exportInspector";
import { studioState } from "../state/studioState";
import { tauriApi } from "../services/tauriBridge";
import type { BatchItem, ExportOptions } from "../types/studio";
import { fileNameOf, readableError, showToast } from "../utils/format";
import { setDialogAutofocus } from "./dialogFocus";

const batchPreviewClasses =
  "[width:min(940px,calc(100%_-_32px))] [max-height:calc(100%_-_32px)] p-4 overflow-auto" +
  " [border:1px_solid_var(--border)] rounded-[var(--radius-lg)] [background:var(--bg-1)]" +
  " text-[color:var(--text-0)] [&::backdrop]:[background:rgb(0_0_0_/_35%)]";

const batchPreviewCloseClasses =
  "[&#batchPreviewClose]:flex-none [&#batchPreviewClose]:[background:transparent]" +
  " [&#batchPreviewClose]:border-[transparent] [&#batchPreviewClose]:[box-shadow:none]" +
  " [&#batchPreviewClose]:text-[color:var(--text-0)]" +
  " [&#batchPreviewClose:focus-visible]:text-[color:var(--accent)]" +
  " [&#batchPreviewClose:hover]:text-[color:var(--accent)]";

const batchPreviewImagesClasses =
  "grid [grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-3 [&_figure]:m-0" +
  " [&_figcaption]:[margin-bottom:6px] [&_figcaption]:text-[color:var(--text-1)] [&_figcaption]:text-[12px]";

const batchPreviewFrameClasses =
  "grid place-items-center [height:min(65vh,640px)] [background-color:var(--bg-2)]" +
  " [border:1px_solid_var(--border)] rounded-[var(--radius-sm)] overflow-hidden [&_img]:block" +
  " [&_img]:w-full [&_img]:h-full [&_img]:min-w-0 [&_img]:min-h-0 [&_img]:object-contain";

const backgrounds = [
  { key: "transparent", label: "None" },
  { key: "color", label: "Color" },
  { key: "image", label: "Image" },
  { key: "gradient", label: "Gradient" },
  { key: "blur", label: "Blur photo" },
] satisfies { key: ExportOptions["bgMode"]; label: string }[];

function BatchEditSelect({ id, label, value, options, onChange }: {
  id: string;
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
}) {
  const [controller] = useState(() => createDropdown(label, onChange));
  useEffect(() => controller.render(options, value), [controller, options, value]);
  return <Dropdown id={id} className="relative" listLabel={label} placeholder={label} controller={controller} />;
}

function BatchResult({ item }: { item: BatchItem & { resultPath: string } }) {
  const { sourcePath, resultPath, edits } = item;
  const options = studioState.exportOptions;
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    const appearance = batchImageAppearance(edits);
    if (!appearance.background && !appearance.backgroundImage && !appearance.effects.gradient &&
        !hasResultEffects({ ...options, ...edits })) {
      setUrl(undefined);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const bytes = await tauriApi.renderClipboardPng({ resultPath, originalPath: sourcePath, ...appearance });
        if (!cancelled) setUrl(URL.createObjectURL(new Blob([bytes], { type: "image/png" })));
      } catch (err) {
        if (!cancelled) setError(readableError(err));
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sourcePath, resultPath, edits, options]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return <>
    <img id="batchPreviewResult" alt="Background removed result" src={url ?? convertFileSrc(resultPath)} />
    {error && <p role="alert" className="absolute inset-x-3 bottom-3 rounded-[var(--radius-sm)] [background:var(--bg-1)] p-2 text-[13px]">{error}</p>}
  </>;
}

function BatchImageEditor({ item, disabled, onDone }: { item: BatchItem; disabled: boolean; onDone: () => void }) {
  const [section, setSection] = useState<"Backdrop" | "Refine" | "Frame">("Backdrop");
  const options = { ...studioState.exportOptions, ...item.edits };
  const change = (patch: NonNullable<BatchItem["edits"]>) => updateBatchImageEdits(patch);
  const range = (label: string, key: "edge" | "grow" | "defringe" | "shadow" | "padding" | "blurBg" | "gradientAngle", min = 0, max = 100) => (
    <label className="grid gap-1.5 text-[13px]">
      <span className="flex justify-between gap-2"><span>{label}</span><span className="tabular-nums">{options[key]}</span></span>
      <input type="range" min={min} max={max} value={options[key]} onChange={(event) => change({ [key]: Number(event.target.value) })} />
    </label>
  );
  const color = (label: string, key: "color" | "gradientFrom" | "gradientTo") => (
    <label className="flex items-center justify-between gap-2 text-[13px]">
      {label}<input type="color" value={options[key]} onChange={(event) => change({ [key]: event.target.value })} />
    </label>
  );
  async function chooseBackground() {
    try {
      const path = await open({ title: "Choose a background image", multiple: false, filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "bmp"] }] });
      if (typeof path === "string" && batchPreviewItem.getSnapshot()?.sourcePath === item.sourcePath) {
        change({ bgImagePath: path });
      }
    } catch (err) {
      showToast(readableError(err), true);
    }
  }
  return (
    <aside id="batchImageEditor" aria-label="Image edits" className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-sm)] [border:1px_solid_var(--border)] p-3">
      <div className="flex gap-1 [border-bottom:1px_solid_var(--border)]">
        {(["Backdrop", "Refine", "Frame"] as const).map((name) => (
          <button type="button" key={name} aria-pressed={section === name}
            className="btn btn-ghost min-w-0 flex-1 px-1 text-[13px] [&[aria-pressed=true]]:[text-decoration:underline] underline-offset-4"
            onClick={() => setSection(name)}>{name}</button>
        ))}
      </div>
      <fieldset disabled={disabled} className="grid min-w-0 gap-3 p-0">
        {section === "Backdrop" && <>
          <BatchEditSelect id="batchBackdrop" label="Background fill" value={options.bgMode} options={backgrounds}
            onChange={(key) => change({ bgMode: key as ExportOptions["bgMode"] })} />
          {options.bgMode === "color" && color("Background color", "color")}
          {options.bgMode === "image" && <>
            <button type="button" className="btn btn-ghost" onClick={() => void chooseBackground()}>Choose image…</button>
            {options.bgImagePath && <span className="truncate text-[13px]" title={options.bgImagePath}>{fileNameOf(options.bgImagePath)}</span>}
          </>}
          {options.bgMode === "gradient" && <>{color("Start color", "gradientFrom")}{color("End color", "gradientTo")}{range("Angle", "gradientAngle", 0, 360)}</>}
          {options.bgMode === "blur" && range("Blur strength", "blurBg")}
        </>}
        {section === "Refine" && <>
          {range("Edge softness", "edge", -100)}
          {range("Grow or shrink", "grow", -100)}
          {range("Defringe", "defringe")}
        </>}
        {section === "Frame" && <>
          <BatchEditSelect id="batchCanvasSize" label="Canvas size" value={options.size} options={SIZE_PRESETS}
            onChange={(size) => change({ size })} />
          {options.size === "custom" && (
            <div className="grid grid-cols-2 gap-2">
              {(["customW", "customH"] as const).map((key) => (
                <label className="grid min-w-0 gap-1 text-[13px]" key={key}>
                  {key === "customW" ? "Width (px)" : "Height (px)"}
                  <input key={options[key]} className="text-input min-w-0 w-full" type="number" min={1} max={10000} defaultValue={options[key]} onBlur={(event) => {
                    const value = Math.max(1, Math.min(10000, Math.round(Number(event.target.value)) || options[key]));
                    event.target.value = String(value);
                    if (value !== options[key]) change({ [key]: value });
                  }} />
                </label>
              ))}
            </div>
          )}
          {options.size !== "original" && range("Padding", "padding", 0, 40)}
          {range("Shadow", "shadow")}
        </>}
      </fieldset>
      <div className="mt-auto flex justify-between gap-2 pt-2 [border-top:1px_solid_var(--border)]">
        <button type="button" className="btn btn-ghost" onClick={() => updateBatchImageEdits(undefined)} disabled={disabled || !item.edits}>Reset</button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>Done</button>
      </div>
    </aside>
  );
}

export function BatchPreview() {
  const disabled = useSyncExternalStore(workspaceControls.subscribe, () => workspaceControls.getSnapshot().batchPreviewAgainDisabled);
  const item = useSyncExternalStore(batchPreviewItem.subscribe, batchPreviewItem.getSnapshot);
  const [editing, setEditing] = useState(false);
  const processing = item?.startedAt !== undefined;
  const label = processing ? "Processing…" : item?.error ? "Retry" : item?.resultPath ? "Reprocess" : item?.attempts ? "Retry" : "Remove BG";
  return (
    <dialog
      id="batchPreview"
      className={`batch-preview ${batchPreviewClasses}`}
      aria-labelledby="batchPreviewTitle"
      onClick={(event) => { if (event.target === event.currentTarget) closeBatchPreview(); }}
      onClose={() => { clearClosedBatchPreview(); setEditing(false); }}
    >
      <header className={`
        batch-preview-header flex flex-wrap items-center justify-between gap-3 [margin-bottom:12px] [&_h2]:m-0
        [&_h2]:text-[15px] [&_h2]:[overflow-wrap:anywhere]
      `}>
        <h2 className={"[&#batchPreviewTitle:focus]:[outline:none]"} id="batchPreviewTitle" tabIndex={-1} ref={setDialogAutofocus}></h2>
        <div className="batch-preview-actions flex flex-wrap items-center gap-2 max-w-full">
          {item && <fieldset disabled={disabled} className="min-w-0 max-w-full p-0">
            <Dropdown id="batchImageModel" className="model-dropdown relative [width:min(230px,100%)]" listLabel="Model for this image" placeholder="Use batch model" controller={batchPreviewModel} />
          </fieldset>}
          <button className="btn btn-ghost" type="button" aria-expanded={editing} aria-controls="batchImageEditor" disabled={!item?.resultPath || disabled} onClick={() => setEditing(!editing)}>Edit</button>
          <button id="batchPreviewAgain" onClick={() => void retryBatchImage()} className="btn btn-primary btn-small whitespace-nowrap" type="button" disabled={disabled} aria-describedby={item?.attempts ? "batchAttempt" : undefined}>{label}</button>
          <button id="batchPreviewClose" onClick={closeBatchPreview} className={`btn btn-icon ${batchPreviewCloseClasses}`} type="button" aria-label="Close preview">
            <svg className="icon" aria-hidden="true"><use href="#icon-close" /></svg>
          </button>
        </div>
      </header>
      <StatusText className={"[&#batchPreviewStatus]:[margin:0_0_10px]"} id="batchPreviewStatus" view={batchPreviewStatus} as="p" />
      {!!item?.attempts && <p id="batchAttempt" className="mb-2 text-[12px] text-[color:var(--text-1)]">
        {processing ? `Attempt ${item.attempts}` : `Next attempt · ${item.attempts + 1}`}
      </p>}
      {item?.startedAt !== undefined && <BatchImageProgress startedAt={item.startedAt} inPreview />}
      <div className={`batch-preview-images ${batchPreviewImagesClasses} ${editing ? "min-[640px]:[grid-template-columns:minmax(0,1fr)_250px]" : ""}`}>
        <figure className={editing ? "hidden" : undefined}>
          <figcaption>Original</figcaption>
          <div className={`batch-preview-frame ${batchPreviewFrameClasses}`}>
            <img id="batchPreviewOriginal" alt="Original image" />
            <p id="batchPreviewError" className="hidden">This image couldn’t be previewed.</p>
          </div>
        </figure>
        {item?.resultPath && <figure id="batchPreviewOutput">
          <figcaption>Result</figcaption>
          <div className={`batch-preview-frame checkerboard relative ${batchPreviewFrameClasses} ${editing ? "max-[639px]:[height:min(32vh,280px)]" : ""}`}>
            <BatchResult key={item.resultPath} item={{ ...item, resultPath: item.resultPath }} />
          </div>
        </figure>}
        {editing && item && <BatchImageEditor key={item.sourcePath} item={item} disabled={disabled} onDone={() => setEditing(false)} />}
      </div>
    </dialog>
  );
}
