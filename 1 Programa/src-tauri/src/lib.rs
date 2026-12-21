#![cfg_attr(target_env = "msvc", allow(linker_messages))]

mod tts;

use tauri::{path::BaseDirectory, Manager};

fn fit_window_to_monitor(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let Some(monitor) = window
        .current_monitor()?
        .or_else(|| window.primary_monitor().ok().flatten())
    else {
        return Ok(());
    };
    let usable_size = monitor.work_area().size;
    let inner = window.inner_size()?;
    let outer = window.outer_size()?;
    let available_width = usable_size
        .width
        .saturating_sub(outer.width.saturating_sub(inner.width));
    let available_height = usable_size
        .height
        .saturating_sub(outer.height.saturating_sub(inner.height));
    let width = inner.width.min(available_width);
    let height = inner.height.min(available_height);
    if width > 0 && height > 0 && (width != inner.width || height != inner.height) {
        window.set_size(tauri::PhysicalSize::new(width, height))?;
        window.center()?;
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let model_directory = app.path().resolve(
                "resources/tts/vits-piper-es_AR-daniela-high",
                BaseDirectory::Resource,
            )?;
            app.manage(tts::TtsState::new(model_directory));
            if let Some(window) = app.get_webview_window("main") {
                let _ = fit_window_to_monitor(&window);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            tts::offline_tts_status,
            tts::synthesize_offline_speech
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar Fortuna Real");
}
