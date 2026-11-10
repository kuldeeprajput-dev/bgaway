use std::path::PathBuf;

use serde::Serialize;
use tauri::Manager;

use crate::engine::{model_store, onnx_engine};
use crate::error::AppError;

/// Set to `Some("your-username/your-repo")` to enable GitHub update checks.
const UPDATE_REPO: Option<&str> = None;

pub fn resolve_model_path(app: &tauri::AppHandle, model: onnx_engine::ModelId) -> PathBuf {
    let filename = model.filename();

    if let Ok(resource_dir) = app.path().resource_dir() {
        let bundled = resource_dir.join("models").join(filename);
        if bundled.exists() {
            return bundled;
        }
    }

    if let Some(downloaded) = model_store::downloaded_path(app, model) {
        return downloaded;
    }

    PathBuf::from("../models").join(filename)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelAvailability {
    pub key: String,
    pub available: bool,
    pub size_mb: Option<u64>,
    pub description: String,
    pub name: Option<String>,
}

#[derive(Serialize, serde::Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CustomModel {
    pub id: String,
    pub name: String,
    pub description: String,
    pub file: String,
    pub kind: String,
    pub input_size: u32,
}

fn custom_models_dir(app: &tauri::AppHandle) -> Result<PathBuf, AppError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Io(format!("couldn't resolve app data directory: {e}")))?
        .join("custom-models");
    std::fs::create_dir_all(&dir).map_err(|e| AppError::Io(e.to_string()))?;
    Ok(dir)
}

fn read_custom_models(app: &tauri::AppHandle) -> Result<Vec<CustomModel>, AppError> {
    let file = custom_models_dir(app)?.join("models.json");
    if !file.exists() {
        return Ok(Vec::new());
    }
    let text = std::fs::read_to_string(&file).map_err(|e| AppError::Io(e.to_string()))?;
    serde_json::from_str(&text)
        .map_err(|e| AppError::Io(format!("the custom model list is damaged: {e}")))
}

fn write_custom_models(app: &tauri::AppHandle, list: &[CustomModel]) -> Result<(), AppError> {
    let file = custom_models_dir(app)?.join("models.json");
    let text = serde_json::to_string_pretty(list).map_err(|e| AppError::Io(e.to_string()))?;
    std::fs::write(&file, text).map_err(|e| AppError::Io(e.to_string()))
}

pub fn resolve_model_spec(
    app: &tauri::AppHandle,
    key: Option<&str>,
) -> Result<onnx_engine::ModelSpec, AppError> {
    if let Some(id) = key.and_then(|k| k.strip_prefix("custom:")) {
        let entry = read_custom_models(app)?
            .into_iter()
            .find(|m| m.id == id)
            .ok_or_else(|| AppError::ModelMissing(format!("custom model {id}")))?;
        let path = custom_models_dir(app)?.join(&entry.file);
        return Ok(onnx_engine::ModelSpec::custom(
            entry.name,
            path,
            &entry.kind,
            entry.input_size,
        ));
    }

    let id = key
        .and_then(onnx_engine::ModelId::from_key)
        .unwrap_or_else(|| {
            let fast = onnx_engine::ModelId::U2NetP;
            if resolve_model_path(app, fast).is_file() {
                fast
            } else {
                onnx_engine::ModelId::BiRefNetLite
            }
        });
    Ok(onnx_engine::ModelSpec::bundled(id, resolve_model_path(app, id)))
}

#[tauri::command]
pub fn get_available_models(app: tauri::AppHandle) -> Vec<ModelAvailability> {
    let mut list: Vec<ModelAvailability> = [
        (
            "fast",
            onnx_engine::ModelId::U2NetP,
            "Fastest option. Good for quick previews or simple subjects.",
        ),
        (
            "balanced",
            onnx_engine::ModelId::IsNetGeneral,
            "A middle ground between speed and edge quality for everyday photos.",
        ),
        (
            "best",
            onnx_engine::ModelId::BiRefNetLite,
            "High-quality edges, including fine detail like hair.",
        ),
        (
            "best-plus",
            onnx_engine::ModelId::BiRefNetFull,
            "Sharpest output quality, best for final exports.",
        ),
    ]
    .into_iter()
    .map(|(key, id, description)| {
        let path = resolve_model_path(&app, id);
        let size_mb = std::fs::metadata(&path).ok().map(|m| m.len() / (1024 * 1024));
        ModelAvailability {
            key: key.to_string(),
            available: path.exists(),
            size_mb,
            description: description.to_string(),
            name: None,
        }
    })
    .collect();

    if let (Ok(custom), Ok(dir)) = (read_custom_models(&app), custom_models_dir(&app)) {
        for m in custom {
            let path = dir.join(&m.file);
            let size_mb = std::fs::metadata(&path).ok().map(|md| md.len() / (1024 * 1024));
            list.push(ModelAvailability {
                key: format!("custom:{}", m.id),
                available: path.exists(),
                size_mb,
                description: m.description.clone(),
                name: Some(m.name.clone()),
            });
        }
    }
    list
}

