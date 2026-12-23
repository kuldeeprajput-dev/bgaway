use dioxus::prelude::*;
use gloo_events::EventListener;
use wasm_bindgen::JsCast;

use crate::appearance::{self, Fill};
use crate::dropdown::{document, focus, Choice, Dropdown};
use crate::editor_classes::*;
use crate::inspector::Inspector;
use crate::studio::{self, Format, Page};
use crate::{
    batch,
    brush::{self, Brush},
    tauri, Icon,
};

const ROW: &str = "grid [grid-template-columns:42px_20px_1fr_auto] items-center gap-2.5 [padding:7px_10px] [border:0] rounded-[var(--radius-sm)] [background:transparent] [font:inherit] [&]:text-[13px] text-left cursor-pointer hover:[background:var(--bg-2)] [&:focus-visible]:[outline-offset:-2px]";
const ROW_ICON: &str = "w-5 h-5 rounded-[50%] flex items-center justify-center text-[11px] font-bold shrink-0 text-[color:var(--bg-0)] [&.batch-row-icon-pending]:[background:var(--bg-3)] [&.batch-row-icon-processing]:[background:var(--accent)] [&.batch-row-icon-processing]:animate-batch-pulse [&.batch-row-icon-done]:[background:var(--success)] [&.batch-row-icon-failed]:[background:var(--danger)] motion-reduce:[&.batch-row-icon-processing]:animate-none";
const ROW_DETAIL: &str = "text-[color:var(--text-2)] text-[12px] shrink-0 max-w-[min(32vw,220px)] whitespace-nowrap overflow-hidden text-ellipsis";

