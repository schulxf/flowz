//! Global push-to-talk hotkey through a low-level keyboard hook (WH_KEYBOARD_LL).
//!
//! Differences from v1:
//! - Any combination (1–4 keys) instead of a hard-coded Ctrl+Win.
//! - Modifier keys are never swallowed. v1 suppressed Ctrl/Win key-ups, which left
//!   Windows believing Ctrl was still held. To stop a lone Win/Alt release from
//!   opening the Start menu or a menu bar we inject an unassigned "mask" key instead,
//!   the same technique AutoHotkey uses.
//! - Injected events (including our own Ctrl+V) are ignored for state tracking.
//! - Stuck-key protection via GetAsyncKeyState, because the hook never sees key-ups
//!   that happen while an elevated window has focus.

use std::collections::BTreeSet;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::OnceLock;

use crossbeam_channel::Sender;
use parking_lot::Mutex;
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS,
    KEYEVENTF_KEYUP, VIRTUAL_KEY,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, PostThreadMessageW, SetWindowsHookExW,
    TranslateMessage, UnhookWindowsHookEx, KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG, WH_KEYBOARD_LL,
    WM_KEYDOWN, WM_KEYUP, WM_QUIT, WM_SYSKEYDOWN, WM_SYSKEYUP,
};

pub const VK_SHIFT: u32 = 0x10;
pub const VK_CONTROL: u32 = 0x11;
pub const VK_MENU: u32 = 0x12;
pub const VK_ESCAPE: u32 = 0x1B;
pub const VK_LWIN: u32 = 0x5B;
pub const VK_RWIN: u32 = 0x5C;
/// Unassigned virtual key used to "mask" a Win/Alt release.
const VK_MASK: u16 = 0xE8;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HotkeyEvent {
    Down,
    Up,
    /// Another key was pressed while the combo was held (e.g. Ctrl+Win+D).
    Interrupted,
    /// Esc while a dictation is active.
    Cancel,
    Capture {
        keys: Vec<u32>,
        done: bool,
    },
}

struct State {
    combo: Vec<u32>,
    pressed: BTreeSet<u32>,
    active: bool,
    /// Non-modifier combo keys we swallowed on key-down and must also swallow on key-up.
    swallowed: BTreeSet<u32>,
    capture_seen: BTreeSet<u32>,
}

struct Hook {
    state: Mutex<State>,
    tx: Sender<HotkeyEvent>,
    capture: AtomicBool,
    /// Set by the engine while a dictation is active, so Esc can cancel it.
    dictating: AtomicBool,
    thread_id: AtomicU32,
}

static HOOK: OnceLock<Hook> = OnceLock::new();

/// Normalize left/right variants to the generic modifier code.
pub fn generic(vk: u32) -> u32 {
    match vk {
        0xA0 | 0xA1 => VK_SHIFT,
        0xA2 | 0xA3 => VK_CONTROL,
        0xA4 | 0xA5 => VK_MENU,
        VK_RWIN => VK_LWIN,
        other => other,
    }
}

pub fn is_modifier(vk: u32) -> bool {
    matches!(generic(vk), VK_SHIFT | VK_CONTROL | VK_MENU | VK_LWIN)
}

fn combo_satisfied(combo: &[u32], pressed: &BTreeSet<u32>) -> bool {
    !combo.is_empty()
        && combo
            .iter()
            .all(|k| pressed.iter().any(|p| generic(*p) == *k))
}

fn key_is_down(vk: u32) -> bool {
    // SAFETY: plain Win32 query with no pointers.
    unsafe { (GetAsyncKeyState(vk as i32) as u16 & 0x8000) != 0 }
}

/// True when every key of the combo is physically held right now.
pub fn combo_physically_held() -> bool {
    let Some(hook) = HOOK.get() else { return false };
    let combo = hook.state.lock().combo.clone();
    combo.iter().all(|k| match *k {
        VK_CONTROL => key_is_down(0xA2) || key_is_down(0xA3) || key_is_down(VK_CONTROL),
        VK_MENU => key_is_down(0xA4) || key_is_down(0xA5) || key_is_down(VK_MENU),
        VK_SHIFT => key_is_down(0xA0) || key_is_down(0xA1) || key_is_down(VK_SHIFT),
        VK_LWIN => key_is_down(VK_LWIN) || key_is_down(VK_RWIN),
        other => key_is_down(other),
    })
}

