use dioxus::prelude::*;
use wasm_bindgen::JsCast;

use crate::Icon;

#[derive(Clone, PartialEq)]
pub struct Choice {
    pub key: String,
    pub label: String,
    pub description: String,
    pub group: Option<&'static str>,
}

impl Choice {
    pub fn new(key: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            key: key.into(),
            label: label.into(),
            description: String::new(),
            group: None,
        }
    }
}

pub fn document() -> Option<web_sys::Document> {
    web_sys::window()?.document()
}

pub fn focus(id: &str) {
    if let Some(element) = document()
        .and_then(|doc| doc.get_element_by_id(id))
        .and_then(|element| element.dyn_into::<web_sys::HtmlElement>().ok())
    {
        let _ = element.focus();
    }
}

#[component]
pub fn Dropdown(
    id: &'static str,
    class: String,
    label: &'static str,
    placeholder: &'static str,
    choices: Vec<Choice>,
    selected: String,
    onselect: EventHandler<String>,
    #[props(default = false)] disabled: bool,
    #[props(default = "")] trigger_id: &'static str,
) -> Element {
    let mut open = use_signal(|| false);
    let selected = choices.iter().find(|choice| choice.key == selected);
    let selected_key = selected.map(|choice| choice.key.as_str());
    let current_label = selected
        .map(|choice| choice.label.as_str())
        .unwrap_or(placeholder);
    let disabled = disabled || selected.is_none();
    let trigger = if trigger_id.is_empty() {
        format!("{id}Trigger")
    } else {
        trigger_id.to_owned()
    };
    let list = format!("{id}Options");
    let popup = open() && !disabled;
    let mut groups: Vec<(Option<&'static str>, Vec<Choice>)> = Vec::new();
    for choice in &choices {
        if let Some((_, previous)) = groups
            .last_mut()
            .filter(|(group, _)| *group == choice.group)
        {
            previous.push(choice.clone());
        } else {
            groups.push((choice.group, vec![choice.clone()]));
        }
    }
    let focus_id = trigger.clone();
    let click_items = |group: Vec<Choice>| {
        group.into_iter().enumerate().map(|(index, choice)| {
        let focus_id = trigger.clone();
        let selected = selected_key == Some(choice.key.as_str());
        rsx! {
            button { key: "{choice.key}", r#type: "button", tabindex: "-1", role: "option", aria_selected: selected, title: "{choice.description}",
                onclick: move |_| {
                    open.set(false);
                    focus(&focus_id);
                    onselect.call(choice.key.clone());
                },
                "data-option-index": "{index}", "{choice.label}"
            }
        }
    })
    };
    use_effect(move || {
        if open() {
            let query = format!("#{id} [aria-selected=\"true\"], #{id} [role=option]");
            if let Some(doc) = document() {
                if let Ok(Some(element)) = doc
                    .query_selector(&format!("#{id} [aria-selected=\"true\"]"))
                    .or_else(|_| doc.query_selector(&query))
                {
                    if let Ok(element) = element.dyn_into::<web_sys::HtmlElement>() {
                        let _ = element.focus();
                    }
                }
            }
        }
    });
    rsx! {
        div {
            id, class, onfocusout: move |event| {
                use dioxus::web::WebEventExt;
                let related = event.as_web_event().related_target().and_then(|target| target.dyn_into::<web_sys::Node>().ok());
                let contains = document().and_then(|doc| doc.get_element_by_id(id)).is_some_and(|root| root.contains(related.as_ref()));
                if !contains { open.set(false); }
            },
            onkeydown: move |event| {
                if disabled { return; }
                let key = event.key();
                if key == Key::Escape && open() {
                    event.prevent_default(); event.stop_propagation(); open.set(false); focus(&focus_id);
                } else if matches!(key, Key::ArrowDown | Key::ArrowUp | Key::Home | Key::End) && (open() || matches!(key, Key::ArrowDown | Key::ArrowUp)) {
                    event.prevent_default(); event.stop_propagation();
                    if open() { move_focus(id, key); } else { open.set(true); }
                }
            },
            button {
                id: "{trigger}", class: "model-select dropdown-trigger", r#type: "button", disabled, aria_label: "{label}: {current_label}",
                aria_haspopup: "listbox", aria_expanded: popup, aria_controls: "{list}", title: selected.map(|choice| choice.description.as_str()).unwrap_or_default(),
                onclick: move |_| { let next = !open(); open.set(next); },
                span { "{current_label}" } Icon { name: "chevron" }
            }
            div { id: "{list}", class: if popup { "dropdown-options" } else { "dropdown-options hidden" }, role: "listbox", aria_label: label,
                for (group, items) in groups {
                    if let Some(group) = group {
                        div { key: "{group}", role: "group", aria_label: group,
                            span { class: "dropdown-group-heading", aria_hidden: "true", "{group}" }
                            {click_items(items)}
                        }
                    } else { {click_items(items)} }
                }
            }
        }
    }
}

fn move_focus(id: &str, key: Key) {
    let Some(doc) = document() else { return };
    let Ok(options) = doc.query_selector_all(&format!("#{id} [role=option]")) else {
        return;
    };
    let count = options.length();
    if count == 0 {
        return;
    }
    let active = doc.active_element();
    let current = (0..count).find(|index| {
        options
            .item(*index)
            .and_then(|node| node.dyn_into::<web_sys::Element>().ok())
            == active
    });
    let next = match key {
        Key::Home => 0,
        Key::End => count - 1,
        Key::ArrowUp => current.unwrap_or(count).saturating_sub(1),
        _ => current.map_or(0, |index| (index + 1).min(count - 1)),
    };
    if let Some(button) = options
        .item(next)
        .and_then(|element| element.dyn_into::<web_sys::HtmlElement>().ok())
    {
        let _ = button.focus();
    }
}
