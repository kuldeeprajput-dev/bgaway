mod appearance;
mod batch;
mod brush;
mod dropdown;
mod editor_classes;
mod inspector;
mod inspector_classes;
mod settings;
mod settings_classes;
mod studio;
mod tauri;
mod theme;
mod workspace;

use dioxus::prelude::*;
use serde::Deserialize;
use serde_json::json;
use wasm_bindgen::{prelude::Closure, JsCast};
use wasm_bindgen_futures::JsFuture;

use studio::{browse, current, notify, Page, Studio};

fn main() {
    wasm_bindgen_futures::spawn_local(async {
        studio::migrate_storage().await;
        dioxus::web::launch::launch_cfg(app, dioxus::web::Config::new().rootname("root"));
    });
}

fn app() -> Element {
    let mut studio = use_context_provider(|| Signal::new(Studio::load()));
    let themes = use_context_provider(|| Signal::new(theme::Themes::default()));
    use_effect(move || themes.read().apply());
    use_effect(move || {
        if let Some(body) = web_sys::window()
            .and_then(|window| window.document())
            .and_then(|document| document.body())
        {
            let page = if studio.read().page == Page::Home {
                "home"
            } else {
                "editor"
            };
            let _ = body.set_attribute("data-page", page);
        }
    });
    use_future(move || async move {
        if !tauri::available() {
            return;
        }
        studio::refresh_models(studio).await;
        let on_enter = tauri::listen::<serde_json::Value>("tauri://drag-enter", move |_| {
            studio.write().drag_over = true
        })
        .await;
        let on_leave = tauri::listen::<serde_json::Value>("tauri://drag-leave", move |_| {
            studio.write().drag_over = false
        })
        .await;
        let on_drop = tauri::listen::<DroppedPaths>("tauri://drag-drop", move |event| {
            studio.write().drag_over = false;
            wasm_bindgen_futures::spawn_local(async move {
                match tauri::invoke::<Vec<String>>(
                    "expand_dropped_images",
                    json!({ "paths": event.paths }),
                )
                .await
                {
                    Ok(paths) if paths.is_empty() => notify(
                        studio,
                        "No supported images found in the dropped folders.",
                        true,
                    ),
                    Ok(paths) => studio::open_paths(studio, paths).await,
                    Err(error) => notify(studio, error, true),
                }
            });
        })
        .await;
        let _subscriptions = (on_enter, on_leave, on_drop);
        std::future::pending::<()>().await;
    });
    let _paste = use_hook(move || std::rc::Rc::new(PasteListener::register(studio)));

    let (page, batch_index) = {
        let state = studio.read();
        (state.page, state.batch_index())
    };
    let editor_key = match page {
        Page::Batch => "batch".to_owned(),
        _ => batch_index.map_or_else(
            || "single".to_owned(),
            |index| format!("batch-image-{index}"),
        ),
    };
    rsx! {
        Backdrop {}
        Icons {}
        TitleBar {}
        a {
            class: "skip-link [position:fixed] z-20 top-2 left-3 [padding:8px_12px] [background:var(--bg-1)] text-[color:var(--text-0)] [&:not(:focus)]:[clip-path:inset(50%)]",
            href: "#mainContent",
            "Skip to workspace"
        }
        main {
            id: "mainContent",
            class: "app flex flex-1 min-h-0 relative z-[1]",
            tabindex: "-1",
            if page == Page::Home { Home {} } else { workspace::Editor { key: "{editor_key}" } }
        }
        div { id: "brushCursor", class: "brush-cursor [display:none] fixed left-0 top-0 z-[260] pointer-events-none rounded-[50%] [border:1.5px_solid_#ffffff] [box-shadow:0_0_0_1px_rgba(0,0,0,0.75)] [transform:translate(-50%,-50%)] [will-change:transform]" }
        settings::Settings {}
        if !studio.read().settings_open { Toast {} }
    }
}

#[component]
fn Backdrop() -> Element {
    let themes = use_context::<Signal<theme::Themes>>();
    let active = themes.read().selected_theme();
    let picture = active
        .as_ref()
        .and_then(|theme| theme.image.as_deref())
        .filter(|_| tauri::available());
    let hidden = if picture.is_none() { " hidden" } else { "" };
    let (image_style, dim_style) = if let (Some(theme), Some(path)) = (active.as_ref(), picture) {
        let blur = theme.blur;
        let inset = if blur > 0 {
            format!("-{}px", u32::from(blur) * 2)
        } else {
            "0".into()
        };
        let (size, repeat) = if theme.fit == "tile" {
            ("auto", "repeat")
        } else {
            (theme.fit.as_str(), "no-repeat")
        };
        (format!("inset:{inset};filter:blur({blur}px);background-image:url(\"{}\");background-size:{size};background-repeat:{repeat}", tauri::asset_url(path)), format!("opacity:{}", f64::from(theme.dim) / 100.0))
    } else {
        (String::new(), String::new())
    };
    rsx! {
        div { id: "appBg", class: "app-bg{hidden} fixed inset-0 z-0 overflow-hidden pointer-events-none", aria_hidden: "true",
            div { id: "appBgImage", class: "app-bg-image absolute inset-0 [background-position:center] [background-repeat:no-repeat] [background-size:cover]", style: image_style }
            div { id: "appBgDim", class: "app-bg-dim absolute inset-0 [background:var(--bg-0)] opacity-0", style: dim_style }
        }
    }
}

