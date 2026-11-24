"use client";

import Image from "next/image";
import { Check, ChevronsLeftRight, Crop, Image as ImageIcon, RotateCcw, ScanLine } from "lucide-react";
import { useState } from "react";
import foxCutout from "../public/images/fox-cutout.webp";
import foxOriginal from "../public/images/fox-original.webp";

const tools = [
  { name: "Backdrop", icon: ImageIcon },
  { name: "Refine", icon: ScanLine },
  { name: "Frame", icon: Crop },
] as const;

const backdrops = [
  { name: "Transparent", className: "checkerboard" },
  { name: "Paper", className: "bg-[#eae5da]" },
  { name: "Slate", className: "bg-[#647d8f]" },
  { name: "Charcoal", className: "bg-[#252524]" },
] as const;

const frames = [
  { name: "Original", width: 1080, height: 720, portraitScale: 1 },
  { name: "Square", width: 1080, height: 1080, portraitScale: 1.2 },
  { name: "Portrait", width: 1080, height: 1350, portraitScale: 1.35 },
  { name: "Story", width: 1080, height: 1920, portraitScale: 1.45 },
] as const;

const previewModes = ["Original", "Compare", "Cutout"] as const;

function RangeControl({ label, value, min, max, step, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid gap-2.5 text-sm font-medium">
      <span className="flex items-center justify-between">
        {label}
        <span aria-hidden="true" className="text-xs text-muted tabular-nums">{value}%</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={`${value}%`}
        className="h-5 w-full min-w-0 cursor-pointer accent-accent max-sm:h-11"
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

export function InspectorPreview() {
  const [tool, setTool] = useState<(typeof tools)[number]["name"]>("Backdrop");
  const [backdrop, setBackdrop] = useState<(typeof backdrops)[number]>(backdrops[0]);
  const [frame, setFrame] = useState<(typeof frames)[number]>(frames[0]);
  const [previewMode, setPreviewMode] = useState<(typeof previewModes)[number]>("Compare");
  const [split, setSplit] = useState(50);
  const [zoom, setZoom] = useState(100);
  const [padding, setPadding] = useState(0);
  const refining = tool === "Refine";
  const comparing = previewMode === "Compare";
  const ratio = frame.width / frame.height;
  const imageInset = `${frame.name === "Original" ? 0 : padding}%`;
  const imageScale = frame.portraitScale * (refining ? zoom / 100 : 1);
  const changed = backdrop !== backdrops[0] || frame !== frames[0] || !comparing || split !== 50 || zoom !== 100 || padding !== 0;

  function reset() {
    setBackdrop(backdrops[0]);
    setFrame(frames[0]);
    setPreviewMode("Compare");
    setSplit(50);
    setZoom(100);
    setPadding(0);
  }

  return (
    <div className="overflow-hidden rounded-[18px] border border-rule bg-paper max-sm:rounded-xl max-sm:[&_button]:min-h-11 max-sm:[&_button]:focus-visible:outline-offset-[-2px]">
      <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-2 sm:px-5">
        <h3 className="text-sm font-semibold">Sample editor</h3>
        <button type="button" onClick={reset} disabled={!changed}
          className="preview-control disabled:cursor-default disabled:opacity-60">
          <RotateCcw size={14} aria-hidden="true" /> Reset
        </button>
      </div>
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(274px,33%)]">
        <figure className="grid min-w-0 bg-quiet">
          <div className="grid h-(--preview-height) place-items-center px-4 [--preview-height:clamp(230px,33vw,360px)] sm:px-6">
            <div
              className={`relative max-w-full overflow-hidden rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${backdrop.className}`}
              style={{ aspectRatio: `${frame.width} / ${frame.height}`, width: `min(100%, calc((var(--preview-height) - 32px) * ${ratio}))` }}
            >
              {previewMode !== "Original" && (
                <div className="absolute overflow-hidden" style={{ inset: imageInset }}>
                  <Image
                    src={foxCutout}
                    fill
                    unoptimized
                    alt={`Fox cutout on the ${backdrop.name.toLowerCase()} backdrop`}
                    className="origin-[50%_38%] object-contain"
                    style={{ scale: imageScale }}
                  />
                </div>
              )}
              {previewMode !== "Cutout" && (
                <div className="checkerboard absolute inset-0" style={comparing ? { clipPath: `inset(0 ${100 - split}% 0 0)` } : undefined}>
                  <div className="absolute overflow-hidden" style={{ inset: imageInset }}>
                    <Image
                      src={foxOriginal}
                      fill
                      unoptimized
                      alt="Red fox against the original slate-blue backdrop"
                      className="origin-[50%_38%] object-contain"
                      style={{ scale: imageScale }}
                    />
                  </div>
                </div>
              )}
              {comparing && (
                <>
                  <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 border-l border-white bg-black/60" style={{ left: `${split}%` }} />
                  <span aria-hidden="true" className="pointer-events-none absolute top-1/2 grid size-9 -translate-1/2 place-items-center rounded-full border border-muted/45 bg-paper text-ink" style={{ left: `clamp(18px, ${split}%, calc(100% - 18px))` }}>
                    <ChevronsLeftRight size={17} />
                  </span>
                  <input
                    className="preview-compare-input"
                    type="range"
                    min={0}
                    max={100}
                    value={split}
                    aria-label="Compare the original and cutout"
                    aria-valuetext={`${split}% original, ${100 - split}% cutout`}
                    onChange={(event) => setSplit(event.currentTarget.valueAsNumber)}
                  />
                </>
              )}
            </div>
          </div>
          <figcaption className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-rule bg-paper px-4 py-2 sm:px-5">
            <div role="group" aria-label="Preview mode" className="flex gap-1">
              {previewModes.map((mode) => (
                <button key={mode} type="button" aria-pressed={previewMode === mode} onClick={() => setPreviewMode(mode)} className="preview-control min-h-8 px-2">
                  {mode}
                </button>
              ))}
            </div>
            <span className="text-xs text-muted tabular-nums">Canvas · {frame.width} × {frame.height}</span>
          </figcaption>
        </figure>
        <div className="min-w-0 border-t border-rule md:border-t-0 md:border-l">
          <div className="border-b border-rule px-3 py-2.5 sm:px-4">
            <div role="group" aria-label="Editor tools" className="grid grid-cols-3 gap-1 rounded-lg bg-quiet p-1">
              {tools.map(({ name, icon: Icon }) => (
                <button key={name} type="button" aria-pressed={name === tool} onClick={() => setTool(name)} className="preview-control gap-1 px-1 aria-pressed:bg-paper aria-pressed:text-ink">
                  <Icon size={14} aria-hidden="true" /> {name}
                </button>
              ))}
            </div>
          </div>

          <div className="px-4 py-4 sm:px-5 sm:py-5">
            {tool === "Backdrop" && (
              <fieldset>
                <legend className="text-sm font-semibold">Background</legend>
                <div className="mt-2 grid grid-cols-2 gap-1 md:grid-cols-1">
                  {backdrops.map((item) => (
                    <button key={item.name} type="button" className="preview-control min-w-0 justify-start gap-2 px-2 aria-[pressed=false]:hover:bg-quiet md:min-h-10"
                      aria-pressed={backdrop === item} onClick={() => {
                        setBackdrop(item);
                        if (previewMode === "Original") setPreviewMode("Cutout");
                      }}>
                      <span className={`size-5 shrink-0 rounded border border-ink/10 ${item.className}`} aria-hidden="true" />
                      {item.name}
                      {backdrop === item && <Check size={14} className="ml-auto hidden shrink-0 md:block" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {refining && <RangeControl label="Zoom" value={zoom} min={100} max={200} step={5} onChange={setZoom} />}

            {tool === "Frame" && (
              <div className="grid gap-5">
                <fieldset>
                  <legend className="text-sm font-semibold">Canvas size</legend>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {frames.map((item) => (
                      <button key={item.name} type="button" className="preview-control border border-rule" aria-pressed={frame === item} onClick={() => setFrame(item)}>
                        {item.name}
                      </button>
                    ))}
                  </div>
                </fieldset>
                {frame.name !== "Original" && <RangeControl label="Padding" value={padding} min={0} max={40} step={1} onChange={setPadding} />}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
