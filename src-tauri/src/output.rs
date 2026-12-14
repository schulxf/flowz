//! Inserting text into the focused app, plus foreground-window introspection.

use std::time::{Duration, Instant};

use anyhow::{anyhow, Result};
use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, HANDLE, HGLOBAL, HWND};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData,
    GetClipboardSequenceNumber, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
};
use windows::Win32::System::Memory::{
    GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS,
    KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, VIRTUAL_KEY,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId, SetForegroundWindow,
};

const CF_UNICODETEXT: u32 = 13;
const VK_SHIFT: u16 = 0x10;
const VK_CONTROL: u16 = 0x11;
const VK_RETURN: u16 = 0x0D;
const VK_V: u16 = 0x56;

#[derive(Debug, Clone, Default)]
pub struct Target {
    pub hwnd: isize,
    pub exe: Option<String>,
    pub title: Option<String>,
}

/// Which app will receive the text — captured when the hotkey goes down.
pub fn foreground_target() -> Target {
    // SAFETY: Win32 calls with stack buffers sized for the API.
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return Target::default();
        }
        let mut title_buf = [0u16; 256];
        let len = GetWindowTextW(hwnd, &mut title_buf);
        let title = (len > 0).then(|| String::from_utf16_lossy(&title_buf[..len as usize]));

        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let exe = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
            .ok()
            .and_then(|process| {
                let mut buf = [0u16; 520];
                let mut size = buf.len() as u32;
                let ok = QueryFullProcessImageNameW(
                    process,
                    PROCESS_NAME_WIN32,
                    windows::core::PWSTR(buf.as_mut_ptr()),
                    &mut size,
                )
                .is_ok();
                let _ = CloseHandle(process);
                ok.then(|| {
                    let path = String::from_utf16_lossy(&buf[..size as usize]);
                    path.rsplit(['\\', '/'])
                        .next()
                        .unwrap_or(&path)
                        .to_lowercase()
                })
            });
        Target {
            hwnd: hwnd.0 as isize,
            exe,
            title,
        }
    }
}

fn key(vk: u16, flags: KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(vk),
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}

fn unicode(unit: u16, up: bool) -> INPUT {
    let flags = if up {
        KEYEVENTF_UNICODE | KEYEVENTF_KEYUP
    } else {
        KEYEVENTF_UNICODE
    };
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(0),
                wScan: unit,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}

fn send(inputs: &[INPUT]) -> Result<()> {
    // SAFETY: inputs is a valid slice for the duration of the call.
    let sent = unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) };
    if sent as usize != inputs.len() {
        return Err(anyhow!(
            "SendInput was blocked (is the target app running as administrator?)"
        ));
    }
    Ok(())
}

fn any_modifier_down() -> bool {
    // Ctrl, Alt, Shift (generic + sides) and both Win keys.
    [
        0x10, 0x11, 0x12, 0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0x5B, 0x5C,
    ]
    .iter()
    // SAFETY: plain Win32 query.
    .any(|vk| unsafe { (GetAsyncKeyState(*vk) as u16 & 0x8000) != 0 })
}

/// Wait until the user lets go of the hotkey, otherwise our Ctrl+V would become Ctrl+Win+V.
fn wait_for_modifiers_released() {
    let deadline = Instant::now() + Duration::from_millis(1500);
    while any_modifier_down() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
}

fn refocus(target: &Target) {
    if target.hwnd == 0 {
        return;
    }
    // SAFETY: hwnd came from GetForegroundWindow; a stale handle just fails.
    unsafe {
        let hwnd = HWND(target.hwnd as *mut _);
        if GetForegroundWindow() != hwnd {
            let _ = SetForegroundWindow(hwnd);
            std::thread::sleep(Duration::from_millis(40));
        }
    }
}

pub fn paste(text: &str, target: &Target, restore_clipboard: bool) -> Result<()> {
    let snapshot = if restore_clipboard {
        clipboard::snapshot().ok()
    } else {
        None
    };
    clipboard::set_text(text)?;
    let our_seq = clipboard::sequence();
    wait_for_modifiers_released();
    refocus(target);
    send(&[
        key(VK_CONTROL, KEYBD_EVENT_FLAGS(0)),
        key(VK_V, KEYBD_EVENT_FLAGS(0)),
        key(VK_V, KEYEVENTF_KEYUP),
        key(VK_CONTROL, KEYEVENTF_KEYUP),
    ])?;
    if let Some(snapshot) = snapshot {
        std::thread::spawn(move || {
            // Give slow apps time to read the clipboard before we put things back.
            std::thread::sleep(Duration::from_millis(700));
            if clipboard::sequence() == our_seq {
                if let Err(err) = clipboard::restore(&snapshot) {
                    log::warn!("could not restore clipboard: {err:#}");
                }
            }
        });
    }
    Ok(())
}

