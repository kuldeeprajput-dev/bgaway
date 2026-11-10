//! On-demand model management for optional/Lite distributions.
//!
//! Configure `RELEASE_DOWNLOAD_BASE` with your own GitHub releases URL if you
//! host `models-manifest.json` and `.onnx` assets remotely. Otherwise, place the
//! `.onnx` files directly in `models/` or import them via Settings > Custom models.

use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{Emitter, Manager};

use crate::engine::onnx_engine::ModelId;
use crate::error::AppError;

/// Set this to `Some("https://github.com/<your-user>/<your-repo>/releases/download")`
/// if you publish release assets with `models-manifest.json`.
const RELEASE_DOWNLOAD_BASE: Option<&str> = None;

const BUNDLED_KEYS: [&str; 4] = ["fast", "balanced", "best", "best-plus"];

static CANCEL: AtomicBool = AtomicBool::new(false);
static BUSY: AtomicBool = AtomicBool::new(false);

struct BusyGuard;

impl Drop for BusyGuard {
    fn drop(&mut self) {
        BUSY.store(false, Ordering::SeqCst);
    }
}

fn downloaded_dir(app: &tauri::AppHandle) -> Result<PathBuf, AppError> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("downloaded-models"))
        .map_err(|e| AppError::Io(format!("couldn't resolve app data directory: {e}")))
}

pub fn downloaded_path(app: &tauri::AppHandle, model: ModelId) -> Option<PathBuf> {
    let path = downloaded_dir(app).ok()?.join(model.filename());
    path.exists().then_some(path)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BundledModelStatus {
    key: String,
    installed: bool,
    downloaded: bool,
}

#[tauri::command]
pub fn get_bundled_model_status(app: tauri::AppHandle) -> Vec<BundledModelStatus> {
    BUNDLED_KEYS
        .iter()
        .filter_map(|key| {
            let id = ModelId::from_key(key)?;
            let installed = crate::commands::models::resolve_model_path(&app, id).exists();
            let downloaded = downloaded_path(&app, id).is_some();
            Some(BundledModelStatus {
                key: key.to_string(),
                installed,
                downloaded,
            })
        })
        .collect()
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress {
    key: String,
    phase: &'static str,
    downloaded: u64,
    total: u64,
}

fn emit(app: &tauri::AppHandle, key: &str, phase: &'static str, downloaded: u64, total: u64) {
    let _ = app.emit(
        "model-fetch-progress",
        DownloadProgress {
            key: key.to_string(),
            phase,
            downloaded,
            total,
        },
    );
}

fn http_agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(20)))
        .timeout_recv_response(Some(Duration::from_secs(60)))
        .build()
        .into()
}

fn explain(error: ureq::Error, what: &str) -> AppError {
    match error {
        ureq::Error::StatusCode(404) => AppError::Io(format!(
            "{what} isn't published for this version of bgaway yet. Place the .onnx files in models/ or import them manually."
        )),
        other => AppError::Io(format!("Couldn't download {what}: {other}")),
    }
}

fn read_manifest_entry(base_url: &str, tag: &str, key: &str) -> Result<(String, u64, String), AppError> {
    let url = format!("{base_url}/{tag}/models-manifest.json");
    let mut response = http_agent()
        .get(&url)
        .header("User-Agent", "ClearMatte-ModelFetcher")
        .call()
        .map_err(|e| explain(e, "the model list"))?;
    let text = response
        .body_mut()
        .read_to_string()
        .map_err(|e| AppError::Io(format!("Couldn't read the model list: {e}")))?;
    let json: serde_json::Value = serde_json::from_str(&text)
        .map_err(|e| AppError::Io(format!("The model list wasn't understood: {e}")))?;

    let entry = json["models"]
        .as_array()
        .and_then(|list| list.iter().find(|m| m["key"].as_str() == Some(key)))
        .ok_or_else(|| AppError::Io("This model isn't in the release's model list.".into()))?;

    let asset = entry["asset"].as_str().map(str::to_string);
    let size = entry["size"].as_u64();
    let sha256 = entry["sha256"].as_str().map(|s| s.to_ascii_lowercase());
    match (asset, size, sha256) {
        (Some(asset), Some(size), Some(sha256))
            if !asset.contains('/') && !asset.contains('\\') && size > 0 && sha256.len() == 64 =>
        {
            Ok((asset, size, sha256))
        }
        _ => Err(AppError::Io("The release's model list is incomplete.".into())),
    }
}

