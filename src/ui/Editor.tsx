import { workspaceControls } from "../state/workspaceView";
import { brushView, finishTouchup, redoTouchup, setBrushDiameter, setBrushMode, undoTouchup } from "../features/workspace/touchupBrush";
import { exportControls, exportSummary, selectExportFormat } from "../features/inspector/exportInspector";
import { StatusText } from "./StatusText";
import { backFromSingle, cancelSingleProcessing, copyResult, removeBackground, resetZoom, runSingleExport, singleStatus, toggleCompare, toggleFormat, toggleTouchup, zoomIn, zoomOut } from "../features/workspace/singleView";
import { useEffect, useSyncExternalStore } from "react";
import { setEditOpen, setExportOptionsOpen, shellView } from "../features/appShell";
import { backFromBatch, BatchList, BatchProgress, batchStatus, cancelBatchProcessing, processBatch, runBatchExport } from "../features/workspace/batchView";
import { Dropdown } from "../features/settings/dropdown";
import { modelDropdowns } from "../features/settings/settingsDrawer";
import { Inspector } from "./Inspector";

const studioShellClasses =
  "relative flex-1 flex flex-col min-w-0 min-h-0" +
  " [padding:8px_var(--workspace-gutter)_clamp(16px,3.15vh,28px)] max-[680px]:min-h-[620px]" +
  " max-[680px]:[&:has(.inspector:not(.hidden))]:[min-height:min-content]";

const workspaceToolbarClasses = "flex items-center gap-2.5 max-[680px]:flex-wrap";

const fileMetaClasses =
  "[.workspace-toolbar_&]:flex-1 flex items-baseline gap-2.5 min-w-0" +
  " max-[680px]:[.workspace-toolbar_&]:[flex-basis:calc(100%_-_56px)]";

const fileNameClasses =
  "text-[color:var(--text-0)] whitespace-nowrap overflow-hidden text-ellipsis" +
  " [max-width:min(340px,36vw)] text-[15px] font-medium";

const toolbarActionsClasses =
  "flex items-center gap-2 shrink-0 [&_.btn]:whitespace-nowrap [&_.btn]:shrink-0 max-[680px]:flex-wrap" +
  " max-[680px]:min-w-0 max-[680px]:[margin-left:auto]";

const modelDropdownClasses = "relative [width:min(210px,100%)]";

const canvasRowClasses =
  "relative flex-1 flex items-stretch [gap:clamp(54px,5vw,68px)] min-h-0 max-[680px]:grid" +
  " max-[680px]:[grid-template-columns:minmax(0,1fr)]" +
  " max-[680px]:[grid-template-rows:repeat(2,minmax(148px,1fr))] max-[680px]:gap-y-12";

const canvasPaneClasses =
  "relative flex-1 flex min-w-0 min-h-0 overflow-hidden rounded-[var(--radius-lg)]" +
  " [background:var(--bg-2)]";

const paneHeaderClasses = "absolute z-[2] [inset:17px_auto_auto_22px] pointer-events-none max-[680px]:[inset:11px_auto_auto_14px]";

const paneLabelClasses = "text-[color:var(--text-2)] text-[13px] font-medium";

const paneFrameClasses =
  "flex-1 relative overflow-hidden flex items-center justify-center min-w-0 min-h-0" +
  " [&_img]:[max-width:calc(100%_-_40px)] [&_img]:[max-height:calc(100%_-_100px)] [&_img]:object-contain" +
  " [&_img]:block [&_img]:[image-rendering:auto] max-[680px]:[&_img]:[max-width:calc(100%_-_24px)]" +
  " max-[680px]:[&_img]:[max-height:calc(100%_-_58px)]";

const zoomableClasses =
  "[.pane-frame&]:overflow-hidden [.pane-frame&]:cursor-grab [.pane-frame&]:relative" +
  " [.pane-frame&.panning]:cursor-grabbing [.pane-frame&_img]:[transform-origin:center_center]";

