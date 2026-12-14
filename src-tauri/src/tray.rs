//! System tray icon and menu.

use std::sync::Arc;

use parking_lot::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

use crate::engine::{show_main, Engine};
use crate::settings::UiLanguage;

static PAUSE_ITEM: Mutex<Option<MenuItem<tauri::Wry>>> = Mutex::new(None);
static LANG: Mutex<UiLanguage> = Mutex::new(UiLanguage::PtBr);

fn pause_label(paused: bool) -> &'static str {
    match (*LANG.lock(), paused) {
        (UiLanguage::PtBr, false) => "Pausar ditado",
        (UiLanguage::PtBr, true) => "Retomar ditado",
        (UiLanguage::En, false) => "Pause dictation",
        (UiLanguage::En, true) => "Resume dictation",
    }
}

pub fn install(app: &AppHandle, lang: UiLanguage) -> tauri::Result<()> {
    *LANG.lock() = lang;
    let pt = lang == UiLanguage::PtBr;
    let open = MenuItem::with_id(
        app,
        "open",
        if pt { "Abrir Flowz" } else { "Open Flowz" },
        true,
        None::<&str>,
    )?;
    let history = MenuItem::with_id(
        app,
        "history",
        if pt { "Histórico" } else { "History" },
        true,
        None::<&str>,
    )?;
    let settings = MenuItem::with_id(
        app,
        "settings",
        if pt { "Configurações" } else { "Settings" },
        true,
        None::<&str>,
    )?;
    let pause = MenuItem::with_id(app, "pause", pause_label(false), true, None::<&str>)?;
    let quit = MenuItem::with_id(
        app,
        "quit",
        if pt { "Sair do Flowz" } else { "Quit Flowz" },
        true,
        None::<&str>,
    )?;
    let sep = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(
        app,
        &[&open, &history, &settings, &sep, &pause, &sep2, &quit],
    )?;
    *PAUSE_ITEM.lock() = Some(pause);

    TrayIconBuilder::with_id("flowz")
        .icon(app.default_window_icon().cloned().expect("app icon"))
        .tooltip("Flowz")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "history" | "settings" => {
                show_main(app);
                let _ = app.emit_to("main", "navigate", event.id().as_ref());
            }
            "pause" => {
                if let Some(engine) = app.try_state::<Arc<Engine>>() {
                    let paused = !engine.is_paused();
                    engine.set_paused(paused);
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

pub fn refresh(app: &AppHandle, paused: bool) {
    if let Some(item) = PAUSE_ITEM.lock().as_ref() {
        let _ = item.set_text(pause_label(paused));
    }
    if let Some(tray) = app.tray_by_id("flowz") {
        let tip = match (*LANG.lock(), paused) {
            (UiLanguage::PtBr, true) => "Flowz — pausado",
            (UiLanguage::En, true) => "Flowz — paused",
            _ => "Flowz",
        };
        let _ = tray.set_tooltip(Some(tip));
    }
}

pub fn set_language(app: &AppHandle, lang: UiLanguage, paused: bool) {
    if *LANG.lock() != lang {
        // Rebuild labels by recreating the tray menu.
        if let Some(tray) = app.tray_by_id("flowz") {
            let _ = tray.set_visible(false);
        }
        let _ = app.remove_tray_by_id("flowz");
        let _ = install(app, lang);
        refresh(app, paused);
    }
}
