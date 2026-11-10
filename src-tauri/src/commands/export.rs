use std::collections::HashSet;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::Mutex;

use image::DynamicImage;
use serde::{Deserialize, Serialize};

use crate::commands::pipeline::{results_dir, RESULT_COUNTER};
use crate::engine::compositor;
use crate::error::AppError;

static LAST_REFINED_PATH: Mutex<Option<PathBuf>> = Mutex::new(None);
static TOUCHUP_FILES: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportInfo {
    original_size_bytes: Option<u64>,
    exported_size_bytes: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchExportItem {
    source_path: String,
    result_path: String,
    appearance: Option<BatchAppearance>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BatchAppearance {
    background: Option<String>,
    background_image: Option<String>,
    effects: compositor::Effects,
}

impl BatchExportItem {
    fn render<T>(
        &self,
        defaults: &compositor::ExportRender<'_>,
        encode: impl FnOnce(&compositor::ExportRender<'_>) -> Result<T, AppError>,
    ) -> Result<T, AppError> {
        let backdrop;
        let (color, image, fx) = if let Some(appearance) = &self.appearance {
            backdrop = load_backdrop_image(appearance.background_image.as_deref())?;
            (
                appearance
                    .background
                    .as_deref()
                    .and_then(compositor::parse_hex_color),
                backdrop.as_ref(),
                &appearance.effects,
            )
        } else {
            (defaults.color, defaults.image, &defaults.fx)
        };
        let blur_source = load_blur_source(Some(&self.source_path), fx).unwrap_or(None);
        encode(&compositor::ExportRender {
            format: defaults.format,
            color,
            image,
            fx: fx.clone(),
            blur_source: blur_source.as_ref(),
        })
    }
}

fn load_blur_source(
    path: Option<&str>,
    fx: &compositor::Effects,
) -> Result<Option<DynamicImage>, AppError> {
    if fx.blur_bg == 0 {
        return Ok(None);
    }
    let Some(path) = path else {
        return Ok(None);
    };
    image::open(path)
        .map(Some)
        .map_err(|e| AppError::DecodeFailed(format!("original image: {e}")))
}

fn load_backdrop_image(path: Option<&str>) -> Result<Option<DynamicImage>, AppError> {
    let Some(path) = path else {
        return Ok(None);
    };
    if !Path::new(path).exists() {
        return Err(AppError::FileNotFound(path.to_string()));
    }
    image::open(path)
        .map(Some)
        .map_err(|e| AppError::DecodeFailed(format!("background image: {e}")))
}

#[tauri::command]
pub async fn save_exported_image(
    original_path: Option<String>,
    result_path: String,
    destination: String,
    format: Option<String>,
    background: Option<String>,
    background_image: Option<String>,
    effects: Option<compositor::Effects>,
) -> Result<ExportInfo, AppError> {
    if !Path::new(&result_path).exists() {
        return Err(AppError::Io(
            "The processed image is no longer available. Try extracting again before exporting.".into(),
        ));
    }

    let format = compositor::ExportFormat::from_key(format.as_deref());
    let color = background.as_deref().and_then(compositor::parse_hex_color);
    let fx = effects.unwrap_or_default();

    tauri::async_runtime::spawn_blocking(move || {
        let original_size_bytes = original_path
            .as_ref()
            .and_then(|p| std::fs::metadata(p).ok())
            .map(|m| m.len());

        let backdrop = load_backdrop_image(background_image.as_deref())?;
        let blur_source = load_blur_source(original_path.as_deref(), &fx)?;
        let render = compositor::ExportRender {
            format,
            color,
            image: backdrop.as_ref(),
            fx,
            blur_source: blur_source.as_ref(),
        };
        compositor::export_cutout(&result_path, Path::new(&destination), &render)?;

        let exported_size_bytes = std::fs::metadata(&destination)
            .map_err(|e| AppError::Io(e.to_string()))?
            .len();

        Ok(ExportInfo {
            original_size_bytes,
            exported_size_bytes,
        })
    })
    .await
    .map_err(|e| AppError::Io(format!("export task panicked: {e}")))?
}

#[tauri::command]
pub async fn render_effect_preview(
    app: tauri::AppHandle,
    result_path: String,
    original_path: Option<String>,
    effects: Option<compositor::Effects>,
) -> Result<String, AppError> {
    let fx = effects.unwrap_or_default();
    if fx.is_default() {
        return Ok(result_path);
    }
    if !Path::new(&result_path).exists() {
        return Err(AppError::Io("The processed image is no longer available.".into()));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let rgba = image::open(&result_path)
            .map_err(|e| AppError::DecodeFailed(format!("result image: {e}")))?
            .to_rgba8();
        let shaped = compositor::shape_cutout(rgba, &fx);
        let out: DynamicImage = match (fx.blur_bg > 0, original_path.as_deref()) {
            (true, Some(p)) => {
                let original = image::open(p)
                    .map_err(|e| AppError::DecodeFailed(format!("original image: {e}")))?;
                DynamicImage::ImageRgb8(compositor::flatten_over_blur(&shaped, &original, &fx))
            }
            _ => DynamicImage::ImageRgba8(shaped),
        };

        let dir = results_dir(&app)?.join("refined");
        std::fs::create_dir_all(&dir).map_err(|e| AppError::Io(e.to_string()))?;
        let n = RESULT_COUNTER.fetch_add(1, Ordering::Relaxed);
        let refined_path = dir.join(format!("refined-{}-{n}.png", std::process::id()));

        out.save_with_format(&refined_path, image::ImageFormat::Png)
            .map_err(|e| AppError::EncodeFailed(e.to_string()))?;

        if let Ok(mut last) = LAST_REFINED_PATH.lock() {
            if let Some(old) = last.replace(refined_path.clone()) {
                let _ = std::fs::remove_file(old);
            }
        }

        Ok(refined_path.display().to_string())
    })
    .await
    .map_err(|e| AppError::Io(format!("preview task panicked: {e}")))?
}

#[tauri::command]
pub async fn apply_brush_edits(
    app: tauri::AppHandle,
    result_path: String,
    strokes: Vec<compositor::BrushStroke>,
) -> Result<String, AppError> {
    if strokes.is_empty() {
        return Ok(result_path);
    }
    if !Path::new(&result_path).exists() {
        return Err(AppError::Io("The processed image is no longer available.".into()));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut rgba = image::open(&result_path)
            .map_err(|e| AppError::DecodeFailed(format!("result image: {e}")))?
            .to_rgba8();
        compositor::apply_brush_strokes(&mut rgba, &strokes);

        let dir = results_dir(&app)?.join("touchup");
        std::fs::create_dir_all(&dir).map_err(|e| AppError::Io(e.to_string()))?;
        let n = RESULT_COUNTER.fetch_add(1, Ordering::Relaxed);
        let new_path = dir.join(format!("touchup-{}-{n}.png", std::process::id()));

        DynamicImage::ImageRgba8(rgba)
            .save_with_format(&new_path, image::ImageFormat::Png)
            .map_err(|e| AppError::EncodeFailed(e.to_string()))?;

        if let Ok(mut files) = TOUCHUP_FILES.lock() {
            files.push(new_path.clone());
        }

        Ok(new_path.display().to_string())
    })
    .await
    .map_err(|e| AppError::Io(format!("touch-up task panicked: {e}")))?
}

#[tauri::command]
pub fn reset_brush_edits() {
    if let Ok(mut files) = TOUCHUP_FILES.lock() {
        for file in files.drain(..) {
            let _ = std::fs::remove_file(file);
        }
    }
}

#[tauri::command]
pub async fn render_clipboard_png(
    result_path: String,
    background: Option<String>,
    background_image: Option<String>,
    original_path: Option<String>,
    effects: Option<compositor::Effects>,
) -> Result<tauri::ipc::Response, AppError> {
    if !Path::new(&result_path).exists() {
        return Err(AppError::Io("The processed image is no longer available.".into()));
    }
    let color = background.as_deref().and_then(compositor::parse_hex_color);
    let fx = effects.unwrap_or_default();

    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let backdrop = load_backdrop_image(background_image.as_deref())?;
        let blur_source = load_blur_source(original_path.as_deref(), &fx)?;
        let render = compositor::ExportRender {
            format: compositor::ExportFormat::Png,
            color,
            image: backdrop.as_ref(),
            fx,
            blur_source: blur_source.as_ref(),
        };
        compositor::encode_cutout(&result_path, &render)
    })
    .await
    .map_err(|e| AppError::Io(format!("copy task panicked: {e}")))??;

    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub async fn save_batch_export(
    items: Vec<BatchExportItem>,
    destination_dir: String,
    format: Option<String>,
    background: Option<String>,
    background_image: Option<String>,
    effects: Option<compositor::Effects>,
) -> Result<Vec<String>, AppError> {
    let format = compositor::ExportFormat::from_key(format.as_deref());
    let color = background.as_deref().and_then(compositor::parse_hex_color);
    let fx = effects.unwrap_or_default();
    let ext = format.extension();

    tauri::async_runtime::spawn_blocking(move || {
        let dest_dir = PathBuf::from(&destination_dir);
        std::fs::create_dir_all(&dest_dir).map_err(|e| AppError::Io(e.to_string()))?;

        let backdrop = load_backdrop_image(background_image.as_deref())?;
        let defaults = compositor::ExportRender {
            format,
            color,
            image: backdrop.as_ref(),
            fx,
            blur_source: None,
        };
        let mut failures = Vec::new();

        for item in items {
            let base_name = PathBuf::from(&item.source_path)
                .file_stem()
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or_else(|| "bgaway".to_string());

            let mut target = dest_dir.join(format!("{base_name}-bgaway.{ext}"));
            let mut suffix = 1;
            while target.exists() {
                target = dest_dir.join(format!("{base_name}-bgaway-{suffix}.{ext}"));
                suffix += 1;
            }

            if let Err(e) = item.render(&defaults, |render| {
                compositor::export_cutout(&item.result_path, &target, render)
            }) {
                eprintln!("[batch export] failed for {}: {e}", item.source_path);
                failures.push(item.source_path);
            }
        }

        Ok(failures)
    })
    .await
    .map_err(|e| AppError::Io(format!("export task panicked: {e}")))?
}

