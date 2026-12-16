use dioxus::prelude::*;
use gloo_timers::future::TimeoutFuture;

use crate::studio::BatchItem;

pub fn preview_details(item: &BatchItem) -> Element {
    rsx! {
        if item.attempts > 0 {
            span { class: "text-[12px] text-[color:var(--text-2)]", "{attempt_label(item)}" }
        }
        if let Some(started_at) = item.started_at {
            Elapsed { started_at, in_preview: true }
        }
    }
}

fn attempt_label(item: &BatchItem) -> String {
    if item.started_at.is_some() {
        format!("Attempt {}", item.attempts)
    } else {
        format!("Next attempt · {}", item.attempts + 1)
    }
}

#[component]
pub fn Elapsed(started_at: f64, #[props(default = false)] in_preview: bool) -> Element {
    let mut elapsed = use_signal(|| 0.0);
    use_future(move || async move {
        loop {
            elapsed.set(((js_sys::Date::now() - started_at) / 1_000.0).max(0.0));
            TimeoutFuture::new(200).await;
        }
    });
    let label = format!("Processing… {:.1}s", elapsed());
    rsx! { span { class: if in_preview { "batch-image-progress shrink-0 whitespace-nowrap text-[12px] text-[color:var(--text-1)]" } else { "batch-row-detail text-[color:var(--text-2)] text-[12px] shrink-0 max-w-[min(32vw,220px)] whitespace-nowrap overflow-hidden text-ellipsis" }, "{label}" } }
}
