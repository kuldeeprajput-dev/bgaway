use dioxus::prelude::*;
use serde::Deserialize;
use serde_json::{json, Value};
use wasm_bindgen::JsCast;

use crate::dropdown::{document, focus, Choice, Dropdown};
use crate::settings_classes::*;
use crate::studio::{current, file_name, notify, refresh_models, storage, store, Studio};
use crate::theme::{self, Mode, Themes};
use crate::{tauri, Icon, Toast};

const CUSTOM_MODEL_LIST: &str =
    "flex flex-col gap-1 [&:empty]:[display:none] [.settings-models_>_&]:[margin-top:4px]";
const ARCHITECTURES: [(&str, &str, u32); 3] = [
    ("standard", "BiRefNet (1024)", 1024),
    ("isnet", "IS-Net style (1024)", 1024),
    ("u2net", "U2-Net style (320)", 320),
];

#[derive(Default)]
struct Updates {
    checking: bool,
    status: String,
    url: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Release {
    current: String,
    latest: String,
    update_available: bool,
    url: String,
}

#[derive(Clone, Deserialize)]
struct CustomModel {
    id: String,
    name: String,
    description: String,
}

#[derive(Clone, Deserialize)]
struct BundledModel {
    key: String,
    installed: bool,
    downloaded: bool,
}

#[derive(Clone, Deserialize)]
struct DownloadProgress {
    key: String,
    phase: String,
    downloaded: u64,
    total: u64,
}

#[derive(Default)]
struct Models {
    custom: Vec<CustomModel>,
    bundled: Vec<BundledModel>,
    download: Option<String>,
    progress: Option<DownloadProgress>,
    last_result: Option<(String, String, bool)>,
}

#[derive(Default)]
struct ModelForm {
    file: Option<String>,
    name: String,
    description: String,
    kind: String,
    size: String,
    busy: bool,
}

impl ModelForm {
    fn new() -> Self {
        Self {
            kind: "standard".into(),
            size: "1024".into(),
            ..Self::default()
        }
    }
}

#[component]
pub fn Settings() -> Element {
    let mut studio = current();
    let mut themes = use_context::<Signal<Themes>>();
    let mut gpu = use_signal(|| storage("bgaway-gpu-pref").unwrap_or_else(|| "auto".into()));
    let updates = use_signal(Updates::default);
    let models = use_signal(Models::default);
    let mut editing = use_signal(|| false);
    let mut name = use_signal(String::new);
    let mut width = use_signal(|| 440_i32);
    let mut resize = use_signal(|| None::<(i32, i32)>);
    let open = studio.read().settings_open;
    use_effect(move || {
        let open = studio.read().settings_open;
        if let Some(dialog) = dialog() {
            if open && !dialog.open() {
                if dialog.show_modal().is_ok() {
                    focus("settingsTitle");
                }
            } else if !open && dialog.open() {
                dialog.close();
            }
        }
    });
    use_future(move || async move {
        if tauri::available() {
            let mode = gpu.peek().clone();
            let _: Result<(), _> =
                tauri::invoke("update_gpu_preference", json!({ "mode": mode })).await;
            refresh_model_settings(models).await;
        }
    });
    let selected = themes.read().selected().to_owned();
    let options = themes.read().choices();
    let mode = themes.read().mode;
    let theme = themes.read().editable();
    let status = updates.read();
    let current_gpu = gpu.read().clone();
    let max_width = web_sys::window()
        .and_then(|window| window.inner_width().ok())
        .and_then(|width| width.as_f64())
        .map_or(720, |max| 720.min(max as i32 - 24));
    let theme_hidden = if editing() { "" } else { " hidden" };

    rsx! {
        dialog {
            id: "settingsDrawer", class: "settings-drawer {SETTINGS_DRAWER}", aria_labelledby: "settingsTitle",
            style: "--settings-width:{width}px",
            onkeydown: move |event| {
                if event.key() == Key::Escape {
                    event.prevent_default();
                    event.stop_propagation();
                    studio.write().settings_open = false;
                }
            },
            onclick: move |event| {
                use dioxus::web::WebEventExt;
                if event.as_web_event().target().and_then(|target| target.dyn_into::<web_sys::Element>().ok()).is_some_and(|element| element.id() == "settingsDrawer") {
                    studio.write().settings_open = false;
                }
            },
            div {
                id: "settingsResizeHandle", class: "settings-resize {SETTINGS_RESIZE}", role: "separator", tabindex: "0", aria_label: "Settings width", aria_orientation: "vertical", aria_controls: "settingsDrawer", aria_valuemin: "{max_width.min(440)}", aria_valuemax: "{max_width}", aria_valuenow: "{width}",
                onpointerdown: move |event| {
                    use dioxus::web::WebEventExt;
                    let raw = event.as_web_event();
                    if raw.button() != 0 || !raw.is_primary() { return; }
                    event.prevent_default();
                    if let Some(target) = raw.target().and_then(|value| value.dyn_into::<web_sys::Element>().ok()) {
                        let _ = target.set_pointer_capture(raw.pointer_id());
                    }
                    focus("settingsResizeHandle");
                    resize.set(Some((raw.client_x(), width())));
                },
                onpointermove: move |event| {
                    use dioxus::web::WebEventExt;
                    if let Some((x, start)) = resize() { width.set((start + x - event.as_web_event().client_x()).max(440).min(max_width)); }
                },
                onpointerup: move |_| resize.set(None), onpointercancel: move |_| resize.set(None),
                onkeydown: move |event| {
                    let size = match event.key() { Key::ArrowLeft => width() + 24, Key::ArrowRight => width() - 24, Key::Home => 440, Key::End => max_width, _ => return };
                    width.set(size.max(440).min(max_width));
                    event.prevent_default();
                },
            }
            header { class: "settings-heading {SETTINGS_HEADING}",
                h1 { class: "[&#settingsTitle:focus]:[outline:none]", id: "settingsTitle", tabindex: "-1", "Settings" }
                button { id: "settingsCloseBtn", class: "btn btn-icon [&#settingsCloseBtn]:[background:transparent] [&#settingsCloseBtn]:text-[color:var(--text-0)] [&#settingsCloseBtn:hover]:text-[color:var(--text-2)]", r#type: "button", aria_label: "Close Settings", title: "Close Settings", onclick: move |_| studio.write().settings_open = false, Icon { name: "close" } }
            }
            div { id: "settingsContent", class: "settings-content flex-1 min-h-0 [overflow-y:scroll] [overscroll-behavior-y:contain] [scrollbar-gutter:stable] [padding:0_28px_28px] max-[420px]:[padding-inline:16px]",
                div { class: "settings-row {SETTINGS_ROW}",
                    header { class: "settings-description {SETTINGS_DESCRIPTION}", h2 { "Theme" } }
                    div { class: "settings-controls {SETTINGS_CONTROLS}",
                        div { class: "theme-toggle {THEME_TOGGLE}", id: "themeToggle", role: "group", aria_label: "Theme",
                            for (choice, label) in [(Mode::Light, "Light"), (Mode::Dark, "Dark"), (Mode::System, "System")] {
                                button { "data-theme-choice": choice.key(), class: toggle(mode == choice), aria_pressed: mode == choice, onclick: move |_| themes.write().switch_mode(choice), "{label}" }
                            }
                        }
                    }
                }
                div { class: "settings-row {SETTINGS_ROW}",
                    header { class: "settings-description {SETTINGS_DESCRIPTION}", h2 { "Custom theme" } }
                    div { class: "settings-controls {SETTINGS_CONTROLS}",
                        div { class: "theme-picker-row relative flex gap-2",
                            Dropdown { id: "themeSelect", class: format!("theme-dropdown {THEME_SELECT} relative [.theme-picker-row_&]:[position:static] [.theme-picker-row_&]:w-[120px] [.theme-picker-row_&]:min-w-0 max-[420px]:[.theme-picker-row_&]:w-[105px]"), label: "Custom themes", placeholder: "Default", choices: options, selected: selected.clone(), onselect: move |key| themes.write().select(key) }
                            button { id: "themeEditBtn", class: "btn btn-ghost btn-small theme-customize flex-none", r#type: "button", aria_expanded: editing(), aria_controls: "themeEditor", onclick: move |_| { let next = !editing(); editing.set(next); if next { name.set(themes.peek().editable().name); } }, "Edit" }
                        }
                    }
                    div { id: "themeEditor", class: "theme-editor{theme_hidden} {THEME_EDITOR}",
                        section { class: "theme-editor-section {THEME_EDITOR_SECTION}", aria_labelledby: "themeColorsTitle",
                            h3 { id: "themeColorsTitle", "Theme colors" }
                            div { class: "theme-toggle", id: "themeBaseToggle", role: "group", aria_label: "Base theme",
                                for (base, label) in [(Mode::Dark, "Dark base"), (Mode::Light, "Light base")] {
                                    button { "data-base": base.key(), class: toggle(theme.base == base), aria_pressed: theme.base == base, onclick: move |_| themes.write().switch_mode(base), "{label}" }
                                }
                            }
                            div { class: "theme-color-grid grid [grid-template-columns:repeat(2,minmax(0,1fr))] [gap:8px_12px] max-[350px]:[grid-template-columns:minmax(0,1fr)]",
                                for (id, label, value) in [("themeAccent", "Accent", theme.colors.accent), ("themeBackground", "Background", theme.colors.background), ("themePanel", "Panels", theme.colors.panel), ("themeText", "Text", theme.colors.text)] {
                                    label { class: "theme-color-row {THEME_COLOR_ROW}", span { "{label}" }
                                        input { r#type: "color", id, value, class: "color-input", oninput: move |event| themes.write().change(|theme| {
                                            let colors = &mut theme.colors;
                                            *match id { "themeAccent" => &mut colors.accent, "themeBackground" => &mut colors.background, "themePanel" => &mut colors.panel, _ => &mut colors.text } = event.value();
                                        }) }
                                    }
                                }
                            }
                        }
                        section { class: "theme-editor-section {THEME_EDITOR_SECTION}", aria_labelledby: "themePictureTitle",
                            h3 { id: "themePictureTitle", "Backdrop picture" }
                            div { class: "theme-editor-actions {THEME_EDITOR_ACTIONS}",
                                button { id: "themeImageBtn", class: "btn btn-ghost btn-small", onclick: move |_| theme::choose_image(themes, studio), "Choose picture…" }
                                button { id: "themeImageRemoveBtn", class: "btn btn-ghost btn-small", disabled: theme.image.is_none(), onclick: move |_| themes.write().change(|theme| theme.image = None), "Remove" }
                            }
                            span { id: "themeImageName", class: "bg-image-name", role: "status", "{theme.image.as_deref().map(file_name).unwrap_or(\"No picture\")}" }
                            div { class: "theme-editor-field {THEME_EDITOR_FIELD}", span { "Picture fit" }
                                Dropdown { id: "themeFit", class: "theme-fit-dropdown [&_#themeFitOptions]:[font:400_14px/1.45_var(--font-sans)] [&_#themeFitOptions_button]:font-medium relative".to_owned(), label: "Picture fit options", placeholder: "Fill window", choices: vec![Choice::new("cover", "Fill window"), Choice::new("contain", "Fit inside window"), Choice::new("tile", "Tile")], selected: theme.fit, onselect: move |value| themes.write().change(|theme| theme.fit = value) }
                            }
                            for (id, label, value, max) in [("themeBlur", "Blur", theme.blur, 40), ("themeDim", "Dim picture", theme.dim, 90), ("themeSeeThrough", "Panel transparency", theme.see_through, 80)] {
                                label { class: "theme-editor-field {THEME_EDITOR_FIELD}", span { "{label}" }
                                    input { r#type: "range", id, class: "edge-slider", min: "0", max: "{max}", step: "1", value: "{value}", oninput: move |event| { if let Ok(value) = event.value().parse() { themes.write().change(|theme| *match id { "themeBlur" => &mut theme.blur, "themeDim" => &mut theme.dim, _ => &mut theme.see_through } = value); } } }
                                }
                            }
                        }
                        div { class: "theme-editor-section {THEME_EDITOR_SECTION}",
                            label { class: "theme-editor-field {THEME_EDITOR_FIELD}", span { "Theme name" } input { id: "themeName", class: "text-input", r#type: "text", maxlength: "40", placeholder: "Optional", value: "{name}", oninput: move |event| name.set(event.value()) } }
                            div { class: "theme-editor-actions {THEME_EDITOR_ACTIONS}",
                                button { id: "themeSaveBtn", class: "btn btn-primary btn-small", onclick: move |_| { themes.write().save(&name()); editing.set(false); focus("themeEditBtn"); }, "Save theme" }
                                div { class: "theme-editor-actions {THEME_EDITOR_ACTIONS}",
                                    button { id: "themeResetBtn", class: "btn btn-ghost btn-small", onclick: move |_| themes.write().select(String::new()), "Reset" }
                                    button { id: "themeDeleteBtn", class: "btn btn-ghost btn-small", disabled: !selected.starts_with("s:"), onclick: move |_| themes.write().delete(), "Delete" }
                                }
                            }
                        }
                    }
                }
                div { class: "settings-row {SETTINGS_ROW}",
                    header { class: "settings-description {SETTINGS_DESCRIPTION}", h2 { "GPU" } }
                    div { class: "settings-controls {SETTINGS_CONTROLS}", div { class: "theme-toggle", id: "gpuToggle", role: "group", aria_label: "GPU mode",
                        for (key, name) in [("auto", "Auto"), ("on", "On"), ("off", "Off")] {
                            button { "data-gpu": key, class: toggle(current_gpu == key), aria_pressed: current_gpu == key, onclick: move |_| async move {
                                match tauri::invoke::<()>("update_gpu_preference", json!({ "mode": key })).await {
                                    Ok(()) => { store("bgaway-gpu-pref", key); gpu.set(key.into()); }
                                    Err(error) => notify(studio, error, true),
                                }
                            }, "{name}" }
                        }
                    } }
                }
                div { class: "settings-row updates-row {SETTINGS_ROW} [grid-template-columns:minmax(0,1fr)_max-content] gap-y-2",
                    header { class: "settings-description {SETTINGS_DESCRIPTION}", h2 { "Updates" } p { class: "settings-version [margin:2px_0_0] text-[color:var(--text-2)] text-[13px]", id: "appVersion", "bgaway v{env!(\"CARGO_PKG_VERSION\")}" } }
                    button { id: "checkUpdatesBtn", class: "btn btn-ghost btn-small", disabled: status.checking, onclick: move |_| check_updates(updates), "Check now" }
                    p { class: "settings-hint update-status [grid-column:1_/_-1] [overflow-wrap:anywhere] [text-wrap:pretty]", id: "updateStatus", role: "status", "{status.status}" }
                    if let Some(url) = status.url.clone() {
                        button { id: "openUpdateBtn", class: "btn btn-primary btn-small [&#openUpdateBtn]:[grid-column:1_/_-1] [&#openUpdateBtn]:[justify-self:start]", onclick: move |_| { let url = url.clone(); async move { if let Err(error) = tauri::invoke::<()>("plugin:opener|open_url", json!({ "url": url })).await { notify(studio, error, true); } } }, "Open download page" }
                    }
                }
                ModelSettings { models }
            }
            if open { Toast {} }
        }
    }
}

fn dialog() -> Option<web_sys::HtmlDialogElement> {
    document()?
        .get_element_by_id("settingsDrawer")?
        .dyn_into()
        .ok()
}

fn toggle(active: bool) -> &'static str {
    if active {
        "theme-option active"
    } else {
        "theme-option"
    }
}

async fn check_updates(mut updates: Signal<Updates>) {
    updates.set(Updates {
        checking: true,
        status: "Checking for updates…".into(),
        url: None,
    });
    let result = tauri::invoke::<Release>("fetch_latest_release", json!({})).await;
    updates.set(match result {
        Ok(info) if info.update_available => Updates {
            status: format!(
                "Version {} is available (current: {}).",
                info.latest, info.current
            ),
            url: Some(info.url),
            ..Updates::default()
        },
        Ok(info) => Updates {
            status: format!("Up to date (version {}).", info.current),
            ..Updates::default()
        },
        Err(error) => Updates {
            status: if error.contains("Remote update repository is not configured") {
                "Update checks are unavailable in this build."
            } else {
                "Couldn’t check for updates. Try again."
            }
            .into(),
            ..Updates::default()
        },
    });
}

async fn refresh_model_settings(mut models: Signal<Models>) {
    if let Ok(custom) = tauri::invoke("get_custom_models", json!({})).await {
        models.write().custom = custom;
    }
    if let Ok(bundled) = tauri::invoke("get_bundled_model_status", json!({})).await {
        models.write().bundled = bundled;
    }
}

#[component]
fn ModelSettings(models: Signal<Models>) -> Element {
    let studio = current();
    let mut form = use_signal(ModelForm::new);
    let fields = form.read();
    let data = models.read();
    let show_downloads = data.download.is_some()
        || data
            .bundled
            .iter()
            .any(|model| !model.installed || model.downloaded);
    rsx! {
        section { id: "modelManagement", class: "settings-row settings-models {SETTINGS_ROW_BASE} [grid-template-columns:minmax(0,1fr)] [align-items:start] [padding:22px_0_9px]", aria_labelledby: "modelsTitle",
            header { class: "settings-description {SETTINGS_DESCRIPTION}", h2 { id: "modelsTitle", "Custom models" } }
            form { id: "addModelForm", class: "model-form grid gap-[13px]", onsubmit: move |event| { event.prevent_default(); register(studio, models, form) },
                div { class: "model-file-picker flex items-center flex-wrap gap-3 min-w-0 [&_.btn]:flex-none [&_.bg-image-name]:[flex:1_1_100px] [&_.bg-image-name]:text-[14px]",
                    button { r#type: "button", id: "addModelChooseBtn", class: "btn btn-ghost", onclick: move |_| async move {
                        match tauri::invoke::<Option<String>>("plugin:dialog|open", json!({"options": { "filters": [{ "name": "ONNX models", "extensions": ["onnx"] }] }})).await {
                            Ok(Some(path)) => form.write().file = Some(path), Err(error) => notify(studio, error, true), _ => {},
                        }
                    }, "Choose .onnx file" }
                    span { id: "addModelFile", class: "bg-image-name", aria_live: "polite", "{fields.file.as_deref().map(file_name).unwrap_or(\"No file chosen\")}" }
                }
                label { class: "model-field {MODEL_FIELD}", "Name" input { id: "addModelName", class: "text-input", r#type: "text", maxlength: "60", placeholder: "My BiRefNet", value: "{fields.name}", oninput: move |event| form.write().name = event.value() } }
                label { class: "model-field {MODEL_FIELD}", "Description" input { id: "addModelDesc", class: "text-input", r#type: "text", maxlength: "200", placeholder: "Fine-tuned for product photos", value: "{fields.description}", oninput: move |event| form.write().description = event.value() } }
                div { class: "model-field-pair grid [grid-template-columns:minmax(0,2.1fr)_minmax(0,1fr)] gap-3",
                    div { class: "model-field {MODEL_FIELD}", label { r#for: "addModelKindTrigger", "Architecture" }
                        Dropdown { id: "addModelKind", class: "architecture-dropdown relative [&_.dropdown-options]:[inset:auto_0_calc(100%_+_5px)]".to_owned(), trigger_id: "addModelKindTrigger", label: "Architecture presets", placeholder: "BiRefNet (1024)", choices: ARCHITECTURES.iter().map(|(key, label, _)| Choice::new(*key, *label)).collect::<Vec<_>>(), selected: fields.kind.clone(), onselect: move |kind: String| {
                            let mut fields = form.write();
                            if let Some((_, _, size)) = ARCHITECTURES.iter().find(|(key, _, _)| *key == kind) { fields.size = size.to_string(); fields.kind = kind; }
                        } }
                    }
                    label { class: "model-field {MODEL_FIELD}", "Input size" input { id: "addModelSize", class: "text-input {ADD_MODEL_SIZE}", r#type: "number", min: "64", max: "4096", value: "{fields.size}", oninput: move |event| form.write().size = event.value() } }
                }
                button { id: "addModelBtn", disabled: fields.busy, class: "btn btn-primary", span { id: "addModelLabel", if fields.busy { "Adding…" } else { "Add model" } } }
            }
            div { id: "customModelList", class: "custom-model-list {CUSTOM_MODEL_LIST}",
                for model in &data.custom {
                    div { key: "{model.id}", class: "custom-model-row flex items-center justify-between gap-2 [padding:5px_8px] rounded-[var(--radius-sm)] [background:var(--bg-2)] text-[12.5px] text-[color:var(--text-1)]",
                        span { class: "custom-model-name min-w-0 whitespace-nowrap overflow-hidden text-ellipsis", title: "{model.description}", "{model.name}" }
                        button { class: "edge-reset", onclick: { let id = model.id.clone(); move |_| remove_model(studio, models, "remove_custom_model", json!({"id": id})) }, "Remove" }
                    }
                }
            }
            if show_downloads {
                section { id: "modelsSection", class: "bundled-models [margin-top:4px] [&_h3]:m-0 [&_h3]:text-[16px]", aria_labelledby: "bundledModelsTitle",
                    h3 { id: "bundledModelsTitle", "Built-in Models" }
                    div { id: "modelDownloadList", class: "custom-model-list {CUSTOM_MODEL_LIST}",
                        for model in &data.bundled { DownloadRow { key: "{model.key}", model_key: model.key.clone(), installed: model.installed, downloaded: model.downloaded, models } }
                    }
                }
            }
        }
    }
}

async fn register(studio: Signal<Studio>, models: Signal<Models>, mut form: Signal<ModelForm>) {
    let payload = {
        let fields = form.peek();
        if fields.busy {
            return;
        }
        let Some(path) = &fields.file else {
            notify(studio, "Choose an .onnx file first.", true);
            return;
        };
        if fields.name.trim().is_empty() {
            notify(studio, "Please give the model a name.", true);
            return;
        }
        let Ok(size) = fields.size.parse::<u32>() else {
            notify(studio, "Enter a valid model input size.", true);
            return;
        };
        json!({ "sourcePath": path, "name": fields.name, "description": fields.description, "kind": fields.kind, "inputSize": size })
    };
    form.write().busy = true;
    match tauri::invoke::<Value>("register_custom_model", payload).await {
        Ok(_) => {
            form.set(ModelForm::new());
            refresh_model_settings(models).await;
            refresh_models(studio).await;
        }
        Err(error) => {
            form.write().busy = false;
            notify(studio, error, true);
        }
    }
}

async fn remove_model(
    studio: Signal<Studio>,
    models: Signal<Models>,
    command: &'static str,
    payload: Value,
) {
    match tauri::invoke::<()>(command, payload).await {
        Ok(()) => {
            refresh_model_settings(models).await;
            refresh_models(studio).await;
        }
        Err(error) => notify(studio, error, true),
    }
}

#[component]
fn DownloadRow(
    model_key: String,
    installed: bool,
    downloaded: bool,
    models: Signal<Models>,
) -> Element {
    let studio = current();
    let state = models.read();
    let active = state.download.as_ref() == Some(&model_key);
    let model_name = match model_key.as_str() {
        "fast" => "Fast (U2Netp)",
        "balanced" => "Balanced (IS-Net)",
        "best" => "Best (BiRefNet Lite)",
        "best-plus" => "Best+ (BiRefNet Full)",
        key => key,
    };
    let last = state
        .last_result
        .as_ref()
        .filter(|(key, _, _)| key == &model_key);
    let fail = last.is_some_and(|(_, _, error)| *error) && !active;
    let progress = state
        .progress
        .as_ref()
        .filter(|progress| progress.key == model_key);
    let percent = progress
        .filter(|progress| progress.total > 0)
        .map_or(0.0, |progress| {
            (progress.downloaded as f64 * 100.0 / progress.total as f64).min(100.0)
        });
    let status = if active {
        match progress {
            Some(progress) if progress.phase == "verifying" => "Verifying checksum...".into(),
            Some(progress) if progress.phase != "starting" => format!(
                "{:.0} of {:.0} MB",
                progress.downloaded as f64 / 1_048_576.0,
                progress.total as f64 / 1_048_576.0
            ),
            _ => "Connecting...".into(),
        }
    } else {
        last.map(|(_, status, _)| status.clone())
            .unwrap_or_else(|| {
                if !installed {
                    "Not installed"
                } else if downloaded {
                    "Downloaded"
                } else {
                    "Installed"
                }
                .into()
            })
    };
    rsx! {
        div { class: "model-dl-row flex flex-col gap-1 p-2 rounded-[var(--radius-sm)] [background:var(--bg-2)]",
            div { class: "model-dl-top flex items-center justify-between gap-2 text-[12.5px] text-[color:var(--text-0)]",
                span { "{model_name}" }
                div { class: "model-dl-actions flex gap-1 shrink-0",
                    if active {
                        button { class: "edge-reset", onclick: move |_| async move { if let Err(error) = tauri::invoke::<()>("abort_model_download", json!({})).await { notify(studio, error, true); } }, "Cancel" }
                    } else if !installed {
                        button { class: "edge-reset", disabled: state.download.is_some(), onclick: { let key = model_key.clone(); move |_| download_model(studio, models, key.clone()) }, if fail { "Retry" } else { "Download" } }
                    } else if downloaded {
                        button { class: "edge-reset", disabled: state.download.is_some(), onclick: { let key = model_key.clone(); move |_| remove_model(studio, models, "remove_downloaded_model", json!({"key": key})) }, "Remove" }
                    }
                }
            }
            if active { div { class: "model-progress h-[5px] rounded-[3px] [background:var(--bg-3)] overflow-hidden", div { class: "model-progress-bar h-full w-0 [background:var(--accent)] [transition:width_0.15s_linear]", width: "{percent}%" } } }
            div { class: if fail { "model-dl-status error text-[11px] text-[color:var(--text-2)] [&.error]:text-[color:var(--danger)]" } else { "model-dl-status text-[11px] text-[color:var(--text-2)]" }, "{status}" }
        }
    }
}

async fn download_model(studio: Signal<Studio>, mut models: Signal<Models>, key: String) {
    if models.peek().download.is_some() {
        return;
    }
    models.write().download = Some(key.clone());
    let _progress = tauri::listen("model-fetch-progress", move |progress: DownloadProgress| {
        models.write().progress = Some(progress)
    })
    .await;
    let result = tauri::invoke::<()>("fetch_bundled_model", json!({"key": key})).await;
    {
        let mut state = models.write();
        state.download = None;
        state.progress = None;
        state.last_result = Some(match result {
            Ok(()) => (key, "Downloaded".into(), false),
            Err(error) => (key, error, true),
        });
    }
    refresh_model_settings(models).await;
    refresh_models(studio).await;
}