#[tauri::command]
pub async fn save_batch_zip(
    items: Vec<BatchExportItem>,
    destination: String,
    format: Option<String>,
    background: Option<String>,
    background_image: Option<String>,
    effects: Option<compositor::Effects>,
) -> Result<Vec<String>, AppError> {
    let format = compositor::ExportFormat::from_key(format.as_deref());
    let color = background.as_deref().and_then(compositor::parse_hex_color);
    let fx = effects.unwrap_or_default();

    tauri::async_runtime::spawn_blocking(move || {
        let backdrop = load_backdrop_image(background_image.as_deref())?;
        write_batch_zip(
            &items,
            Path::new(&destination),
            format,
            color,
            backdrop.as_ref(),
            &fx,
        )
    })
    .await
    .map_err(|e| AppError::Io(format!("ZIP export task panicked: {e}")))?
}

fn write_batch_zip(
    items: &[BatchExportItem],
    destination: &Path,
    format: compositor::ExportFormat,
    color: Option<[u8; 3]>,
    backdrop: Option<&DynamicImage>,
    fx: &compositor::Effects,
) -> Result<Vec<String>, AppError> {
    let parent = destination
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let mut temporary =
        tempfile::NamedTempFile::new_in(parent).map_err(|e| AppError::Io(e.to_string()))?;
    let mut archive = zip::ZipWriter::new(temporary.as_file_mut());
    let mut names = HashSet::new();
    let mut failures = Vec::new();
    let ext = format.extension();
    let defaults = compositor::ExportRender {
        format,
        color,
        image: backdrop,
        fx: fx.clone(),
        blur_source: None,
    };

    for item in items {
        let bytes = match item.render(&defaults, |render| {
            compositor::encode_cutout(&item.result_path, render)
        }) {
            Ok(bytes) => bytes,
            Err(err) => {
                eprintln!("[ZIP export] failed for {}: {err}", item.source_path);
                failures.push(item.source_path.clone());
                continue;
            }
        };

        let base: String = Path::new(&item.source_path)
            .file_stem()
            .and_then(|name| name.to_str())
            .unwrap_or("image")
            .chars()
            .map(|ch| {
                if ch.is_control()
                    || matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
                {
                    '_'
                } else {
                    ch
                }
            })
            .collect();
        let mut name = format!("{base}-bgaway.{ext}");
        let mut suffix = 1;
        while !names.insert(name.to_lowercase()) {
            name = format!("{base}-bgaway-{suffix}.{ext}");
            suffix += 1;
        }

        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored)
            .large_file(bytes.len() >= u32::MAX as usize);
        archive
            .start_file(name, options)
            .map_err(|e| AppError::Io(e.to_string()))?;
        archive
            .write_all(&bytes)
            .map_err(|e| AppError::Io(e.to_string()))?;
    }

    if names.is_empty() {
        return Err(AppError::Io(
            "No images could be added to the ZIP archive.".into(),
        ));
    }

    archive.finish().map_err(|e| AppError::Io(e.to_string()))?;
    temporary
        .persist(destination)
        .map_err(|e| AppError::Io(e.to_string()))?;
    Ok(failures)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn batch_zip_keeps_duplicate_names_and_skips_missing_results() {
        let dir = tempfile::tempdir().unwrap();
        let result = dir.path().join("result.png");
        image::RgbaImage::from_pixel(2, 2, image::Rgba([32, 64, 96, 128]))
            .save(&result)
            .unwrap();
        let result_path = result.to_string_lossy().into_owned();
        let items = vec![
            BatchExportItem {
                source_path: "first/portrait.png".into(),
                result_path: result_path.clone(),
                appearance: None,
            },
            BatchExportItem {
                source_path: "second/portrait.jpg".into(),
                result_path,
                appearance: Some(BatchAppearance {
                    background: Some("#ffffff".into()),
                    background_image: None,
                    effects: Default::default(),
                }),
            },
            BatchExportItem {
                source_path: "missing.png".into(),
                appearance: None,
                result_path: dir
                    .path()
                    .join("missing.png")
                    .to_string_lossy()
                    .into_owned(),
            },
        ];
        let destination = dir.path().join("images.zip");
        let failures = write_batch_zip(
            &items,
            &destination,
            compositor::ExportFormat::Png,
            None,
            None,
            &Default::default(),
        )
        .unwrap();
        assert_eq!(failures, ["missing.png"]);

        let mut archive = zip::ZipArchive::new(std::fs::File::open(&destination).unwrap()).unwrap();
        assert_eq!(
            archive.file_names().collect::<HashSet<_>>(),
            HashSet::from(["portrait-bgaway.png", "portrait-bgaway-1.png"])
        );
        for (name, expected_alpha) in [("portrait-bgaway.png", 128), ("portrait-bgaway-1.png", 255)] {
            let mut bytes = Vec::new();
            std::io::Read::read_to_end(&mut archive.by_name(name).unwrap(), &mut bytes).unwrap();
            let frame = image::load_from_memory(&bytes).unwrap().to_rgba8();
            assert_eq!(frame.get_pixel(0, 0)[3], expected_alpha);
        }
        drop(archive);

        let previous = std::fs::read(&destination).unwrap();
        assert!(write_batch_zip(
            &items[2..],
            &destination,
            compositor::ExportFormat::Png,
            None,
            None,
            &Default::default()
        )
        .is_err());
        assert_eq!(std::fs::read(&destination).unwrap(), previous);
    }
}