#[derive(Deserialize)]
struct DroppedPaths {
    paths: Vec<String>,
}

struct PasteListener {
    window: web_sys::Window,
    handler: Closure<dyn FnMut(web_sys::ClipboardEvent)>,
}

impl PasteListener {
    fn register(studio: Signal<Studio>) -> Option<Self> {
        let window = web_sys::window()?;
        let handler = Closure::<dyn FnMut(web_sys::ClipboardEvent)>::new(
            move |event: web_sys::ClipboardEvent| {
                let Some(data) = event.clipboard_data() else {
                    return;
                };
                let items = data.items();
                let image = (0..items.length())
                    .filter_map(|index| items.get(index))
                    .find_map(|item| {
                        item.type_()
                            .starts_with("image/")
                            .then(|| item.get_as_file().ok().flatten())
                            .flatten()
                    });
                if let Some(image) = image {
                    wasm_bindgen_futures::spawn_local(async move {
                        if let Ok(bytes) = JsFuture::from(image.array_buffer()).await {
                            match tauri::invoke_raw("store_clipboard_image", bytes).await {
                                Ok(path) => {
                                    if let Some(path) = path.as_string() {
                                        studio::open_image(studio, path).await;
                                    }
                                }
                                Err(error) => notify(studio, error, true),
                            }
                        }
                    });
                }
            },
        );
        window
            .add_event_listener_with_callback("paste", handler.as_ref().unchecked_ref())
            .ok()?;
        Some(Self { window, handler })
    }
}

impl Drop for PasteListener {
    fn drop(&mut self) {
        let _ = self
            .window
            .remove_event_listener_with_callback("paste", self.handler.as_ref().unchecked_ref());
    }
}

#[component]
fn Home() -> Element {
    let studio = current();
    let mut drag_count = use_signal(|| 0usize);
    let drag_class = if drag_count() > 0 || studio.read().drag_over {
        " drag-over"
    } else {
        ""
    };

    rsx! {
        section {
            id: "dropzone",
            class: "dropzone app-page flex flex-1 min-w-0 min-h-0 [padding:0_var(--workspace-gutter)_var(--workspace-gutter)] [background:var(--home-bg)]{drag_class}",
            "data-page-section": "home",
            aria_labelledby: "homeTitle",
            ondragenter: move |event| {
                event.prevent_default();
                *drag_count.write() += 1;
            },
            ondragover: move |event| event.prevent_default(),
            ondragleave: move |event| {
                event.prevent_default();
                let count = drag_count();
                drag_count.set(count.saturating_sub(1));
            },
            ondrop: move |event| {
                event.prevent_default();
                drag_count.set(0);
            },
            div {
                class: "dropzone-stage grid flex-1 min-w-0 overflow-auto place-items-center p-[24px_16px] rounded-[var(--radius-lg)] [border:1px_dashed_var(--border)] [transition:border-color_140ms_ease,background-color_140ms_ease] [.dropzone.drag-over_&]:border-[color:var(--accent)] [.dropzone.drag-over_&]:[background:var(--bg-2)] motion-reduce:[transition:none]",
                div {
                    class: "w-full text-center",
                    h1 { id: "homeTitle", class: "m-0 font-medium tracking-[-0.023em] leading-[1.12] text-balance [font-size:clamp(25px,3.1vw,40px)]", "Remove backgrounds" }
                    p { class: "m-0 mt-3 text-pretty text-[14.5px] [color:var(--text-2)]", "Drop images or a folder to begin" }
                    div {
                        class: "flex justify-center flex-wrap gap-2.5 mt-[clamp(22px,4vh,36px)]",
                        button { id: "browseBtn", class: "btn btn-primary", onclick: move |_| browse(studio, false, false), "Browse files" }
                        button { id: "browseMultipleBtn", class: "btn btn-ghost", onclick: move |_| browse(studio, true, false), "Select multiple" }
                        button { id: "browseFolderBtn", class: "btn btn-ghost", onclick: move |_| browse(studio, false, true), "Select folder" }
                    }
                }
            }
        }
    }
}

async fn window_action(studio: Signal<Studio>, action: &'static str) {
    if let Err(error) = tauri::window_action(action).await {
        notify(studio, error, true);
    }
}

