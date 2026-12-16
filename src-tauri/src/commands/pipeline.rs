use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;

use image::DynamicImage;
use serde::Serialize;
use tauri::{Emitter, Manager};

use crate::commands::models::resolve_model_spec;
use crate::engine::{compositor, onnx_engine};
use crate::error::AppError;
use crate::system::perf_log;

pub struct ImageCache(pub Mutex<Option<(String, Arc<DynamicImage>)>>);

pub static RESULT_COUNTER: AtomicU64 = AtomicU64::new(0);
static LAST_RESULT_PATH: Mutex<Option<PathBuf>> = Mutex::new(None);
static LAST_PREVIEW_PATH: Mutex<Option<PathBuf>> = Mutex::new(None);
static CANCEL_REQUESTED: AtomicBool = AtomicBool::new(false);
static RESULTS_DIR: OnceLock<PathBuf> = OnceLock::new();
static THUMBS_DIR: OnceLock<PathBuf> = OnceLock::new();

const SUPPORTED_EXTENSIONS: [&str; 8] = ["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif", "gif"];
const PREVIEW_MAX_EDGE: u32 = 2560;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedImageInfo {
    path: String,
    width: u32,
    height: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveBackgroundResult {
    result_path: String,
    width: u32,
    height: u32,
    elapsed_ms: u64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase", tag = "status")]
pub enum BatchItemResult {
    #[serde(rename_all = "camelCase")]
    Success {
        source_path: String,
        result_path: String,
        width: u32,
        height: u32,
        elapsed_ms: u64,
    },
    #[serde(rename_all = "camelCase")]
    Failed {
        source_path: String,
        error: String,
    },
}

#[tauri::command]
pub fn abort_processing() {
    CANCEL_REQUESTED.store(true, Ordering::SeqCst);
}

fn clear_cancel_flag() {
    CANCEL_REQUESTED.store(false, Ordering::SeqCst);
}

fn is_cancelled() -> bool {
    CANCEL_REQUESTED.load(Ordering::SeqCst)
}

pub fn results_dir(app: &tauri::AppHandle) -> Result<&'static PathBuf, AppError> {
    if let Some(dir) = RESULTS_DIR.get() {
        return Ok(dir);
    }
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| AppError::Io(format!("couldn't resolve app cache directory: {e}")))?
        .join("results");
    std::fs::create_dir_all(&dir).map_err(|e| AppError::Io(e.to_string()))?;
    let _ = RESULTS_DIR.set(dir);
    Ok(RESULTS_DIR.get().expect("just set"))
}

fn thumbs_dir(app: &tauri::AppHandle) -> Result<&'static PathBuf, AppError> {
    if let Some(dir) = THUMBS_DIR.get() {
        return Ok(dir);
    }
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| AppError::Io(format!("couldn't resolve app cache directory: {e}")))?
        .join("thumbs");
    std::fs::create_dir_all(&dir).map_err(|e| AppError::Io(e.to_string()))?;
    let _ = THUMBS_DIR.set(dir);
    Ok(THUMBS_DIR.get().expect("just set"))
}

fn run_removal_pipeline(
    app: &tauri::AppHandle,
    path: &str,
    spec: &onnx_engine::ModelSpec,
    cached: Option<Arc<DynamicImage>>,
) -> Result<(String, u32, u32, u64), AppError> {
    if is_cancelled() {
        return Err(AppError::Cancelled);
    }

    let start = Instant::now();
    perf_log::log_memory("run_removal_pipeline: start");

    let image: Arc<DynamicImage> = match cached {
        Some(img) => img,
        None => Arc::new(compositor::load_image(path)?.image),
    };
    let (width, height) = (image.width(), image.height());
    let input_size = spec.input_size;

    let model_input = compositor::prepare_model_input(&image, input_size);
    let raw_mask = onnx_engine::run_inference(spec, &model_input)?;
    drop(model_input);

    let full_res_mask = compositor::resize_mask_to(&raw_mask, input_size, width, height);
    drop(raw_mask);

    if is_cancelled() {
        return Err(AppError::Cancelled);
    }

    let composited = compositor::apply_alpha_mask(&image, &full_res_mask, width, height);
    drop(full_res_mask);
    drop(image);

    let dynamic = DynamicImage::ImageRgba8(composited);
    let result_dir = results_dir(app)?;
    let n = RESULT_COUNTER.fetch_add(1, Ordering::Relaxed);
    let result_path = result_dir.join(format!("result-{}-{n}.png", std::process::id()));
    dynamic
        .save_with_format(&result_path, image::ImageFormat::Png)
        .map_err(|e| AppError::EncodeFailed(e.to_string()))?;

    perf_log::log_line(&format!(
        "[perf] SUMMARY model={} image={}x{} total={:?}",
        spec.label,
        width,
        height,
        start.elapsed()
    ));

    Ok((
        result_path.display().to_string(),
        width,
        height,
        start.elapsed().as_millis() as u64,
    ))
}

