use dioxus::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::json;
use wasm_bindgen::JsCast;

use crate::dropdown::{document, Choice};
use crate::studio::{self, notify, Studio};
use crate::tauri;

const MODE_KEY: &str = "bgaway-color-mode";
const SAVED_KEY: &str = "bgaway-saved-themes";
const ACTIVE_KEY: &str = "bgaway-active-theme";
const PROPERTIES: &[&str] = &[
    "--bg-0",
    "--home-bg",
    "--bg-1",
    "--bg-2",
    "--bg-3",
    "--border",
    "--border-hover",
    "--text-0",
    "--text-1",
    "--text-2",
    "--accent",
    "--accent-hover",
    "--accent-dim",
    "--on-accent",
    "--panel",
];

#[derive(Clone, Copy, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Light,
    Dark,
    System,
}

impl Mode {
    pub fn key(self) -> &'static str {
        match self {
            Self::Light => "light",
            Self::Dark => "dark",
            Self::System => "system",
        }
    }

    fn resolved(self) -> Self {
        if self != Self::System {
            return self;
        }
        let dark = web_sys::window()
            .and_then(|window| {
                window
                    .match_media("(prefers-color-scheme: dark)")
                    .ok()
                    .flatten()
            })
            .is_some_and(|query| query.matches());
        if dark {
            Self::Dark
        } else {
            Self::Light
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
pub struct Colors {
    pub accent: String,
    pub background: String,
    pub panel: String,
    pub text: String,
}

impl Colors {
    fn new([accent, background, panel, text]: [&str; 4]) -> Self {
        Self {
            accent: accent.into(),
            background: background.into(),
            panel: panel.into(),
            text: text.into(),
        }
    }

    fn base(mode: Mode) -> Self {
        if mode == Mode::Dark {
            Self::new(["#edede8", "#111110", "#111110", "#edede8"])
        } else {
            Self::new(["#272725", "#f5f5f1", "#fafaf7", "#222220"])
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Theme {
    pub name: String,
    pub base: Mode,
    #[serde(flatten)]
    pub colors: Colors,
    pub alternate: Option<Colors>,
    pub image: Option<String>,
    pub fit: String,
    pub blur: u8,
    pub dim: u8,
    pub see_through: u8,
}

impl Theme {
    fn base(base: Mode) -> Self {
        Self {
            name: String::new(),
            base,
            colors: Colors::base(base),
            alternate: None,
            image: None,
            fit: "cover".into(),
            blur: 0,
            dim: 30,
            see_through: 20,
        }
    }

    fn for_mode(&self, mode: Mode) -> Self {
        let base = mode.resolved();
        let mut theme = self.clone();
        if theme.base != base {
            theme.base = base;
            let defaults = Colors::base(base);
            let alt = theme.alternate.take().unwrap_or_else(|| Colors {
                accent: mix(
                    &theme.colors.accent,
                    if base == Mode::Light {
                        "#000000"
                    } else {
                        "#ffffff"
                    },
                    0.36,
                ),
                background: mix(&defaults.background, &theme.colors.background, 0.06),
                panel: mix(&defaults.panel, &theme.colors.panel, 0.06),
                text: defaults.text,
            });
            theme.alternate = Some(std::mem::replace(&mut theme.colors, alt));
        }
        theme
    }
}

#[derive(Deserialize, Serialize)]
struct Active {
    theme: Theme,
    selected: String,
}

pub struct Themes {
    pub mode: Mode,
    active: Option<Active>,
    pub saved: Vec<Theme>,
    builtins: Vec<Theme>,
}

impl Default for Themes {
    fn default() -> Self {
        let builtins = [
            (
                "Obsidian Copper",
                ["#df7443", "#121110", "#191816", "#f3efe8"],
                ["#a34b29", "#f4efeb", "#fcf8f4", "#2d211c"],
            ),
            (
                "Deep Forest",
                ["#5ba87b", "#0f1512", "#161f1a", "#e8f2ec"],
                ["#336847", "#edf2ed", "#f8faf7", "#1e3025"],
            ),
            (
                "Warm Slate",
                ["#d19a47", "#141517", "#1c1d20", "#edeae4"],
                ["#855b25", "#efeeea", "#f8f7f3", "#282723"],
            ),
            (
                "Parchment",
                ["#dd9468", "#191511", "#241e18", "#f3e9db"],
                ["#b85525", "#f4f0e8", "#fcfaf5", "#1b1917"],
            ),
            (
                "Studio Chalk",
                ["#8db8a2", "#151b18", "#212a25", "#e8f0eb"],
                ["#3f6a58", "#eef2ef", "#ffffff", "#1a221e"],
            ),
        ]
        .into_iter()
        .map(|(name, dark, light)| Theme {
            name: name.to_owned(),
            colors: Colors::new(dark),
            alternate: Some(Colors::new(light)),
            ..Theme::base(Mode::Dark)
        })
        .collect();
        let mode = match studio::storage(MODE_KEY).as_deref() {
            Some("light") => Mode::Light,
            Some("dark") => Mode::Dark,
            _ => Mode::System,
        };
        let active = studio::storage(ACTIVE_KEY).and_then(|json| serde_json::from_str(&json).ok());
        let saved = studio::storage(SAVED_KEY)
            .and_then(|json| serde_json::from_str(&json).ok())
            .unwrap_or_default();
        Self {
            mode,
            active,
            saved,
            builtins,
        }
    }
}

impl Themes {
    pub fn selected(&self) -> &str {
        self.active
            .as_ref()
            .map(|active| active.selected.as_str())
            .unwrap_or("")
    }

    pub fn choices(&self) -> Vec<Choice> {
        let mut options = vec![Choice::new("", "Default")];
        if self.selected() == "__custom__" {
            options.push(Choice::new("__custom__", "Custom (not saved)"));
        }
        for (prefix, entries, title) in [
            ("b:", &self.builtins, "Studio Presets"),
            ("s:", &self.saved, "Saved"),
        ] {
            options.extend(entries.iter().map(|theme| Choice {
                group: Some(title),
                ..Choice::new(format!("{prefix}{}", theme.name), &theme.name)
            }));
        }
        options
    }

    pub fn selected_theme(&self) -> Option<Theme> {
        self.active
            .as_ref()
            .map(|active| active.theme.for_mode(self.mode))
    }

    pub fn editable(&self) -> Theme {
        self.selected_theme()
            .unwrap_or_else(|| Theme::base(self.mode.resolved()))
    }

    pub fn switch_mode(&mut self, mode: Mode) {
        self.mode = mode;
        studio::store(MODE_KEY, mode.key());
    }

    pub fn select(&mut self, selected: String) {
        let theme = if let Some(name) = selected.strip_prefix("b:") {
            self.builtins.iter().find(|theme| theme.name == name)
        } else if let Some(name) = selected.strip_prefix("s:") {
            self.saved.iter().find(|theme| theme.name == name)
        } else if selected == "__custom__" {
            return;
        } else {
            None
        };
        self.active = theme.cloned().map(|theme| Active { theme, selected });
        self.persist_active();
    }

    pub fn change(&mut self, change: impl FnOnce(&mut Theme)) {
        let mut theme = self.editable();
        change(&mut theme);
        self.active = Some(Active {
            theme,
            selected: "__custom__".into(),
        });
        self.persist_active();
    }

    pub fn save(&mut self, name: &str) {
        let mut theme = self.editable();
        theme.name = if name.trim().is_empty() {
            "My theme".into()
        } else {
            name.trim().into()
        };
        if let Some(saved) = self.saved.iter_mut().find(|saved| saved.name == theme.name) {
            *saved = theme.clone();
        } else {
            self.saved.push(theme.clone());
        }
        self.active = Some(Active {
            selected: format!("s:{}", theme.name),
            theme,
        });
        self.persist_saved();
    }

    pub fn delete(&mut self) {
        if let Some(name) = self.selected().strip_prefix("s:").map(str::to_owned) {
            self.saved.retain(|theme| theme.name != name);
            self.active = None;
            self.persist_saved();
        }
    }

    fn persist_active(&self) {
        if let Ok(json) = serde_json::to_string(&self.active) {
            studio::store(ACTIVE_KEY, &json);
        }
    }

    fn persist_saved(&self) {
        if let Ok(json) = serde_json::to_string(&self.saved) {
            studio::store(SAVED_KEY, &json);
        }
        self.persist_active();
    }

    pub fn apply(&self) {
        let Some(element) = document()
            .and_then(|doc| doc.document_element())
            .and_then(|element| element.dyn_into::<web_sys::HtmlElement>().ok())
        else {
            return;
        };
        let style = element.style();
        for name in PROPERTIES {
            let _ = style.remove_property(name);
        }
        if let Some(theme) = self.selected_theme() {
            let _ = element.set_attribute("data-theme", theme.base.key());
            let Colors {
                accent,
                background,
                panel,
                text,
            } = &theme.colors;
            let luminosity = rgb(background)
                .iter()
                .zip([0.299, 0.587, 0.114])
                .map(|(channel, weight)| f64::from(*channel) * weight / 255.0)
                .sum::<f64>();
            let mut accent_luminance = 0.0;
            for (channel, weight) in rgb(accent).iter().zip([0.2126, 0.7152, 0.0722]) {
                let v = f64::from(*channel) / 255.0;
                accent_luminance += weight
                    * if v <= 0.04045 {
                        v / 12.92
                    } else {
                        ((v + 0.055) / 1.055).powf(2.4)
                    };
            }
            let values = [
                background.clone(),
                if theme.image.is_some() {
                    "transparent".into()
                } else {
                    background.clone()
                },
                panel.clone(),
                mix(panel, text, 0.06),
                mix(panel, text, 0.12),
                mix(panel, text, 0.14),
                mix(panel, text, 0.26),
                text.clone(),
                mix(text, panel, 0.25),
                mix(text, panel, 0.5),
                accent.clone(),
                mix(
                    accent,
                    if luminosity < 0.5 {
                        "#ffffff"
                    } else {
                        "#000000"
                    },
                    0.15,
                ),
                rgba(accent, 0.14),
                if accent_luminance > 0.179 {
                    "#000000".into()
                } else {
                    "#ffffff".into()
                },
                if theme.image.is_some() {
                    rgba(panel, 1.0 - f64::from(theme.see_through) / 100.0)
                } else {
                    panel.clone()
                },
            ];
            for (name, value) in PROPERTIES.iter().zip(values) {
                let _ = style.set_property(name, &value);
            }
        } else if self.mode == Mode::System {
            let _ = element.remove_attribute("data-theme");
        } else {
            let _ = element.set_attribute("data-theme", self.mode.key());
        }
    }
}

pub async fn choose_image(mut themes: Signal<Themes>, studio: Signal<Studio>) {
    let selected = tauri::invoke::<Option<String>>("plugin:dialog|open", json!({"options": { "filters": [{ "name": "Images", "extensions": studio::IMAGE_EXTENSIONS }] }})).await;
    match selected {
        Ok(Some(path)) => {
            match tauri::invoke("import_backdrop_asset", json!({ "sourcePath": path })).await {
                Ok(path) => themes.write().change(|theme| theme.image = Some(path)),
                Err(error) => notify(studio, error, true),
            }
        }
        Err(error) => notify(studio, error, true),
        Ok(None) => {}
    }
}

pub fn rgb(color: &str) -> [u8; 3] {
    let value = u32::from_str_radix(color.trim_start_matches('#'), 16).unwrap_or(0);
    [(value >> 16) as u8, (value >> 8) as u8, value as u8]
}

fn mix(a: &str, b: &str, amount: f64) -> String {
    let a = rgb(a);
    let b = rgb(b);
    let [r, g, b] = std::array::from_fn(|i| {
        (f64::from(a[i]) * (1.0 - amount) + f64::from(b[i]) * amount).round() as u8
    });
    format!("#{r:02x}{g:02x}{b:02x}")
}

fn rgba(color: &str, alpha: f64) -> String {
    let [r, g, b] = rgb(color);
    format!("rgba({r}, {g}, {b}, {alpha})")
}
