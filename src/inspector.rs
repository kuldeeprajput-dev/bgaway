use dioxus::prelude::*;
use js_sys::{Array, Function, Promise, Reflect};
use serde_json::json;
use wasm_bindgen::JsCast;
use wasm_bindgen_futures::JsFuture;

use crate::appearance::{self, Appearance, Fill, Preset, PRESETS_KEY, SIZES};
use crate::dropdown::{document, focus, Choice, Dropdown};
use crate::inspector_classes::*;
use crate::studio::{self, notify, Studio};
use crate::{tauri, theme};

const TABS: [(&str, &str, &str); 3] = [
    ("backdrop", "Backdrop", "tabBackdrop"),
    ("refine", "Refine", "tabRefine"),
    ("frame", "Frame", "tabFrame"),
];

#[component]
pub fn Inspector(open: bool, on_done: EventHandler<()>) -> Element {
    let mut tab = use_signal(|| 0usize);
    let hidden = if open { "" } else { " hidden" };
    rsx! {
        aside { id: "studioInspector", class: "inspector{hidden} {INSPECTOR}", aria_label: "Edit image",
            div { id: "inspectorTabs", class: "inspector-tabs flex gap-3.5 [margin:8px_16px_0] [border-bottom:1px_solid_var(--rule)]", role: "tablist", aria_label: "Editing tools",
                for (i, (key, label, panel)) in TABS.into_iter().enumerate() {
                    button { key: "{key}", id: "inspector-tab-{key}", "data-tab": key, role: "tab", aria_controls: panel,
                        aria_selected: i == tab(), tabindex: if i == tab() { "0" } else { "-1" },
                        class: if i == tab() { format!("inspector-tab active {INSPECTOR_TAB}") } else { format!("inspector-tab {INSPECTOR_TAB}") },
                        onclick: move |_| tab.set(i),
                        onkeydown: move |event| {
                            let next = match event.key() { Key::Home => 0, Key::End => TABS.len() - 1, Key::ArrowLeft => (i + TABS.len() - 1) % TABS.len(), Key::ArrowRight => (i + 1) % TABS.len(), _ => return };
                            event.prevent_default(); tab.set(next); focus(&format!("inspector-tab-{}", TABS[next].0));
                        },
                        "{label}"
                    }
                }
            }
            div { class: "inspector-body flex-1 min-h-0 overflow-y-auto [overscroll-behavior:contain] p-4",
                div { id: "tabBackdrop", role: "tabpanel", aria_labelledby: "inspector-tab-backdrop", class: panel_class(tab() == 0), Backdrop {} }
                div { id: "tabRefine", role: "tabpanel", aria_labelledby: "inspector-tab-refine", class: panel_class(tab() == 1), Refine {} }
                div { id: "tabFrame", role: "tabpanel", aria_labelledby: "inspector-tab-frame", class: panel_class(tab() == 2), Frame {} }
            }
            div { class: "inspector-footer flex justify-end [padding:8px_0] [margin:0_16px] [border-top:1px_solid_var(--rule)] [&_.btn]:min-h-9",
                button { id: "editDoneBtn", class: "btn btn-ghost btn-small", r#type: "button", onclick: move |_| on_done.call(()), "Done" }
            }
        }
    }
}

fn panel_class(active: bool) -> String {
    format!(
        "inspector-pane{} {INSPECTOR_PANE}",
        if active { "" } else { " hidden" }
    )
}

fn toggle(active: bool) -> &'static str {
    if active {
        "theme-option active"
    } else {
        "theme-option"
    }
}

