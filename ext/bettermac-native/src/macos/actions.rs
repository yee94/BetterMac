use std::path::Path;
use std::process::Command;
use std::ptr;

use crate::config::{AlreadyFrontAction, LauncherActionType, LauncherBinding, MouseButtonAction};
use crate::macos::accessibility;
use crate::macos::ffi::*;

/// Dispatch a macOS action for a remapped mouse button (side buttons / middle button).
pub fn perform_button_action(action: MouseButtonAction) {
    match action {
        MouseButtonAction::Default | MouseButtonAction::Disabled => {}
        // Universal Back: Cmd + [ (keyCode 33)
        MouseButtonAction::Back => post_key_chord(33, kCGEventFlagMaskCommand),
        // Universal Forward: Cmd + ] (keyCode 30)
        MouseButtonAction::Forward => post_key_chord(30, kCGEventFlagMaskCommand),
        // Mission Control: Ctrl + Up Arrow (keyCode 126)
        MouseButtonAction::MissionControl => post_key_chord(126, kCGEventFlagMaskControl),
        // Previous Space: Ctrl + Left Arrow (keyCode 123)
        MouseButtonAction::SpaceLeft => post_key_chord(123, kCGEventFlagMaskControl),
        // Next Space: Ctrl + Right Arrow (keyCode 124)
        MouseButtonAction::SpaceRight => post_key_chord(124, kCGEventFlagMaskControl),
        // App Exposé: Ctrl + Down Arrow (keyCode 125)
        MouseButtonAction::AppExpose => post_key_chord(125, kCGEventFlagMaskControl),
        // Show Desktop: F11 (keyCode 103)
        MouseButtonAction::ShowDesktop => post_key_chord(103, 0),
    }
}

/// Emit a single synthetic key down or up event tagged so BetterMac's CGEventTap ignores it.
pub fn post_single_key(key_code: CGKeyCode, key_down: bool, flags: CGEventFlags) {
    unsafe {
        let ev = CGEventCreateKeyboardEvent(ptr::null(), key_code, key_down);
        if ev.is_null() {
            return;
        }
        CGEventSetFlags(ev, flags);
        CGEventSetIntegerValueField(ev, kCGEventSourceUserData, BETTERMAC_EVENT_USER_DATA);
        CGEventPost(kCGHIDEventTap, ev);
        CFRelease(ev as CFTypeRef);
    }
}

/// Execute a quick-launcher binding asynchronously so the CGEventTap never blocks.
pub fn execute_launcher_binding(binding: LauncherBinding, already_front: AlreadyFrontAction) {
    if binding.action_type == LauncherActionType::Group {
        return;
    }
    std::thread::spawn(move || {
        let target = binding.target.trim().to_owned();
        if target.is_empty() {
            return;
        }

        match binding.action_type {
            LauncherActionType::App => {
                if already_front == AlreadyFrontAction::Hide {
                    let mut candidates = vec![target.clone()];
                    if target.starts_with('/') && target.ends_with(".app") {
                        if let Some(bid) = accessibility::read_app_bundle_id(Path::new(&target)) {
                            candidates.push(bid);
                        }
                    } else if let Some(stem) = target.strip_suffix(".app") {
                        candidates.push(stem.to_owned());
                    }
                    if candidates
                        .iter()
                        .any(|c| accessibility::hide_if_frontmost(c))
                    {
                        return;
                    }
                }
                if target.starts_with('/') || target.ends_with(".app") {
                    let _ = Command::new("open").arg("-a").arg(&target).spawn();
                } else if target.contains('.') {
                    // Bundle identifier (e.g. com.apple.Safari)
                    let _ = Command::new("open").args(["-b", &target]).spawn();
                } else {
                    let _ = Command::new("open").args(["-a", &target]).spawn();
                }
            }
            LauncherActionType::Url => {
                let url = if target.contains("://") {
                    target
                } else {
                    format!("https://{target}")
                };
                let _ = Command::new("open").arg(&url).spawn();
            }
            LauncherActionType::Folder => {
                let expanded = expand_tilde(&target);
                let _ = Command::new("open").arg(&expanded).spawn();
            }
            LauncherActionType::Command => {
                let _ = Command::new("/bin/zsh").args(["-lc", &target]).spawn();
            }
            LauncherActionType::Group => {}
        }
    });
}

fn expand_tilde(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix("~/") {
        if let Some(home) = std::env::var_os("HOME") {
            return std::path::PathBuf::from(home)
                .join(rest)
                .to_string_lossy()
                .into_owned();
        }
    } else if raw == "~" {
        if let Some(home) = std::env::var_os("HOME") {
            return home.to_string_lossy().into_owned();
        }
    }
    raw.to_owned()
}

fn post_key_chord(key_code: CGKeyCode, flags: CGEventFlags) {
    post_single_key(key_code, true, flags);
    post_single_key(key_code, false, flags);
}
