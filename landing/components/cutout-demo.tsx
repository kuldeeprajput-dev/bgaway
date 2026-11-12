"use client";

import Image from "next/image";
import { ChevronsLeftRight, Columns2, ScanLine } from "lucide-react";
import { useState, type CSSProperties } from "react";

export function CutoutDemo() {
  const [comparing, setComparing] = useState(false);
  const [position, setPosition] = useState(50);
  const imageClass = `h-full w-full select-none object-contain ${comparing ? "" : "max-sm:object-cover"}`;

  return (
    <figure className="overflow-hidden rounded-[20px] border border-rule bg-paper text-left max-sm:rounded-xl max-sm:[&_button]:focus-visible:outline-offset-[-2px]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-3 py-2.5 max-sm:gap-x-1 max-sm:py-2 sm:px-4">
        <span className="text-sm font-semibold">Cutout preview</span>
        <div role="group" aria-label="Preview layout" className="flex gap-1">
          <button className="preview-control max-sm:min-h-11 max-sm:px-1.5" type="button" aria-pressed={!comparing} onClick={() => setComparing(false)}><Columns2 size={15} aria-hidden="true" />Side by side</button>
          <button className="preview-control max-sm:min-h-11 max-sm:px-1.5" type="button" aria-pressed={comparing} onClick={() => setComparing(true)}><ChevronsLeftRight size={16} aria-hidden="true" />Slider</button>
        </div>
      </div>
      <div className="bg-[#f3f5f6] p-2 sm:p-3">
        <div
          className={`compare-canvas relative grid h-[clamp(142px,32vw,340px)] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-[10px] border border-rule bg-[#e8e8eb] max-sm:h-[clamp(142px,43vw,224px)] ${comparing ? "mx-auto max-w-[580px]" : "grid-cols-2 gap-px"}`}
          style={{ "--split": `${position}%` } as CSSProperties}
        >
          <div className="relative min-h-0 min-w-0 bg-quiet">
            <Image src="/images/portrait-original.webp" width={1080} height={720} alt="Portrait against a slate-blue backdrop" unoptimized preload className={imageClass} draggable={false} />
            <span aria-hidden="true" className="preview-label left-2 sm:left-3">Original</span>
          </div>
          <div className={`checkerboard min-h-0 min-w-0 ${comparing ? "absolute inset-0 [clip-path:inset(0_0_0_var(--split))]" : "relative"}`}>
            <Image src="/images/portrait-cutout.webp" width={1080} height={720} alt="The same portrait with its background removed" unoptimized preload className={imageClass} draggable={false} />
            <span aria-hidden="true" className={`preview-label ${comparing ? "right-2 sm:right-3" : "left-2 sm:left-3"}`}>Result</span>
          </div>
          {comparing && (
            <>
              <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[var(--split)] w-0.5 -translate-x-1/2 bg-white" />
              <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-[clamp(18px,var(--split),calc(100%-18px))] grid size-9 -translate-1/2 place-items-center rounded-full border border-rule bg-white"><ChevronsLeftRight size={19} /></span>
              <input className="compare-input" type="range" min={0} max={100} value={position} aria-label="Compare original and cutout" aria-valuetext={`${position}% original, ${100 - position}% cutout`} onChange={event => setPosition(event.currentTarget.valueAsNumber)} />
            </>
          )}
        </div>
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 border-t border-rule px-3 py-3 text-xs text-muted max-sm:py-2.5 sm:px-4">
        <span className={comparing ? undefined : "max-sm:hidden"}>{comparing ? "Drag the divider or use the arrow keys." : "Original and result at the same scale."}</span>
        <span className={`inline-flex items-center gap-1.5 ${comparing ? "max-sm:hidden" : ""}`}><ScanLine size={14} aria-hidden="true" /> Fast model · 1080 × 720</span>
      </figcaption>
    </figure>
  );
}
