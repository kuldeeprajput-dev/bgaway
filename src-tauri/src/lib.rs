mod commands;
mod engine;
mod error;
mod system;

use std::sync::Mutex;

use commands::{export, models, pipeline, themes};
use engine::model_store;
use system::{data_migration, perf_log, platform_guard};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    perf_log::reset_log();
    perf_log::log_line(&platform_guard::describe_cpu());

    if !platform_guard::cpu_is_supported() {
        perf_log::log_line("[startup] CPU has no AVX2, showing error and exiting");
        platform_guard::show_unsupported_cpu_error();
        std::process::exit(1);
    }

    perf_log::log_memory("app startup (before model ever loaded)");

    tauri::Builder::default()
        .plugin(data_migration::plugin())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        )
        .manage(pipeline::ImageCache(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![
            pipeline::open_source_image,
            pipeline::process_single_image,
            pipeline::process_batch_images,
            pipeline::collect_folder_images,
            pipeline::expand_dropped_images,
            pipeline::create_batch_thumb,
            pipeline::create_fallback_preview,
            pipeline::abort_processing,
            pipeline::store_clipboard_image,
            export::save_exported_image,
            export::save_batch_export,
            export::save_batch_zip,
            export::render_effect_preview,
            export::apply_brush_edits,
            export::reset_brush_edits,
            export::render_clipboard_png,
            models::get_available_models,
            models::get_custom_models,
            models::register_custom_model,
            models::remove_custom_model,
            models::update_gpu_preference,
            models::get_gpu_status,
            models::fetch_latest_release,
            model_store::get_bundled_model_status,
            model_store::fetch_bundled_model,
            model_store::abort_model_download,
            model_store::remove_downloaded_model,
            themes::import_backdrop_asset,
            themes::cleanup_unused_backdrops,
            themes::save_theme_bundle,
            themes::load_theme_bundle
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