#[tauri::command]
pub fn get_custom_models(app: tauri::AppHandle) -> Result<Vec<CustomModel>, AppError> {
    read_custom_models(&app)
}

#[tauri::command]
pub async fn register_custom_model(
    app: tauri::AppHandle,
    source_path: String,
    name: String,
    description: String,
    kind: String,
    input_size: u32,
) -> Result<CustomModel, AppError> {
    let name = name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::Io("Please give the model a name.".into()));
    }
    if !matches!(kind.as_str(), "standard" | "isnet" | "u2net") {
        return Err(AppError::Io("Unknown model type.".into()));
    }
    if !(64..=4096).contains(&input_size) {
        return Err(AppError::Io("The input size must be between 64 and 4096.".into()));
    }
    let source = PathBuf::from(&source_path);
    let is_onnx = source
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("onnx"))
        .unwrap_or(false);
    if !is_onnx {
        return Err(AppError::Io("Choose a .onnx model file.".into()));
    }
    if !source.is_file() {
        return Err(AppError::Io(format!("File not found: {source_path}")));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let dir = custom_models_dir(&app)?;
        let mut list = read_custom_models(&app)?;

        let millis = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let id = format!("{millis}");
        let file = format!("custom-{id}.onnx");

        std::fs::copy(&source, dir.join(&file))
            .map_err(|e| AppError::Io(format!("couldn't copy the model file: {e}")))?;

        let entry = CustomModel {
            id,
            name,
            description: description.trim().to_string(),
            file,
            kind,
            input_size,
        };
        list.push(entry.clone());
        write_custom_models(&app, &list)?;
        Ok(entry)
    })
    .await
    .map_err(|e| AppError::Io(format!("model import task panicked: {e}")))?
}

#[tauri::command]
pub fn remove_custom_model(app: tauri::AppHandle, id: String) -> Result<(), AppError> {
    let mut list = read_custom_models(&app)?;
    if let Some(pos) = list.iter().position(|m| m.id == id) {
        let removed = list.remove(pos);
        let path = custom_models_dir(&app)?.join(&removed.file);
        onnx_engine::forget_model(&path);
        let _ = std::fs::remove_file(&path);
        write_custom_models(&app, &list)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn update_gpu_preference(mode: String) {
    onnx_engine::set_gpu_mode(&mode);
}

#[tauri::command]
pub fn get_gpu_status() -> onnx_engine::GpuStatus {
    onnx_engine::gpu_status()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub latest: String,
    pub update_available: bool,
    pub url: String,
}

fn version_numbers(version: &str) -> Vec<u64> {
    version
        .split(|c: char| !c.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .map(|part| part.parse().unwrap_or(0))
        .collect()
}

fn version_is_newer(latest: &str, current: &str) -> bool {
    let (a, b) = (version_numbers(latest), version_numbers(current));
    for i in 0..a.len().max(b.len()) {
        let (x, y) = (a.get(i).copied().unwrap_or(0), b.get(i).copied().unwrap_or(0));
        if x != y {
            return x > y;
        }
    }
    false
}

#[tauri::command]
pub async fn fetch_latest_release() -> Result<UpdateInfo, AppError> {
    let repo = UPDATE_REPO.ok_or_else(|| {
        AppError::Io("Remote update repository is not configured in this build.".into())
    })?;
    let api_url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let fallback_page = format!("https://github.com/{repo}/releases");

    tauri::async_runtime::spawn_blocking(move || {
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_global(Some(std::time::Duration::from_secs(10)))
            .build()
            .into();

        let mut response = agent
            .get(&api_url)
            .header("User-Agent", "ClearMatte-Updater")
            .header("Accept", "application/vnd.github+json")
            .call()
            .map_err(|e| AppError::Io(format!("Couldn't reach release server: {e}")))?;
        let text = response
            .body_mut()
            .read_to_string()
            .map_err(|e| AppError::Io(format!("Couldn't read release response: {e}")))?;
        let json: serde_json::Value = serde_json::from_str(&text)
            .map_err(|e| AppError::Io(format!("Release response wasn't understood: {e}")))?;

        let tag = json["tag_name"]
            .as_str()
            .ok_or_else(|| AppError::Io("Release response didn't include a version tag.".into()))?;
        let latest = tag.trim_start_matches(|c: char| c == 'v' || c == 'V').to_string();
        let current = env!("CARGO_PKG_VERSION").to_string();
        let url = json["html_url"].as_str().unwrap_or(&fallback_page).to_string();
        let update_available = version_is_newer(&latest, &current);

        Ok(UpdateInfo {
            current,
            latest,
            update_available,
            url,
        })
    })
    .await
    .map_err(|e| AppError::Io(format!("update check task panicked: {e}")))?
}
