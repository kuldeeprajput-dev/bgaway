"use client";

import Image from "next/image";
import { Crop, Image as ImageIcon, RotateCcw, ScanLine } from "lucide-react";
import { useState } from "react";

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
  const [showOriginal, setShowOriginal] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [padding, setPadding] = useState(0);
  const refining = tool === "Refine";
  const original = refining && showOriginal;
  const ratio = frame.width / frame.height;
  const changed = backdrop !== backdrops[0] || frame !== frames[0] || showOriginal || zoom !== 100 || padding !== 0;

  function reset() {
    setBackdrop(backdrops[0]);
    setFrame(frames[0]);
    setShowOriginal(false);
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
        <figure className="grid min-w-0 bg-[#f2f3f4]">
          <div className="grid h-(--preview-height) place-items-center px-4 [--preview-height:clamp(230px,33vw,360px)] sm:px-6">
            <div className={`relative max-w-full overflow-hidden rounded-lg ${original ? "checkerboard" : backdrop.className}`}
              style={{ aspectRatio: `${frame.width} / ${frame.height}`, width: `min(100%, calc((var(--preview-height) - 32px) * ${ratio}))` }}>
              <div className="absolute overflow-hidden" style={{ inset: `${frame.name === "Original" ? 0 : padding}%` }}>
                <Image
                  src={original ? "/images/portrait-original.webp" : "/images/portrait-cutout.webp"}
                  fill
                  unoptimized
                  alt={original ? "Portrait against the original slate-blue backdrop" : `Portrait cutout on the ${backdrop.name.toLowerCase()} backdrop`}
                  className="origin-[50%_38%] object-contain"
                  style={{ scale: frame.portraitScale * (refining ? zoom / 100 : 1) }}
                />
              </div>
            </div>
          </div>
          <figcaption className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 border-t border-rule bg-paper px-4 py-2.5 text-xs text-muted tabular-nums sm:px-5">
            <span>{original ? "Original" : "Cutout"}{refining && ` · ${zoom}% zoom`}</span>
            <span>Canvas · {frame.width} × {frame.height}</span>
          </figcaption>
        </figure>
        <div className="min-w-0 border-t border-rule md:border-t-0 md:border-l">
          <div role="group" aria-label="Editor tools" className="flex flex-wrap gap-1 border-b border-rule px-3 py-2 sm:px-4">
            {tools.map(({ name, icon: Icon }) => (
              <button key={name} type="button" aria-pressed={name === tool} onClick={() => setTool(name)} className="preview-control px-2">
                <Icon size={15} aria-hidden="true" /> {name}
              </button>
            ))}
          </div>

          <div className="px-4 py-4 sm:px-5 sm:py-5">
            {tool === "Backdrop" && (
              <fieldset>
                <legend className="text-sm font-semibold">Background</legend>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {backdrops.map((item) => (
                    <button key={item.name} type="button" className="preview-control justify-start border border-rule"
                      aria-pressed={backdrop === item} onClick={() => setBackdrop(item)}>
                      <span className={`size-4 shrink-0 rounded-[3px] border border-rule ${item.className}`} aria-hidden="true" />
                      {item.name}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {refining && (
              <div className="grid gap-5">
                <fieldset>
                  <legend className="text-sm font-semibold">Compare edges</legend>
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="preview-control flex-1 border border-rule" aria-pressed={showOriginal} onClick={() => setShowOriginal(true)}>Original</button>
                    <button type="button" className="preview-control flex-1 border border-rule" aria-pressed={!showOriginal} onClick={() => setShowOriginal(false)}>Cutout</button>
                  </div>
                </fieldset>
                <RangeControl label="Zoom" value={zoom} min={100} max={200} step={5} onChange={setZoom} />
              </div>
            )}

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