/// Clear any stale "held" state (used when the engine detects a missed key-up).
pub fn reset_pressed() {
    if let Some(hook) = HOOK.get() {
        let mut s = hook.state.lock();
        s.pressed.retain(|vk| key_is_down(*vk));
        s.active = false;
    }
}

fn send_mask_key() {
    let make = |flags: KEYBD_EVENT_FLAGS| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(VK_MASK),
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    let inputs = [make(KEYBD_EVENT_FLAGS(0)), make(KEYEVENTF_KEYUP)];
    // SAFETY: inputs is a valid slice of INPUT structs for the duration of the call.
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

unsafe extern "system" fn hook_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        if let Some(hook) = HOOK.get() {
            // SAFETY: for WH_KEYBOARD_LL, lparam points to a KBDLLHOOKSTRUCT.
            let info = &*(lparam.0 as *const KBDLLHOOKSTRUCT);
            if (info.flags & LLKHF_INJECTED).0 == 0 && handle(hook, wparam.0 as u32, info.vkCode) {
                return LRESULT(1);
            }
        }
    }
    CallNextHookEx(None, code, wparam, lparam)
}

/// Returns true when the event must be swallowed.
fn handle(hook: &Hook, msg: u32, vk: u32) -> bool {
    let is_down = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
    let is_up = msg == WM_KEYUP || msg == WM_SYSKEYUP;
    if !is_down && !is_up {
        return false;
    }

    if hook.capture.load(Ordering::Relaxed) {
        let mut s = hook.state.lock();
        if is_down {
            if vk == VK_ESCAPE && s.pressed.is_empty() {
                hook.capture.store(false, Ordering::Relaxed);
                s.capture_seen.clear();
                let _ = hook.tx.send(HotkeyEvent::Capture {
                    keys: Vec::new(),
                    done: true,
                });
                return true;
            }
            s.pressed.insert(vk);
            s.capture_seen.insert(generic(vk));
        } else {
            s.pressed.remove(&vk);
        }
        let done = s.pressed.is_empty() && !s.capture_seen.is_empty();
        let mut keys: Vec<u32> = s.capture_seen.iter().copied().collect();
        // Modifiers first, then the main key — matches how combos are written.
        keys.sort_by_key(|k| (!is_modifier(*k), *k));
        if done {
            hook.capture.store(false, Ordering::Relaxed);
            s.capture_seen.clear();
        }
        let _ = hook.tx.send(HotkeyEvent::Capture { keys, done });
        // Swallow everything while capturing so the combo does not trigger anything.
        return true;
    }

    if vk == VK_ESCAPE && is_down && hook.dictating.load(Ordering::Relaxed) {
        let _ = hook.tx.send(HotkeyEvent::Cancel);
        return true;
    }

    let mut s = hook.state.lock();
    if is_down {
        // Drop keys whose key-up we missed (e.g. released over an elevated window).
        s.pressed.retain(|k| *k == vk || key_is_down(*k));
        s.pressed.insert(vk);
    } else {
        s.pressed.remove(&vk);
    }

    let in_combo = s.combo.contains(&generic(vk));
    let satisfied = combo_satisfied(&s.combo, &s.pressed);
    let mut swallow = false;

    if !s.active && satisfied && is_down {
        s.active = true;
        let combo_has_win_or_alt = s.combo.iter().any(|k| *k == VK_LWIN || *k == VK_MENU);
        let _ = hook.tx.send(HotkeyEvent::Down);
        if combo_has_win_or_alt {
            send_mask_key();
        }
    } else if s.active && !satisfied {
        s.active = false;
        let _ = hook.tx.send(HotkeyEvent::Up);
    } else if s.active && is_down && !in_combo {
        let _ = hook.tx.send(HotkeyEvent::Interrupted);
    }

    // Swallow the non-modifier part of the combo (e.g. Space in Ctrl+Shift+Space)
    // so it does not also reach the focused app.
    if in_combo && !is_modifier(vk) {
        if is_down && (s.active || satisfied) {
            s.swallowed.insert(vk);
            swallow = true;
        } else if is_up && s.swallowed.remove(&vk) {
            swallow = true;
        }
    }
    // Auto-repeat of a held Win/Alt while active: keep masking so no menu opens.
    if s.active && is_down && (generic(vk) == VK_LWIN || generic(vk) == VK_MENU) {
        send_mask_key();
    }
    swallow
}

