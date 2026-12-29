use super::accessibility;
use super::ffi::*;
use crate::config::WindowConfig;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};

unsafe extern "C" {
    fn BMConfigurePreview(keyboard: bool, dock: bool, excluded: *const u8, length: usize);
    fn BMPreviewKey(code: u16, reverse: bool);
    fn BMPreviewFinish(commit: bool);
    fn BMPreviewPointer(kind: CGEventType, x: f64, y: f64);
    fn BMSetPreviewStrings(
        minimized: *const std::ffi::c_char,
        untitled: *const std::ffi::c_char,
        close_label: *const std::ffi::c_char,
        minimize_label: *const std::ffi::c_char,
    );
}

pub fn set_preview_strings(strings: &crate::i18n::NativeLocalizedStrings) {
    let minimized = std::ffi::CString::new(strings.preview_minimized.as_str()).ok();
    let untitled = std::ffi::CString::new(strings.preview_untitled_window.as_str()).ok();
    let close_label = std::ffi::CString::new(strings.preview_close_window.as_str()).ok();
    let minimize_label = std::ffi::CString::new(strings.preview_minimize_window.as_str()).ok();
    unsafe {
        BMSetPreviewStrings(
            minimized.as_ref().map_or(std::ptr::null(), |s| s.as_ptr()),
            untitled.as_ref().map_or(std::ptr::null(), |s| s.as_ptr()),
            close_label
                .as_ref()
                .map_or(std::ptr::null(), |s| s.as_ptr()),
            minimize_label
                .as_ref()
                .map_or(std::ptr::null(), |s| s.as_ptr()),
        );
    }
}

const TAB: u16 = 48;
const GRAVE: u16 = 50;
const ESCAPE: u16 = 53;
const RETURN: u16 = 36;

// Only these eight keys can be consumed. Track their releases independently of
// Command: users often release Command first, or cancel with Esc while holding Tab.
fn key_bit(code: u16) -> u8 {
    match code {
        TAB => 1,
        GRAVE => 2,
        ESCAPE => 4,
        RETURN => 8,
        123..=126 => 16 << (code - 123),
        _ => 0,
    }
}

#[derive(Debug, PartialEq)]
enum Action {
    Pass,
    Swallow,
    Step(u16, bool),
    Finish(bool),
}

#[derive(Default)]
pub(super) struct PreviewInput {
    active: AtomicBool,
    swallowed: AtomicU8,
}

impl PreviewInput {
    pub fn configure(&self, window: &WindowConfig, enabled: bool) {
        self.active.store(false, Ordering::Release);
        let excluded = serde_json::to_vec(&window.excluded_apps).unwrap_or_default();
        // BMConfigurePreview copies the bytes before returning.
        unsafe {
            BMConfigurePreview(
                enabled && window.switcher_enabled,
                enabled && window.dock_preview_enabled,
                excluded.as_ptr(),
                excluded.len(),
            );
        }
    }

    pub fn cancel(&self) {
        self.active.store(false, Ordering::Release);
        unsafe { BMPreviewFinish(false) };
    }

    pub fn reset(&self) {
        self.swallowed.store(0, Ordering::Release);
        self.cancel();
    }

    pub fn pointer(&self, kind: CGEventType, event: CGEventRef) {
        let point = unsafe { CGEventGetLocation(event) };
        unsafe { BMPreviewPointer(kind, point.x, point.y) };
    }

    pub fn flags_changed(&self, event: CGEventRef) {
        if self.active.load(Ordering::Relaxed)
            && unsafe { CGEventGetFlags(event) } & kCGEventFlagMaskCommand == 0
            && self.active.swap(false, Ordering::AcqRel)
        {
            unsafe { BMPreviewFinish(true) };
        }
    }

    fn key_down(&self, code: u16, flags: u64, repeat: bool, excluded: &[String]) -> Action {
        let active = self.active.load(Ordering::Acquire);
        let modifiers =
            kCGEventFlagMaskCommand | kCGEventFlagMaskControl | kCGEventFlagMaskAlternate;
        let command = flags & modifiers == kCGEventFlagMaskCommand;
        let bit = key_bit(code);
        if repeat && !active && bit & self.swallowed.load(Ordering::Relaxed) != 0 {
            return Action::Swallow;
        }
        let action = match code {
            TAB | GRAVE if command && flags & kCGEventFlagMaskSecondaryFn == 0 => {
                if !active
                    && (repeat
                        || (!excluded.is_empty()
                            && accessibility::frontmost_bundle_id()
                                .is_some_and(|id| excluded.contains(&id))))
                {
                    return Action::Pass;
                }
                self.active.store(true, Ordering::Release);
                Action::Step(code, flags & kCGEventFlagMaskShift != 0)
            }
            123..=126 if active && command => Action::Step(code, false),
            ESCAPE | RETURN if active => {
                self.active.store(false, Ordering::Release);
                Action::Finish(code == RETURN)
            }
            _ => return Action::Pass,
        };
        self.swallowed.fetch_or(bit, Ordering::Relaxed);
        action
    }