#[component]
fn Backdrop() -> Element {
    let studio = studio::current();
    let options = studio.read().appearance().clone();
    let mode = options.bg_mode;
    rsx! {
        div { class: "export-section",
            span { class: "settings-section-title", "Background fill" }
            div { class: "theme-toggle {BG_MODE_TOGGLE}", id: "bgModeToggle", role: "group", aria_label: "Background fill",
                for (fill, label) in [(Fill::Transparent, "None"), (Fill::Color, "Color"), (Fill::Image, "Image"), (Fill::Gradient, "Gradient"), (Fill::Blur, "Blur photo")] {
                    button { class: toggle(mode == fill), "data-bg-mode": fill.key(), aria_pressed: mode == fill, onclick: move |_| appearance::change(studio, |options| options.bg_mode = fill), "{label}" }
                }
            }
            if mode == Fill::Color { ColorPicker { color: options.color.clone() } }
            if mode == Fill::Image {
                div { id: "imagePicker", class: "image-picker {IMAGE_PICKER}",
                    button { id: "chooseBgImageBtn", class: "btn btn-ghost btn-small", onclick: move |_| choose_backdrop(studio), "Choose image…" }
                    span { id: "bgImageName", class: "bg-image-name", "{options.bg_image_path.as_deref().map(studio::file_name).unwrap_or_default()}" }
                }
                if options.bg_image_path.is_none() { p { class: "settings-hint", id: "backdropHint", "Choose a picture to place behind the subject." } }
            }
            if mode == Fill::Gradient {
                div { id: "gradientPicker", class: "color-picker {COLOR_PICKER}",
                    div { class: "image-picker {IMAGE_PICKER}",
                        input { r#type: "color", id: "gradientFrom", value: "{options.gradient_from}", class: "color-input", aria_label: "Gradient start color", oninput: move |event| appearance::change(studio, |opts| opts.gradient_from = event.value()) }
                        input { r#type: "color", id: "gradientTo", value: "{options.gradient_to}", class: "color-input", aria_label: "Gradient end color", oninput: move |event| appearance::change(studio, |opts| opts.gradient_to = event.value()) }
                        span { class: "bg-image-name", "Start & end colors" }
                    }
                    Range { id: "gradientAngle", label: "Gradient angle", value: options.gradient_angle, min: 0, max: 360, step: 5, onchange: move |value| appearance::change(studio, |opts| opts.gradient_angle = value) }
                    div { class: "edge-labels {EDGE_LABELS}", span { "Angle" } }
                }
            }
            if mode == Fill::Blur {
                div { id: "blurPicker", class: "color-picker {COLOR_PICKER}",
                    Range { id: "blurSlider", label: "Background blur strength", value: options.blur_bg, min: 5, max: 100, step: 5, onchange: move |value| appearance::change(studio, |opts| opts.blur_bg = value) }
                    div { class: "edge-labels {EDGE_LABELS}", span { "Soft" } span { "Strong" } }
                    p { class: "settings-hint", "Places a blurred copy of the source photo behind the subject." }
                }
            }
        }
        Presets {}
    }
}

async fn choose_backdrop(studio: Signal<Studio>) {
    match tauri::invoke::<Option<String>>("plugin:dialog|open", json!({ "options": { "filters": [{ "name": "Images", "extensions": studio::IMAGE_EXTENSIONS }] } })).await {
        Ok(Some(path)) => appearance::change(studio, |opts| { opts.bg_mode = Fill::Image; opts.bg_image_path = Some(path); }),
        Err(error) => notify(studio, error, true),
        _ => {},
    }
}

#[component]
fn Presets() -> Element {
    let studio = studio::current();
    let mut presets = use_signal(|| {
        studio::storage(PRESETS_KEY)
            .and_then(|serialized| serde_json::from_str::<Vec<Preset>>(&serialized).ok())
            .unwrap_or_default()
    });
    let mut name = use_signal(String::new);
    let mut selected = use_signal(String::new);
    let mut choices = vec![Choice::new("", "No saved presets yet")];
    choices.extend(
        presets
            .read()
            .iter()
            .map(|preset| Choice::new(&preset.name, &preset.name)),
    );
    rsx! {
        div { class: "export-section",
            span { class: "settings-section-title", "Presets" }
            Dropdown { id: "presetSelect", class: format!("inspector-dropdown {INSPECTOR_DROPDOWN}"), label: "Saved presets", placeholder: "No saved presets yet", selected: selected(), choices, disabled: presets.read().is_empty(), onselect: move |name: String| {
                let preset = presets.peek().iter().find(|preset| preset.name == name).cloned();
                if let Some(preset) = preset { appearance::change(studio, |options| *options = preset.options); }
                selected.set(name);
            } }
            div { class: "image-picker {IMAGE_PICKER}",
                input { id: "presetName", value: "{name}", class: "text-input", r#type: "text", maxlength: "40", placeholder: "Save current setup…", aria_label: "Preset name", oninput: move |event| name.set(event.value()) }
                button { id: "presetSaveBtn", class: "btn btn-ghost btn-small", onclick: move |_| {
                    let title = name().trim().to_owned();
                    if title.is_empty() { notify(studio, "Give the preset a name first.", true); return; }
                    let mut entries = presets.write();
                    entries.retain(|preset| preset.name != title);
                    entries.push(Preset { name: title.clone(), options: studio.peek().appearance().clone() });
                    if let Ok(serialized) = serde_json::to_string(&*entries) { studio::store(PRESETS_KEY, &serialized); }
                    name.set(String::new()); selected.set(title);
                }, "Save" }
                button { id: "presetDeleteBtn", class: "btn btn-ghost btn-small", onclick: move |_| {
                    let mut entries = presets.write(); entries.retain(|preset| preset.name != selected());
                    if let Ok(serialized) = serde_json::to_string(&*entries) { studio::store(PRESETS_KEY, &serialized); }
                    selected.set(String::new());
                }, "Delete" }
            }
        }
    }
}

#[component]
fn ColorPicker(color: String) -> Element {
    let studio = studio::current();
    let mut hex = use_signal(|| color.to_uppercase());
    let mut dragging = use_signal(|| false);
    let [hue, saturation, value] = to_hsv(&color);
    let angle = hue.to_radians();
    let thumb_x = 80.0 + angle.sin() * saturation * 80.0;
    let thumb_y = 80.0 - angle.cos() * saturation * 80.0;
    let shade = 1.0 - value;
    let gradient = from_hsv(hue, saturation, 1.0);
    let brightness = (value * 100.0).round() as i32;
    let eyedropper = web_sys::window()
        .is_some_and(|window| Reflect::has(&window, &"EyeDropper".into()).unwrap_or(false));
    let on_color = move |color: String| {
        appearance::change(studio, |opts| opts.color = color.clone());
        hex.set(color.to_uppercase());
    };
    rsx! {
        div { id: "colorPicker", class: "color-picker {COLOR_PICKER}",
            div { id: "colorWheel", class: "color-wheel {COLOR_WHEEL}",
                onpointerdown: move |event| { use dioxus::web::WebEventExt; let raw = event.as_web_event(); dragging.set(true); if let Some(wheel) = document().and_then(|doc| doc.get_element_by_id("colorWheel")) { let _ = wheel.set_pointer_capture(raw.pointer_id()); } if let Some(color) = wheel_color(raw, value) { on_color.clone()(color); } },
                onpointermove: move |event| { use dioxus::web::WebEventExt; if dragging() { if let Some(color) = wheel_color(event.as_web_event(), value) { on_color.clone()(color); } } },
                onpointerup: move |_| dragging.set(false), onpointercancel: move |_| dragging.set(false),
                div { class: "color-wheel-shade absolute inset-0 rounded-[50%] [background:#000000] opacity-0 pointer-events-none", id: "colorWheelShade", opacity: "{shade}" }
                div { class: "color-wheel-thumb absolute w-3.5 h-3.5 rounded-[50%] [border:2px_solid_#ffffff] [box-shadow:0_0_0_1px_rgba(0,0,0,0.55)] [transform:translate(-50%,-50%)] pointer-events-none", id: "colorWheelThumb", left: "{thumb_x}px", top: "{thumb_y}px" }
            }
            input { r#type: "range", id: "valueSlider", value: "{brightness}", class: "value-slider {VALUE_SLIDER}", min: "0", max: "100", aria_label: "Brightness", background: "linear-gradient(to right, #000000, {gradient})", oninput: move |event| { if let Ok(new_value) = event.value().parse::<f64>() { on_color.clone()(from_hsv(hue, saturation, new_value / 100.0)); } } }
            div { class: "color-hex-row flex items-center gap-2",
                span { id: "colorPreview", class: "color-preview w-[30px] h-[30px] rounded-[var(--radius-sm)] [border:1px_solid_var(--border-hover)] shrink-0", background_color: "{color}" }
                input { r#type: "text", id: "hexInput", value: "{hex}", class: "hex-input {HEX_INPUT}", maxlength: "7", spellcheck: "false", aria_label: "Hex color",
                    oninput: move |event| { let value = event.value(); if let Some(color) = parse_hex(&value) { appearance::change(studio, |opts| opts.color = color); } hex.set(value); },
                    onblur: move |_| hex.set(studio.read().appearance().color.to_uppercase()),
                    onkeydown: move |event| { if event.key() == Key::Enter { if let Some(input) = document().and_then(|doc| doc.get_element_by_id("hexInput")).and_then(|node| node.dyn_into::<web_sys::HtmlElement>().ok()) { let _ = input.blur(); } } },
                }
                if eyedropper { button { id: "eyedropperBtn", class: "btn btn-ghost btn-small", title: "Pick color from screen", onclick: move |_| async move { if let Some(color) = pick_color().await { on_color.clone()(color); } }, "Pick" } }
            }
            div { class: "color-swatches flex gap-2", id: "colorSwatches",
                for (swatch, label) in [("#ffffff", "White"), ("#121110", "Obsidian"), ("#f4f0e8", "Cream"), ("#3d7a5a", "Sage"), ("#2b5982", "Slate Blue"), ("#c55221", "Terracotta")] {
                    button { class: "color-swatch {COLOR_SWATCH}", "data-color": swatch, background: swatch, aria_label: label, onclick: move |_| on_color.clone()(swatch.into()) }
                }
            }
        }
    }
}

async fn pick_color() -> Option<String> {
    let window = web_sys::window()?;
    let ctor = Reflect::get(&window, &"EyeDropper".into())
        .ok()?
        .dyn_into::<Function>()
        .ok()?;
    let instance = Reflect::construct(&ctor, &Array::new()).ok()?;
    let open = Reflect::get(&instance, &"open".into())
        .ok()?
        .dyn_into::<Function>()
        .ok()?;
    let pending = open.call0(&instance).ok()?.dyn_into::<Promise>().ok()?;
    let result = JsFuture::from(pending).await.ok()?;
    Reflect::get(&result, &"sRGBHex".into()).ok()?.as_string()
}

fn parse_hex(value: &str) -> Option<String> {
    let hex = value.trim().trim_start_matches('#');
    (hex.len() == 6 && hex.bytes().all(|ch| ch.is_ascii_hexdigit()))
        .then(|| format!("#{}", hex.to_lowercase()))
}

fn wheel_color(event: web_sys::PointerEvent, value: f64) -> Option<String> {
    let rect = document()?
        .get_element_by_id("colorWheel")?
        .get_bounding_client_rect();
    let x = f64::from(event.client_x()) - rect.left() - rect.width() / 2.0;
    let y = f64::from(event.client_y()) - rect.top() - rect.height() / 2.0;
    Some(from_hsv(
        x.atan2(-y).to_degrees().rem_euclid(360.0),
        (x.hypot(y) / (rect.width() / 2.0)).min(1.0),
        value,
    ))
}

fn to_hsv(color: &str) -> [f64; 3] {
    let [red, green, blue] = theme::rgb(color).map(|component| f64::from(component) / 255.0);
    let value = red.max(green).max(blue);
    let difference = value - red.min(green).min(blue);
    let saturation = if value == 0.0 {
        0.0
    } else {
        difference / value
    };
    let hue = if difference == 0.0 {
        0.0
    } else if value == red {
        (green - blue) / difference
    } else if value == green {
        (blue - red) / difference + 2.0
    } else {
        (red - green) / difference + 4.0
    };
    [(hue * 60.0).rem_euclid(360.0), saturation, value]
}

fn from_hsv(hue: f64, saturation: f64, value: f64) -> String {
    let chroma = saturation * value;
    let h = hue.rem_euclid(360.0) / 60.0;
    let middle = chroma * (1.0 - (h % 2.0 - 1.0).abs());
    let offset = value - chroma;
    let channels = match h as u8 {
        0 => [chroma, middle, 0.0],
        1 => [middle, chroma, 0.0],
        2 => [0.0, chroma, middle],
        3 => [0.0, middle, chroma],
        4 => [middle, 0.0, chroma],
        _ => [chroma, 0.0, middle],
    };
    let [red, green, blue] = channels.map(|component| ((component + offset) * 255.0).round() as u8);
    format!("#{red:02x}{green:02x}{blue:02x}")
}

#[component]
fn Range(
    id: &'static str,
    label: &'static str,
    value: i32,
    min: i32,
    max: i32,
    step: i32,
    onchange: EventHandler<i32>,
) -> Element {
    rsx! { input { r#type: "range", id, value: "{value}", class: "edge-slider", min: "{min}", max: "{max}", step: "{step}", aria_label: label, oninput: move |event| { if let Ok(value) = event.value().parse() { onchange.call(value); } } } }
}

#[component]
fn Refine() -> Element {
    let studio = studio::current();
    let options = studio.read().appearance().clone();
    let sliders: [(
        &str,
        &str,
        &str,
        i32,
        i32,
        &str,
        &str,
        fn(&mut Appearance, i32),
    ); 5] = [
        (
            "Edge Softness",
            "edgeSlider",
            "Edge softness",
            options.edge,
            -100,
            "Sharper",
            "Softer",
            |opts, v| opts.edge = v,
        ),
        (
            "Edge Position",
            "growSlider",
            "Shrink or grow edge",
            options.grow,
            -100,
            "Shrink",
            "Grow",
            |opts, v| opts.grow = v,
        ),
        (
            "Color Defringe",
            "defringeSlider",
            "Defringe strength",
            options.defringe,
            0,
            "Off",
            "Strong",
            |opts, v| opts.defringe = v,
        ),
        (
            "Drop Shadow",
            "shadowSlider",
            "Shadow strength",
            options.shadow,
            0,
            "Off",
            "Strong",
            |opts, v| opts.shadow = v,
        ),
        (
            "Sticker Outline",
            "outlineSlider",
            "Outline width",
            options.outline,
            0,
            "Off",
            "Thick",
            |opts, v| opts.outline = v,
        ),
    ];
    let color_sliders: [(&str, &str, i32, fn(&mut Appearance, i32)); 3] = [
        (
            "brightnessSlider",
            "Brightness",
            options.brightness,
            |opts, v| opts.brightness = v,
        ),
        ("contrastSlider", "Contrast", options.contrast, |opts, v| {
            opts.contrast = v
        }),
        (
            "saturationSlider",
            "Saturation",
            options.saturation,
            |opts, v| opts.saturation = v,
        ),
    ];
    rsx! {
        for (title, id, label, value, min, left, right, change) in sliders {
            div { class: "export-section", span { class: "settings-section-title", "{title}" }
                Range { id, label, value, min, max: 100, step: 5, onchange: move |value| appearance::change(studio, |opts| change(opts, value)) }
                div { class: "edge-labels {EDGE_LABELS}",
                    span { "{left}" }
                    if id == "edgeSlider" { button { id: "edgeResetBtn", class: "edge-reset", onclick: move |_| appearance::change(studio, |opts| opts.edge = 0), "Reset" } }
                    span { "{right}" }
                }
                if id == "defringeSlider" { p { class: "settings-hint", "Strips old background color halos from semi-transparent edges." } }
                if id == "outlineSlider" { div { class: "image-picker {IMAGE_PICKER}", input { r#type: "color", id: "outlineColor", value: "{options.outline_color}", class: "color-input", aria_label: "Outline color", oninput: move |event| appearance::change(studio, |opts| opts.outline_color = event.value()) } span { class: "bg-image-name", "Outline color" } } }
            }
        }
        div { class: "export-section", span { class: "settings-section-title", "Subject Color" }
            for (id, label, value, change) in color_sliders {
                Range { id, label, value, min: -100, max: 100, step: 5, onchange: move |value| appearance::change(studio, |opts| change(opts, value)) }
                div { class: "edge-labels {EDGE_LABELS}", span { "{label}" }
                    if id == "saturationSlider" { button { id: "colorAdjustResetBtn", class: "edge-reset", onclick: move |_| appearance::change(studio, |opts| { opts.brightness = 0; opts.contrast = 0; opts.saturation = 0; }), "Reset" } }
                }
            }
        }
    }
}

#[component]
fn Frame() -> Element {
    let studio = studio::current();
    let opts = studio.read().appearance().clone();
    let rotation = if opts.rotate == 0 {
        "Rotate".into()
    } else {
        format!("Rotate {}°", opts.rotate * 90)
    };
    let framing: [(
        &str,
        &str,
        i32,
        i32,
        i32,
        i32,
        &str,
        &str,
        fn(&mut Appearance, i32),
    ); 4] = [
        (
            "subjectSizeSlider",
            "Subject size",
            opts.subject_size,
            20,
            200,
            5,
            "Scale",
            "",
            |opts, v| opts.subject_size = v,
        ),
        (
            "paddingSlider",
            "Padding around subject",
            opts.padding,
            0,
            30,
            1,
            "Margin",
            "",
            |opts, v| opts.padding = v,
        ),
        (
            "subjectXSlider",
            "Horizontal offset",
            opts.subject_x,
            -100,
            100,
            1,
            "Left",
            "Right",
            |opts, v| opts.subject_x = v,
        ),
        (
            "subjectYSlider",
            "Vertical offset",
            opts.subject_y,
            -100,
            100,
            1,
            "Up",
            "Down",
            |opts, v| opts.subject_y = v,
        ),
    ];
    rsx! {
        div { class: "export-section", span { class: "settings-section-title", "Orientation" }
            div { class: "theme-toggle",
                button { id: "flipHBtn", class: toggle(opts.flip_h), onclick: move |_| appearance::change(studio, |opts| opts.flip_h = !opts.flip_h), "Flip H" }
                button { id: "flipVBtn", class: toggle(opts.flip_v), onclick: move |_| appearance::change(studio, |opts| opts.flip_v = !opts.flip_v), "Flip V" }
                button { id: "rotateBtn", class: toggle(opts.rotate != 0), onclick: move |_| appearance::change(studio, |opts| opts.rotate = (opts.rotate + 1) % 4), "{rotation}" }
            }
        }
        div { class: "export-section", span { class: "settings-section-title", "Canvas Size" }
            Dropdown { id: "sizeSelect", class: format!("inspector-dropdown {INSPECTOR_DROPDOWN}"), label: "Output size", placeholder: "Original size", choices: SIZES.iter().map(|(key, label, _, _)| Choice::new(*key, *label)).collect::<Vec<_>>(), selected: opts.size.clone(), onselect: move |size| appearance::change(studio, |opts| opts.size = size) }
            if opts.size == "custom" {
                div { id: "customSizeRow", class: "image-picker {IMAGE_PICKER}",
                    input { id: "customW", r#type: "number", class: "text-input", min: "1", max: "10000", aria_label: "Width in pixels", value: "{opts.custom_w}", onchange: move |event| { if let Ok(value) = event.value().parse::<i32>() { appearance::change(studio, |opts| opts.custom_w = value.clamp(1, 10_000)); } } }
                    span { class: "settings-label", "×" }
                    input { id: "customH", r#type: "number", class: "text-input", min: "1", max: "10000", aria_label: "Height in pixels", value: "{opts.custom_h}", onchange: move |event| { if let Ok(value) = event.value().parse::<i32>() { appearance::change(studio, |opts| opts.custom_h = value.clamp(1, 10_000)); } } }
                }
            }
        }
        if opts.size != "original" {
            div { class: "export-section", id: "subjectSection", span { class: "settings-section-title", "Subject Framing" }
                for (id, label, value, min, max, step, left, right, change) in framing {
                    Range { id, label, value, min, max, step, onchange: move |value| appearance::change(studio, |opts| change(opts, value)) }
                    div { class: "edge-labels {EDGE_LABELS}", span { "{left}" }
                        if id == "subjectSizeSlider" {
                            button { id: "subjectResetBtn", class: "edge-reset", onclick: move |_| appearance::change(studio, |opts| { opts.padding = 6; opts.subject_size = 100; opts.subject_x = 0; opts.subject_y = 0; }), "Reset" }
                        } else if !right.is_empty() { span { "{right}" } }
                    }
                }
                p { class: "settings-hint", "Drag directly inside the Result canvas to reposition." }
            }
        }
        div { class: "export-section", span { class: "settings-section-title", "Auto-Crop" }
            div { class: "theme-toggle", id: "autoCropToggle",
                button { class: toggle(!opts.auto_crop), "data-autocrop": "off", onclick: move |_| appearance::change(studio, |opts| opts.auto_crop = false), "Off" }
                button { class: toggle(opts.auto_crop), "data-autocrop": "on", onclick: move |_| appearance::change(studio, |opts| opts.auto_crop = true), "On" }
            }
            p { class: "settings-hint", "Trims empty transparent margins when using Original size." }
        }
    }
}
