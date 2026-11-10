import { fileNameOf } from "../utils/format";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { setEditOpen } from "../features/appShell";
import { Dropdown } from "../features/settings/dropdown";
import {
  chooseBackgroundImage, chooseSwatch, deletePreset, editHex, exportControls, finishHex, flipImage, hexDraft, pickFromWheel,
  pickScreenColor, presetDropdown, resetColorAdjustments, resetEdge, resetSubject, rotateImage,
  savePreset, selectBackground, setAutoCrop, setColorValue, setCustomSize, setEffectSlider, setGradientAngle,
  setGradientColor, setOutlineColor, sizeDropdown, wheelVisuals,
} from "../features/inspector/exportInspector";

const inspectorClasses =
  "flex [flex:0_0_clamp(300px,27vw,370px)] flex-col min-w-0 min-h-0 [border:1px_solid_var(--border)]" +
  " rounded-[var(--radius-lg)] [background:var(--bg-1)] overflow-hidden" +
  " [-webkit-font-smoothing:antialiased] [&_.theme-option]:min-w-0 [&_.theme-option]:[padding-inline:8px]" +
  " max-[680px]:[flex:1_0_260px]";

const inspectorTabClasses =
  "min-h-10 [padding:0_0_1px] [border:0] [&]:[border-bottom:2px_solid_transparent] [background:transparent]" +
  " text-[color:var(--text-2)] [font:500_14px_var(--font-sans)] cursor-pointer" +
  " hover:text-[color:var(--text-0)] [&.active]:text-[color:var(--text-0)]" +
  " [&.active]:[border-bottom-color:var(--accent)]";

const inspectorPaneClasses = "flex flex-col gap-5";

const bgModeToggleClasses =
  "[&#bgModeToggle]:items-start [&#bgModeToggle]:flex-wrap [&#bgModeToggle]:gap-2 [&#bgModeToggle]:p-0" +
  " [&#bgModeToggle]:[background:transparent] [&#bgModeToggle_.theme-option]:[flex:0_0_auto]" +
  " [&#bgModeToggle_.theme-option]:min-h-11 [&#bgModeToggle_.theme-option]:[padding-inline:18px]" +
  " [&#bgModeToggle_.theme-option]:border-[color:var(--border)]";

const colorPickerClasses = "flex flex-col gap-2.5 [padding-top:4px]";

const colorWheelClasses =
  "relative w-[160px] h-[160px] rounded-[50%] [margin:0_auto]" +
  " [background:radial-gradient(circle_closest-side,#ffffff_0%,rgba(255,255,255,0)_100%),conic-gradient(from_0deg,#ff0000,#ffff00,#00ff00,#00ffff,#0000ff,#ff00ff,#ff0000)]" +
  " [cursor:crosshair] [touch-action:none] [border:1px_solid_var(--border)]";

const valueSliderClasses =
  "[-webkit-appearance:none] [appearance:none] w-full h-2.5 m-0 rounded-[5px]" +
  " [border:1px_solid_var(--border)] cursor-pointer [&::-webkit-slider-thumb]:[-webkit-appearance:none]" +
  " [&::-webkit-slider-thumb]:[appearance:none] [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4" +
  " [&::-webkit-slider-thumb]:rounded-[50%] [&::-webkit-slider-thumb]:[background:#ffffff]" +
  " [&::-webkit-slider-thumb]:[border:1px_solid_rgba(0,0,0,0.55)] [&::-webkit-slider-thumb]:cursor-pointer";

const hexInputClasses =
  "flex-1 min-w-0 [background:var(--bg-2)] [border:1px_solid_var(--border)] rounded-[var(--radius-sm)]" +
  " text-[color:var(--text-0)] [padding:6px_8px] text-[12.5px] [font-family:var(--font-mono)]" +
  " [text-transform:uppercase] [-webkit-user-select:text] [user-select:text] [&:focus]:[outline:none]" +
  " [&:focus]:border-[color:var(--border-hover)]";

