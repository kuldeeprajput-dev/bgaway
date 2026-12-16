use dioxus::prelude::*;
use gloo_timers::future::TimeoutFuture;
use serde::Serialize;
use serde_json::json;
use wasm_bindgen::JsCast;

use crate::appearance;
use crate::dropdown::document;
use crate::studio::{notify, Status, Studio};
use crate::tauri;

#[derive(Clone, Serialize)]
struct Stroke {
    erase: bool,
    radius: f64,
    points: Vec<[f64; 2]>,
}

#[derive(Clone)]
struct Overlay {
    erase: bool,
    width: f64,
    points: Vec<[f64; 2]>,
}

pub struct Brush {
    pub diameter: u32,
    pub erase: bool,
    pub busy: bool,
    history: Vec<String>,
    redo: Vec<String>,
    pending: Vec<Stroke>,
    overlay: Vec<Overlay>,
    active: Option<Stroke>,
    timer: u32,
}

impl Default for Brush {
    fn default() -> Self {
        Self {
            diameter: 30,
            erase: false,
            busy: false,
            history: Vec::new(),
            redo: Vec::new(),
            pending: Vec::new(),
            overlay: Vec::new(),
            active: None,
            timer: 0,
        }
    }
}

impl Brush {
    pub fn can_undo(&self) -> bool {
        !self.busy && (self.history.len() > 1 || !self.pending.is_empty())
    }
    pub fn can_redo(&self) -> bool {
        !self.busy && self.active.is_none() && self.pending.is_empty() && !self.redo.is_empty()
    }
}

pub fn start(mut studio: Signal<Studio>, mut brush: Signal<Brush>) {
    {
        let mut state = studio.write();
        if state.processing || state.brush_active {
            return;
        }
        let Some(extraction) = &state.extraction else {
            return;
        };
        let mut controls = brush.write();
        controls.history = vec![extraction.result_path.clone()];
        controls.redo.clear();
        controls.pending.clear();
        controls.overlay.clear();
        controls.active = None;
        state.brush_active = true;
        state.result_preview = None;
        state.preview_generation = state.preview_generation.wrapping_add(1);
        state.status = Status {
            text: "Touch up: Restore brings back removed pixels; Erase removes kept pixels.".into(),
            kind: "",
        };
    }
    spawn(async move {
        TimeoutFuture::new(0).await;
        resize(brush);
    });
}

pub async fn finish(mut studio: Signal<Studio>, mut brush: Signal<Brush>) {
    if !studio.peek().brush_active {
        return;
    }
    end_stroke(studio, brush);
    {
        let mut state = brush.write();
        state.timer = state.timer.wrapping_add(1);
    }
    while brush.peek().busy {
        TimeoutFuture::new(20).await;
    }
    flush(studio, brush).await;
    let changed = brush.peek().history.len() > 1;
    {
        let mut state = studio.write();
        state.brush_active = false;
        state.status = if changed {
            Status {
                text: "Touch-up applied.".into(),
                kind: "success",
            }
        } else {
            Status::default()
        };
    }
    hide_cursor();
    appearance::refresh_preview(studio);
}

fn canvas() -> Option<web_sys::HtmlCanvasElement> {
    document()?
        .get_element_by_id("touchupCanvas")?
        .dyn_into()
        .ok()
}

fn image() -> Option<web_sys::HtmlImageElement> {
    document()?.get_element_by_id("resultImg")?.dyn_into().ok()
}

pub fn resize(brush: Signal<Brush>) {
    let (Some(canvas), Some(image)) = (canvas(), image()) else {
        return;
    };
    let canvas_style = canvas.style();
    for (name, value) in [
        ("left", image.offset_left()),
        ("top", image.offset_top()),
        ("width", image.offset_width()),
        ("height", image.offset_height()),
    ] {
        let _ = canvas_style.set_property(name, &format!("{value}px"));
    }
    canvas.set_width(image.offset_width().max(1) as u32);
    canvas.set_height(image.offset_height().max(1) as u32);
    redraw(brush);
}

fn redraw(brush: Signal<Brush>) {
    let Some(canvas) = canvas() else { return };
    let Some(ctx) = canvas
        .get_context("2d")
        .ok()
        .flatten()
        .and_then(|ctx| ctx.dyn_into::<web_sys::CanvasRenderingContext2d>().ok())
    else {
        return;
    };
    ctx.clear_rect(
        0.0,
        0.0,
        f64::from(canvas.width()),
        f64::from(canvas.height()),
    );
    ctx.set_line_cap("round");
    ctx.set_line_join("round");
    for overlay in &brush.peek().overlay {
        let color = if overlay.erase {
            "rgba(217, 92, 80, 0.58)"
        } else {
            "rgba(100, 168, 116, 0.58)"
        };
        ctx.set_fill_style_str(color);
        ctx.set_stroke_style_str(color);
        ctx.set_line_width(overlay.width);
        if let Some(([x, y], tail)) = overlay.points.split_first() {
            ctx.begin_path();
            if tail.is_empty() {
                let _ = ctx.arc(*x, *y, overlay.width / 2.0, 0.0, std::f64::consts::TAU);
                ctx.fill();
            } else {
                ctx.move_to(*x, *y);
                for [x, y] in tail {
                    ctx.line_to(*x, *y);
                }
                ctx.stroke();
            }
        }
    }
}

fn position(canvas: &web_sys::HtmlCanvasElement, event: &web_sys::PointerEvent) -> [f64; 2] {
    let rect = canvas.get_bounding_client_rect();
    [
        (f64::from(event.client_x()) - rect.left()) / rect.width().max(1.0),
        (f64::from(event.client_y()) - rect.top()) / rect.height().max(1.0),
    ]
}

