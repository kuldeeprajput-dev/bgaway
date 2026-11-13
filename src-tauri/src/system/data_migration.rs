use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;

use tauri::{AppHandle, Manager, Wry};

const LEGACY_APP_ID: &str = "app.clearmatte.studio";

pub fn plugin() -> tauri::plugin::TauriPlugin<Wry> {
    tauri::plugin::Builder::new("data-migration")
        .setup(|app, _| {
            // Run before the window-state plugin and the WebView open their storage.
            migrate(app).map_err(|err| {
                super::perf_log::log_line(&format!("[startup] couldn't migrate app data: {err}"));
                err
            })?;
            Ok(())
        })
        .build()
}

fn migrate(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let paths = app.path();
    let config = paths.app_config_dir()?;
    let marker = config.join(".bgaway-data-migrated");
    if marker.try_exists()? {
        return Ok(());
    }

    let legacy_data = paths.data_dir()?.join(LEGACY_APP_ID);
    let data = paths.app_data_dir()?;
    for folder in ["themes", "custom-models", "downloaded-models"] {
        copy_if_missing(&legacy_data.join(folder), &data.join(folder))?;
    }
    let window_state = tauri_plugin_window_state::DEFAULT_FILENAME;
    copy_if_missing(
        &paths.config_dir()?.join(LEGACY_APP_ID).join(window_state),
        &config.join(window_state),
    )?;

    migrate_webview_storage(app)?;
    fs::create_dir_all(&config)?;
    fs::write(marker, [])?;
    Ok(())
}

#[cfg(any(target_os = "linux", target_os = "windows"))]
fn migrate_webview_storage(app: &AppHandle) -> tauri::Result<()> {
    #[cfg(target_os = "linux")]
    let directories = ["localstorage", "storage"];
    #[cfg(target_os = "windows")]
    let directories = ["EBWebView/Default/Local Storage"];

    let legacy = app.path().local_data_dir()?.join(LEGACY_APP_ID);
    let current = app.path().app_local_data_dir()?;
    for dir in directories {
        copy_if_missing(&legacy.join(dir), &current.join(dir))?;
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn migrate_webview_storage(app: &AppHandle) -> tauri::Result<()> {
    let webkit = app.path().home_dir()?.join("Library/WebKit");
    // WKWebView uses the bundle ID in a packaged app and the process name
    // for the standalone binary.
    for (legacy, current) in [
        (LEGACY_APP_ID, app.config().identifier.as_str()),
        ("clearmatte", "bgaway"),
    ] {
        let legacy = webkit.join(legacy).join("WebsiteData");
        let current = webkit.join(current).join("WebsiteData");
        for dir in ["LocalStorage", "Default", "Origins"] {
            copy_if_missing(&legacy.join(dir), &current.join(dir))?;
        }
    }
    Ok(())
}

fn copy_if_missing(source: &Path, destination: &Path) -> io::Result<()> {
    let source_type = match fs::symlink_metadata(source) {
        Ok(metadata) => metadata.file_type(),
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(()),
        Err(err) => return Err(err),
    };
    if destination.try_exists()? {
        return Ok(());
    }

    let parent = destination.parent().expect("migration path has a parent");
    fs::create_dir_all(parent)?;
    if source_type.is_file() {
        let mut temp = tempfile::NamedTempFile::new_in(parent)?;
        io::copy(&mut fs::File::open(source)?, temp.as_file_mut())?;
        match temp.persist_noclobber(destination) {
            Ok(_) => Ok(()),
            Err(err) if err.error.kind() == ErrorKind::AlreadyExists => Ok(()),
            Err(err) => Err(err.error),
        }
    } else if source_type.is_dir() {
        // Publish a complete directory so retries never mix database files.
        let temp = tempfile::tempdir_in(parent)?;
        let staged = temp.path().join("data");
        copy_directory(source, &staged)?;
        match fs::rename(staged, destination) {
            Err(_) if destination.try_exists()? => Ok(()),
            result => result,
        }
    } else {
        Ok(())
    }
}

fn copy_directory(source: &Path, destination: &Path) -> io::Result<()> {
    fs::create_dir(destination)?;
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let target = destination.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() {
            copy_directory(&entry.path(), &target)?;
        } else if kind.is_file() {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}