#[component]
pub fn Editor() -> Element {
    let studio = studio::current();
    let mut zoom = use_signal(|| 1.0_f64);
    let mut pan = use_signal(|| (0.0, 0.0));
    let pan_drag = use_signal(|| None::<PanDrag>);
    let mut subject_drag = use_signal(|| None::<SubjectDrag>);
    let mut compare = use_signal(|| false);
    let mut split = use_signal(|| 50u32);
    let mut format_open = use_signal(|| false);
    let mut edit_open = use_signal(|| false);
    let mut brush = use_signal(Brush::default);
    use_effect(move || {
        if !studio.read().brush_active {
            brush::hide_cursor();
        }
    });
    use_effect(move || {
        let _ = edit_open();
        if studio.peek().brush_active {
            brush::resize_after_layout(brush);
        }
    });
    use_effect(move || {
        let _ = zoom();
        let _ = pan();
        if studio.peek().brush_active {
            brush::sync_cursor(brush);
        }
    });
    let _listeners = use_hook(move || {
        std::rc::Rc::new(workspace_listeners(studio, brush, format_open, edit_open))
    });
    let state = studio.read();
    let batch = state.page == Page::Batch;
    let batch_index = state.batch_index();
    let batch_item = state.batch_item();
    let processing = batch_item.map_or(state.processing, |item| item.started_at.is_some());
    let mode = if batch { "batch" } else { "single" };
    let busy = state.processing || state.exporting || state.batch_opening;
    let navigating = state.batch_opening || state.exporting;
    let appearance = state.appearance();
    let has_result = state.extraction.is_some();
    let has_exports = if batch {
        state.batch.iter().any(|item| item.result.is_some())
    } else {
        has_result
    };
    let format = appearance.format;
    let summary = appearance.summary();
    let background = appearance.preview_background();
    let background_image = appearance.preview_image();
    let canvas_view = if edit_open() { " view-result" } else { "" };
    let checkerboard = if background.is_empty() && background_image.is_empty() {
        " checkerboard"
    } else {
        ""
    };
    let drag_class = if appearance.size != "original" {
        " subject-draggable"
    } else {
        ""
    };
    let backdrop_size = if appearance.bg_mode == Fill::Image {
        "cover"
    } else {
        ""
    };
    let back_label = if edit_open() {
        "Back to workspace"
    } else if batch_index.is_some() {
        "Back to batch"
    } else {
        "Back to home"
    };
    let export_label = if batch {
        "Export All".to_string()
    } else {
        format!("Export {}", format.label())
    };
    let batch_summary = format!(
        "{} {} queued",
        state.batch.len(),
        if state.batch.len() == 1 {
            "image"
        } else {
            "images"
        }
    );
    let file = state
        .image
        .as_ref()
        .map(|image| studio::file_name(&image.path));
    let dimensions = state
        .image
        .as_ref()
        .map(|image| format!("{} × {}", image.width, image.height));
    let img_url = state
        .preview
        .as_ref()
        .or_else(|| state.image.as_ref().map(|image| &image.path))
        .map(|path| tauri::asset_url(path));
    let fallback_path = state.image.as_ref().map(|image| image.path.clone());
    let result_url = state
        .result_preview
        .as_ref()
        .or_else(|| state.extraction.as_ref().map(|result| &result.result_path))
        .map(|path| tauri::asset_url(path));
    let zoom_scale = zoom();
    let (pan_x, pan_y) = pan();
    let transform = format!("translate({pan_x}px, {pan_y}px) scale({zoom_scale})");
    let subject_shift = subject_drag().map_or((0.0, 0.0), |drag| {
        (
            (appearance.subject_x - drag.base_x) as f64 * drag.w / 200.0,
            (appearance.subject_y - drag.base_y) as f64 * drag.h / 200.0,
        )
    });
    let result_transform = if subject_drag().is_some() {
        format!("translate({}px, {}px)", subject_shift.0, subject_shift.1)
    } else {
        transform.clone()
    };
    let zoom_text = if zoom_scale == 1.0 {
        "1:1".into()
    } else {
        format!("{:.0}%", zoom_scale * 100.0)
    };
    let zoomed = if zoom_scale > 1.0 { " zoomed" } else { "" };
    let compare_hidden = if compare() && has_result {
        ""
    } else {
        " hidden"
    };
    let compare_clip = 100 - split();
    let status = state.status.clone();
    let pending_text = if state.cancelling {
        "Cancelling…"
    } else {
        "Extracting subject…"
    };
    let process_label = match batch_item {
        Some(item) if item.error.is_some() => "Retry",
        Some(item) if item.result.is_some() => "Reprocess",
        _ => "Remove BG",
    };

    rsx! {
        div {
            class: "editor-page app-page flex flex-1 min-w-0 max-[680px]:overflow-auto", "data-page-section": "editor",
            div {
                id: "studioShell", class: "studio-shell {STUDIO_SHELL}", "data-mode": mode,
                div {
                    class: "studio-stage flex-1 flex min-w-0 min-h-0 [gap:clamp(10px,2.25vh,20px)] flex-col max-[680px]:[&:has(.inspector:not(.hidden))]:[min-height:min-content]",
                    div {
                        class: "workspace-toolbar {WORKSPACE_TOOLBAR}", "data-workspace-toolbar": mode,
                        if batch {
                            button { id: "batchBackBtn", class: "btn btn-ghost btn-icon [&#batchBackBtn]:[background:transparent] [&#batchBackBtn]:border-[transparent] [&#batchBackBtn]:flex-none [&#batchBackBtn:hover]:[background:var(--bg-2)]", aria_label: back_label, title: back_label, disabled: busy, onclick: move |_| { if edit_open() { edit_open.set(false); } else { studio::reset(studio); } }, Icon { name: "back" } }
                            div { class: "file-meta {FILE_META}", span { id: "batchSummary", class: "file-name {FILE_NAME}", "{batch_summary}" } }
                        } else {
                            button { id: "imageBackBtn", class: "btn btn-ghost btn-icon [&#imageBackBtn]:[background:transparent] [&#imageBackBtn]:border-[transparent] [&#imageBackBtn]:flex-none [&#imageBackBtn:hover]:[background:var(--bg-2)]", aria_label: back_label, title: back_label, disabled: if batch_index.is_some() { navigating } else { busy }, onclick: move |_| async move {
                                if edit_open() { edit_open.set(false); return; }
                                brush::finish(studio, brush).await;
                                if batch_index.is_some() { studio::close_batch_image(studio); } else { studio::reset(studio); }
                            }, Icon { name: "back" } }
                            if let Some(index) = batch_index {
                                div { class: "flex items-center gap-1 shrink-0", role: "group", aria_label: "Batch image navigation",
                                    button { id: "previousBatchImage", class: "btn btn-ghost btn-icon", aria_label: "Previous image", title: "Previous image", disabled: navigating || index == 0, onclick: move |_| async move {
                                        if let Some(previous) = index.checked_sub(1) {
                                            brush::finish(studio, brush).await;
                                            studio::open_batch_image(studio, previous).await;
                                        }
                                    }, Icon { name: "chevron", class: "icon rotate-90" } }
                                    button { id: "nextBatchImage", class: "btn btn-ghost btn-icon", aria_label: "Next image", title: "Next image", disabled: navigating || index + 1 >= state.batch.len(), onclick: move |_| async move {
                                        brush::finish(studio, brush).await;
                                        studio::open_batch_image(studio, index + 1).await;
                                    }, Icon { name: "chevron", class: "icon -rotate-90" } }
                                }
                            }
                            div { class: "file-meta image-file-meta {FILE_META} [&_.status-text]:min-w-0 [&_.status-text]:overflow-hidden [&_.status-text]:text-ellipsis [&_.status-text]:whitespace-nowrap",
                                span { id: "fileName", class: "file-name {FILE_NAME}", "{file.unwrap_or(\"—\")}" }
                                span { id: "fileDims", class: "file-dims text-[color:var(--text-2)] text-[14px] [font-variant-numeric:tabular-nums] shrink-0", "{dimensions.as_deref().unwrap_or_default()}" }
                                if let Some(index) = batch_index {
                                    span { class: "text-[color:var(--text-2)] text-[12px] whitespace-nowrap", "{index + 1} of {state.batch.len()}" }
                                }
                                span { id: "statusText", class: "status-text {status.kind}", role: "status", "{status.text}" }
                            }
                        }
                        div {
                            class: "toolbar-actions {TOOLBAR_ACTIONS}",
                            if !batch { button { id: "editToggle", class: "btn btn-ghost", r#type: "button", "data-edit-toggle": "", aria_expanded: edit_open(), aria_controls: "studioInspector", disabled: batch_index.is_some() && (processing || navigating), onclick: move |_| { let next = !edit_open(); edit_open.set(next); }, "Edit" } }
                            ModelPicker { batch }
                            if processing {
                                button { id: if batch { "batchCancelBtn" } else { "cancelBtn" }, class: "btn btn-ghost", disabled: state.cancelling, onclick: move |_| studio::cancel(studio), "Cancel" }
                            } else {
                                button {
                                    id: if batch { "batchStartBtn" } else { "removeBgBtn" }, class: "btn btn-primary", disabled: busy,
                                    onclick: move |_| async move {
                                        compare.set(false);
                                        if batch { wasm_bindgen_futures::spawn_local(studio::extract_batch(studio)); }
                                        else {
                                            brush::finish(studio, brush).await;
                                            if batch_index.is_some() { wasm_bindgen_futures::spawn_local(studio::extract_batch_image(studio)); }
                                            else { studio::extract(studio).await; }
                                        }
                                    },
                                    "{process_label}"
                                }
                            }
                        }
                    }
                    div { class: "studio-content flex-1 flex min-w-0 min-h-0 [gap:clamp(10px,2.25vh,20px)] max-[680px]:[&:has(.inspector:not(.hidden))]:flex-col max-[680px]:[&:has(.inspector:not(.hidden))]:min-h-[500px]",
                        if batch { BatchList {} } else {
                            section {
                                id: "workspace", class: "workspace flex-1 flex flex-col min-w-0 min-h-0 [gap:clamp(10px,2.25vh,20px)] max-[680px]:[.studio-content:has(.inspector:not(.hidden))_&]:[flex:1_0_220px]",
                                div {
                                    id: "canvasRow", class: "canvas-row{canvas_view} {CANVAS_ROW} max-[680px]:[&.view-result]:[grid-template-rows:minmax(148px,1fr)]",
                                    div { class: "canvas-pane canvas-pane-original {CANVAS_PANE} [.canvas-row.view-result_&]:[display:none]",
                                        div { class: "pane-header {PANE_HEADER} flex items-center gap-3",
                                            span { class: "pane-label {PANE_LABEL}", "Original" }
                                            if let Some(item) = batch_item { {batch::preview_details(item)} }
                                        }
                                        CanvasFrame { id: "originalFrame", class: format!("pane-frame zoomable{zoomed} {PANE_FRAME} {ZOOMABLE}"), zoom, pan, dragging: pan_drag,
                                            if img_url.is_none() { Icon { name: "image", class: "icon original-placeholder w-9 h-9 text-[color:var(--border-hover)]" } }
                                            img {
                                                class: "[&#originalImg:not([src])]:[display:none] [&_#originalImg[src='']]:[display:none] [&_#originalImg[src='about:blank']]:[display:none]",
                                                id: "originalImg", alt: "Original image", draggable: "false", src: img_url.clone(), transform: "{transform}",
                                                onerror: move |_| {
                                                    let path = fallback_path.clone();
                                                    async move { if let Some(path) = path { studio::fallback_preview(studio, path).await; } }
                                                },
                                            }
                                        }
                                    }
                                    div { class: "canvas-pane canvas-pane-result {CANVAS_PANE}",
                                        div { class: "pane-header {PANE_HEADER} flex items-center gap-3",
                                            span { class: "pane-label {PANE_LABEL}", "Result" }
                                            if edit_open() {
                                                if let Some(item) = batch_item { {batch::preview_details(item)} }
                                            }
                                        }
                                        CanvasFrame { id: "resultFrame", class: format!("pane-frame{checkerboard}{drag_class} zoomable{zoomed} {PANE_FRAME} {ZOOMABLE}"), background: background.to_owned(), zoom, pan, dragging: pan_drag,
                                            if has_result {
                                                img { id: "resultImg", alt: "Background removed result", src: result_url, draggable: "false", transform: "{result_transform}", class: "[.pane-frame.subject-draggable_img&#resultImg]:[cursor:move]", background_image: "{background_image}", background_position: "center", background_size: "cover", onload: move |_| { if studio.peek().brush_active { brush::resize(brush); } },
                                                    onpointerdown: move |event| {
                                                        use dioxus::web::WebEventExt;
                                                        let raw = event.as_web_event();
                                                        let state = studio.peek();
                                                        let appearance = state.appearance();
                                                        if raw.button() != 0 || state.brush_active || compare() || zoom() != 1.0 || appearance.size == "original" || state.processing { return; }
                                                        if let Some(el) = raw.target().and_then(|target| target.dyn_into::<web_sys::HtmlElement>().ok()) {
                                                            let _ = el.set_pointer_capture(raw.pointer_id());
                                                            event.prevent_default();
                                                            subject_drag.set(Some(SubjectDrag { x: raw.client_x(), y: raw.client_y(), w: f64::from(el.offset_width().max(1)), h: f64::from(el.offset_height().max(1)), base_x: appearance.subject_x, base_y: appearance.subject_y }));
                                                        }
                                                    },
                                                    onpointermove: move |event| {
                                                        use dioxus::web::WebEventExt;
                                                        if let Some(drag) = subject_drag() {
                                                            let raw = event.as_web_event();
                                                            let x = (drag.base_x as f64 + f64::from(raw.client_x() - drag.x) * 200.0 / drag.w).round() as i32;
                                                            let y = (drag.base_y as f64 + f64::from(raw.client_y() - drag.y) * 200.0 / drag.h).round() as i32;
                                                            let mut studio = studio;
                                                            let mut state = studio.write();
                                                            let appearance = state.appearance_mut();
                                                            appearance.subject_x = x.clamp(-100, 100); appearance.subject_y = y.clamp(-100, 100);
                                                        }
                                                    },
                                                    onpointerup: move |_| end_subject_drag(studio, subject_drag), onpointercancel: move |_| end_subject_drag(studio, subject_drag),
                                                }
                                                if state.brush_active {
                                                    canvas { id: "touchupCanvas", class: "touchup-canvas absolute z-[5] [cursor:none] [touch-action:none] [transform-origin:center_center]", transform: "{transform}",
                                                        onpointerenter: move |event| { use dioxus::web::WebEventExt; brush::pointer_enter(brush, event.as_web_event()); },
                                                        onpointerdown: move |event| { use dioxus::web::WebEventExt; event.stop_propagation(); brush::pointer_down(brush, event.as_web_event(), zoom()); },
                                                        onpointermove: move |event| { use dioxus::web::WebEventExt; event.stop_propagation(); brush::pointer_move(brush, event.as_web_event()); },
                                                        onpointerup: move |event| { use dioxus::web::WebEventExt; brush::pointer_up(studio, brush, event.as_web_event()); },
                                                        onpointercancel: move |_| brush::pointer_cancel(studio, brush),
                                                        onpointerleave: move |_| brush::hide_cursor(),
                                                    }
                                                }
                                                img { id: "compareImg", class: "compare-img{compare_hidden} [.pane-frame_img&]:absolute [.pane-frame_img&]:inset-0 [.pane-frame_img&]:[margin:auto] [.pane-frame_img&]:z-[3] [.pane-frame_img&]:pointer-events-none", alt: "Original image for comparison", src: img_url.clone(), draggable: "false", transform: "{transform}", clip_path: "inset(0 {compare_clip}% 0 0)" }
                                                input { r#type: "range", id: "compareSlider", class: "edge-slider compare-slider{compare_hidden} absolute [left:50%] bottom-3 [width:60%] m-0 [transform:translateX(-50%)] z-[6]", min: "0", max: "100", value: "{split}", aria_label: "Before and after comparison", oninput: move |event| { if let Ok(value) = event.value().parse() { split.set(value); } } }
                                            }
                                            if processing {
                                                div { id: "processingOverlay", class: "processing-overlay absolute inset-0 flex flex-col items-center justify-center gap-3 [background:var(--bg-2)] [&_p]:text-[color:var(--text-0)] [&_p]:text-[13px] [&_p]:m-0", role: "status",
                                                    div { class: "spinner w-7 h-7 rounded-[50%] [border:2.5px_solid_var(--border-hover)] [&]:[border-top-color:var(--accent)] animate-processing-spin motion-reduce:animate-none" }
                                                    p { id: "processingLabel", "{pending_text}" }
                                                }
                                            } else if !has_result {
                                                div { id: "resultPlaceholder", class: "result-placeholder text-[color:var(--text-2)] text-[14px] text-center [padding:0_16px]", p { "Click Remove BG to preview your result." } }
                                            }
                                        }
                                    }
                                    div { class: "zoom-controls {ZOOM_CONTROLS}", role: "group", aria_label: "Zoom",
                                        button { id: "zoomInBtn", onclick: move |_| set_zoom(zoom, pan, zoom() * 1.5, (0.0, 0.0)), class: "zoom-btn {ZOOM_BTN}", title: "Zoom in", aria_label: "Zoom in", "+" }
                                        button { id: "zoomOutBtn", onclick: move |_| set_zoom(zoom, pan, zoom() / 1.5, (0.0, 0.0)), class: "zoom-btn {ZOOM_BTN}", title: "Zoom out", aria_label: "Zoom out", "−" }
                                        button { id: "zoomResetBtn", onclick: move |_| { zoom.set(1.0); pan.set((0.0, 0.0)); }, class: "zoom-btn zoom-btn-text {ZOOM_BTN} [&.zoom-btn-text]:[font-variant-numeric:tabular-nums]", title: "Reset zoom (double-click)", aria_label: "Reset zoom", "{zoom_text}" }
                                    }
                                }
                            }
                        }
                        Inspector { open: edit_open(), on_done: move |_| { edit_open.set(false); focus("editToggle"); } }
                    }
                }
                div { class: "editor-actions {EDITOR_ACTIONS}",
                    if state.brush_active {
                        div { id: "touchupBar", class: "touchup-bar flex items-center justify-center gap-2 flex-wrap absolute z-[4] [bottom:calc(100%_+_10px)] [inset-inline:0] w-max max-w-full [margin-inline:auto] [padding:6px_8px] [border:1px_solid_var(--border)] rounded-[var(--radius-md)] [background:var(--bg-1)] [-webkit-font-smoothing:antialiased] [.editor-actions_&_.btn]:min-h-[34px] [.studio-shell:not([data-mode='single'])_&]:[display:none]", role: "group", aria_label: "Touch up tools",
                            div { class: "theme-toggle", id: "brushModeToggle", role: "group", aria_label: "Brush mode",
                                button { class: if brush.read().erase { "theme-option" } else { "theme-option active" }, "data-brush": "restore", onclick: move |_| brush.write().erase = false, "Restore" }
                                button { class: if brush.read().erase { "theme-option active" } else { "theme-option" }, "data-brush": "erase", onclick: move |_| brush.write().erase = true, "Erase" }
                            }
                            label { class: "touchup-size flex items-center gap-2 text-[12px] text-[color:var(--text-1)] [&_.edge-slider]:[width:clamp(75px,12vw,112px)] [&_.edge-slider]:m-0 [&_.edge-slider::-webkit-slider-thumb]:[box-shadow:none]",
                                span { "Size" }
                                input { r#type: "range", id: "brushSize", class: "edge-slider", min: "6", max: "120", value: "{brush.read().diameter}", aria_label: "Brush size", oninput: move |event| { if let Ok(v) = event.value().parse::<u32>() { brush.write().diameter = v.clamp(6, 120); brush::sync_cursor(brush); } } }
                            }
                            div { class: "touchup-history flex items-center gap-0.5 [.editor-actions_&_.btn]:[padding-inline:9px] [&_.btn]:border-[transparent] [&_.btn:hover:not(:disabled)]:border-[transparent] [&_.btn:hover:not(:disabled)]:[background:transparent] [&_.btn:hover:not(:disabled)]:text-[color:var(--text-2)]", role: "group", aria_label: "Brush history",
                                button { id: "touchupUndoBtn", class: "btn btn-ghost btn-small", disabled: !brush.read().can_undo(), onclick: move |_| brush::undo(studio, brush), "Undo" }
                                button { id: "touchupRedoBtn", class: "btn btn-ghost btn-small", disabled: !brush.read().can_redo(), onclick: move |_| brush::redo(studio, brush), "Redo" }
                            }
                            button { id: "touchupDoneBtn", class: "btn btn-primary btn-small", onclick: move |_| brush::finish(studio, brush), "Done" }
                        }
                    }
                    if !batch {
                        div { id: "singleEditorActions", class: "footer-actions {FOOTER_ACTIONS}",
                            button { id: "compareBtn", disabled: !has_result || busy, onclick: move |_| async move { brush::finish(studio, brush).await; format_open.set(false); let value = !compare(); compare.set(value); }, class: "btn btn-ghost btn-small", aria_pressed: compare(), title: "Slide between original and matte", "Compare" }
                            button { id: "touchupBtn", disabled: !has_result || busy, class: "btn btn-ghost btn-small", aria_pressed: state.brush_active, title: "Paint restore/erase strokes", onclick: move |_| async move {
                                compare.set(false); format_open.set(false);
                                if studio.peek().brush_active { brush::finish(studio, brush).await; } else { brush::start(studio, brush); }
                            }, "Touch up" }
                            button { id: "copyBtn", disabled: !has_result || busy, class: "btn btn-ghost btn-small", title: "Copy PNG to clipboard", onclick: move |_| async move { brush::finish(studio, brush).await; studio::copy(studio).await; }, "Copy" }
                        }
                    }
                    div { class: "export-actions {EXPORT_ACTIONS}",
                        button { id: "exportOptionsBtn", onclick: move |_| async move { let value = !format_open(); compare.set(false); brush::finish(studio, brush).await; format_open.set(value); }, class: "btn btn-ghost [&#exportOptionsBtn]:flex-none [&#exportOptionsBtn]:justify-between [&#exportOptionsBtn]:[width:min(180px,62vw)] [&#exportOptionsBtn]:[padding-inline:12px]", aria_expanded: format_open(), aria_controls: "exportOptionsPanel", title: "Export options",
                            span { id: "exportSummarySwatch", class: "export-swatch [&#exportSummarySwatch]:[display:none] w-3.5 h-3.5 rounded-[4px] [border:1px_solid_var(--border-hover)] shrink-0 [background-color:var(--bg-2)]", aria_hidden: "true", background_color: background, background_image, background_size: backdrop_size }
                            span { id: "exportSummaryText", class: "[&#exportSummaryText]:overflow-hidden [&#exportSummaryText]:text-ellipsis", "{summary}" }
                            Icon { name: "chevron" }
                        }
                        if batch {
                            button { id: "exportZipBtn", disabled: !has_exports || busy, onclick: move |_| studio::export(studio, true), class: "btn btn-ghost", r#type: "button", "Export ZIP" }
                        }
                            button { id: "exportBtn", disabled: !has_exports || busy, onclick: move |_| async move { brush::finish(studio, brush).await; studio::export(studio, false).await; }, class: "btn btn-primary [&#exportBtn]:flex-none [&#exportBtn]:w-[124px] [&#exportBtn]:[padding-inline:12px]", span { id: "exportBtnLabel", "{export_label}" } }
                    }
                    if format_open() {
                        section { id: "exportOptionsPanel", class: "export-options-panel {EXPORT_OPTIONS_PANEL}", aria_label: "Export options",
                            div { class: "export-section",
                                span { class: "settings-section-title", "File format" }
                                div { class: "theme-toggle [&#formatToggle_.theme-option]:min-w-0 [&#formatToggle_.theme-option]:[padding-inline:5px]", id: "formatToggle", role: "group", aria_label: "File format",
                                    for choice in [Format::Png, Format::Jpg, Format::Webp] {
                                        button { class: if format == choice { "theme-option active" } else { "theme-option" }, "data-format": choice.key(), aria_pressed: format == choice, onclick: move |_| appearance::change(studio, |opts| opts.format = choice), "{choice.label()}" }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

#[derive(Clone, Copy, PartialEq)]
struct PanDrag {
    frame: &'static str,
    x: i32,
    y: i32,
    base_x: f64,
    base_y: f64,
}

#[derive(Clone, Copy)]
struct SubjectDrag {
    x: i32,
    y: i32,
    w: f64,
    h: f64,
    base_x: i32,
    base_y: i32,
}

fn end_subject_drag(mut studio: Signal<studio::Studio>, mut drag: Signal<Option<SubjectDrag>>) {
    if drag.peek().is_some() {
        drag.set(None);
        studio.write().save_appearance();
        appearance::refresh_preview(studio);
    }
}

fn set_zoom(mut zoom: Signal<f64>, mut pan: Signal<(f64, f64)>, desired: f64, (x, y): (f64, f64)) {
    let factor = desired.clamp(1.0, 16.0);
    let previous = zoom();
    if factor == previous {
        return;
    }
    let (before_x, before_y) = pan();
    let ratio = factor / previous;
    pan.set(if factor == 1.0 {
        (0.0, 0.0)
    } else {
        (x - (x - before_x) * ratio, y - (y - before_y) * ratio)
    });
    zoom.set(factor);
}

#[component]
fn CanvasFrame(
    id: &'static str,
    class: String,
    mut zoom: Signal<f64>,
    mut pan: Signal<(f64, f64)>,
    mut dragging: Signal<Option<PanDrag>>,
    children: Element,
    #[props(default)] background: String,
) -> Element {
    let studio = studio::current();
    let panning = if dragging
        .read()
        .as_ref()
        .is_some_and(|drag| drag.frame == id)
    {
        " panning"
    } else {
        ""
    };
    rsx! {
        div { id, class: "{class}{panning}", background_color: background,
            onwheel: move |event| {
                use dioxus::web::WebEventExt;
                event.prevent_default();
                let raw = event.as_web_event();
                if let Some(rect) = document().and_then(|doc| doc.get_element_by_id(id)).map(|frame| frame.get_bounding_client_rect()) {
                    let anchor = (f64::from(raw.client_x()) - rect.left() - rect.width() / 2.0, f64::from(raw.client_y()) - rect.top() - rect.height() / 2.0);
                    let scale = if raw.delta_y() < 0.0 { 1.15 } else { 1.0 / 1.15 };
                    set_zoom(zoom, pan, zoom() * scale, anchor);
                }
            },
            ondoubleclick: move |_| { if !studio.peek().brush_active { zoom.set(1.0); pan.set((0.0, 0.0)); } },
            onpointerdown: move |event| {
                use dioxus::web::WebEventExt;
                let raw = event.as_web_event();
                if zoom() <= 1.0 || studio.peek().brush_active || raw.button() != 0 || raw.target().and_then(|target| target.dyn_into::<web_sys::Element>().ok()).is_some_and(|target| target.id() == "compareSlider") { return; }
                let (base_x, base_y) = pan();
                if let Some(frame) = document().and_then(|doc| doc.get_element_by_id(id)) { let _ = frame.set_pointer_capture(raw.pointer_id()); }
                dragging.set(Some(PanDrag { frame: id, x: raw.client_x(), y: raw.client_y(), base_x, base_y }));
                event.prevent_default();
            },
            onpointermove: move |event| {
                use dioxus::web::WebEventExt;
                if let Some(drag) = dragging().filter(|drag| drag.frame == id) {
                    let raw = event.as_web_event();
                    pan.set((drag.base_x + f64::from(raw.client_x() - drag.x), drag.base_y + f64::from(raw.client_y() - drag.y)));
                }
            },
            onpointerup: move |_| dragging.set(None), onpointercancel: move |_| dragging.set(None),
            {children}
        }
    }
}

fn workspace_listeners(
    studio: Signal<studio::Studio>,
    mut brush: Signal<Brush>,
    mut format: Signal<bool>,
    mut edit: Signal<bool>,
) -> Vec<EventListener> {
    let Some(window) = web_sys::window() else {
        return Vec::new();
    };
    vec![
        EventListener::new(&window, "click", move |event| {
            if !*format.peek() {
                return;
            }
            if let Some(target) = event
                .target()
                .and_then(|target| target.dyn_into::<web_sys::Element>().ok())
            {
                if target
                    .closest("#exportOptionsBtn, #exportOptionsPanel")
                    .ok()
                    .flatten()
                    .is_none()
                {
                    format.set(false);
                }
            }
        }),
        EventListener::new(&window, "resize", move |_| {
            if studio.peek().brush_active {
                brush::resize(brush);
                brush::resize_after_layout(brush);
            }
        }),
        EventListener::new(&window, "blur", move |_| {
            if studio.peek().brush_active {
                brush::hide_cursor();
            }
        }),
        EventListener::new(&window, "keydown", move |event| {
            let Some(event) = event.dyn_ref::<web_sys::KeyboardEvent>() else {
                return;
            };
            let state = studio.peek();
            if state.settings_open || state.batch_opening {
                return;
            }
            let target = event
                .target()
                .and_then(|target| target.dyn_into::<web_sys::Element>().ok());
            let is_field = target.as_ref().is_some_and(|element| {
                element
                    .closest("input, textarea, select")
                    .ok()
                    .flatten()
                    .is_some()
            });
            let is_button = target
                .as_ref()
                .is_some_and(|element| element.closest("button").ok().flatten().is_some());
            let page = state.page;
            let brushing = state.brush_active;
            let processing = state
                .batch_item()
                .map_or(state.processing, |item| item.started_at.is_some());
            drop(state);
            let key = event.key();
            if key == "Escape" && *format.peek() {
                format.set(false);
                focus("exportOptionsBtn");
                return;
            }
            if key == "Escape" && *edit.peek() && !brushing {
                edit.set(false);
                focus("editToggle");
                return;
            }
            if is_field || (is_button && key == "Enter") {
                return;
            }
            if brushing {
                if key == "Escape" {
                    wasm_bindgen_futures::spawn_local(brush::finish(studio, brush));
                } else if event.ctrl_key() || event.meta_key() {
                    match key.to_ascii_lowercase().as_str() {
                        "z" if event.shift_key() => {
                            event.prevent_default();
                            brush::redo(studio, brush);
                        }
                        "z" => {
                            event.prevent_default();
                            brush::undo(studio, brush);
                        }
                        "y" => {
                            event.prevent_default();
                            brush::redo(studio, brush);
                        }
                        _ => {}
                    }
                } else {
                    match key.as_str() {
                        "[" => {
                            let diameter = brush.peek().diameter;
                            brush.write().diameter = diameter.saturating_sub(6).max(6);
                            brush::sync_cursor(brush);
                        }
                        "]" => {
                            let diameter = brush.peek().diameter;
                            brush.write().diameter = (diameter + 6).min(120);
                            brush::sync_cursor(brush);
                        }
                        "e" | "E" => {
                            let erase = brush.peek().erase;
                            brush.write().erase = !erase;
                        }
                        _ => {}
                    }
                }
                return;
            }
            let control = match (key.as_str(), page, processing) {
                ("Enter", Page::Single, false) => "removeBgBtn",
                ("Enter", Page::Batch, false) => "batchStartBtn",
                ("Escape", Page::Single, true) => "cancelBtn",
                ("Escape", Page::Batch, true) => "batchCancelBtn",
                ("Escape", Page::Single, false) => "imageBackBtn",
                ("Escape", Page::Batch, false) => "batchBackBtn",
                _ => return,
            };
            if let Some(control) = document()
                .and_then(|doc| doc.get_element_by_id(control))
                .and_then(|node| node.dyn_into::<web_sys::HtmlElement>().ok())
            {
                control.click();
            }
        }),
    ]
}

#[component]
fn ModelPicker(batch: bool) -> Element {
    let mut studio = studio::current();
    let state = studio.read();
    let id = if batch {
        "batchModelSelect"
    } else {
        "modelSelect"
    };
    let batch_index = state.batch_index();
    let current_item = state.batch_item();
    let label = if batch {
        "Default batch model"
    } else if current_item.is_some() {
        "Model for this image"
    } else {
        "Background removal model"
    };
    let mut choices = state
        .models
        .iter()
        .filter(|model| model.available)
        .map(|model| Choice {
            description: model.description.clone(),
            group: None,
            ..Choice::new(&model.key, model.label())
        })
        .collect::<Vec<_>>();
    if current_item.is_some() {
        choices.insert(0, Choice::new("", "Use batch model"));
    }
    if state.missing_models {
        choices.push(Choice::new("__more__", "More models…"));
    }
    let selected = current_item
        .map_or_else(|| state.model.clone(), |item| item.model.clone())
        .unwrap_or_default();
    let locked = state.exporting
        || state.batch_opening
        || current_item.is_some_and(|item| {
            item.started_at.is_some() || (state.processing && item.result.is_none())
        });
    rsx! {
        Dropdown { id, label, class: format!("model-dropdown {MODEL_DROPDOWN}"), placeholder: "Loading models…", choices, selected, disabled: locked, onselect: move |key: String| {
            if key == "__more__" { studio.write().settings_open = true; }
            else if let Some(index) = batch_index {
                if let Some(item) = studio.write().batch.get_mut(index) { item.model = (!key.is_empty()).then_some(key); }
            }
            else { studio::store("bgaway-selected-model", &key); studio.write().model = Some(key); }
        } }
    }
}

#[component]
fn BatchList() -> Element {
    let studio = studio::current();
    let state = studio.read();
    let completed = state
        .batch
        .iter()
        .filter(|item| item.result.is_some() || item.error.is_some())
        .count();
    let total = state.batch.len();
    rsx! {
        section { id: "batchWorkspace", class: "batch-workspace flex-1 flex flex-col min-w-0 min-h-0 [gap:clamp(10px,2.25vh,20px)] max-[680px]:[.studio-content:has(.inspector:not(.hidden))_&]:[flex:1_0_220px]",
            div { class: "flex flex-1 min-h-0 flex-col overflow-hidden [border:1px_solid_var(--border)] rounded-[var(--radius-lg)] [background:var(--panel)] py-2 pe-1.5",
                div { id: "batchList", class: "batch-list flex flex-1 min-h-0 flex-col gap-1 overflow-y-auto ps-2 pe-0.5",
                    for (index, item) in state.batch.iter().enumerate() {
                        button { key: "{item.path}", class: "batch-row {ROW}", r#type: "button", disabled: state.batch_opening || state.exporting, title: "Open {studio::file_name(&item.path)}", "data-path": "{item.path}",
                            onclick: move |_| studio::open_batch_image(studio, index),
                            BatchThumbnail { path: item.thumbnail.clone() }
                            span { class: "batch-row-icon batch-row-icon-{batch_class(item)} {ROW_ICON}", aria_hidden: "true", "{batch_icon(item)}" }
                            span { class: "batch-row-name text-[color:var(--text-0)] whitespace-nowrap overflow-hidden text-ellipsis min-w-0", "{studio::file_name(&item.path)}" }
                            if let Some(started_at) = item.started_at { batch::Elapsed { started_at } }
                            else { span { class: "batch-row-detail {ROW_DETAIL}", title: item.error.clone(), "{batch_detail(item)}" } }
                        }
                    }
                }
            }
            div { class: "workspace-footer flex items-center justify-between gap-3",
                span { id: "batchStatusText", class: "status-text {state.batch_status.kind}", role: "status",
                    if state.batch_opening { "Opening image…" } else { "{state.batch_status.text}" }
                }
                if state.processing { span { id: "batchProgress", "{completed} / {total}" } }
            }
        }
    }
}

#[component]
fn BatchThumbnail(path: Option<String>) -> Element {
    let mut failed_path = use_signal(|| None::<String>);
    let loaded_path = path
        .as_ref()
        .filter(|path| failed_path.read().as_ref() != Some(path));
    rsx! {
        span {
            class: "batch-row-thumb grid place-items-center box-border w-[42px] h-[42px] rounded-[7px] overflow-hidden [background:var(--bg-2)] [border:1px_solid_var(--border)] text-[color:var(--text-2)]",
            aria_hidden: "true",
            if let Some(path) = loaded_path.cloned() {
                img {
                    class: "block w-full h-full min-w-0 min-h-0 object-cover",
                    alt: "",
                    src: tauri::asset_url(&path),
                    loading: "lazy",
                    decoding: "async",
                    onerror: move |_| failed_path.set(Some(path.clone()))
                }
            } else {
                Icon { name: "image", class: "icon w-4 h-4" }
            }
        }
    }
}

fn batch_detail(item: &studio::BatchItem) -> String {
    if let Some(extraction) = &item.result {
        return format!(
            "Done · {}",
            studio::format_batch_elapsed(extraction.elapsed_ms)
        );
    }
    item.error.clone().unwrap_or_else(|| "Pending".into())
}

fn batch_class(item: &studio::BatchItem) -> &'static str {
    if item.started_at.is_some() {
        "processing"
    } else if item.result.is_some() {
        "done"
    } else if item.error.is_some() {
        "failed"
    } else {
        "pending"
    }
}

fn batch_icon(item: &studio::BatchItem) -> &'static str {
    match batch_class(item) {
        "done" => "✓",
        "failed" => "!",
        _ => "",
    }
}