pub fn pointer_down(mut brush: Signal<Brush>, event: web_sys::PointerEvent, zoom: f64) {
    if brush.peek().busy || event.button() != 0 {
        return;
    }
    let (Some(canvas), Some(image)) = (canvas(), image()) else {
        return;
    };
    if image.natural_width() == 0 {
        return;
    }
    let _ = canvas.set_pointer_capture(event.pointer_id());
    let [x, y] = position(&canvas, &event);
    let mut state = brush.write();
    state.timer = state.timer.wrapping_add(1);
    let erase = state.erase;
    let width = f64::from(state.diameter) / zoom;
    let radius =
        width / 2.0 * f64::from(image.natural_width()) / f64::from(image.offset_width().max(1));
    state.active = Some(Stroke {
        erase,
        radius,
        points: vec![[
            x * f64::from(image.natural_width()),
            y * f64::from(image.natural_height()),
        ]],
    });
    state.overlay.push(Overlay {
        erase,
        width,
        points: vec![[
            x * f64::from(canvas.width()),
            y * f64::from(canvas.height()),
        ]],
    });
    drop(state);
    redraw(brush);
}

pub fn pointer_move(mut brush: Signal<Brush>, event: web_sys::PointerEvent) {
    if let Some(cursor) = cursor() {
        let style = cursor.style();
        let diameter = brush.peek().diameter;
        let _ = style.set_property("display", "block");
        for (name, value) in [
            ("left", event.client_x()),
            ("top", event.client_y()),
            ("width", diameter as i32),
            ("height", diameter as i32),
        ] {
            let _ = style.set_property(name, &format!("{value}px"));
        }
    }
    if brush.peek().active.is_none() {
        return;
    }
    let (Some(canvas), Some(image)) = (canvas(), image()) else {
        return;
    };
    if !canvas.has_pointer_capture(event.pointer_id()) {
        return;
    }
    let [x, y] = position(&canvas, &event);
    let point = [
        x * f64::from(canvas.width()),
        y * f64::from(canvas.height()),
    ];
    let mut state = brush.write();
    if let Some(overlay) = state.overlay.last_mut() {
        if overlay
            .points
            .last()
            .is_some_and(|last| (last[0] - point[0]).hypot(last[1] - point[1]) < 0.5)
        {
            return;
        }
        overlay.points.push(point);
    }
    if let Some(stroke) = &mut state.active {
        stroke.points.push([
            x * f64::from(image.natural_width()),
            y * f64::from(image.natural_height()),
        ]);
    }
    drop(state);
    redraw(brush);
}

pub fn end_stroke(studio: Signal<Studio>, mut brush: Signal<Brush>) {
    let timer = {
        let mut state = brush.write();
        let Some(stroke) = state.active.take() else {
            return;
        };
        state.pending.push(stroke);
        state.timer = state.timer.wrapping_add(1);
        state.timer
    };
    spawn(async move {
        TimeoutFuture::new(350).await;
        if timer == brush.peek().timer {
            flush(studio, brush).await;
        }
    });
}

async fn flush(mut studio: Signal<Studio>, mut brush: Signal<Brush>) {
    let path = studio
        .peek()
        .extraction
        .as_ref()
        .map(|extraction| extraction.result_path.clone());
    let Some(path) = path else { return };
    let strokes = {
        let mut state = brush.write();
        if state.busy || state.pending.is_empty() {
            return;
        }
        state.busy = true;
        std::mem::take(&mut state.pending)
    };
    studio.write().status = Status {
        text: "Applying touch-up…".into(),
        kind: "",
    };
    match tauri::invoke::<String>(
        "apply_brush_edits",
        json!({ "resultPath": path, "strokes": strokes }),
    )
    .await
    {
        Ok(path) => {
            let mut state = brush.write();
            state.history.push(path.clone());
            state.redo.clear();
            drop(state);
            set_path(studio, path);
            studio.write().status = Status {
                text: "Touch up: keep painting, or press Done.".into(),
                kind: "",
            };
        }
        Err(error) => {
            studio.write().status = Status {
                text: "Touch-up failed.".into(),
                kind: "error",
            };
            notify(studio, error, true);
        }
    }
    {
        let mut state = brush.write();
        state.overlay.clear();
        state.busy = false;
    }
    redraw(brush);
}

fn set_path(mut studio: Signal<Studio>, path: String) {
    studio.write().set_result_path(path);
}

pub fn undo(studio: Signal<Studio>, mut brush: Signal<Brush>) {
    let mut state = brush.write();
    if state.busy {
        return;
    }
    if !state.pending.is_empty() {
        state.pending.clear();
        state.overlay.clear();
        state.timer = state.timer.wrapping_add(1);
        drop(state);
        redraw(brush);
        return;
    }
    if state.history.len() > 1 {
        if let Some(current) = state.history.pop() {
            state.redo.push(current);
        }
        if let Some(prior) = state.history.last() {
            set_path(studio, prior.clone());
        }
    }
}

pub fn redo(studio: Signal<Studio>, mut brush: Signal<Brush>) {
    let mut state = brush.write();
    if state.can_redo() {
        if let Some(next) = state.redo.pop() {
            state.history.push(next.clone());
            set_path(studio, next);
        }
    }
}

fn cursor() -> Option<web_sys::HtmlElement> {
    document()?
        .get_element_by_id("brushCursor")?
        .dyn_into()
        .ok()
}

pub fn hide_cursor() {
    if let Some(cursor) = cursor() {
        let _ = cursor.style().set_property("display", "none");
    }
}
