use std::{ffi::c_void, ptr, sync::OnceLock};

use super::ffi::*;

#[derive(Clone, Copy, Debug, PartialEq)]
#[repr(u32)]
pub enum Axis {
    Horizontal = 1,
    Vertical = 2,
}

#[derive(Clone, Copy, Debug, PartialEq)]
#[repr(u32)]
pub enum Phase {
    Begin = 1,
    Change = 2,
    End = 4,
    Cancel = 8,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Swipe {
    pub axis: Axis,
    pub phase: Phase,
    pub progress: f64,
    pub velocity: f64,
}

type Hid = *mut c_void;
unsafe extern "C" {
    fn dlsym(handle: *mut c_void, name: *const std::ffi::c_char) -> *mut c_void;
    fn mach_absolute_time() -> u64;
    fn CGEventCreate(source: CGEventSourceRef) -> CGEventRef;
}

// macOS 27 reads Dock gestures from an attached HID payload. Resolve the private
// entry points as a group so an OS change can fall back to keyboard shortcuts.
struct Api {
    create: unsafe extern "C" fn(CFAllocatorRef, u32, u64, u32) -> Hid,
    integer: unsafe extern "C" fn(Hid, u32, isize),
    float: unsafe extern "C" fn(Hid, u32, f64),
    phase: unsafe extern "C" fn(Hid, u32),
    append: unsafe extern "C" fn(Hid, Hid, u32),
    attach: unsafe extern "C" fn(CGEventRef, Hid),
}

fn api() -> Option<&'static Api> {
    static API: OnceLock<Option<Api>> = OnceLock::new();
    API.get_or_init(|| {
        if !objc2::available!(macos = 27.0) {
            return None;
        }
        macro_rules! resolve {
            ($name:expr) => {{
                let symbol = unsafe { dlsym(-2isize as *mut c_void, $name.as_ptr()) };
                if symbol.is_null() {
                    return None;
                }
                unsafe { std::mem::transmute::<*mut c_void, _>(symbol) }
            }};
        }
        Some(Api {
            create: resolve!(c"IOHIDEventCreate"),
            integer: resolve!(c"IOHIDEventSetIntegerValue"),
            float: resolve!(c"IOHIDEventSetFloatValue"),
            phase: resolve!(c"IOHIDEventSetPhase"),
            append: resolve!(c"IOHIDEventAppendEvent"),
            attach: resolve!(c"SLEventSetIOHIDEvent"),
        })
    })
    .as_ref()
}

pub fn available() -> bool {
    api().is_some()
}

impl Swipe {
    pub fn post(self) {
        let Some(api) = api() else { return };
        const DOCK: u32 = 23;
        const VELOCITY: u32 = 9;
        const MOTION: u32 = (DOCK << 16) | 1;
        const PROGRESS: u32 = (DOCK << 16) | 2;
        const FLAVOR: u32 = (DOCK << 16) | 5;
        unsafe {
            let time = mach_absolute_time();
            let hid = (api.create)(ptr::null(), DOCK, time, 0);
            if hid.is_null() {
                return;
            }
            (api.integer)(hid, MOTION, self.axis as isize);
            (api.integer)(hid, FLAVOR, 3); // Primary Dock gesture
            (api.float)(hid, PROGRESS, self.progress);
            (api.phase)(hid, self.phase as u32);
            if matches!(self.phase, Phase::End | Phase::Cancel) {
                let velocity = (api.create)(ptr::null(), VELOCITY, time, 0);
                if !velocity.is_null() {
                    let field = (VELOCITY << 16) + (self.axis == Axis::Vertical) as u32;
                    (api.float)(velocity, field, self.velocity);
                    (api.append)(hid, velocity, 0);
                    CFRelease(velocity);
                }
            }
            let event = CGEventCreate(ptr::null());
            if !event.is_null() {
                CGEventSetType(event, 30);
                CGEventSetFlags(event, 0);
                (api.attach)(event, hid);
                CGEventPost(kCGSessionEventTap, event);
                CFRelease(event);
            }
            CFRelease(hid);
        }
    }
}