    fn key_up(&self, code: u16) -> bool {
        let bit = key_bit(code);
        bit != 0 && self.swallowed.fetch_and(!bit, Ordering::Relaxed) & bit != 0
    }

    pub fn handle_key(
        &self,
        kind: CGEventType,
        event: CGEventRef,
        window: &WindowConfig,
        recording: bool,
    ) -> bool {
        if kind == kCGEventKeyUp {
            return self.swallowed.load(Ordering::Relaxed) != 0
                && self.key_up(unsafe {
                    CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode)
                } as u16);
        }
        if !window.switcher_enabled || recording {
            return false;
        }
        let flags = unsafe { CGEventGetFlags(event) };
        if flags & kCGEventFlagMaskCommand == 0 && !self.active.load(Ordering::Relaxed) {
            return false;
        }
        let code = unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } as u16;
        if key_bit(code) == 0 {
            if self.active.load(Ordering::Relaxed) {
                self.cancel();
            }
            return false;
        }
        let repeat = unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventAutorepeat) } != 0;
        match self.key_down(code, flags, repeat, &window.excluded_apps) {
            Action::Pass => return false,
            Action::Swallow => (),
            Action::Step(key, reverse) => unsafe { BMPreviewKey(key, reverse) },
            Action::Finish(commit) => unsafe { BMPreviewFinish(commit) },
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const CMD: u64 = kCGEventFlagMaskCommand;

    #[test]
    fn switcher_passes_ime_input_and_shortcut_recording_through_unchanged() {
        let input = PreviewInput::default();
        let mut cfg = WindowConfig::default();
        for (code, flags, enabled, recording) in [
            (TAB, CMD, false, false),
            (GRAVE, CMD, true, true),
            (TAB, CMD, true, true),
            (31, 0, true, false),
            (49, 0, true, false),
            (13, 0, true, false),
            (49, CMD, true, false),
            (49, kCGEventFlagMaskControl, true, false),
            (GRAVE, 0, true, false),
            (TAB, 0, true, false),
        ] {
            cfg.switcher_enabled = enabled;
            for kind in [kCGEventKeyDown, kCGEventKeyUp] {
                unsafe {
                    let event =
                        CGEventCreateKeyboardEvent(std::ptr::null(), code, kind == kCGEventKeyDown);
                    assert!(!event.is_null());
                    CGEventSetFlags(event, flags);
                    assert!(!input.handle_key(kind, event, &cfg, recording));
                    assert_eq!(CGEventGetFlags(event), flags);
                    CFRelease(event as CFTypeRef);
                }
            }
        }
        assert!(!input.active.load(Ordering::Relaxed));
        assert_eq!(input.swallowed.load(Ordering::Relaxed), 0);
    }

    #[test]
    fn both_scopes_and_reverse_cycle_capture_only_their_own_keys() {
        let input = PreviewInput::default();
        for key in [TAB, GRAVE] {
            for flags in [
                0,
                kCGEventFlagMaskShift,
                CMD | kCGEventFlagMaskAlternate,
                CMD | kCGEventFlagMaskControl,
            ] {
                assert_eq!(input.key_down(key, flags, false, &[]), Action::Pass);
                assert!(!input.key_up(key));
            }
            assert_eq!(
                input.key_down(key, CMD, false, &[]),
                Action::Step(key, false)
            );
            assert_eq!(
                input.key_down(key, CMD | kCGEventFlagMaskShift, false, &[]),
                Action::Step(key, true)
            );
            assert_eq!(
                input.key_down(125, CMD | kCGEventFlagMaskSecondaryFn, false, &[]),
                Action::Step(125, false)
            );
            assert_eq!(
                input.key_down(ESCAPE, CMD, false, &[]),
                Action::Finish(false)
            );
            assert_eq!(input.key_down(key, CMD, true, &[]), Action::Swallow);
            assert_eq!(input.key_down(125, CMD, false, &[]), Action::Pass);
            for code in [ESCAPE, key, 125] {
                assert!(input.key_up(code));
                assert!(!input.key_up(code));
            }
        }
    }
}
