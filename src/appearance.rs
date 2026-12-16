use dioxus::prelude::*;
use gloo_timers::future::TimeoutFuture;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::studio::{self, Format, Studio};
use crate::tauri;

pub const OPTIONS_KEY: &str = "bgaway-export-settings";
pub const PRESETS_KEY: &str = "bgaway-saved-presets";
pub const SIZES: &[(&str, &str, i32, i32)] = &[
    ("original", "Original size", 0, 0),
    ("square", "Square 1:1 (1080 × 1080)", 1080, 1080),
    ("portrait", "Portrait 4:5 (1080 × 1350)", 1080, 1350),
    ("story", "Story 9:16 (1080 × 1920)", 1080, 1920),
    ("thumbnail", "Thumbnail 16:9 (1280 × 720)", 1280, 720),
    ("id", "ID photo 35 × 45 mm (413 × 531)", 413, 531),
    ("avatar", "Profile picture (512 × 512)", 512, 512),
    ("banner", "Wide banner 3:1 (1500 × 500)", 1500, 500),
    ("custom", "Custom size...", 0, 0),
];

#[derive(Clone, Copy, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Fill {
    #[default]
    Transparent,
    Color,
    Image,
    Gradient,
    Blur,
}

impl Fill {
    pub fn key(self) -> &'static str {
        match self {
            Self::Transparent => "transparent",
            Self::Color => "color",
            Self::Image => "image",
            Self::Gradient => "gradient",
            Self::Blur => "blur",
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Appearance {
    pub format: Format,
    pub bg_mode: Fill,
    pub color: String,
    pub bg_image_path: Option<String>,
    pub edge: i32,
    pub size: String,
    pub shadow: i32,
    pub defringe: i32,
    pub grow: i32,
    pub auto_crop: bool,
    pub brightness: i32,
    pub contrast: i32,
    pub saturation: i32,
    pub flip_h: bool,
    pub flip_v: bool,
    pub rotate: i32,
    pub outline: i32,
    pub outline_color: String,
    pub gradient_from: String,
    pub gradient_to: String,
    pub gradient_angle: i32,
    pub blur_bg: i32,
    pub custom_w: i32,
    pub custom_h: i32,
    pub padding: i32,
    pub subject_size: i32,
    pub subject_x: i32,
    pub subject_y: i32,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            format: Format::Png,
            bg_mode: Fill::Transparent,
            color: "#ffffff".into(),
            bg_image_path: None,
            edge: 0,
            size: "original".into(),
            shadow: 0,
            defringe: 0,
            grow: 0,
            auto_crop: false,
            brightness: 0,
            contrast: 0,
            saturation: 0,
            flip_h: false,
            flip_v: false,
            rotate: 0,
            outline: 0,
            outline_color: "#ffffff".into(),
            gradient_from: "#df7443".into(),
            gradient_to: "#2d2a26".into(),
            gradient_angle: 135,
            blur_bg: 50,
            custom_w: 1080,
            custom_h: 1080,
            padding: 6,
            subject_size: 100,
            subject_x: 0,
            subject_y: 0,
        }
    }
}