pub fn set_combo(combo: Vec<u32>) {
    if let Some(hook) = HOOK.get() {
        let mut s = hook.state.lock();
        s.combo = combo.into_iter().map(generic).collect();
        s.active = false;
    }
}

pub fn set_dictating(active: bool) {
    if let Some(hook) = HOOK.get() {
        hook.dictating.store(active, Ordering::Relaxed);
    }
}

pub fn start_capture() {
    if let Some(hook) = HOOK.get() {
        let mut s = hook.state.lock();
        s.capture_seen.clear();
        s.pressed.clear();
        s.active = false;
        hook.capture.store(true, Ordering::Relaxed);
    }
}

pub fn cancel_capture() {
    if let Some(hook) = HOOK.get() {
        hook.capture.store(false, Ordering::Relaxed);
        hook.state.lock().capture_seen.clear();
    }
}

/// Install the hook on its own thread (it needs a message loop) and start reporting events.
pub fn install(combo: Vec<u32>, tx: Sender<HotkeyEvent>) -> anyhow::Result<()> {
    let hook = Hook {
        state: Mutex::new(State {
            combo: combo.into_iter().map(generic).collect(),
            pressed: BTreeSet::new(),
            active: false,
            swallowed: BTreeSet::new(),
            capture_seen: BTreeSet::new(),
        }),
        tx,
        capture: AtomicBool::new(false),
        dictating: AtomicBool::new(false),
        thread_id: AtomicU32::new(0),
    };
    HOOK.set(hook)
        .map_err(|_| anyhow::anyhow!("hotkey hook already installed"))?;

    let (ready_tx, ready_rx) = crossbeam_channel::bounded::<anyhow::Result<()>>(1);
    std::thread::Builder::new()
        .name("flowz-hotkey".into())
        .spawn(move || {
            // SAFETY: standard hook installation + message loop on this thread.
            unsafe {
                let module = GetModuleHandleW(None).ok();
                let handle = match SetWindowsHookExW(
                    WH_KEYBOARD_LL,
                    Some(hook_proc),
                    module.map(Into::into),
                    0,
                ) {
                    Ok(h) => h,
                    Err(e) => {
                        let _ =
                            ready_tx.send(Err(anyhow::anyhow!("SetWindowsHookExW failed: {e}")));
                        return;
                    }
                };
                if let Some(h) = HOOK.get() {
                    h.thread_id.store(GetCurrentThreadId(), Ordering::Relaxed);
                }
                let _ = ready_tx.send(Ok(()));
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
                let _ = UnhookWindowsHookEx(handle);
            }
        })?;
    ready_rx.recv()?
}

pub fn uninstall() {
    if let Some(hook) = HOOK.get() {
        let id = hook.thread_id.load(Ordering::Relaxed);
        if id != 0 {
            // SAFETY: posting WM_QUIT to our own hook thread.
            unsafe {
                let _ = PostThreadMessageW(id, WM_QUIT, WPARAM(0), LPARAM(0));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generic_modifiers() {
        assert_eq!(generic(0xA2), VK_CONTROL);
        assert_eq!(generic(VK_RWIN), VK_LWIN);
        assert_eq!(generic(0x41), 0x41);
        assert!(is_modifier(0xA5));
        assert!(!is_modifier(0x20));
    }

    #[test]
    fn combo_matching_accepts_either_side() {
        let combo = vec![VK_CONTROL, VK_LWIN];
        let pressed: BTreeSet<u32> = [0xA3, VK_RWIN].into_iter().collect();
        assert!(combo_satisfied(&combo, &pressed));
        let partial: BTreeSet<u32> = [0xA3].into_iter().collect();
        assert!(!combo_satisfied(&combo, &partial));
        assert!(!combo_satisfied(&[], &pressed));
    }
}