/// Type text as Unicode keystrokes — for apps that block paste. Line breaks are
/// sent as Shift+Enter so chat apps do not send the message early.
pub fn type_text(text: &str, target: &Target) -> Result<()> {
    wait_for_modifiers_released();
    refocus(target);
    let mut batch: Vec<INPUT> = Vec::with_capacity(128);
    let flush = |batch: &mut Vec<INPUT>| -> Result<()> {
        if !batch.is_empty() {
            send(batch)?;
            batch.clear();
            std::thread::sleep(Duration::from_millis(4));
        }
        Ok(())
    };
    for ch in text.replace("\r\n", "\n").chars() {
        if ch == '\n' {
            batch.extend([
                key(VK_SHIFT, KEYBD_EVENT_FLAGS(0)),
                key(VK_RETURN, KEYBD_EVENT_FLAGS(0)),
                key(VK_RETURN, KEYEVENTF_KEYUP),
                key(VK_SHIFT, KEYEVENTF_KEYUP),
            ]);
        } else {
            let mut units = [0u16; 2];
            for unit in ch.encode_utf16(&mut units) {
                batch.push(unicode(*unit, false));
                batch.push(unicode(*unit, true));
            }
        }
        if batch.len() >= 96 {
            flush(&mut batch)?;
        }
    }
    flush(&mut batch)
}

pub mod clipboard {
    use super::*;

    /// Formats backed by GDI handles (not HGLOBAL) that cannot be copied byte-wise.
    /// CF_BITMAP is skipped because Windows synthesizes it back from CF_DIB.
    fn is_gdi_format(format: u32) -> bool {
        matches!(format, 2 | 3 | 9 | 14 | 0x80 | 0x82 | 0x83 | 0x8E)
            || (0x300..=0x3FF).contains(&format)
    }

    const MAX_SNAPSHOT_BYTES: usize = 64 * 1024 * 1024;

    struct Guard;
    impl Drop for Guard {
        fn drop(&mut self) {
            // SAFETY: only constructed after a successful OpenClipboard.
            unsafe {
                let _ = CloseClipboard();
            }
        }
    }

    fn open() -> Result<Guard> {
        for _ in 0..25 {
            // SAFETY: no owner window needed.
            if unsafe { OpenClipboard(None) }.is_ok() {
                return Ok(Guard);
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        Err(anyhow!("the clipboard is busy"))
    }

    pub fn sequence() -> u32 {
        // SAFETY: plain query.
        unsafe { GetClipboardSequenceNumber() }
    }

    pub fn snapshot() -> Result<Vec<(u32, Vec<u8>)>> {
        let _guard = open()?;
        let mut out = Vec::new();
        let mut total = 0usize;
        let mut format = 0u32;
        // SAFETY: clipboard is open; handles are only read between Lock/Unlock.
        unsafe {
            loop {
                format = EnumClipboardFormats(format);
                if format == 0 {
                    break;
                }
                if is_gdi_format(format) {
                    continue;
                }
                let Ok(handle) = GetClipboardData(format) else {
                    continue;
                };
                let global = HGLOBAL(handle.0);
                let size = GlobalSize(global);
                if size == 0 {
                    continue;
                }
                total += size;
                if total > MAX_SNAPSHOT_BYTES {
                    return Err(anyhow!("clipboard too large to preserve"));
                }
                let ptr = GlobalLock(global) as *const u8;
                if ptr.is_null() {
                    continue;
                }
                out.push((format, std::slice::from_raw_parts(ptr, size).to_vec()));
                let _ = GlobalUnlock(global);
            }
        }
        Ok(out)
    }

    unsafe fn put(format: u32, bytes: &[u8]) -> Result<()> {
        let global = GlobalAlloc(GMEM_MOVEABLE, bytes.len().max(1))?;
        let ptr = GlobalLock(global) as *mut u8;
        if ptr.is_null() {
            return Err(anyhow!("GlobalLock failed"));
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr, bytes.len());
        let _ = GlobalUnlock(global);
        // On success the system owns the memory.
        SetClipboardData(format, Some(HANDLE(global.0)))?;
        Ok(())
    }

    fn register(name: &str) -> u32 {
        let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
        // SAFETY: wide is NUL-terminated and outlives the call.
        unsafe { RegisterClipboardFormatW(PCWSTR(wide.as_ptr())) }
    }

    pub fn set_text(text: &str) -> Result<()> {
        let _guard = open()?;
        let mut utf16: Vec<u8> = text
            .encode_utf16()
            .chain(std::iter::once(0))
            .flat_map(|u| u.to_le_bytes())
            .collect();
        utf16.shrink_to_fit();
        // SAFETY: clipboard is open.
        unsafe {
            EmptyClipboard()?;
            put(CF_UNICODETEXT, &utf16)?;
            // Keep transient dictation text out of Win+V history and cloud clipboard sync.
            let _ = put(
                register("ExcludeClipboardContentFromMonitorProcessing"),
                &[0],
            );
            let _ = put(
                register("CanIncludeInClipboardHistory"),
                &0u32.to_le_bytes(),
            );
            let _ = put(register("CanUploadToCloudClipboard"), &0u32.to_le_bytes());
        }
        Ok(())
    }

    pub fn set_plain_text(text: &str) -> Result<()> {
        let _guard = open()?;
        let utf16: Vec<u8> = text
            .encode_utf16()
            .chain(std::iter::once(0))
            .flat_map(|u| u.to_le_bytes())
            .collect();
        // SAFETY: clipboard is open.
        unsafe {
            EmptyClipboard()?;
            put(CF_UNICODETEXT, &utf16)
        }
    }

    pub fn restore(snapshot: &[(u32, Vec<u8>)]) -> Result<()> {
        let _guard = open()?;
        // SAFETY: clipboard is open.
        unsafe {
            EmptyClipboard()?;
            for (format, bytes) in snapshot {
                if let Err(err) = put(*format, bytes) {
                    log::debug!("skipping clipboard format {format}: {err}");
                }
            }
        }
        Ok(())
    }
}
