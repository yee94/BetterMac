use std::sync::Mutex;

use crate::macos::ffi::*;

const HID_MOUSE_ACCEL_KEY: &str = "HIDMouseAcceleration";

/// Manages macOS IOKit mouse pointer acceleration override and clean restoration.
#[derive(Default)]
pub struct PointerController {
    saved_accel: Mutex<Option<f64>>,
    overridden: Mutex<bool>,
}

impl PointerController {
    /// Apply pointer acceleration & speed policy via IOKit HID system interface.
    pub fn apply(&self, enabled: bool, disable_accel: bool, pointer_speed: f64) -> bool {
        let should_override = enabled && (disable_accel || (pointer_speed - 1.0).abs() > 0.02);

        if !should_override {
            self.restore();
            return false;
        }

        let Some(conn) = open_hid_system() else {
            return false;
        };

        // Snapshot user's original system acceleration once before mutating.
        if let Ok(mut saved) = self.saved_accel.lock() {
            if saved.is_none() {
                if let Some(current) = get_mouse_accel(conn) {
                    *saved = Some(current);
                }
            }
        }

        // macOS IOKit convention: -1.0 disables pointer acceleration curve;
        // positive values scale pointer tracking speed (typical macOS range 0.0 .. 3.0).
        let target = if disable_accel {
            -1.0
        } else {
            let base = self
                .saved_accel
                .lock()
                .ok()
                .and_then(|g| *g)
                .filter(|v| *v > 0.0)
                .unwrap_or(0.875);
            (base * pointer_speed).clamp(0.1, 3.0)
        };

        let ok = set_mouse_accel(conn, target);
        unsafe { IOServiceClose(conn) };

        if let Ok(mut flag) = self.overridden.lock() {
            *flag = ok;
        }
        ok
    }

    /// Restore user's original macOS mouse acceleration curve.
    pub fn restore(&self) {
        let was_overridden = self.overridden.lock().map(|g| *g).unwrap_or(false);
        if !was_overridden {
            return;
        }
        let original = self
            .saved_accel
            .lock()
            .ok()
            .and_then(|g| *g)
            .unwrap_or(0.875);

        if let Some(conn) = open_hid_system() {
            let _ = set_mouse_accel(conn, original);
            unsafe { IOServiceClose(conn) };
        }
        if let Ok(mut flag) = self.overridden.lock() {
            *flag = false;
        }
    }

    pub fn is_overridden(&self) -> bool {
        self.overridden.lock().map(|g| *g).unwrap_or(false)
    }
}

fn open_hid_system() -> Option<io_connect_t> {
    unsafe {
        let matching = IOServiceMatching(c"IOHIDSystem".as_ptr());
        if matching.is_null() {
            return None;
        }
        let mut iter: io_iterator_t = 0;
        let kr = IOServiceGetMatchingServices(0, matching, &mut iter);
        if kr != 0 {
            return None;
        }
        let service = IOIteratorNext(iter);
        IOObjectRelease(iter);
        if service == 0 {
            return None;
        }
        let mut conn: io_connect_t = 0;
        let open_kr = IOServiceOpen(service, mach_task_self(), 1, &mut conn);
        IOObjectRelease(service);
        if open_kr != 0 {
            return None;
        }
        Some(conn)
    }
}

fn get_mouse_accel(conn: io_connect_t) -> Option<f64> {
    let key = CfStr::new(HID_MOUSE_ACCEL_KEY);
    let mut val = 0.0_f64;
    let kr = unsafe { IOHIDGetAccelerationWithKey(conn, key.0, &mut val) };
    (kr == 0).then_some(val)
}

fn set_mouse_accel(conn: io_connect_t, val: f64) -> bool {
    let key = CfStr::new(HID_MOUSE_ACCEL_KEY);
    unsafe { IOHIDSetAccelerationWithKey(conn, key.0, val) == 0 }
}