#[component]
fn TitleBar() -> Element {
    let mut studio = current();
    let window_class = if tauri::available() {
        "window-controls"
    } else {
        "window-controls hidden"
    };
    rsx! {
        header {
            class: "titlebar relative z-10 flex items-center gap-3 [min-height:clamp(60px,8.45vh,76px)] [padding-inline:var(--workspace-gutter)] [background:var(--bg-0)] max-[630px]:gap-2",
            "data-tauri-drag-region": "",
            div {
                class: "titlebar-brand flex items-center gap-2 mr-auto text-[17px] font-[650] tracking-[-0.02em]",
                "data-tauri-drag-region": "",
                img { class: "flex-none rounded-[4px]", src: "/bgaway-mark.png", alt: "", width: "24", height: "24", draggable: "false", "data-tauri-drag-region": "" }
                span { "data-tauri-drag-region": "", "bgaway" }
            }
            button {
                class: "btn titlebar-settings min-w-[100px] [background:transparent] text-[color:var(--text-0)] [outline:none] hover:text-[color:var(--text-2)]",
                r#type: "button", "data-settings-open": "", aria_haspopup: "dialog", aria_controls: "settingsDrawer",
                onclick: move |_| studio.write().settings_open = true,
                "Settings"
            }
            div {
                id: "windowControls",
                class: "{window_class} flex items-center justify-end [margin-right:-18px] [&_button]:inline-flex [&_button]:items-center [&_button]:justify-center [&_button]:[border:0] [&_button]:[background:transparent] [&_button]:text-[color:var(--text-0)] [&_button]:cursor-pointer [&_button]:self-stretch [&_button]:w-[39px] [&_button]:min-h-11 [&_button:hover]:[background:var(--bg-3)] max-[630px]:[margin-right:-10px] max-[630px]:[&_button]:w-[31px]",
                button { id: "minimizeWindowBtn", aria_label: "Minimize", title: "Minimize", onclick: move |_| window_action(studio, "minimize"), Icon { name: "minimize" } }
                button { id: "maximizeWindowBtn", aria_label: "Maximize or restore", title: "Maximize or restore", onclick: move |_| window_action(studio, "toggle_maximize"), Icon { name: "maximize" } }
                button { id: "closeWindowBtn", class: "[&#closeWindowBtn:hover]:text-[#fff] [&#closeWindowBtn:hover]:[background:#b43e34]", aria_label: "Close", title: "Close", onclick: move |_| window_action(studio, "close"), Icon { name: "close" } }
            }
        }
    }
}

#[component]
fn Icon(name: &'static str, #[props(default = "icon")] class: &'static str) -> Element {
    rsx! { svg { class, "aria-hidden": "true", r#use { href: "#icon-{name}" } } }
}

#[component]
fn Icons() -> Element {
    rsx! {
        svg { class: "absolute w-0 h-0 overflow-hidden", "aria-hidden": "true", xmlns: "http://www.w3.org/2000/svg",
            symbol { id: "icon-image", view_box: "0 0 24 24", rect { x: "3", y: "4", width: "18", height: "16", rx: "2" } circle { cx: "15.5", cy: "8.5", r: "1.5" } path { d: "m3 16 6-5 4 3 3-2 5 5" } }
            symbol { id: "icon-chevron", view_box: "0 0 24 24", path { d: "m6 9 6 6 6-6" } }
            symbol { id: "icon-back", view_box: "0 0 24 24", path { d: "M20 12H4m6 6-6-6 6-6" } }
            symbol { id: "icon-minimize", view_box: "0 0 24 24", path { d: "M5 12h14" } }
            symbol { id: "icon-maximize", view_box: "0 0 24 24", rect { x: "5", y: "5", width: "14", height: "14", rx: "1" } }
            symbol { id: "icon-close", view_box: "0 0 24 24", path { d: "m6 6 12 12M18 6 6 18" } }
            symbol { id: "icon-check", view_box: "0 0 24 24", path { d: "m5 12 4 4L19 6" } }
        }
    }
}

#[component]
fn Toast() -> Element {
    let toast = current().read().toast.clone();
    let hidden = if toast.text.is_empty() { " hidden" } else { "" };
    let copied = toast.kind == "toast-copy";
    let style = if copied {
        "flex items-center gap-2.5 [right:var(--workspace-gutter)] [background:var(--bg-2)] [box-shadow:var(--shadow-sm)] [font-weight:500]"
    } else {
        "[left:50%] [transform:translateX(-50%)] [background:var(--bg-3)] [box-shadow:var(--shadow-lg)]"
    };
    rsx! {
        div {
            id: "toast", role: "status",
            class: "toast{hidden} {toast.kind} {style} fixed bottom-5 [border:1px_solid_var(--border-hover)] text-[color:var(--text-0)] [max-width:calc(100%_-_24px)] [overflow-wrap:anywhere] [padding:10px_16px] rounded-[var(--radius-md)] text-[13px] z-[300] [&.error]:border-[color:var(--danger)] [.settings-drawer_&]:absolute [.settings-drawer_&]:w-max [.settings-drawer_&]:[max-width:calc(100%_-_32px)]",
            if copied { Icon { name: "check", class: "icon text-[color:var(--success)]" } }
            "{toast.text}"
        }
    }
}
