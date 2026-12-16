use js_sys::{Function, Reflect};
use serde::{de::DeserializeOwned, Serialize};
use serde_json::json;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(catch, js_namespace = ["window", "__TAURI__", "core"], js_name = invoke)]
    async fn invoke_js(command: &str, args: JsValue) -> Result<JsValue, JsValue>;

    #[wasm_bindgen(js_namespace = ["window", "__TAURI__", "core"], js_name = convertFileSrc)]
    fn convert_file_src(path: &str) -> String;

    #[wasm_bindgen(catch, js_namespace = ["window", "__TAURI__", "event"], js_name = listen)]
    async fn listen_js(event: &str, callback: &Function) -> Result<JsValue, JsValue>;

    #[wasm_bindgen(catch, js_namespace = ["window", "__TAURI__", "path"], js_name = dataDir)]
    pub async fn data_dir() -> Result<JsValue, JsValue>;

    #[wasm_bindgen(catch, js_namespace = ["window", "__TAURI__", "path"], js_name = appDataDir)]
    pub async fn app_data_dir() -> Result<JsValue, JsValue>;

    #[wasm_bindgen(js_namespace = ["window", "__TAURI__", "path"], js_name = sep)]
    pub fn path_separator() -> String;
}

pub async fn invoke<T: DeserializeOwned>(command: &str, args: impl Serialize) -> Result<T, String> {
    let args = args
        .serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(|error| error.to_string())?;
    let response = invoke_raw(command, args).await?;
    serde_wasm_bindgen::from_value(response).map_err(|error| error.to_string())
}

pub async fn png_blob(args: serde_json::Value) -> Result<web_sys::Blob, String> {
    let args = args
        .serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(|error| error.to_string())?;
    let bytes = js_sys::Array::of1(&invoke_raw("render_clipboard_png", args).await?);
    let options = web_sys::BlobPropertyBag::new();
    options.set_type("image/png");
    web_sys::Blob::new_with_buffer_source_sequence_and_options(&bytes, &options).map_err(message)
}

pub async fn invoke_raw(command: &str, args: JsValue) -> Result<JsValue, String> {
    if !available() {
        return Err("Open bgaway as a desktop app to use this feature.".into());
    }
    invoke_js(command, args).await.map_err(message)
}

pub fn available() -> bool {
    web_sys::window().is_some_and(|window| {
        Reflect::has(&window, &JsValue::from_str("__TAURI__")).unwrap_or(false)
    })
}

pub fn asset_url(path: &str) -> String {
    convert_file_src(path)
}

pub struct Subscription {
    unlisten: Function,
    _callback: Closure<dyn FnMut(JsValue)>,
}

impl Drop for Subscription {
    fn drop(&mut self) {
        let _ = self.unlisten.call0(&JsValue::UNDEFINED);
    }
}

pub async fn listen<T: DeserializeOwned + 'static>(
    event: &str,
    mut callback: impl FnMut(T) + 'static,
) -> Result<Subscription, String> {
    let listener = Closure::<dyn FnMut(JsValue)>::new(move |event| {
        if let Ok(payload) = Reflect::get(&event, &"payload".into()) {
            if let Ok(payload) = serde_wasm_bindgen::from_value(payload) {
                callback(payload);
            }
        }
    });
    let unlisten = listen_js(event, listener.as_ref().unchecked_ref())
        .await
        .map_err(message)?
        .dyn_into::<Function>()
        .map_err(message)?;
    Ok(Subscription {
        unlisten,
        _callback: listener,
    })
}

pub async fn window_action(action: &str) -> Result<(), String> {
    invoke(
        &format!("plugin:window|{action}"),
        json!({ "label": "main" }),
    )
    .await
}

fn message(value: JsValue) -> String {
    if let Some(text) = value.as_string() {
        return text;
    }
    Reflect::get(&value, &JsValue::from_str("message"))
        .ok()
        .and_then(|message| message.as_string())
        .unwrap_or_else(|| "The desktop request failed.".into())
}