const zoomControlsClasses =
  "absolute z-[3] [inset:auto_auto_16px_16px] flex items-center gap-0.5 p-[3px]" +
  " [border:1px_solid_var(--border)] rounded-[var(--radius-control)] [background:var(--bg-1)]" +
  " [.canvas-row:not(.view-result)_&]:inset-0 [.canvas-row:not(.view-result)_&]:w-max" +
  " [.canvas-row:not(.view-result)_&]:[height:max-content] [.canvas-row:not(.view-result)_&]:[margin:auto]" +
  " [.canvas-row:not(.view-result)_&]:flex-col [.canvas-row:not(.view-result)_&]:gap-1.5" +
  " [.canvas-row:not(.view-result)_&]:p-0 [.canvas-row:not(.view-result)_&]:[border:0]" +
  " [.canvas-row:not(.view-result)_&]:[background:transparent]" +
  " max-[680px]:[.canvas-row:not(.view-result)_&]:flex-row" +
  " max-[680px]:[.canvas-row.view-result_&]:[inset:auto_auto_10px_10px]";

const zoomBtnClasses =
  "[.canvas-row:not(.view-result)_&]:w-10 [.canvas-row:not(.view-result)_&]:h-9" +
  " [.canvas-row:not(.view-result)_&]:rounded-[var(--radius-sm)]" +
  " [.canvas-row:not(.view-result)_&:not(.zoom-btn-text)]:text-[18px] grid place-items-center w-11 h-[42px]" +
  " p-0 [border:0] rounded-[var(--radius-control)] [background:transparent] text-[color:var(--text-0)]" +
  " [font:550_13px_var(--font-sans)] cursor-pointer hover:[background:var(--bg-2)] max-[680px]:w-9" +
  " max-[680px]:h-8 motion-reduce:[transition:none]";

const editorActionsClasses =
  "flex items-center gap-2 self-center justify-center flex-wrap relative" +
  " [margin-top:clamp(12px,2.7vh,24px)] p-[5px] [border:1px_solid_var(--border)] rounded-[29px]" +
  " [background:var(--bg-2)] max-w-full [&_.btn]:min-h-11 [&_.btn]:text-[14px] [&_.btn]:whitespace-nowrap" +
  " max-[680px]:rounded-[var(--radius-lg)] max-[680px]:[&_.btn]:[padding-inline:10px]";

const touchupBarClasses =
  "flex items-center justify-center gap-2 flex-wrap absolute z-[4] [bottom:calc(100%_+_10px)]" +
  " [inset-inline:0] w-max max-w-full [margin-inline:auto] [padding:6px_8px]" +
  " [border:1px_solid_var(--border)] rounded-[var(--radius-md)] [background:var(--bg-1)]" +
  " [-webkit-font-smoothing:antialiased] [.editor-actions_&_.btn]:min-h-[34px]" +
  " [.studio-shell:not([data-mode='single'])_&]:[display:none]";

const touchupSizeClasses =
  "flex items-center gap-2 text-[12px] text-[color:var(--text-1)]" +
  " [&_.edge-slider]:[width:clamp(75px,12vw,112px)] [&_.edge-slider]:m-0" +
  " [&_.edge-slider::-webkit-slider-thumb]:[box-shadow:none]";

const touchupHistoryClasses =
  "flex items-center gap-0.5 [.editor-actions_&_.btn]:[padding-inline:9px] [&_.btn]:border-[transparent]" +
  " [&_.btn:hover:not(:disabled)]:border-[transparent]" +
  " [&_.btn:hover:not(:disabled)]:[background:transparent]" +
  " [&_.btn:hover:not(:disabled)]:text-[color:var(--text-2)]";