#[tauri::command]
pub fn open_source_image(
    path: String,
    cache: tauri::State<'_, ImageCache>,
) -> Result<LoadedImageInfo, AppError> {
    let loaded = compositor::load_image(&path)?;
    *cache
        .0
        .lock()
        .map_err(|_| AppError::Io("image cache lock poisoned".into()))? =
        Some((path.clone(), Arc::new(loaded.image)));

    Ok(LoadedImageInfo {
        path,
        width: loaded.width,
        height: loaded.height,
    })
}

#[tauri::command]
pub async fn process_single_image(
    app: tauri::AppHandle,
    path: String,
    model: Option<String>,
    cache: tauri::State<'_, ImageCache>,
) -> Result<RemoveBackgroundResult, AppError> {
    let spec = resolve_model_spec(&app, model.as_deref())?;
    clear_cancel_flag();

    let cached: Option<Arc<DynamicImage>> = cache
        .0
        .lock()
        .map_err(|_| AppError::Io("image cache lock poisoned".into()))?
        .as_ref()
        .filter(|(cached_path, _)| cached_path == &path)
        .map(|(_, img)| Arc::clone(img));

    tauri::async_runtime::spawn_blocking(move || {
        let (result_path, width, height, elapsed_ms) =
            run_removal_pipeline(&app, &path, &spec, cached)?;

        if let Ok(mut last) = LAST_RESULT_PATH.lock() {
            if let Some(old_path) = last.replace(PathBuf::from(&result_path)) {
                let _ = std::fs::remove_file(&old_path);
            }
        }

        Ok(RemoveBackgroundResult {
            result_path,
            width,
            height,
            elapsed_ms,
        })
    })
    .await
    .map_err(|e| AppError::InferenceFailed(format!("background task panicked: {e}")))?
}

fn collect_images_recursive(dir: &std::path::Path, out: &mut Vec<String>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            collect_images_recursive(&path, out);
        } else if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            if SUPPORTED_EXTENSIONS.contains(&ext.to_lowercase().as_str()) {
                out.push(path.display().to_string());
            }
        }
    }
}

#[tauri::command]
pub fn collect_folder_images(folder_path: String) -> Result<Vec<String>, AppError> {
    let dir = PathBuf::from(&folder_path);
    if !dir.is_dir() {
        return Err(AppError::FileNotFound(folder_path));
    }
    let mut images = Vec::new();
    collect_images_recursive(&dir, &mut images);
    images.sort();
    Ok(images)
}

#[tauri::command]
pub async fn expand_dropped_images(paths: Vec<String>) -> Result<Vec<String>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut expanded = Vec::new();
        for path in paths {
            let entry = std::path::Path::new(&path);
            if entry.is_dir() {
                expanded.extend(collect_folder_images(path)?);
            } else {
                expanded.push(path);
            }
        }
        Ok(expanded)
    })
    .await
    .map_err(|err| AppError::InferenceFailed(format!("folder scan failed: {err}")))?
}

#[tauri::command]
pub async fn create_batch_thumb(app: tauri::AppHandle, path: String) -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let loaded = compositor::load_image(&path)?;
        const THUMB_MAX: u32 = 96;
        let (w, h) = (loaded.width, loaded.height);
        let (tw, th) = if w >= h {
            (
                THUMB_MAX,
                (h as f32 * THUMB_MAX as f32 / w as f32).round() as u32,
            )
        } else {
            (
                (w as f32 * THUMB_MAX as f32 / h as f32).round() as u32,
                THUMB_MAX,
            )
        };

        let thumb =
            loaded
                .image
                .resize(tw.max(1), th.max(1), image::imageops::FilterType::Triangle);

        let dir = thumbs_dir(&app)?;
        let n = RESULT_COUNTER.fetch_add(1, Ordering::Relaxed);
        let thumb_path = dir.join(format!("thumb-{}-{n}.png", std::process::id()));
        thumb
            .save_with_format(&thumb_path, image::ImageFormat::Png)
            .map_err(|e| AppError::EncodeFailed(e.to_string()))?;

        Ok(thumb_path.display().to_string())
    })
    .await
    .map_err(|err| AppError::EncodeFailed(format!("thumbnail task failed: {err}")))?
}

