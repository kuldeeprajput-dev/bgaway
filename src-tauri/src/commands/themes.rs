//! Custom themes: background images and portable `.bgawaytheme` bundles.
//!
//! Background images are copied into bgaway's local app data folder
//! (`themes/images`) so themes keep working if the original file moves.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use tauri::Manager;

use crate::error::AppError;

const IMAGE_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "webp", "bmp", "gif"];
const MAX_IMAGE_BYTES: u64 = 40 * 1024 * 1024;
const THEME_BUNDLE_FORMAT: &str = "bgaway-theme";
const LEGACY_THEME_BUNDLE_FORMAT: &str = "clearmatte-theme";

static IMAGE_COUNTER: AtomicU64 = AtomicU64::new(0);

fn images_dir(app: &tauri::AppHandle) -> Result<PathBuf, AppError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Io(format!("couldn't resolve app data directory: {e}")))?
        .join("themes")
        .join("images");
    std::fs::create_dir_all(&dir).map_err(|e| AppError::Io(e.to_string()))?;
    Ok(dir)
}

fn image_extension(name: &str) -> Option<String> {
    let ext = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())?
        .to_ascii_lowercase();
    IMAGE_EXTENSIONS.contains(&ext.as_str()).then_some(ext)
}

fn new_image_path(app: &tauri::AppHandle, ext: &str) -> Result<PathBuf, AppError> {
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let n = IMAGE_COUNTER.fetch_add(1, Ordering::Relaxed);
    Ok(images_dir(app)?.join(format!("theme-{millis}-{n}.{ext}")))
}

#[tauri::command]
pub fn import_backdrop_asset(app: tauri::AppHandle, source_path: String) -> Result<String, AppError> {
    let source = PathBuf::from(&source_path);
    let ext = image_extension(&source_path)
        .ok_or_else(|| AppError::Io("Choose a PNG, JPG, WebP, BMP or GIF picture.".into()))?;
    let meta = std::fs::metadata(&source)
        .map_err(|_| AppError::Io(format!("File not found: {source_path}")))?;
    if !meta.is_file() {
        return Err(AppError::Io(format!("File not found: {source_path}")));
    }
    if meta.len() > MAX_IMAGE_BYTES {
        return Err(AppError::Io(
            "That picture is too big for a theme background (the limit is 40 MB).".into(),
        ));
    }

    let dest = new_image_path(&app, &ext)?;
    std::fs::copy(&source, &dest)
        .map_err(|e| AppError::Io(format!("couldn't copy the picture: {e}")))?;
    Ok(dest.display().to_string())
}

#[tauri::command]
pub fn cleanup_unused_backdrops(app: tauri::AppHandle, keep: Vec<String>) -> Result<(), AppError> {
    let dir = images_dir(&app)?;
    let keep_names: Vec<String> = keep
        .iter()
        .filter_map(|p| Path::new(p).file_name().map(|n| n.to_string_lossy().into_owned()))
        .collect();

    let Ok(entries) = std::fs::read_dir(&dir) else {
        return Ok(());
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if entry.path().is_file() && !keep_names.contains(&name) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn save_theme_bundle(
    destination: String,
    theme_json: String,
    image_path: Option<String>,
) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut theme: serde_json::Value = serde_json::from_str(&theme_json)
            .map_err(|e| AppError::Io(format!("The theme couldn't be read: {e}")))?;
        theme["image"] = serde_json::Value::Null;

        let image = match image_path.as_deref() {
            Some(path) if Path::new(path).is_file() => {
                let name = Path::new(path)
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_else(|| "background.png".into());
                if image_extension(&name).is_none() {
                    return Err(AppError::Io("The background picture has an unknown type.".into()));
                }
                let bytes = std::fs::read(path).map_err(|e| AppError::Io(e.to_string()))?;
                serde_json::json!({ "name": name, "data": BASE64.encode(bytes) })
            }
            _ => serde_json::Value::Null,
        };

        let bundle = serde_json::json!({
            "format": THEME_BUNDLE_FORMAT,
            "version": 1,
            "theme": theme,
            "image": image,
        });
        let text = serde_json::to_string(&bundle).map_err(|e| AppError::Io(e.to_string()))?;
        std::fs::write(&destination, text)
            .map_err(|e| AppError::Io(format!("Couldn't save the theme file: {e}")))
    })
    .await
    .map_err(|e| AppError::Io(format!("theme export task panicked: {e}")))?
}

#[tauri::command]
pub async fn load_theme_bundle(app: tauri::AppHandle, source_path: String) -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let meta = std::fs::metadata(&source_path)
            .map_err(|_| AppError::Io(format!("File not found: {source_path}")))?;
        if meta.len() > MAX_IMAGE_BYTES * 2 {
            return Err(AppError::Io("That theme file is too big.".into()));
        }
        let text = std::fs::read_to_string(&source_path)
            .map_err(|e| AppError::Io(format!("Couldn't read the theme file: {e}")))?;
        let bundle: serde_json::Value = serde_json::from_str(&text)
            .map_err(|_| AppError::Io("That isn't a bgaway theme file.".into()))?;
        if !matches!(
            bundle["format"].as_str(),
            Some(THEME_BUNDLE_FORMAT | LEGACY_THEME_BUNDLE_FORMAT)
        ) || !bundle["theme"].is_object() {
            return Err(AppError::Io("That isn't a bgaway theme file.".into()));
        }

        let mut theme = bundle["theme"].clone();
        theme["image"] = serde_json::Value::Null;

        if let (Some(name), Some(data)) = (bundle["image"]["name"].as_str(), bundle["image"]["data"].as_str()) {
            let ext = image_extension(name).ok_or_else(|| {
                AppError::Io("The theme's background picture has an unknown type.".into())
            })?;
            let bytes = BASE64
                .decode(data.trim())
                .map_err(|_| AppError::Io("The theme's background picture is damaged.".into()))?;
            if bytes.len() as u64 > MAX_IMAGE_BYTES {
                return Err(AppError::Io("The theme's background picture is too big.".into()));
            }
            image::guess_format(&bytes)
                .map_err(|_| AppError::Io("The theme's background picture is damaged.".into()))?;

            let dest = new_image_path(&app, &ext)?;
            std::fs::write(&dest, bytes)
                .map_err(|e| AppError::Io(format!("Couldn't save the theme's picture: {e}")))?;
            theme["image"] = serde_json::Value::String(dest.display().to_string());
        }

        serde_json::to_string(&theme).map_err(|e| AppError::Io(e.to_string()))
    })
    .await
    .map_err(|e| AppError::Io(format!("theme import task panicked: {e}")))?
}