const footerActionsClasses =
  "flex items-center justify-end flex-wrap gap-1 [&_.btn]:[padding-inline:16px]" +
  " [&_.btn-ghost]:[background:transparent] [&_.btn-ghost]:border-[transparent]" +
  " [&_.btn-ghost:hover:not(:disabled)]:[background:transparent]" +
  " [&_.btn-ghost:hover:not(:disabled)]:border-[transparent]" +
  " [&_.btn-ghost:hover:not(:disabled)]:text-[color:var(--text-2)]";

const exportActionsClasses =
  "[&_.btn-ghost]:[background:transparent] [&_.btn-ghost]:border-[transparent]" +
  " [&_.btn-ghost:hover:not(:disabled)]:[background:transparent]" +
  " [&_.btn-ghost:hover:not(:disabled)]:border-[transparent]" +
  " [&_.btn-ghost:hover:not(:disabled)]:text-[color:var(--text-2)]" +
  " [&_.btn-primary:hover:not(:disabled)]:[background:var(--accent)]" +
  " [&_.btn-primary:hover:not(:disabled)]:text-[color-mix(in_srgb,var(--on-accent)_88%,var(--accent))]" +
  " [#singleEditorActions:not(.hidden)_+_&]:relative" +
  " [#singleEditorActions:not(.hidden)_+_&]:[margin-left:1px]" +
  " [#singleEditorActions:not(.hidden)_+_&]:[padding-left:10px]" +
  " [#singleEditorActions:not(.hidden)_+_&::before]:[content:'']" +
  " [#singleEditorActions:not(.hidden)_+_&::before]:absolute" +
  " [#singleEditorActions:not(.hidden)_+_&::before]:left-0" +
  " [#singleEditorActions:not(.hidden)_+_&::before]:top-2.5" +
  " [#singleEditorActions:not(.hidden)_+_&::before]:bottom-2.5" +
  " [#singleEditorActions:not(.hidden)_+_&::before]:w-px" +
  " [#singleEditorActions:not(.hidden)_+_&::before]:[background:var(--border)] flex items-center gap-2" +
  " justify-end flex-wrap max-[680px]:[#singleEditorActions:not(.hidden)_+_&]:m-0" +
  " max-[680px]:[#singleEditorActions:not(.hidden)_+_&]:p-0" +
  " max-[680px]:[#singleEditorActions:not(.hidden)_+_&]:justify-center" +
  " max-[680px]:[#singleEditorActions:not(.hidden)_+_&::before]:[display:none]";

const isTransparentClasses =
  "[&.is-transparent]:[background-image:linear-gradient(45deg,var(--text-2)_25%,transparent_25%),linear-gradient(-45deg,var(--text-2)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,var(--text-2)_75%),linear-gradient(-45deg,transparent_75%,var(--text-2)_75%)]" +
  " [&.is-transparent]:[background-size:6px_6px]" +
  " [&.is-transparent]:[background-position:0_0,0_3px,3px_-3px,-3px_0]";

const exportOptionsPanelClasses =
  "absolute z-[4] right-0 [bottom:calc(100%_+_10px)] grid gap-2.5" +
  " [width:min(300px,calc(100vw_-_2_*_var(--workspace-gutter)))] p-3.5 [border:1px_solid_var(--border)]" +
  " rounded-[var(--radius-md)] [background:var(--bg-1)] [box-shadow:var(--shadow-sm)]" +
  " [-webkit-font-smoothing:antialiased]";