#[tauri::command]
pub async fn create_fallback_preview(
    app: tauri::AppHandle,
    path: String,
    cache: tauri::State<'_, ImageCache>,
) -> Result<String, AppError> {
    let cached: Option<Arc<DynamicImage>> = cache
        .0
        .lock()
        .map_err(|_| AppError::Io("image cache lock poisoned".into()))?
        .as_ref()
        .filter(|(cached_path, _)| cached_path == &path)
        .map(|(_, img)| Arc::clone(img));

    tauri::async_runtime::spawn_blocking(move || {
        let image: Arc<DynamicImage> = match cached {
            Some(img) => img,
            None => Arc::new(compositor::load_image(&path)?.image),
        };

        let preview: DynamicImage = if image.width().max(image.height()) > PREVIEW_MAX_EDGE {
            image.resize(PREVIEW_MAX_EDGE, PREVIEW_MAX_EDGE, image::imageops::FilterType::Triangle)
        } else {
            (*image).clone()
        };

        let dir = results_dir(&app)?.join("previews");
        std::fs::create_dir_all(&dir).map_err(|e| AppError::Io(e.to_string()))?;
        let n = RESULT_COUNTER.fetch_add(1, Ordering::Relaxed);
        let preview_path = dir.join(format!("preview-{}-{n}.png", std::process::id()));

        DynamicImage::ImageRgba8(preview.to_rgba8())
            .save_with_format(&preview_path, image::ImageFormat::Png)
            .map_err(|e| AppError::EncodeFailed(e.to_string()))?;

        if let Ok(mut last) = LAST_PREVIEW_PATH.lock() {
            if let Some(old) = last.replace(preview_path.clone()) {
                let _ = std::fs::remove_file(old);
            }
        }

        Ok(preview_path.display().to_string())
    })
    .await
    .map_err(|e| AppError::InferenceFailed(format!("preview task panicked: {e}")))?
}

#[tauri::command]
pub async fn process_batch_images(
    app: tauri::AppHandle,
    paths: Vec<String>,
    model: Option<String>,
    item_models: Option<HashMap<String, String>>,
) -> Result<Vec<BatchItemResult>, AppError> {
    clear_cancel_flag();

    tauri::async_runtime::spawn_blocking(move || {
        let mut results = Vec::with_capacity(paths.len());
        let item_models = item_models.unwrap_or_default();
        for path in paths {
            if is_cancelled() {
                break;
            }
            let _ = app.emit("batch-item-started", &path);
            let key = item_models
                .get(&path)
                .map(String::as_str)
                .or(model.as_deref());
            let result = resolve_model_spec(&app, key)
                .and_then(|spec| run_removal_pipeline(&app, &path, &spec, None));
            let item = match result {
                Ok((result_path, width, height, elapsed_ms)) => BatchItemResult::Success {
                    source_path: path.clone(),
                    result_path,
                    width,
                    height,
                    elapsed_ms,
                },
                Err(AppError::Cancelled) => break,
                Err(e) => BatchItemResult::Failed {
                    source_path: path.clone(),
                    error: e.to_string(),
                },
            };

            let _ = app.emit("batch-item-progress", &item);
            results.push(item);
        }
        Ok(results)
    })
    .await
    .map_err(|e| AppError::InferenceFailed(format!("batch task panicked: {e}")))?
}

#[tauri::command]
pub fn store_clipboard_image(
    app: tauri::AppHandle,
    request: tauri::ipc::Request,
) -> Result<String, AppError> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::Io("expected a raw image upload".into()));
    };
    let dir = results_dir(&app)?.join("pasted");
    std::fs::create_dir_all(&dir).map_err(|e| AppError::Io(e.to_string()))?;
    let n = RESULT_COUNTER.fetch_add(1, Ordering::Relaxed);
    let path = dir.join(format!("paste-{n}.png"));
    std::fs::write(&path, bytes).map_err(|e| AppError::Io(e.to_string()))?;
    Ok(path.display().to_string())
}
