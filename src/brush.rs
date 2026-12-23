use std::cell::Cell;

use dioxus::prelude::*;
use gloo_timers::future::TimeoutFuture;
use serde::Serialize;
use serde_json::json;
use wasm_bindgen::JsCast;

use crate::appearance;
use crate::dropdown::document;
use crate::studio::{notify, Status, Studio};
use crate::tauri;

thread_local! {
    static CURSOR_POS: Cell<Option<[i32; 2]>> = const { Cell::new(None) };
    static CURSOR_DIAMETER: Cell<Option<u32>> = const { Cell::new(None) };
}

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

    fn queue_active_stroke(&mut self) -> bool {
        let Some(stroke) = self.active.take() else {
            return false;
        };
        self.pending.push(stroke);
        true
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
    resize_after_layout(brush);
}

pub fn resize_after_layout(brush: Signal<Brush>) {
    wasm_bindgen_futures::spawn_local(async move {
        TimeoutFuture::new(0).await;
        resize(brush);
    });
}

pub async fn finish(mut studio: Signal<Studio>, mut brush: Signal<Brush>) {
    if !studio.peek().brush_active {
        return;
    }
    {
        let mut state = brush.write();
        state.queue_active_stroke();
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
    let width = image.offset_width().max(1) as u32;
    let height = image.offset_height().max(1) as u32;
    if canvas.width() != width || canvas.height() != height {
        canvas.set_width(width);
        canvas.set_height(height);
        redraw(brush);
    }
    sync_cursor(brush);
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

pub fn pointer_enter(brush: Signal<Brush>, event: web_sys::PointerEvent) {
    resize(brush);
    if event.pointer_type() != "touch" {
        update_cursor(brush, event.client_x(), event.client_y());
    }
}

pub fn pointer_down(mut brush: Signal<Brush>, event: web_sys::PointerEvent, zoom: f64) {
    update_cursor(brush, event.client_x(), event.client_y());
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
    update_cursor(brush, event.client_x(), event.client_y());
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

pub fn pointer_up(studio: Signal<Studio>, brush: Signal<Brush>, event: web_sys::PointerEvent) {
    clear_canvas_cursor_override();
    end_stroke(studio, brush);
    if event.pointer_type() == "touch"
        || !is_within_editable_area(event.client_x(), event.client_y())
    {
        hide_cursor();
    }
}

pub fn pointer_cancel(studio: Signal<Studio>, brush: Signal<Brush>) {
    end_stroke(studio, brush);
    hide_cursor();
}

fn end_stroke(studio: Signal<Studio>, mut brush: Signal<Brush>) {
    let timer = {
        let mut state = brush.write();
        if !state.queue_active_stroke() {
            return;
        }
        state.timer = state.timer.wrapping_add(1);
        state.timer
    };
    // The editor owns the timer so switching images cancels it.
    spawn(async move {
        TimeoutFuture::new(350).await;
        if !studio.peek().brush_active {
            return;
        }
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

fn editable_bounds() -> Option<(f64, f64, f64, f64)> {
    let canvas = canvas()?;
    let rect = canvas.get_bounding_client_rect();
    if rect.width() <= 0.0 || rect.height() <= 0.0 {
        return None;
    }
    let Some(frame) = document().and_then(|doc| doc.get_element_by_id("resultFrame")) else {
        return Some((rect.left(), rect.top(), rect.right(), rect.bottom()));
    };
    let frame_rect = frame.get_bounding_client_rect();
    let left = rect.left().max(frame_rect.left());
    let top = rect.top().max(frame_rect.top());
    let right = rect.right().min(frame_rect.right());
    let bottom = rect.bottom().min(frame_rect.bottom());
    (left < right && top < bottom).then_some((left, top, right, bottom))
}

fn is_within_editable_area(client_x: i32, client_y: i32) -> bool {
    let Some((left, top, right, bottom)) = editable_bounds() else {
        return false;
    };
    let (x, y) = (f64::from(client_x), f64::from(client_y));
    x >= left && x <= right && y >= top && y <= bottom
}

fn clear_canvas_cursor_override() {
    if let Some(canvas) = canvas() {
        let _ = canvas.style().remove_property("cursor");
    }
}

fn hide_cursor_element() {
    if CURSOR_POS.replace(None).is_some() {
        if let Some(cursor) = cursor() {
            let _ = cursor.style().set_property("display", "none");
        }
    }
}

fn update_cursor(brush: Signal<Brush>, client_x: i32, client_y: i32) {
    let in_bounds = is_within_editable_area(client_x, client_y);
    if let Some(canvas) = canvas() {
        let canvas_style = canvas.style();
        if in_bounds {
            let _ = canvas_style.remove_property("cursor");
        } else {
            let _ = canvas_style.set_property("cursor", "default");
        }
    }
    if !in_bounds {
        hide_cursor_element();
        return;
    }

    let was_visible = CURSOR_POS.replace(Some([client_x, client_y])).is_some();
    let diameter = brush.peek().diameter;
    if let Some(cursor) = cursor() {
        let style = cursor.style();
        if !was_visible {
            let _ = style.set_property("display", "block");
        }
        if CURSOR_DIAMETER.replace(Some(diameter)) != Some(diameter) {
            let size = format!("{diameter}px");
            let _ = style.set_property("width", &size);
            let _ = style.set_property("height", &size);
        }
        let _ = style.set_property(
            "transform",
            &format!("translate3d({client_x}px, {client_y}px, 0) translate(-50%, -50%)"),
        );
    }
}

pub fn sync_cursor(brush: Signal<Brush>) {
    if let Some([x, y]) = CURSOR_POS.get() {
        update_cursor(brush, x, y);
    }
}

pub fn hide_cursor() {
    hide_cursor_element();
    clear_canvas_cursor_override();
}