impl Appearance {
    pub fn load() -> Self {
        studio::storage(OPTIONS_KEY)
            .and_then(|value| serde_json::from_str(&value).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) {
        if let Ok(value) = serde_json::to_string(self) {
            studio::store(OPTIONS_KEY, &value);
        }
    }

    pub fn background(&self) -> Option<&str> {
        (self.bg_mode == Fill::Color).then_some(self.color.as_str())
    }

    pub fn background_image(&self) -> Option<&str> {
        self.bg_image_path
            .as_deref()
            .filter(|_| self.bg_mode == Fill::Image)
    }

    pub fn preview_background(&self) -> &str {
        if let Some(color) = self.background() {
            return color;
        }
        if self.background_image().is_none()
            && !matches!(self.bg_mode, Fill::Gradient | Fill::Blur)
            && self.format == Format::Jpg
        {
            "#ffffff"
        } else {
            ""
        }
    }

    pub fn preview_image(&self) -> String {
        if let Some(image) = self.background_image().filter(|_| tauri::available()) {
            return format!("url(\"{}\")", tauri::asset_url(image));
        }
        if self.bg_mode == Fill::Gradient {
            format!(
                "linear-gradient({}deg, {}, {})",
                self.gradient_angle, self.gradient_from, self.gradient_to
            )
        } else {
            String::new()
        }
    }

    pub fn summary(&self) -> String {
        let fill = if self.background_image().is_some() {
            "Image".into()
        } else {
            match self.bg_mode {
                Fill::Color => self.color.to_uppercase(),
                Fill::Gradient => "Gradient".into(),
                Fill::Blur => "Blurred".into(),
                _ if self.format == Format::Jpg => "White".into(),
                _ => "Transparent".into(),
            }
        };
        format!("{} · {fill}", self.format.label())
    }

    pub fn effects(&self) -> Value {
        let size = if self.size == "custom" {
            Some((self.custom_w, self.custom_h))
        } else {
            SIZES
                .iter()
                .find(|(key, _, w, _)| self.size == *key && *w > 0)
                .map(|(_, _, w, h)| (*w, *h))
        };
        let gradient = (self.bg_mode == Fill::Gradient).then(|| json!({ "from": self.gradient_from, "to": self.gradient_to, "angle": self.gradient_angle }));
        json!({
            "edge": self.edge, "grow": self.grow, "defringe": self.defringe, "canvasWidth": size.map(|(w, _)| w), "canvasHeight": size.map(|(_, h)| h),
            "padding": self.padding, "subjectSize": self.subject_size, "subjectX": self.subject_x, "subjectY": self.subject_y,
            "shadow": self.shadow, "autoCrop": self.auto_crop, "brightness": self.brightness, "contrast": self.contrast, "saturation": self.saturation,
            "flipH": self.flip_h, "flipV": self.flip_v, "rotate": self.rotate, "outline": self.outline, "outlineColor": self.outline_color,
            "gradient": gradient, "blurBg": if self.bg_mode == Fill::Blur { self.blur_bg } else { 0 },
        })
    }

    pub fn has_effects(&self) -> bool {
        [
            self.edge,
            self.grow,
            self.defringe,
            self.shadow,
            self.brightness,
            self.contrast,
            self.saturation,
            self.rotate,
            self.outline,
        ]
        .iter()
        .any(|&value| value != 0)
            || self.size != "original"
            || self.auto_crop
            || self.flip_h
            || self.flip_v
            || self.bg_mode == Fill::Blur
    }

    pub fn output(&self) -> Value {
        json!({ "format": self.format.key(), "background": self.background(), "backgroundImage": self.background_image(), "effects": self.effects() })
    }
}

#[derive(Clone, Deserialize, Serialize)]
pub struct Preset {
    pub name: String,
    pub options: Appearance,
}

pub fn change(mut studio: Signal<Studio>, change: impl FnOnce(&mut Appearance)) {
    {
        let mut state = studio.write();
        change(state.appearance_mut());
        state.save_appearance();
    }
    refresh_preview(studio);
}

pub fn refresh_preview(mut studio: Signal<Studio>) {
    let generation = {
        let mut state = studio.write();
        state.preview_generation = state.preview_generation.wrapping_add(1);
        state.preview_generation
    };
    wasm_bindgen_futures::spawn_local(async move {
        TimeoutFuture::new(250).await;
        while studio.peek().preview_rendering {
            if studio.peek().preview_generation != generation {
                return;
            }
            TimeoutFuture::new(20).await;
        }
        let (result, source, appearance) = {
            let state = studio.peek();
            if state.preview_generation != generation || state.brush_active {
                return;
            }
            let Some(extraction) = &state.extraction else {
                return;
            };
            (
                extraction.result_path.clone(),
                state.image.as_ref().map(|image| image.path.clone()),
                state.appearance().clone(),
            )
        };
        let preview = if appearance.has_effects() {
            studio.write().preview_rendering = true;
            let preview = tauri::invoke::<String>("render_effect_preview", json!({ "resultPath": result, "originalPath": source, "effects": appearance.effects() })).await.ok();
            studio.write().preview_rendering = false;
            preview
        } else {
            None
        };
        if studio.peek().preview_generation == generation {
            studio.write().result_preview = preview;
        }
    });
}

pub fn with_args(target: &mut Value, args: Value) {
    if let (Some(target), Value::Object(args)) = (target.as_object_mut(), args) {
        target.extend(args);
    }
}