fn download_blocking(app: &tauri::AppHandle, key: &str, model: ModelId) -> Result<(), AppError> {
    let base_url = RELEASE_DOWNLOAD_BASE.ok_or_else(|| {
        AppError::Io(
            "Remote model downloads are not configured in this build. Place the .onnx files in models/ or add them via Custom models."
                .into(),
        )
    })?;

    let tag = format!("v{}", env!("CARGO_PKG_VERSION"));
    emit(app, key, "starting", 0, 0);

    let (asset, expected_size, expected_sha) = read_manifest_entry(base_url, &tag, key)?;
    if CANCEL.load(Ordering::SeqCst) {
        return Err(AppError::Cancelled);
    }

    let dir = downloaded_dir(app)?;
    std::fs::create_dir_all(&dir).map_err(|e| AppError::Io(e.to_string()))?;
    let final_path = dir.join(model.filename());
    let part_path = dir.join(format!("{}.part", model.filename()));

    let url = format!("{base_url}/{tag}/{asset}");
    let mut response = http_agent()
        .get(&url)
        .header("User-Agent", "ClearMatte-ModelFetcher")
        .call()
        .map_err(|e| explain(e, "the model"))?;
    let mut reader = response.body_mut().with_config().limit(u64::MAX).reader();

    let result = (|| -> Result<(), AppError> {
        let mut file = std::fs::File::create(&part_path)
            .map_err(|e| AppError::Io(format!("Couldn't write the model file: {e}")))?;
        let mut hasher = Sha256::new();
        let mut buffer = vec![0u8; 256 * 1024];
        let mut downloaded: u64 = 0;
        let mut last_emit = Instant::now() - Duration::from_secs(1);

        loop {
            if CANCEL.load(Ordering::SeqCst) {
                return Err(AppError::Cancelled);
            }
            let read = reader
                .read(&mut buffer)
                .map_err(|e| AppError::Io(format!("The download was interrupted: {e}")))?;
            if read == 0 {
                break;
            }
            hasher.update(&buffer[..read]);
            file.write_all(&buffer[..read]).map_err(|e| {
                AppError::Io(format!("Couldn't write the model file (is the disk full?): {e}"))
            })?;
            downloaded += read as u64;
            if last_emit.elapsed() >= Duration::from_millis(120) {
                emit(app, key, "downloading", downloaded, expected_size);
                last_emit = Instant::now();
            }
        }
        file.flush().map_err(|e| AppError::Io(e.to_string()))?;
        drop(file);

        emit(app, key, "verifying", downloaded, expected_size);
        if downloaded != expected_size {
            return Err(AppError::Io(format!(
                "The download is incomplete ({downloaded} of {expected_size} bytes). Please try again."
            )));
        }
        let actual_sha = format!("{:x}", hasher.finalize());
        if actual_sha != expected_sha {
            return Err(AppError::Io(
                "The downloaded file is damaged (its checksum doesn't match). Please try again."
                    .into(),
            ));
        }
        Ok(())
    })();

    if let Err(e) = result {
        let _ = std::fs::remove_file(&part_path);
        return Err(e);
    }

    crate::engine::onnx_engine::forget_model(&final_path);
    let _ = std::fs::remove_file(&final_path);
    std::fs::rename(&part_path, &final_path).map_err(|e| {
        let _ = std::fs::remove_file(&part_path);
        AppError::Io(format!("Couldn't save the model file: {e}"))
    })?;

    emit(app, key, "done", expected_size, expected_size);
    Ok(())
}

#[tauri::command]
pub async fn fetch_bundled_model(app: tauri::AppHandle, key: String) -> Result<(), AppError> {
    let model = ModelId::from_key(&key)
        .filter(|_| BUNDLED_KEYS.contains(&key.as_str()))
        .ok_or_else(|| AppError::Io("Unknown model.".into()))?;

    if BUSY.swap(true, Ordering::SeqCst) {
        return Err(AppError::Io("Another model is already downloading.".into()));
    }
    CANCEL.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        let _busy = BusyGuard;
        download_blocking(&app, &key, model)
    })
    .await
    .map_err(|e| {
        BUSY.store(false, Ordering::SeqCst);
        AppError::Io(format!("download task panicked: {e}"))
    })?
}

#[tauri::command]
pub fn abort_model_download() {
    CANCEL.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub fn remove_downloaded_model(app: tauri::AppHandle, key: String) -> Result<(), AppError> {
    let model = ModelId::from_key(&key)
        .filter(|_| BUNDLED_KEYS.contains(&key.as_str()))
        .ok_or_else(|| AppError::Io("Unknown model.".into()))?;
    if let Some(path) = downloaded_path(&app, model) {
        crate::engine::onnx_engine::forget_model(&path);
        std::fs::remove_file(&path).map_err(|e| AppError::Io(e.to_string()))?;
    }
    Ok(())
}
