use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::ptr;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::config::{AlreadyFrontAction, LauncherActionType, LauncherBinding, MouseButtonAction};
use crate::macos::accessibility::{self, AppToggle};
use crate::macos::ffi::*;

const APP_TOGGLE_COOLDOWN: Duration = Duration::from_millis(250);
static APP_TOGGLE_LOCK: Mutex<()> = Mutex::new(());
static LAST_APP_TOGGLE: Mutex<Option<(String, Instant)>> = Mutex::new(None);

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
        // Keep Quartz's arrow-key identity bits without inheriting unrelated held modifiers.
        let arrow_flags = if (123..=126).contains(&key_code) {
            CGEventGetFlags(ev) & (kCGEventFlagMaskNumericPad | kCGEventFlagMaskSecondaryFn)
        } else {
            0
        };
        CGEventSetFlags(ev, flags | arrow_flags);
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
                let child = {
                    // Serialize app toggles: `open` is slower than a key press, so a rapid second press
                    // would otherwise see the app already frontmost and hide it right after it appeared.
                    let _guard = APP_TOGGLE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
                    {
                        let mut last = LAST_APP_TOGGLE.lock().unwrap_or_else(|e| e.into_inner());
                        if last
                            .as_ref()
                            .is_some_and(|(t, at)| *t == target && at.elapsed() < APP_TOGGLE_COOLDOWN)
                        {
                            return;
                        }
                        *last = Some((target.clone(), Instant::now()));
                    }

                    let mut candidates = vec![target.clone()];
                    if target.starts_with('/') && target.ends_with(".app") {
                        if let Some(bid) = accessibility::read_app_bundle_id(Path::new(&target)) {
                            candidates.push(bid);
                        }
                    } else if let Some(stem) = target.strip_suffix(".app") {
                        candidates.push(stem.to_owned());
                    }
                    match accessibility::toggle_running_app(
                        &candidates,
                        already_front == AlreadyFrontAction::Hide,
                    ) {
                        AppToggle::Hidden | AppToggle::Restored | AppToggle::Kept => return,
                        AppToggle::NotRunning | AppToggle::Background => {}
                    }
                    if target.starts_with('/') || target.ends_with(".app") {
                        spawn_null_stdio(Command::new("open").arg("-a").arg(&target))
                    } else if target.contains('.') {
                        // Bundle identifier (e.g. com.apple.Safari)
                        spawn_null_stdio(Command::new("open").args(["-b", &target]))
                    } else {
                        spawn_null_stdio(Command::new("open").args(["-a", &target]))
                    }
                };
                reap_child(child);
            }
            LauncherActionType::Url => {
                let url = if target.contains("://") {
                    target
                } else {
                    format!("https://{target}")
                };
                reap_child(spawn_null_stdio(Command::new("open").arg(&url)));
            }
            LauncherActionType::Folder => {
                let expanded = expand_tilde(&target);
                reap_child(spawn_null_stdio(Command::new("open").arg(&expanded)));
            }
            LauncherActionType::Command => {
                reap_child(spawn_null_stdio(Command::new("/bin/zsh").args(["-lc", &target])));
            }
            LauncherActionType::Group => {}
        }
    });
}

fn spawn_null_stdio(cmd: &mut Command) -> Option<Child> {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .ok()
}

fn reap_child(child: Option<Child>) {
    if let Some(mut child) = child {
        let _ = child.wait();
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    unsafe extern "C" {
        fn waitpid(pid: i32, status: *mut i32, options: i32) -> i32;
    }

    #[test]
    fn reap_child_reclaims_exited_process_without_leaving_zombie() {
        const WNOHANG: i32 = 1;
        let child = spawn_null_stdio(&mut Command::new("/usr/bin/true")).expect("spawn /usr/bin/true");
        let pid = child.id() as i32;
        reap_child(Some(child));

        let mut status: i32 = 0;
        let res = unsafe { waitpid(pid, &mut status, WNOHANG) };
        assert_eq!(res, -1, "reaped child pid {pid} must not remain waitable as a zombie");
    }
}
