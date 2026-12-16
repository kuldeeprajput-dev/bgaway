use dioxus::prelude::*;
use gloo_timers::future::TimeoutFuture;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use wasm_bindgen::{JsCast, JsValue};
use wasm_bindgen_futures::JsFuture;

use crate::{
    appearance::{self, Appearance},
    tauri,
};

pub const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif", "gif"];

#[derive(Clone, Copy, Default, PartialEq)]
pub enum Page {
    #[default]
    Home,
    Single,
    Batch,
}

#[derive(Clone, Deserialize)]
pub struct Image {
    pub path: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Extraction {
    pub result_path: String,
    pub elapsed_ms: f64,
}

#[derive(Clone, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Model {
    pub key: String,
    pub available: bool,
    pub description: String,
    pub name: Option<String>,
}

impl Model {
    pub fn label(&self) -> &str {
        self.name.as_deref().unwrap_or(match self.key.as_str() {
            "fast" => "Fast (U2Netp)",
            "balanced" => "Balanced (IS-Net)",
            "best" => "Best (BiRefNet Lite)",
            "best-plus" => "Best+ (BiRefNet Full)",
            key => key,
        })
    }
}

#[derive(Clone)]
pub struct BatchItem {
    pub path: String,
    pub thumbnail: Option<String>,
    pub result: Option<Extraction>,
    pub error: Option<String>,
    pub model: Option<String>,
    pub attempts: u32,
    pub started_at: Option<f64>,
    pub edits: Option<Value>,
}

#[derive(Clone, Default)]
pub struct Status {
    pub text: String,
    pub kind: &'static str,
}

struct BatchEditor {
    index: usize,
    appearance: Appearance,
}

#[derive(Default)]
pub struct Studio {
    pub page: Page,
    pub image: Option<Image>,
    pub preview: Option<String>,
    pub extraction: Option<Extraction>,
    pub batch: Vec<BatchItem>,
    batch_editor: Option<BatchEditor>,
    pub batch_opening: bool,
    pub batch_status: Status,
    pub drag_over: bool,
    pub settings_open: bool,
    pub processing: bool,
    pub cancelling: bool,
    pub exporting: bool,
    pub last_export_dir: Option<String>,
    pub model: Option<String>,
    pub models: Vec<Model>,
    pub missing_models: bool,
    pub appearance: Appearance,
    pub result_preview: Option<String>,
    pub preview_generation: u32,
    pub preview_rendering: bool,
    pub brush_active: bool,
    pub status: Status,
    pub home_import_serial: u32,
    pub toast: Status,
    toast_serial: u32,
}

#[derive(Clone, Copy, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    #[default]
    Png,
    #[serde(alias = "jpeg")]
    Jpg,
    Webp,
}

impl Format {
    pub fn key(self) -> &'static str {
        match self {
            Self::Png => "png",
            Self::Jpg => "jpg",
            Self::Webp => "webp",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Png => "PNG",
            Self::Jpg => "JPG",
            Self::Webp => "WebP",
        }
    }
}

pub fn current() -> Signal<Studio> {
    use_context()
}

impl Studio {
    pub fn load() -> Self {
        Self {
            appearance: Appearance::load(),
            ..Self::default()
        }
    }

    pub fn batch_index(&self) -> Option<usize> {
        self.batch_editor.as_ref().map(|editor| editor.index)
    }

    pub fn batch_item(&self) -> Option<&BatchItem> {
        self.batch.get(self.batch_index()?)
    }

    pub fn appearance(&self) -> &Appearance {
        self.batch_editor
            .as_ref()
            .map_or(&self.appearance, |editor| &editor.appearance)
    }

    pub fn appearance_mut(&mut self) -> &mut Appearance {
        self.batch_editor
            .as_mut()
            .map_or(&mut self.appearance, |editor| &mut editor.appearance)
    }

    pub fn save_appearance(&mut self) {
        if let Some(editor) = &self.batch_editor {
            if let Some(item) = self.batch.get_mut(editor.index) {
                item.set_appearance(&self.appearance, &editor.appearance);
            }
        } else {
            self.appearance.save();
        }
    }

    pub fn set_result_path(&mut self, path: String) {
        if let Some(index) = self.batch_index() {
            if let Some(result) = self.batch[index].result.as_mut() {
                result.result_path = path.clone();
            }
        }
        if let Some(result) = &mut self.extraction {
            result.result_path = path;
        }
    }
}

