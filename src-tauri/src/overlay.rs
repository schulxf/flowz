//! The floating status pill. It must never take focus from the app being dictated into.

use tauri::{AppHandle, Manager, PhysicalPosition};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, ShowWindow, GWL_EXSTYLE, HWND_TOPMOST,
    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SW_SHOWNOACTIVATE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    WS_EX_TRANSPARENT,
};

use crate::settings::OverlayPosition;

/// Make the overlay click-through, non-activating and absent from Alt+Tab.
pub fn init(app: &AppHandle) {
    let Some(window) = app.get_webview_window("overlay") else {
        return;
    };
    let _ = window.set_ignore_cursor_events(true);
    if let Ok(hwnd) = window.hwnd() {
        // Tauri may link a different `windows` crate version; rewrap the raw handle.
        let hwnd = HWND(hwnd.0);
        // SAFETY: hwnd belongs to our own overlay window.
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let wanted =
                style | (WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0 | WS_EX_TRANSPARENT.0) as isize;
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, wanted);
        }
    }
}

pub fn show(app: &AppHandle, position: OverlayPosition) {
    let Some(window) = app.get_webview_window("overlay") else {
        return;
    };
    // Follow the user: place the pill on the monitor under the mouse cursor.
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());
    if let (Some(monitor), Ok(size)) = (monitor, window.outer_size()) {
        let area = monitor.work_area();
        let margin = (14.0 * monitor.scale_factor()) as i32;
        let x = area.position.x + (area.size.width as i32 - size.width as i32) / 2;
        let y = match position {
            OverlayPosition::Bottom => {
                area.position.y + area.size.height as i32 - size.height as i32 - margin
            }
            OverlayPosition::Top => area.position.y + margin,
        };
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
    if let Ok(hwnd) = window.hwnd() {
        let hwnd = HWND(hwnd.0);
        // SAFETY: our own window; SW_SHOWNOACTIVATE keeps focus where the user is typing.
        unsafe {
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            let _ = SetWindowPos(
                hwnd,
                Some(HWND_TOPMOST),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );
        }
    } else {
        let _ = window.show();
    }
}

pub fn hide(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("overlay") {
        let _ = window.hide();
    }
}