export function Editor() {
  const { mode, editOpen, exportOptionsOpen } = useSyncExternalStore(shellView.subscribe, shellView.getSnapshot);
  const hiddenWhen = (condition: boolean) => condition ? " hidden" : "";
  const summary = useSyncExternalStore(exportSummary.subscribe, exportSummary.getSnapshot);
  const format = useSyncExternalStore(exportControls.subscribe, () => exportControls.getSnapshot().options.format);
  const brush = useSyncExternalStore(brushView.subscribe, brushView.getSnapshot);
  const controls = useSyncExternalStore(workspaceControls.subscribe, workspaceControls.getSnapshot);
  const backLabel = editOpen ? "Back to workspace" : "Back to home";

  useEffect(() => {
    if (!exportOptionsOpen) return;
    function closeOutside(event: MouseEvent) {
      if (event.target instanceof Element &&
          !event.target.closest("#exportOptionsBtn, #exportOptionsPanel")) {
        setExportOptionsOpen(false);
      }
    }
    document.addEventListener("click", closeOutside);
    return () => document.removeEventListener("click", closeOutside);
  }, [exportOptionsOpen]);

  return (
    <div className={("editor-page app-page flex flex-1 min-w-0" + hiddenWhen(mode === "home")) + " " + "max-[680px]:overflow-auto"} data-page-section="editor">
      <div id="studioShell" className={("studio-shell" + hiddenWhen(mode === "home")) + " " + studioShellClasses} data-mode={mode}>
        <div className={`
          studio-stage flex-1 flex min-w-0 min-h-0 [gap:clamp(10px,2.25vh,20px)] flex-col
          max-[680px]:[&:has(.inspector:not(.hidden))]:[min-height:min-content]
        `}>
          <div className={("workspace-toolbar" + hiddenWhen(mode !== "batch")) + " " + workspaceToolbarClasses} data-workspace-toolbar="batch">
            <button id="batchBackBtn" disabled={controls.batchBackDisabled} onClick={backFromBatch} className={`
              btn btn-ghost btn-icon [&#batchBackBtn]:[background:transparent] [&#batchBackBtn]:border-[transparent]
              [&#batchBackBtn]:flex-none [&#batchBackBtn:hover]:[background:var(--bg-2)]
            `} aria-label={backLabel} title={backLabel}>
              <svg className="icon" aria-hidden="true"><use href="#icon-back" /></svg>
            </button>
            <div className={`file-meta ${fileMetaClasses}`}>
              <span id="batchSummary" className={`file-name ${fileNameClasses}`}>&mdash;</span>
            </div>
            <div className={`toolbar-actions ${toolbarActionsClasses}`}>
              <Dropdown id="batchModelSelect" className={`model-dropdown ${modelDropdownClasses}`} listLabel="Default batch model" placeholder="Loading models…" controller={modelDropdowns[1]} />
              <button id="batchCancelBtn" disabled={controls.cancellingBatch} onClick={() => void cancelBatchProcessing()} className="btn btn-ghost hidden">Cancel</button>
              <button id="batchStartBtn" disabled={controls.batchStartDisabled} onClick={() => void processBatch()} className="btn btn-primary">Remove BG</button>
            </div>
          </div>
          <div className={("workspace-toolbar" + hiddenWhen(mode !== "single")) + " " + workspaceToolbarClasses} data-workspace-toolbar="single">
            <button id="imageBackBtn" onClick={backFromSingle} className={`
              btn btn-ghost btn-icon [&#imageBackBtn]:[background:transparent] [&#imageBackBtn]:border-[transparent]
              [&#imageBackBtn]:flex-none [&#imageBackBtn:hover]:[background:var(--bg-2)]
            `} aria-label={backLabel} title={backLabel}>
              <svg className="icon" aria-hidden="true"><use href="#icon-back" /></svg>
            </button>
            <div className={"file-meta image-file-meta" + " " + fileMetaClasses + " " + "[&_.status-text]:min-w-0 [&_.status-text]:overflow-hidden [&_.status-text]:text-ellipsis [&_.status-text]:whitespace-nowrap"}>
              <span id="fileName" className={`file-name ${fileNameClasses}`}>&mdash;</span>
              <span id="fileDims" className="file-dims text-[color:var(--text-2)] text-[14px] [font-variant-numeric:tabular-nums] shrink-0"></span>
              <StatusText id="statusText" view={singleStatus} />
            </div>
            <div className={`toolbar-actions ${toolbarActionsClasses}`}>
              <button className="btn btn-ghost" type="button" data-edit-toggle="" aria-expanded={editOpen} onClick={() => setEditOpen(!editOpen)} aria-controls="studioInspector">Edit</button>
              <Dropdown id="modelSelect" className={`model-dropdown ${modelDropdownClasses}`} listLabel="Background removal model" placeholder="Loading models…" controller={modelDropdowns[0]} />
              <button id="cancelBtn" disabled={controls.cancellingSingle} onClick={() => void cancelSingleProcessing()} className="btn btn-ghost hidden">Cancel</button>
              <button id="removeBgBtn" disabled={controls.removeDisabled} onClick={() => void removeBackground()} className="btn btn-primary">Remove BG</button>
            </div>
          </div>
          <div className={`
            studio-content flex-1 flex min-w-0 min-h-0 [gap:clamp(10px,2.25vh,20px)]
            max-[680px]:[&:has(.inspector:not(.hidden))]:flex-col
            max-[680px]:[&:has(.inspector:not(.hidden))]:min-h-[500px]
          `}>
            {/* Batch Workspace */}
            <section id="batchWorkspace" className={("batch-workspace" + hiddenWhen(mode !== "batch")) + " " + "flex-1 flex flex-col min-w-0 min-h-0 [gap:clamp(10px,2.25vh,20px)] max-[680px]:[.studio-content:has(.inspector:not(.hidden))_&]:[flex:1_0_220px]"}>
              <BatchList />

              <div className="workspace-footer flex items-center justify-between gap-3">
                <StatusText id="batchStatusText" view={batchStatus} />
                <BatchProgress />
              </div>
            </section>

            {/* Single-Image Workspace */}
            <section id="workspace" className={("workspace" + hiddenWhen(mode !== "single")) + " " + "flex-1 flex flex-col min-w-0 min-h-0 [gap:clamp(10px,2.25vh,20px)] max-[680px]:[.studio-content:has(.inspector:not(.hidden))_&]:[flex:1_0_220px]"}>
              <div id="canvasRow" className={(editOpen ? "canvas-row view-result" : "canvas-row") + " " + canvasRowClasses + " " + "max-[680px]:[&.view-result]:[grid-template-rows:minmax(148px,1fr)]"}>
                <div className={"canvas-pane canvas-pane-original" + " " + canvasPaneClasses + " " + "[.canvas-row.view-result_&]:[display:none]"}>
                  <div className={`pane-header ${paneHeaderClasses}`}>
                    <span className={`pane-label ${paneLabelClasses}`}>Original</span>
                  </div>
                  <div className={"pane-frame zoomable" + " " + paneFrameClasses + " " + zoomableClasses} id="originalFrame">
                    <svg className="icon original-placeholder [&:has(+_img[src]:not([src='']):not([src='about:blank']))]:[display:none] w-9 h-9 text-[color:var(--border-hover)]" aria-hidden="true"><use href="#icon-image" /></svg>
                    <img className={"[&#originalImg:not([src])]:[display:none] [&_#originalImg[src='']]:[display:none] [&_#originalImg[src='about:blank']]:[display:none]"} id="originalImg" alt="Original image" draggable="false" />
                  </div>
                </div>

                <div className={`canvas-pane canvas-pane-result ${canvasPaneClasses}`}>
                  <div className={`pane-header ${paneHeaderClasses}`}>
                    <span className={`pane-label ${paneLabelClasses}`}>Result</span>
                  </div>
                  <div className={"pane-frame checkerboard zoomable" + " " + paneFrameClasses + " " + zoomableClasses} id="resultFrame">
                    <img id="resultImg" alt="Background removed result" className="hidden [.pane-frame.subject-draggable_img&#resultImg]:[cursor:move]" draggable="false" />
                    <canvas id="touchupCanvas" className={(brush.active ? "touchup-canvas" : "touchup-canvas hidden") + " " + "absolute z-[5] [cursor:none] [touch-action:none]"}></canvas>
                    <img id="compareImg" className={(controls.compare ? "compare-img" : "compare-img hidden") + " " + "[.pane-frame_img&]:absolute [.pane-frame_img&]:inset-0 [.pane-frame_img&]:[margin:auto] [.pane-frame_img&]:z-[3] [.pane-frame_img&]:pointer-events-none"} alt="Original image for comparison" draggable="false" />
                    <input type="range" id="compareSlider" className={(controls.compare ? "edge-slider compare-slider" : "edge-slider compare-slider hidden") + " " + "absolute [left:50%] bottom-3 [width:60%] m-0 [transform:translateX(-50%)] z-[6]"} min="0" max="100" defaultValue="50" aria-label="Before and after comparison" />
                    <div id="resultPlaceholder" className="result-placeholder text-[color:var(--text-2)] text-[14px] text-center [padding:0_16px]">
                      <p>Click Remove BG to preview your result.</p>
                    </div>
                    <div id="processingOverlay" className={`
                      processing-overlay hidden absolute inset-0 flex flex-col items-center justify-center gap-3
                      [background:var(--bg-2)] [&_p]:text-[color:var(--text-0)] [&_p]:text-[13px] [&_p]:m-0
                    `} role="status">
                      <div className={`
                        spinner w-7 h-7 rounded-[50%] [border:2.5px_solid_var(--border-hover)]
                        [&]:[border-top-color:var(--accent)] animate-processing-spin motion-reduce:animate-none
                      `}></div>
                      <p id="processingLabel">Extracting subject&hellip;</p>
                    </div>
                  </div>
                </div>
                <div className={`zoom-controls ${zoomControlsClasses}`} role="group" aria-label="Zoom">
                  <button id="zoomInBtn" onClick={zoomIn} className={`zoom-btn ${zoomBtnClasses}`} title="Zoom in" aria-label="Zoom in">+</button>
                  <button id="zoomOutBtn" onClick={zoomOut} className={`zoom-btn ${zoomBtnClasses}`} title="Zoom out" aria-label="Zoom out">&minus;</button>
                  <button id="zoomResetBtn" onClick={resetZoom} className={"zoom-btn zoom-btn-text" + " " + zoomBtnClasses + " " + "[&.zoom-btn-text]:[font-variant-numeric:tabular-nums]"} title="Reset zoom (double-click)" aria-label="Reset zoom">1:1</button>
                </div>
              </div>
            </section>
            <Inspector open={editOpen} />
          </div>
        </div>

        <div className={`editor-actions ${editorActionsClasses}`}>
          <div id="touchupBar" className={(brush.active ? "touchup-bar" : "touchup-bar hidden") + " " + touchupBarClasses} role="group" aria-label="Touch up tools">
            <div className="theme-toggle" id="brushModeToggle" role="group" aria-label="Brush mode">
              <button className={brush.erase ? "theme-option" : "theme-option active"} data-brush="restore" onClick={() => setBrushMode(false)}>Restore</button>
              <button className={brush.erase ? "theme-option active" : "theme-option"} data-brush="erase" onClick={() => setBrushMode(true)}>Erase</button>
            </div>
            <label className={`touchup-size ${touchupSizeClasses}`}>
              <span>Size</span>
              <input type="range" id="brushSize" className="edge-slider" min="6" max="120" value={brush.diameter} onChange={(event) => setBrushDiameter(Number(event.currentTarget.value))} aria-label="Brush size" />
            </label>
            <div className={`touchup-history ${touchupHistoryClasses}`} role="group" aria-label="Brush history">
              <button id="touchupUndoBtn" onClick={() => void undoTouchup()} className="btn btn-ghost btn-small" disabled={brush.undoDisabled}>Undo</button>
              <button id="touchupRedoBtn" onClick={() => void redoTouchup()} className="btn btn-ghost btn-small" disabled={brush.redoDisabled}>Redo</button>
            </div>
            <button id="touchupDoneBtn" onClick={() => void finishTouchup()} className="btn btn-primary btn-small">Done</button>
          </div>
          <div id="singleEditorActions" className={("footer-actions" + hiddenWhen(mode !== "single")) + " " + footerActionsClasses}>
            <button id="compareBtn" onClick={() => void toggleCompare()} className="btn btn-ghost btn-small" aria-pressed={controls.compare} disabled={!controls.resultActionsEnabled} title="Slide between original and matte">Compare</button>
            <button id="touchupBtn" onClick={() => void toggleTouchup()} className="btn btn-ghost btn-small" aria-pressed={brush.active} disabled={!controls.resultActionsEnabled} title="Paint restore/erase strokes">Touch up</button>
            <button id="copyBtn" disabled={controls.copyDisabled} onClick={() => void copyResult()} className="btn btn-ghost btn-small" title="Copy PNG to clipboard">Copy</button>
          </div>
          <div className={`export-actions ${exportActionsClasses}`}>
            <button id="exportOptionsBtn" onClick={() => void toggleFormat()} className={`
              btn btn-ghost [&#exportOptionsBtn]:flex-none [&#exportOptionsBtn]:justify-between
              [&#exportOptionsBtn]:[width:min(180px,62vw)] [&#exportOptionsBtn]:[padding-inline:12px]
            `} aria-expanded={exportOptionsOpen} aria-controls="exportOptionsPanel" title="Export options">
              <span id="exportSummarySwatch" aria-hidden="true" className={(summary.transparent ? "export-swatch is-transparent" : "export-swatch") + " " + isTransparentClasses + " " + "[&#exportSummarySwatch]:[display:none] w-3.5 h-3.5 rounded-[4px] [border:1px_solid_var(--border-hover)] shrink-0 [background-color:var(--bg-2)]"} style={{ backgroundColor: summary.color, backgroundImage: summary.image, backgroundSize: summary.size }}></span>
              <span className={"[&#exportSummaryText]:overflow-hidden [&#exportSummaryText]:text-ellipsis"} id="exportSummaryText">{summary.label}</span>
              <svg className="icon" aria-hidden="true"><use href="#icon-chevron" /></svg>
            </button>
            <button id="exportZipBtn" disabled={controls.exportZipDisabled} onClick={() => void runBatchExport("zip")} className={"btn btn-ghost" + hiddenWhen(mode !== "batch")} type="button">Export ZIP</button>
            <button id="exportBtn" disabled={controls.exportDisabled} onClick={() => void (mode === "batch" ? runBatchExport() : runSingleExport())} className="btn btn-primary [&#exportBtn]:flex-none [&#exportBtn]:w-[124px] [&#exportBtn]:[padding-inline:12px]"><span id="exportBtnLabel">{controls.exportLabel}</span></button>
          </div>
          <section id="exportOptionsPanel" className={("export-options-panel" + hiddenWhen(!exportOptionsOpen)) + " " + exportOptionsPanelClasses} aria-label="Export options">
            <div className="export-section">
              <span className="settings-section-title">File format</span>
              <div className="theme-toggle [&#formatToggle_.theme-option]:min-w-0 [&#formatToggle_.theme-option]:[padding-inline:5px]" id="formatToggle" role="group" aria-label="File format">
                <button className={format === "png" ? "theme-option active" : "theme-option"} data-format="png" aria-pressed={format === "png"} onClick={() => selectExportFormat("png")}>PNG</button>
                <button className={format === "jpg" ? "theme-option active" : "theme-option"} data-format="jpg" aria-pressed={format === "jpg"} onClick={() => selectExportFormat("jpg")}>JPG</button>
                <button className={format === "webp" ? "theme-option active" : "theme-option"} data-format="webp" aria-pressed={format === "webp"} onClick={() => selectExportFormat("webp")}>WebP</button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