const colorSwatchClasses =
  "[appearance:none] w-6 h-6 p-0 rounded-[50%] [border:1px_solid_var(--border-hover)] cursor-pointer" +
  " hover:border-[color:var(--accent)]";

const imagePickerClasses = "[.inspector_&]:flex-wrap flex items-center gap-2 [padding-top:2px]";

const edgeLabelsClasses = "flex items-center justify-between text-[11px] text-[color:var(--text-2)]";

const inspectorDropdownClasses = "relative [&_.dropdown-trigger:disabled]:cursor-default";
const inspectorTabs = [
  { key: "backdrop", label: "Backdrop", panel: "tabBackdrop" },
  { key: "refine", label: "Refine", panel: "tabRefine" },
  { key: "frame", label: "Frame", panel: "tabFrame" },
] as const;

export function Inspector({ open }: { open: boolean }) {
  const [tabIndex, setTabIndex] = useState(0);
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const activeTab = inspectorTabs[tabIndex].key;
  const { options, hsv, sizeRevision } = useSyncExternalStore(exportControls.subscribe, exportControls.getSnapshot);
  const hex = useSyncExternalStore(hexDraft.subscribe, hexDraft.getSnapshot);
  const [presetName, setPresetName] = useState("");
  const colorWheel = wheelVisuals(hsv);
  const customWidth = useRef<HTMLInputElement>(null);
  const customHeight = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (customWidth.current) customWidth.current.value = String(options.customW);
    if (customHeight.current) customHeight.current.value = String(options.customH);
  }, [options.customW, options.customH, sizeRevision]);

  return (
    <aside id="studioInspector" className={(open ? "inspector" : "inspector hidden") + " " + inspectorClasses} aria-label="Edit image">
      <div id="inspectorTabs" className="inspector-tabs flex gap-3.5 [margin:8px_16px_0] [border-bottom:1px_solid_var(--rule)]" role="tablist" aria-label="Editing tools">
        {inspectorTabs.map((tab, index) => (
          <button
            key={tab.key}
            id={`inspector-tab-${tab.key}`}
            ref={(button) => { tabButtons.current[index] = button; }}
            className={(index === tabIndex ? "inspector-tab active" : "inspector-tab") + " " + inspectorTabClasses}
            data-tab={tab.key}
            role="tab"
            aria-controls={tab.panel}
            aria-selected={index === tabIndex}
            tabIndex={index === tabIndex ? 0 : -1}
            onClick={() => setTabIndex(index)}
            onKeyDown={(event) => {
              const last = inspectorTabs.length - 1;
              const next = event.key === "Home" ? 0
                : event.key === "End" ? last
                : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
                : event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
                : null;
              if (next === null) return;
              event.preventDefault();
              tabButtons.current[next]?.focus();
              setTabIndex(next);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="inspector-body flex-1 min-h-0 overflow-y-auto [overscroll-behavior:contain] p-4">
        {/* Tab 1: Backdrop & Presets */}
        <div id="tabBackdrop" role="tabpanel" aria-labelledby="inspector-tab-backdrop" className={(activeTab === "backdrop" ? "inspector-pane" : "inspector-pane hidden") + " " + inspectorPaneClasses}>
          <div className="export-section">
            <span className="settings-section-title">Background fill</span>
            <div className={`theme-toggle ${bgModeToggleClasses}`} id="bgModeToggle" role="group" aria-label="Background fill">
              <button className={options.bgMode === "transparent" ? "theme-option active" : "theme-option"} data-bg-mode="transparent" aria-pressed={options.bgMode === "transparent"} onClick={() => selectBackground("transparent")}>None</button>
              <button className={options.bgMode === "color" ? "theme-option active" : "theme-option"} data-bg-mode="color" aria-pressed={options.bgMode === "color"} onClick={() => selectBackground("color")}>Color</button>
              <button className={options.bgMode === "image" ? "theme-option active" : "theme-option"} data-bg-mode="image" aria-pressed={options.bgMode === "image"} onClick={() => selectBackground("image")}>Image</button>
              <button className={options.bgMode === "gradient" ? "theme-option active" : "theme-option"} data-bg-mode="gradient" aria-pressed={options.bgMode === "gradient"} onClick={() => selectBackground("gradient")}>Gradient</button>
              <button className={options.bgMode === "blur" ? "theme-option active" : "theme-option"} data-bg-mode="blur" aria-pressed={options.bgMode === "blur"} onClick={() => selectBackground("blur")}>Blur photo</button>
            </div>

            <div id="colorPicker" className={(options.bgMode === "color" ? "color-picker" : "color-picker hidden") + " " + colorPickerClasses}>
              <div className={`color-wheel ${colorWheelClasses}`} id="colorWheel"
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    pickFromWheel(event.currentTarget, event.clientX, event.clientY);
                  }}
                  onPointerMove={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      pickFromWheel(event.currentTarget, event.clientX, event.clientY);
                    }
                  }}>
                <div className="color-wheel-shade absolute inset-0 rounded-[50%] [background:#000000] opacity-0 pointer-events-none" id="colorWheelShade" style={{ opacity: colorWheel.shade }}></div>
                <div className={`
                  color-wheel-thumb absolute w-3.5 h-3.5 rounded-[50%] [border:2px_solid_#ffffff]
                  [box-shadow:0_0_0_1px_rgba(0,0,0,0.55)] [transform:translate(-50%,-50%)] pointer-events-none
                `} id="colorWheelThumb" style={{ left: colorWheel.left, top: colorWheel.top }}></div>
              </div>
              <input type="range" id="valueSlider" value={colorWheel.value} style={{ background: colorWheel.gradient }} onChange={(event) => setColorValue(event.currentTarget.value)} className={`value-slider ${valueSliderClasses}`} min="0" max="100" aria-label="Brightness" />
              <div className="color-hex-row flex items-center gap-2">
                <span className="color-preview w-[30px] h-[30px] rounded-[var(--radius-sm)] [border:1px_solid_var(--border-hover)] shrink-0" id="colorPreview" style={{ backgroundColor: colorWheel.color }}></span>
                <input type="text" id="hexInput" value={hex} onBlur={(event) => finishHex(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onChange={(event) => editHex(event.currentTarget.value)} className={`hex-input ${hexInputClasses}`} maxLength={7} spellCheck="false" aria-label="Hex color" />
                <button id="eyedropperBtn" onClick={() => void pickScreenColor()} className={"EyeDropper" in window ? "btn btn-ghost btn-small" : "btn btn-ghost btn-small hidden"} title="Pick color from screen">Pick</button>
              </div>
              <div className="color-swatches flex gap-2" id="colorSwatches">
                <button className={`color-swatch ${colorSwatchClasses}`} data-color="#ffffff" onClick={() => chooseSwatch("#ffffff")} style={{ background: "#ffffff" }} aria-label="White"></button>
                <button className={`color-swatch ${colorSwatchClasses}`} data-color="#121110" onClick={() => chooseSwatch("#121110")} style={{ background: "#121110" }} aria-label="Obsidian"></button>
                <button className={`color-swatch ${colorSwatchClasses}`} data-color="#f4f0e8" onClick={() => chooseSwatch("#f4f0e8")} style={{ background: "#f4f0e8" }} aria-label="Cream"></button>
                <button className={`color-swatch ${colorSwatchClasses}`} data-color="#3d7a5a" onClick={() => chooseSwatch("#3d7a5a")} style={{ background: "#3d7a5a" }} aria-label="Sage"></button>
                <button className={`color-swatch ${colorSwatchClasses}`} data-color="#2b5982" onClick={() => chooseSwatch("#2b5982")} style={{ background: "#2b5982" }} aria-label="Slate Blue"></button>
                <button className={`color-swatch ${colorSwatchClasses}`} data-color="#c55221" onClick={() => chooseSwatch("#c55221")} style={{ background: "#c55221" }} aria-label="Terracotta"></button>
              </div>
            </div>

            <div id="imagePicker" className={(options.bgMode === "image" ? "image-picker" : "image-picker hidden") + " " + imagePickerClasses}>
              <button id="chooseBgImageBtn" onClick={() => void chooseBackgroundImage()} className="btn btn-ghost btn-small">Choose image&hellip;</button>
              <span id="bgImageName" className="bg-image-name"></span>
            </div>

            <div id="gradientPicker" className={(options.bgMode === "gradient" ? "color-picker" : "color-picker hidden") + " " + colorPickerClasses}>
              <div className={`image-picker ${imagePickerClasses}`}>
                <input type="color" id="gradientFrom" value={options.gradientFrom} onChange={(event) => setGradientColor("gradientFrom", event.currentTarget.value)} className="color-input" aria-label="Gradient start color" />
                <input type="color" id="gradientTo" value={options.gradientTo} onChange={(event) => setGradientColor("gradientTo", event.currentTarget.value)} className="color-input" aria-label="Gradient end color" />
                <span className="bg-image-name">Start &amp; end colors</span>
              </div>
              <input type="range" id="gradientAngle" value={options.gradientAngle} onChange={(event) => setGradientAngle(event.currentTarget.value)} className="edge-slider" min="0" max="360" step="5" aria-label="Gradient angle" />
              <div className={`edge-labels ${edgeLabelsClasses}`}><span>Angle</span></div>
            </div>

            <div id="blurPicker" className={(options.bgMode === "blur" ? "color-picker" : "color-picker hidden") + " " + colorPickerClasses}>
              <input type="range" id="blurSlider" value={options.blurBg} onChange={(event) => setEffectSlider("blurBg", event.currentTarget.value)} className="edge-slider" min="5" max="100" step="5" aria-label="Background blur strength" />
              <div className={`edge-labels ${edgeLabelsClasses}`}><span>Soft</span><span>Strong</span></div>
              <p className="settings-hint">Places a blurred copy of the source photo behind the subject.</p>
            </div>

            <p className={options.bgMode === "image" && !options.bgImagePath ? "settings-hint" : "settings-hint hidden"} id="backdropHint">{options.bgMode === "image" && !options.bgImagePath ? "Choose a picture to place behind the subject." : ""}</p>
          </div>

          <div className="export-section">
            <span className="settings-section-title">Presets</span>
            <Dropdown id="presetSelect" className={`inspector-dropdown ${inspectorDropdownClasses}`} listLabel="Saved presets" placeholder="No saved presets yet" controller={presetDropdown} />
            <div className={`image-picker ${imagePickerClasses}`}>
              <input id="presetName" value={presetName} onChange={(event) => setPresetName(event.currentTarget.value)} className="text-input" type="text" maxLength={40} placeholder="Save current setup…" aria-label="Preset name" />
              <button id="presetSaveBtn" onClick={() => { if (savePreset(presetName)) setPresetName(""); }} className="btn btn-ghost btn-small">Save</button>
              <button id="presetDeleteBtn" onClick={deletePreset} className="btn btn-ghost btn-small">Delete</button>
            </div>
          </div>
        </div>

        {/* Tab 2: Edge & Color Refinements */}
        <div id="tabRefine" role="tabpanel" aria-labelledby="inspector-tab-refine" className={(activeTab === "refine" ? "inspector-pane" : "inspector-pane hidden") + " " + inspectorPaneClasses}>
          <div className="export-section">
            <span className="settings-section-title">Edge Softness</span>
            <input type="range" id="edgeSlider" value={options.edge} onChange={(event) => setEffectSlider("edge", event.currentTarget.value)} className="edge-slider" min="-100" max="100" step="5" aria-label="Edge softness" />
            <div className={`edge-labels ${edgeLabelsClasses}`}>
              <span>Sharper</span>
              <button id="edgeResetBtn" onClick={resetEdge} className="edge-reset">Reset</button>
              <span>Softer</span>
            </div>
          </div>

          <div className="export-section">
            <span className="settings-section-title">Edge Position</span>
            <input type="range" id="growSlider" value={options.grow} onChange={(event) => setEffectSlider("grow", event.currentTarget.value)} className="edge-slider" min="-100" max="100" step="5" aria-label="Shrink or grow edge" />
            <div className={`edge-labels ${edgeLabelsClasses}`}><span>Shrink</span><span>Grow</span></div>
          </div>

          <div className="export-section">
            <span className="settings-section-title">Color Defringe</span>
            <input type="range" id="defringeSlider" value={options.defringe} onChange={(event) => setEffectSlider("defringe", event.currentTarget.value)} className="edge-slider" min="0" max="100" step="5" aria-label="Defringe strength" />
            <div className={`edge-labels ${edgeLabelsClasses}`}><span>Off</span><span>Strong</span></div>
            <p className="settings-hint">Strips old background color halos from semi-transparent edges.</p>
          </div>

          <div className="export-section">
            <span className="settings-section-title">Drop Shadow</span>
            <input type="range" id="shadowSlider" value={options.shadow} onChange={(event) => setEffectSlider("shadow", event.currentTarget.value)} className="edge-slider" min="0" max="100" step="5" aria-label="Shadow strength" />
            <div className={`edge-labels ${edgeLabelsClasses}`}><span>Off</span><span>Strong</span></div>
          </div>

          <div className="export-section">
            <span className="settings-section-title">Sticker Outline</span>
            <input type="range" id="outlineSlider" value={options.outline} onChange={(event) => setEffectSlider("outline", event.currentTarget.value)} className="edge-slider" min="0" max="100" step="5" aria-label="Outline width" />
            <div className={`edge-labels ${edgeLabelsClasses}`}><span>Off</span><span>Thick</span></div>
            <div className={`image-picker ${imagePickerClasses}`}>
              <input type="color" id="outlineColor" value={options.outlineColor} onChange={(event) => setOutlineColor(event.currentTarget.value)} className="color-input" aria-label="Outline color" />
              <span className="bg-image-name">Outline color</span>
            </div>
          </div>

          <div className="export-section">
            <span className="settings-section-title">Subject Color</span>
            <input type="range" id="brightnessSlider" value={options.brightness} onChange={(event) => setEffectSlider("brightness", event.currentTarget.value)} className="edge-slider" min="-100" max="100" step="5" aria-label="Brightness" />
            <div className={`edge-labels ${edgeLabelsClasses}`}><span>Brightness</span></div>
            <input type="range" id="contrastSlider" value={options.contrast} onChange={(event) => setEffectSlider("contrast", event.currentTarget.value)} className="edge-slider" min="-100" max="100" step="5" aria-label="Contrast" />
            <div className={`edge-labels ${edgeLabelsClasses}`}><span>Contrast</span></div>
            <input type="range" id="saturationSlider" value={options.saturation} onChange={(event) => setEffectSlider("saturation", event.currentTarget.value)} className="edge-slider" min="-100" max="100" step="5" aria-label="Saturation" />
            <div className={`edge-labels ${edgeLabelsClasses}`}>
              <span>Saturation</span>
              <button id="colorAdjustResetBtn" onClick={resetColorAdjustments} className="edge-reset">Reset</button>
            </div>
          </div>
        </div>

        {/* Tab 3: Transform, Canvas Size & Framing */}
        <div id="tabFrame" role="tabpanel" aria-labelledby="inspector-tab-frame" className={(activeTab === "frame" ? "inspector-pane" : "inspector-pane hidden") + " " + inspectorPaneClasses}>
          <div className="export-section">
            <span className="settings-section-title">Orientation</span>
            <div className="theme-toggle">
              <button id="flipHBtn" onClick={() => flipImage("flipH")} className={options.flipH ? "theme-option active" : "theme-option"}>Flip H</button>
              <button id="flipVBtn" onClick={() => flipImage("flipV")} className={options.flipV ? "theme-option active" : "theme-option"}>Flip V</button>
              <button id="rotateBtn" onClick={rotateImage} className={options.rotate !== 0 ? "theme-option active" : "theme-option"}>{options.rotate === 0 ? "Rotate" : `Rotate ${options.rotate * 90}°`}</button>
            </div>
          </div>

          <div className="export-section">
            <span className="settings-section-title">Canvas Size</span>
            <Dropdown id="sizeSelect" className={`inspector-dropdown ${inspectorDropdownClasses}`} listLabel="Output size" placeholder="Original size" controller={sizeDropdown} />
            <div id="customSizeRow" className={(options.size === "custom" ? "image-picker" : "image-picker hidden") + " " + imagePickerClasses}>
              <input id="customW" ref={customWidth} onInput={(event) => setCustomSize("customW", event.currentTarget.value)} type="number" className="text-input" min="1" max="10000" aria-label="Width in pixels" />
              <span className="settings-label">&times;</span>
              <input id="customH" ref={customHeight} onInput={(event) => setCustomSize("customH", event.currentTarget.value)} type="number" className="text-input" min="1" max="10000" aria-label="Height in pixels" />
            </div>
          </div>

          <div className={options.size === "original" ? "export-section hidden" : "export-section"} id="subjectSection">
            <span className="settings-section-title">Subject Framing</span>
            <input type="range" id="subjectSizeSlider" value={options.subjectSize} onChange={(event) => setEffectSlider("subjectSize", event.currentTarget.value)} className="edge-slider" min="20" max="200" step="5" aria-label="Subject size" />
            <div className={`edge-labels ${edgeLabelsClasses}`}>
              <span>Scale</span>
              <button id="subjectResetBtn" onClick={resetSubject} className="edge-reset">Reset</button>
            </div>
            <input type="range" id="paddingSlider" value={options.padding} onChange={(event) => setEffectSlider("padding", event.currentTarget.value)} className="edge-slider" min="0" max="30" step="1" aria-label="Padding around subject" />
            <div className={`edge-labels ${edgeLabelsClasses}`}><span>Margin</span></div>
            <input type="range" id="subjectXSlider" value={options.subjectX} onChange={(event) => setEffectSlider("subjectX", event.currentTarget.value)} className="edge-slider" min="-100" max="100" step="1" aria-label="Horizontal offset" />
            <div className={`edge-labels ${edgeLabelsClasses}`}><span>Left</span><span>Right</span></div>
            <input type="range" id="subjectYSlider" value={options.subjectY} onChange={(event) => setEffectSlider("subjectY", event.currentTarget.value)} className="edge-slider" min="-100" max="100" step="1" aria-label="Vertical offset" />
            <div className={`edge-labels ${edgeLabelsClasses}`}><span>Up</span><span>Down</span></div>
            <p className="settings-hint">Drag directly inside the Result canvas to reposition.</p>
          </div>

          <div className="export-section">
            <span className="settings-section-title">Auto-Crop</span>
            <div className="theme-toggle" id="autoCropToggle">
              <button className={!options.autoCrop ? "theme-option active" : "theme-option"} data-autocrop="off" onClick={() => setAutoCrop(false)}>Off</button>
              <button className={options.autoCrop ? "theme-option active" : "theme-option"} data-autocrop="on" onClick={() => setAutoCrop(true)}>On</button>
            </div>
            <p className="settings-hint">Trims empty transparent margins when using Original size.</p>
          </div>
        </div>
      </div>
      <div className="inspector-footer flex justify-end [padding:8px_0] [margin:0_16px] [border-top:1px_solid_var(--rule)] [&_.btn]:min-h-9">
        <button id="editDoneBtn" onClick={() => setEditOpen(false, true)} className="btn btn-ghost btn-small" type="button">Done</button>
      </div>
    </aside>
  );
}