pub fn notify(studio: Signal<Studio>, text: impl Into<String>, error: bool) {
    show_toast(studio, text, if error { "error" } else { "" });
}

fn show_toast(mut studio: Signal<Studio>, text: impl Into<String>, kind: &'static str) {
    let generation = {
        let mut state = studio.write();
        state.toast_serial = state.toast_serial.wrapping_add(1);
        state.toast = Status {
            text: text.into(),
            kind,
        };
        state.toast_serial
    };
    wasm_bindgen_futures::spawn_local(async move {
        TimeoutFuture::new(2_600).await;
        if studio.peek().toast_serial == generation {
            studio.write().toast = Status::default();
        }
    });
}

pub fn file_name(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

pub fn format_elapsed(milliseconds: f64) -> String {
    let seconds = (milliseconds / 100.0).round() / 10.0;
    format!("{seconds:.1}s")
}

pub fn format_batch_elapsed(milliseconds: f64) -> String {
    if milliseconds < 1_000.0 {
        format!("{milliseconds} ms")
    } else {
        let seconds = (milliseconds / 100.0).round() / 10.0;
        format!("{seconds:.1} s")
    }
}

pub fn storage(key: &str) -> Option<String> {
    web_sys::window()?
        .local_storage()
        .ok()??
        .get_item(key)
        .ok()?
}

pub fn store(key: &str, value: &str) {
    if let Some(storage) =
        web_sys::window().and_then(|window| window.local_storage().ok().flatten())
    {
        let _ = storage.set_item(key, value);
    }
}

pub async fn migrate_storage() {
    let Some(local) = web_sys::window().and_then(|window| window.local_storage().ok().flatten())
    else {
        return;
    };
    let legacy = [
        ("export-settings", true),
        ("saved-presets", true),
        ("color-mode", false),
        ("active-theme", true),
        ("saved-themes", true),
        ("gpu-pref", false),
        ("selected-model", false),
    ];
    let entries = legacy
        .into_iter()
        .filter_map(|(key, images)| {
            let previous = format!("cm-{key}");
            local
                .get_item(&previous)
                .ok()
                .flatten()
                .map(|value| (previous, format!("bgaway-{key}"), value, images))
        })
        .collect::<Vec<_>>();
    let replacement = if tauri::available() && entries.iter().any(|(_, _, _, images)| *images) {
        let (Ok(data), Ok(app)) = (tauri::data_dir().await, tauri::app_data_dir().await) else {
            return;
        };
        let sep = tauri::path_separator();
        data.as_string().zip(app.as_string()).map(|(data, app)| {
            (
                format!(
                    "{}{sep}app.clearmatte.studio{sep}themes{sep}images{sep}",
                    data.trim_end_matches(['/', '\\'])
                ),
                format!(
                    "{}{sep}themes{sep}images{sep}",
                    app.trim_end_matches(['/', '\\'])
                ),
                sep == "\\",
            )
        })
    } else {
        None
    };

    for (old, new, mut serialized, images) in entries {
        if local.get_item(&new).ok().flatten().is_none() {
            if let Some((from, to, windows)) = replacement.as_ref().filter(|_| images) {
                if let Ok(mut value) = serde_json::from_str::<Value>(&serialized) {
                    replace_image_paths(&mut value, from, to, *windows);
                    if let Ok(value) = serde_json::to_string(&value) {
                        serialized = value;
                    }
                }
            }
            if local.set_item(&new, &serialized).is_err() {
                continue;
            }
        }
        let _ = local.remove_item(&old);
    }
}

fn replace_image_paths(value: &mut Value, from: &str, to: &str, windows: bool) {
    match value {
        Value::Object(fields) => {
            for (key, value) in fields {
                if matches!(key.as_str(), "image" | "bgImagePath") {
                    if let Some(path) = value.as_str() {
                        let prefixed = if windows {
                            path.replace('/', "\\")
                                .to_lowercase()
                                .starts_with(&from.to_lowercase())
                        } else {
                            path.starts_with(from)
                        };
                        if prefixed {
                            if let Some(name) = path.get(from.len()..).filter(|name| {
                                !name.is_empty()
                                    && !name.contains(['/', '\\'])
                                    && *name != "."
                                    && *name != ".."
                            }) {
                                *value = Value::String(format!("{to}{name}"));
                            }
                        }
                    }
                } else {
                    replace_image_paths(value, from, to, windows);
                }
            }
        }
        Value::Array(entries) => {
            for entry in entries {
                replace_image_paths(entry, from, to, windows);
            }
        }
        _ => {}
    }
}

pub async fn refresh_models(mut studio: Signal<Studio>) {
    let mut models = tauri::invoke::<Vec<Model>>("get_available_models", json!({}))
        .await
        .unwrap_or_default();
    models.retain(|model| model.available);
    if models.is_empty() {
        models.push(Model {
            key: "fast".into(),
            available: true,
            description: String::new(),
            name: None,
        });
    }
    let model = storage("bgaway-selected-model")
        .filter(|key| models.iter().any(|model| &model.key == key))
        .or_else(|| {
            models
                .iter()
                .find(|model| model.key == "fast")
                .map(|model| model.key.clone())
        })
        .or_else(|| models.first().map(|model| model.key.clone()));
    let missing = tauri::invoke::<Vec<Value>>("get_bundled_model_status", json!({}))
        .await
        .unwrap_or_default();
    let mut state = studio.write();
    state.models = models;
    state.model = model;
    state.missing_models = missing.iter().any(|model| model["installed"] == false);
}

pub async fn open_image(mut studio: Signal<Studio>, path: String) {
    let extension = file_name(&path).rsplit_once('.').map_or("", |(_, ext)| ext);
    if !IMAGE_EXTENSIONS.contains(&extension.to_ascii_lowercase().as_str()) {
        let extension = if extension.is_empty() { "?" } else { extension };
        notify(
            studio,
            format!("Unsupported file type: .{extension}. Use PNG, JPG, or WebP."),
            true,
        );
        return;
    }
    let serial = match begin_import(studio) {
        Some(serial) => serial,
        None => return,
    };
    let image = tauri::invoke::<Image>("open_source_image", json!({ "path": path })).await;
    if studio.peek().home_import_serial != serial {
        return;
    }
    match image {
        Ok(image) => {
            let mut state = studio.write();
            state.batch_editor = None;
            state.batch.clear();
            state.page = Page::Single;
            state.preview = None;
            state.image = Some(image);
            state.extraction = None;
            state.result_preview = None;
            state.preview_generation = state.preview_generation.wrapping_add(1);
            state.status = Status::default();
        }
        Err(error) => notify(studio, error, true),
    }
}

fn begin_import(mut studio: Signal<Studio>) -> Option<u32> {
    if studio.peek().processing
        || studio.peek().exporting
        || studio.peek().brush_active
        || studio.peek().batch_opening
    {
        notify(
            studio,
            "Cancel the current extraction before opening another image.",
            false,
        );
        return None;
    }
    let mut state = studio.write();
    state.home_import_serial = state.home_import_serial.wrapping_add(1);
    Some(state.home_import_serial)
}

pub async fn open_batch(mut studio: Signal<Studio>, paths: Vec<String>) {
    let before = paths.len();
    let mut seen = std::collections::HashSet::new();
    let paths = paths
        .into_iter()
        .filter(|path| {
            let extension = file_name(path).rsplit_once('.').map_or("", |(_, ext)| ext);
            IMAGE_EXTENSIONS.contains(&extension.to_ascii_lowercase().as_str())
                && seen.insert(path.clone())
        })
        .collect::<Vec<_>>();
    if paths.is_empty() {
        notify(
            studio,
            "No supported images found (PNG, JPG, WebP, etc.).",
            true,
        );
        return;
    }
    let Some(serial) = begin_import(studio) else {
        return;
    };
    {
        let mut state = studio.write();
        state.page = Page::Batch;
        state.batch_status = Status {
            text: "Ready.".into(),
            kind: "",
        };
        state.batch_editor = None;
        state.batch = paths
            .iter()
            .map(|path| BatchItem {
                path: path.clone(),
                thumbnail: None,
                result: None,
                error: None,
                model: None,
                attempts: 0,
                started_at: None,
                edits: None,
            })
            .collect();
    }
    let count = before - paths.len();
    if count > 0 {
        notify(
            studio,
            format!("Skipped {count} duplicate or unsupported files."),
            false,
        );
    }
    // The Home component unmounts as soon as the batch workspace opens.
    wasm_bindgen_futures::spawn_local(load_batch_thumbnails(studio, serial, paths));
}

async fn load_batch_thumbnails(mut studio: Signal<Studio>, serial: u32, paths: Vec<String>) {
    for path in paths {
        if studio.peek().home_import_serial != serial {
            return;
        }
        let thumbnail =
            tauri::invoke::<String>("create_batch_thumb", json!({ "path": path })).await;
        if studio.peek().home_import_serial != serial {
            return;
        }
        if let Ok(thumbnail) = thumbnail {
            if let Some(item) = studio
                .write()
                .batch
                .iter_mut()
                .find(|item| item.path == path)
            {
                item.thumbnail = Some(thumbnail);
            }
        }
    }
}

pub async fn open_paths(studio: Signal<Studio>, paths: Vec<String>) {
    match paths.len() {
        0 => {}
        1 => {
            if let Some(path) = paths.into_iter().next() {
                open_image(studio, path).await;
            }
        }
        _ => open_batch(studio, paths).await,
    }
}

pub async fn browse(studio: Signal<Studio>, multiple: bool, folder: bool) {
    let options = if folder {
        json!({"directory": true, "multiple": false})
    } else {
        json!({"multiple": multiple, "filters": [{ "name": "Images", "extensions": IMAGE_EXTENSIONS }]})
    };
    let response =
        tauri::invoke::<Value>("plugin:dialog|open", json!({ "options": options })).await;
    match response {
        Ok(Value::String(path)) if folder => {
            match tauri::invoke::<Vec<String>>(
                "collect_folder_images",
                json!({ "folderPath": path }),
            )
            .await
            {
                Ok(paths) if paths.is_empty() => {
                    notify(studio, "No supported images found in that folder.", true)
                }
                Ok(paths) => open_batch(studio, paths).await,
                Err(error) => notify(studio, error, true),
            }
        }
        Ok(Value::String(path)) => open_image(studio, path).await,
        Ok(Value::Array(paths)) => {
            open_paths(
                studio,
                paths
                    .into_iter()
                    .filter_map(|path| path.as_str().map(str::to_owned))
                    .collect(),
            )
            .await
        }
        Ok(_) => {}
        Err(error) => notify(studio, error, true),
    }
}

pub fn reset(mut studio: Signal<Studio>) {
    let mut state = studio.write();
    state.home_import_serial = state.home_import_serial.wrapping_add(1);
    state.page = Page::Home;
    state.status = Status::default();
    state.image = None;
    state.extraction = None;
    state.preview = None;
    state.result_preview = None;
    state.preview_generation = state.preview_generation.wrapping_add(1);
    state.brush_active = false;
    state.batch.clear();
    state.batch_editor = None;
    state.batch_opening = false;
}

pub async fn open_batch_image(mut studio: Signal<Studio>, index: usize) {
    let (serial, path) = {
        let mut state = studio.write();
        if state.batch_opening
            || state.exporting
            || state.brush_active
            || (state.page != Page::Batch && state.batch_editor.is_none())
        {
            return;
        }
        let Some(item) = state.batch.get(index) else {
            return;
        };
        let path = item.path.clone();
        state.batch_opening = true;
        (state.home_import_serial, path)
    };
    let opened = tauri::invoke::<Image>("open_source_image", json!({ "path": path })).await;
    if studio.peek().home_import_serial != serial {
        return;
    }
    {
        let mut state = studio.write();
        state.batch_opening = false;
        let image = match opened {
            Ok(image) => image,
            Err(error) => {
                drop(state);
                notify(studio, error, true);
                return;
            }
        };
        let Some(item) = state.batch.get(index) else {
            return;
        };
        let appearance = item.appearance(&state.appearance);
        let extraction = item.result.clone();
        let status = if let Some(error) = &item.error {
            Status {
                text: error.clone(),
                kind: "error",
            }
        } else {
            Status::default()
        };
        state.batch_editor = Some(BatchEditor { index, appearance });
        state.page = Page::Single;
        state.image = Some(image);
        state.extraction = extraction;
        state.status = status;
        state.preview = None;
        state.result_preview = None;
    }
    appearance::refresh_preview(studio);
}

pub fn close_batch_image(mut studio: Signal<Studio>) {
    let mut state = studio.write();
    state.batch_editor = None;
    state.page = Page::Batch;
    state.image = None;
    state.extraction = None;
    state.preview = None;
    state.result_preview = None;
    state.preview_generation = state.preview_generation.wrapping_add(1);
}

pub async fn fallback_preview(mut studio: Signal<Studio>, path: String) {
    if studio.peek().preview.is_some() {
        return;
    }
    let fallback =
        tauri::invoke::<String>("create_fallback_preview", json!({ "path": path })).await;
    if studio
        .peek()
        .image
        .as_ref()
        .is_none_or(|image| image.path != path)
    {
        return;
    }
    match fallback {
        Ok(preview) => studio.write().preview = Some(preview),
        Err(_) => notify(
            studio,
            "Couldn't show a preview of this image, but you can still extract its subject.",
            true,
        ),
    }
}

pub async fn extract(mut studio: Signal<Studio>) {
    let (image, model) = {
        let mut state = studio.write();
        if state.processing || state.exporting {
            return;
        }
        let Some(image) = state.image.clone() else {
            return;
        };
        state.extraction = None;
        state.result_preview = None;
        state.preview_generation = state.preview_generation.wrapping_add(1);
        state.processing = true;
        state.status = Status {
            text: "Processing…".into(),
            kind: "",
        };
        (image, state.model.clone())
    };
    let _: Result<(), _> = tauri::invoke("reset_brush_edits", json!({})).await;
    let result = tauri::invoke::<Extraction>(
        "process_single_image",
        json!({ "path": image.path, "model": model }),
    )
    .await;
    let mut state = studio.write();
    state.processing = false;
    state.cancelling = false;
    match result {
        Ok(extraction) => {
            state.status = Status {
                text: format!("Done in {}", format_elapsed(extraction.elapsed_ms)),
                kind: "success",
            };
            state.extraction = Some(extraction);
            drop(state);
            appearance::refresh_preview(studio);
        }
        Err(error) if error == "Cancelled." => {
            state.status = Status {
                text: error,
                kind: "",
            }
        }
        Err(error) => {
            state.status = Status {
                text: "Extraction failed.".into(),
                kind: "error",
            };
            drop(state);
            notify(studio, error, true);
        }
    }
}

pub async fn cancel(mut studio: Signal<Studio>) {
    studio.write().cancelling = true;
    if let Err(error) = tauri::invoke::<()>("abort_processing", json!({})).await {
        studio.write().cancelling = false;
        notify(studio, error, true);
    }
}

pub async fn copy(mut studio: Signal<Studio>) {
    let mut args = {
        let state = studio.peek();
        if state.processing || state.exporting {
            return;
        }
        let Some(extraction) = &state.extraction else {
            return;
        };
        let mut args = json!({ "resultPath": extraction.result_path, "originalPath": state.image.as_ref().map(|image| &image.path) });
        appearance::with_args(&mut args, state.appearance().output());
        args
    };
    if let Some(args) = args.as_object_mut() {
        args.remove("format");
    }
    studio.write().status = Status {
        text: "Copying…".into(),
        kind: "",
    };
    let result = copy_png(args).await;
    let (text, kind) = match result {
        Ok(()) => {
            show_toast(studio, "Copied to clipboard.", "toast-copy");
            ("Copied to clipboard.", "success")
        }
        Err(error) => {
            notify(studio, error, true);
            ("Couldn't copy to clipboard.", "error")
        }
    };
    studio.write().status = Status {
        text: text.into(),
        kind,
    };
}

async fn copy_png(args: Value) -> Result<(), String> {
    use js_sys::{Array, Function, Object, Promise, Reflect};
    let window = web_sys::window().ok_or_else(|| "The clipboard is unavailable.".to_string())?;
    let clipboard =
        Reflect::get(&window.navigator(), &"clipboard".into()).map_err(clipboard_error)?;
    let item = Reflect::get(&window, &"ClipboardItem".into())
        .map_err(clipboard_error)?
        .dyn_into::<Function>()
        .map_err(clipboard_error)?;
    let write = Reflect::get(&clipboard, &"write".into())
        .map_err(clipboard_error)?
        .dyn_into::<Function>()
        .map_err(clipboard_error)?;
    let blob = tauri::png_blob(args).await?;
    let object = Object::new();
    Reflect::set(&object, &"image/png".into(), &blob).map_err(clipboard_error)?;
    let image = Reflect::construct(&item, &Array::of1(&object)).map_err(clipboard_error)?;
    let pending = write
        .call1(&clipboard, &Array::of1(&image))
        .map_err(clipboard_error)?
        .dyn_into::<Promise>()
        .map_err(clipboard_error)?;
    JsFuture::from(pending).await.map_err(clipboard_error)?;
    Ok(())
}

fn clipboard_error(error: JsValue) -> String {
    error
        .as_string()
        .unwrap_or_else(|| "Couldn't copy to clipboard.".into())
}

#[derive(Deserialize)]
#[serde(
    tag = "status",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
enum BatchResult {
    Success {
        source_path: String,
        result_path: String,
        elapsed_ms: f64,
    },
    Failed {
        source_path: String,
        error: String,
    },
}

fn apply_batch_result(mut studio: Signal<Studio>, update: BatchResult) {
    let (path, result, error) = match update {
        BatchResult::Success {
            source_path,
            result_path,
            elapsed_ms,
        } => (
            source_path,
            Some(Extraction {
                result_path,
                elapsed_ms,
            }),
            None,
        ),
        BatchResult::Failed { source_path, error } => (source_path, None, Some(error)),
    };
    let is_open = {
        let mut state = studio.write();
        let Some(index) = state.batch.iter().position(|item| item.path == path) else {
            return;
        };
        let is_open = state.batch_index() == Some(index);
        let item = &mut state.batch[index];
        item.result = result;
        item.error = error;
        item.started_at = None;
        if is_open {
            let result = item.result.clone();
            let status = match (&result, &item.error) {
                (Some(result), _) => Status {
                    text: format!("Done in {}", format_elapsed(result.elapsed_ms)),
                    kind: "success",
                },
                (_, Some(error)) => Status {
                    text: error.clone(),
                    kind: "error",
                },
                _ => Status::default(),
            };
            state.extraction = result;
            state.status = status;
            state.result_preview = None;
        }
        is_open
    };
    if is_open {
        appearance::refresh_preview(studio);
    }
}

pub async fn extract_batch(mut studio: Signal<Studio>) {
    let (paths, model, item_models) = {
        let mut state = studio.write();
        if state.processing || state.exporting || state.batch_opening || state.batch.is_empty() {
            return;
        }
        state.processing = true;
        let paths = state
            .batch
            .iter_mut()
            .filter_map(|item| {
                if item.result.is_some() {
                    return None;
                }
                item.error = None;
                Some(item.path.clone())
            })
            .collect::<Vec<_>>();
        let paths = if paths.is_empty() {
            state
                .batch
                .iter_mut()
                .map(|item| {
                    item.result = None;
                    item.path.clone()
                })
                .collect()
        } else {
            paths
        };
        state.batch_status = Status {
            text: "Processing…".into(),
            kind: "",
        };
        let models = state
            .batch
            .iter()
            .filter_map(|item| {
                item.model
                    .as_deref()
                    .map(|model| (item.path.clone(), model.to_owned()))
            })
            .collect::<std::collections::HashMap<_, _>>();
        (paths, state.model.clone(), models)
    };
    let _started = tauri::listen("batch-item-started", move |path: String| {
        if let Some(item) = studio
            .write()
            .batch
            .iter_mut()
            .find(|item| item.path == path)
        {
            item.started_at = Some(js_sys::Date::now());
            item.attempts += 1;
        }
    })
    .await;
    let _subscription = tauri::listen("batch-item-progress", move |result: BatchResult| {
        apply_batch_result(studio, result)
    })
    .await;
    let result = tauri::invoke::<Vec<BatchResult>>(
        "process_batch_images",
        json!({ "paths": paths, "model": model, "itemModels": item_models }),
    )
    .await;
    match result {
        Ok(results) => {
            for result in results {
                apply_batch_result(studio, result);
            }
            let mut state = studio.write();
            let completed = state
                .batch
                .iter()
                .filter(|item| item.result.is_some())
                .count();
            state.batch_status = Status {
                text: format!("{completed} of {} images processed", state.batch.len()),
                kind: "success",
            };
        }
        Err(error) if error == "Cancelled." => {
            studio.write().batch_status = Status {
                text: error,
                kind: "",
            }
        }
        Err(error) => {
            studio.write().batch_status = Status {
                text: "Extraction failed.".into(),
                kind: "error",
            };
            notify(studio, error, true);
        }
    }
    let mut state = studio.write();
    state.processing = false;
    state.cancelling = false;
    for item in &mut state.batch {
        item.started_at = None;
    }
}

impl BatchItem {
    pub fn appearance(&self, default: &Appearance) -> Appearance {
        let Some(edits) = self.edits.clone() else {
            return default.clone();
        };
        let mut merged = serde_json::to_value(default).unwrap_or_default();
        appearance::with_args(&mut merged, edits);
        serde_json::from_value(merged).unwrap_or_else(|_| default.clone())
    }
    fn set_appearance(&mut self, default: &Appearance, appearance: &Appearance) {
        if let (Ok(Value::Object(mut merged)), Ok(Value::Object(original))) = (
            serde_json::to_value(appearance),
            serde_json::to_value(default),
        ) {
            merged.retain(|key, value| original.get(key) != Some(value));
            self.edits = if merged.is_empty() {
                None
            } else {
                Some(Value::Object(merged))
            };
        }
    }
}

pub async fn extract_batch_image(mut studio: Signal<Studio>) {
    let (path, model) = {
        let mut state = studio.write();
        if state.processing || state.exporting || state.batch_opening || state.brush_active {
            return;
        }
        let Some(index) = state.batch_index() else {
            return;
        };
        let default = state.model.clone();
        let item = &mut state.batch[index];
        let path = item.path.clone();
        item.attempts += 1;
        item.started_at = Some(js_sys::Date::now());
        let model = item.model.clone().or(default);
        state.processing = true;
        state.status = Status::default();
        state.batch_status = Status {
            text: format!("Removing background from {}…", file_name(&path)),
            kind: "",
        };
        (path, model)
    };
    let result = tauri::invoke::<Vec<BatchResult>>(
        "process_batch_images",
        json!({ "paths": [&path], "model": model }),
    )
    .await;
    let mut outcome = Status {
        text: "Cancelled.".into(),
        kind: "",
    };
    match result {
        Ok(results) => {
            if let Some(result) = results.into_iter().next() {
                match &result {
                    BatchResult::Success { elapsed_ms, .. } => {
                        outcome = Status {
                            text: format!(
                                "Background removed in {}.",
                                format_batch_elapsed(*elapsed_ms)
                            ),
                            kind: "success",
                        };
                        apply_batch_result(studio, result);
                    }
                    BatchResult::Failed { error, .. } => {
                        outcome = Status {
                            text: error.clone(),
                            kind: "error",
                        };
                        if let Some(item) = studio
                            .write()
                            .batch
                            .iter_mut()
                            .find(|item| item.path == path)
                        {
                            item.error = Some(error.clone());
                        }
                    }
                }
            }
        }
        Err(error) => {
            outcome = Status {
                text: error,
                kind: "error",
            }
        }
    }
    let mut state = studio.write();
    if let Some(item) = state.batch.iter_mut().find(|item| item.path == path) {
        item.started_at = None;
    }
    state.processing = false;
    state.cancelling = false;
    if state.batch_item().is_some_and(|item| item.path == path) {
        state.status = outcome.clone();
    }
    state.batch_status = outcome;
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportSize {
    original_size_bytes: Option<u64>,
    exported_size_bytes: u64,
}

struct ExportCompletion {
    destination: String,
    status: Status,
    toast: String,
}

pub async fn export(mut studio: Signal<Studio>, zip: bool) {
    let (page, appearance, source, result, batch_items, last_directory) = {
        let mut state = studio.write();
        if state.processing || state.exporting {
            return;
        }
        state.exporting = true;
        (
            state.page,
            state.appearance().clone(),
            state.image.as_ref().map(|image| image.path.clone()),
            state.extraction.as_ref().map(|result| result.result_path.clone()),
            state.batch.iter().filter_map(|item| item.result.as_ref().map(|result| json!({
                "sourcePath": item.path, "resultPath": result.result_path,
                "appearance": item.edits.as_ref().map(|_| item.appearance(&state.appearance).output()),
            }))).collect::<Vec<_>>(),
            state.last_export_dir.clone(),
        )
    };
    let result = if page == Page::Batch {
        export_batch(&appearance, batch_items, zip, last_directory.as_deref()).await
    } else if let (Some(source), Some(result)) = (source, result) {
        export_single(&appearance, source, result, last_directory.as_deref()).await
    } else {
        Ok(None)
    };
    studio.write().exporting = false;
    match result {
        Ok(Some(export)) => {
            let directory = if page == Page::Batch && !zip {
                Some(export.destination.as_str())
            } else {
                export
                    .destination
                    .rsplit_once(['/', '\\'])
                    .map(|(directory, _)| directory)
            };
            let failed = export.status.kind == "error";
            {
                let mut state = studio.write();
                if let Some(directory) = directory.filter(|directory| !directory.is_empty()) {
                    state.last_export_dir = Some(directory.into());
                }
                if page == Page::Batch {
                    state.batch_status = export.status;
                } else {
                    state.status = export.status;
                }
            }
            notify(studio, export.toast, failed);
            let _: Result<(), _> = tauri::invoke(
                "plugin:opener|reveal_item_in_dir",
                json!({ "paths": [export.destination] }),
            )
            .await;
        }
        Ok(None) => {}
        Err(error) => {
            let status = Status {
                text: "Export failed.".into(),
                kind: "error",
            };
            if page == Page::Batch {
                studio.write().batch_status = status;
            } else {
                studio.write().status = status;
            }
            notify(studio, error, true);
        }
    }
}

async fn export_single(
    appearance: &Appearance,
    source: String,
    result: String,
    last_directory: Option<&str>,
) -> Result<Option<ExportCompletion>, String> {
    let format = appearance.format;
    let extension = format.key();
    let name = file_name(&source);
    let stem = name.rsplit_once('.').map_or(name, |(stem, _)| stem);
    let filename = format!("{stem}-bgaway.{extension}");
    let default = last_directory.map_or_else(
        || filename.clone(),
        |directory| format!("{directory}/{filename}"),
    );
    let filter = match format {
        Format::Png => "PNG Image",
        Format::Jpg => "JPEG Image",
        Format::Webp => "WebP Image",
    };
    let destination = tauri::invoke::<Option<String>>("plugin:dialog|save", json!({
        "options": { "defaultPath": default, "filters": [{"name": filter, "extensions": [extension]}] }
    })).await?;
    let Some(destination) = destination else {
        return Ok(None);
    };
    let mut args =
        json!({ "originalPath": source, "resultPath": result, "destination": destination });
    appearance::with_args(&mut args, appearance.output());
    let info = tauri::invoke::<ExportSize>("save_exported_image", args).await?;
    let kb = (info.exported_size_bytes as f64 / 1024.0).round();
    let size = info.original_size_bytes.map_or_else(
        || format!("{kb} KB"),
        |original| {
            format!(
                "{kb} KB (original {} KB)",
                (original as f64 / 1024.0).round()
            )
        },
    );
    Ok(Some(ExportCompletion {
        status: Status {
            text: format!("Saved to {destination} · {size}"),
            kind: "success",
        },
        toast: format!("Exported · {size}"),
        destination,
    }))
}

async fn export_batch(
    appearance: &Appearance,
    items: Vec<Value>,
    zip: bool,
    last_directory: Option<&str>,
) -> Result<Option<ExportCompletion>, String> {
    if items.is_empty() {
        return Ok(None);
    }
    let destination = if zip {
        let default = last_directory.map_or_else(
            || "bgaway-images.zip".into(),
            |directory| format!("{directory}/bgaway-images.zip"),
        );
        tauri::invoke::<Option<String>>("plugin:dialog|save", json!({ "options": { "title": "Export images as ZIP", "defaultPath": default, "filters": [{ "name": "ZIP archives", "extensions": ["zip"] }] } })).await?
    } else {
        tauri::invoke::<Option<String>>(
            "plugin:dialog|open",
            json!({ "options": { "title": "Choose a folder for exported images", "directory": true, "multiple": false, "defaultPath": last_directory } }),
        )
        .await?
    };
    let Some(destination) = destination else {
        return Ok(None);
    };
    let total = items.len();
    let (command, mut args) = if zip {
        (
            "save_batch_zip",
            json!({ "items": items, "destination": destination }),
        )
    } else {
        (
            "save_batch_export",
            json!({ "items": items, "destinationDir": destination }),
        )
    };
    appearance::with_args(&mut args, appearance.output());
    let failures = tauri::invoke::<Vec<String>>(command, args).await?;
    let count = total.saturating_sub(failures.len());
    let noun = if count == 1 { "image" } else { "images" };
    let suffix = if zip { " as ZIP" } else { "" };
    let summary = format!("Exported {count} {noun}{suffix}.");
    let status = if failures.is_empty() {
        Status {
            text: summary,
            kind: "success",
        }
    } else {
        Status {
            text: format!("{summary} {} failed.", failures.len()),
            kind: "error",
        }
    };
    Ok(Some(ExportCompletion {
        toast: status.text.clone(),
        status,
        destination,
    }))
}
