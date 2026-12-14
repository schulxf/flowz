//! Flowz — hold a hotkey, speak, release: the text lands in the focused app.

mod audio;
mod commands;
mod dsp;
mod engine;
mod history;
mod hotkey;
mod output;
mod overlay;
mod providers;
mod secrets;
mod settings;
mod sounds;
mod text;
mod tray;

use std::sync::atomic::Ordering;
use std::sync::Arc;

use tauri::{Manager, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

use engine::{show_main, Engine};
use settings::Settings;

/// Launch argument used by "Start with Windows": start in the tray, no window.
const HIDDEN_ARG: &str = "--hidden";

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app)
        }))
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .max_file_size(2_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepOne)
                .timezone_strategy(tauri_plugin_log::TimezoneStrategy::UseLocal)
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![HIDDEN_ARG]),
        ))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_settings,
            commands::get_secret_status,
            commands::set_api_key,
            commands::delete_api_key,
            commands::test_provider,
            commands::list_input_devices,
            commands::start_mic_test,
            commands::stop_mic_test,
            commands::play_test_sound,
            commands::get_history,
            commands::delete_history_entry,
            commands::clear_history,
            commands::get_stats,
            commands::get_engine_state,
            commands::set_paused,
            commands::start_hotkey_capture,
            commands::cancel_hotkey_capture,
            commands::copy_text,
            commands::open_log_folder,
            commands::get_app_info,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let data_dir = settings::data_dir();
            let settings_path = data_dir.join("settings.json");
            let v1_path = data_dir.join("config.json");

            let mut migrated = None;
            let settings = if settings_path.exists() {
                Settings::load(&settings_path)
            } else if let Some(v1) = std::fs::read_to_string(&v1_path).ok().and_then(|t| {
                serde_json::from_str::<serde_json::Value>(t.trim_start_matches('\u{feff}')).ok()
            }) {
                log::info!("migrating Flowz v1 config from {}", v1_path.display());
                let m = settings::migrate_v1(&v1);
                migrated = Some(m.api_key);
                if let Err(e) = m.settings.save(&settings_path) {
                    log::warn!("could not save migrated settings: {e:#}");
                }
                m.settings
            } else {
                Settings::default()
            };

            let history_path = data_dir.join("history.json");
            if !history_path.exists() {
                history::import_v1_jsonl(&data_dir.join("history.jsonl"), &history_path);
            }

            let engine = Engine::new(
                handle.clone(),
                settings.clone(),
                settings_path,
                history_path,
            );
            if let Some(api_key) = migrated {
                engine.migrated_from_v1.store(true, Ordering::Relaxed);
                // Non-destructive: v1 files stay untouched so rolling back is always possible.
                if let Some((provider, key)) = api_key {
                    if let Err(e) = engine.secrets.set(provider, &key) {
                        log::warn!("could not copy the v1 API key to Credential Manager: {e:#}");
                    }
                }
                // v1 registered a "Flowz" Run entry pointing at the old executable; repoint it.
                let autolaunch = handle.autolaunch();
                if autolaunch.is_enabled().unwrap_or(false) {
                    let _ = autolaunch.enable();
                }
            }
            // The installer leaves this marker when it replaced a 1.x install that started with Windows.
            let v1_autostart = data_dir.join(".v1-autostart");
            if v1_autostart.exists() {
                if let Err(e) = handle.autolaunch().enable() {
                    log::warn!("could not re-enable start with Windows: {e}");
                }
                let _ = std::fs::remove_file(&v1_autostart);
            }
            app.manage(engine.clone());

            // Windows are declared with `create: false` and built only now, so the UI can
            // never call a command before the engine state exists.
            for config in app.config().app.windows.clone() {
                tauri::WebviewWindowBuilder::from_config(&handle, &config)?.build()?;
            }

            let (tx, rx) = crossbeam_channel::unbounded();
            if let Err(e) = hotkey::install(settings.hotkey.clone(), tx) {
                log::error!("could not install the keyboard hook: {e:#}");
            }
            let runner = engine.clone();
            std::thread::Builder::new()
                .name("flowz-engine".into())
                .spawn(move || runner.run(rx))?;

            overlay::init(&handle);
            tray::install(&handle, settings.ui_language)?;

            let hidden = std::env::args().any(|a| a == HIDDEN_ARG);
            if !hidden || !settings.onboarding_completed {
                show_main(&handle);
            }
            log::info!("Flowz {} ready", handle.package_info().version);
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the main window keeps Flowz running in the tray.
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Flowz")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                hotkey::uninstall();
                if let Some(engine) = app.try_state::<Arc<Engine>>() {
                    engine.audio.close();
                }
            }
        });
}
