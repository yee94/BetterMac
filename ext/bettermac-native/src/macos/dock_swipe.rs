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
    pub origin: CGPoint,
}

/// Display dimensions and Space count used to keep horizontal Space transitions 1:1 with pointer displacement.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DisplayMetrics {
    pub width: f64,
    pub height: f64,
    pub spaces_count: usize,
}

impl Default for DisplayMetrics {
    fn default() -> Self {
        Self {
            width: 1920.0,
            height: 1080.0,
            spaces_count: 2,
        }
    }
}

impl DisplayMetrics {
    /// Progress span for shifting by one full Space on macOS Dock.
    /// For N Spaces on a display, one full Space stride (`width + 64pt` separator) maps to
    /// `1.0 + 1.0 / (N - 1)` progress units (`2.0` when `N <= 2`).
    pub fn one_space_progress(self) -> f64 {
        if self.spaces_count <= 1 {
            2.0
        } else {
            1.0 + 1.0 / (self.spaces_count as f64 - 1.0)
        }
    }

    /// Horizontal progress delta per screen point of pointer movement for exact 1:1 displacement.
    pub fn horizontal_scale(self) -> f64 {
        const SPACE_SEPARATOR_PT: f64 = 64.0;
        self.one_space_progress() / (self.width.max(320.0) + SPACE_SEPARATOR_PT)
    }

    /// Vertical progress delta per screen point of pointer movement for Mission Control / App Exposé.
    pub fn vertical_scale(self) -> f64 {
        1.0 / self.height.max(320.0)
    }

    /// Upper bound for clamped horizontal progress so multi-space swipes never stall prematurely.
    pub fn max_horizontal_progress(self) -> f64 {
        (self.spaces_count.max(2) as f64) * self.one_space_progress()
    }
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

struct SpacesApi {
    main_connection: unsafe extern "C" fn() -> i32,
    copy_managed_display_spaces: unsafe extern "C" fn(i32) -> CFTypeRef,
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

fn spaces_api() -> Option<&'static SpacesApi> {
    static API: OnceLock<Option<SpacesApi>> = OnceLock::new();
    API.get_or_init(|| {
        macro_rules! resolve {
            ($name:expr) => {{
                let symbol = unsafe { dlsym(-2isize as *mut c_void, $name.as_ptr()) };
                if symbol.is_null() {
                    return None;
                }
                unsafe { std::mem::transmute::<*mut c_void, _>(symbol) }
            }};
        }
        Some(SpacesApi {
            main_connection: resolve!(c"CGSMainConnectionID"),
            copy_managed_display_spaces: resolve!(c"CGSCopyManagedDisplaySpaces"),
        })
    })
    .as_ref()
}

pub fn available() -> bool {
    if objc2::available!(macos = 27.0) {
        api().is_some()
    } else {
        true
    }
}

/// Resolve the display bounds and managed Space count for the display containing `point`.
pub fn display_metrics_at(point: CGPoint) -> DisplayMetrics {
    let (display_id, bounds) = display_containing(point);
    let spaces_count = managed_spaces_count(display_id).unwrap_or(2).max(1);
    DisplayMetrics {
        width: bounds.size.width.max(320.0),
        height: bounds.size.height.max(320.0),
        spaces_count,
    }
}

fn display_containing(point: CGPoint) -> (CGDirectDisplayID, CGRect) {
    unsafe {
        let mut displays = [0_u32; 16];
        let mut count: u32 = 0;
        if CGGetActiveDisplayList(displays.len() as u32, displays.as_mut_ptr(), &mut count) == 0 {
            for &id in &displays[..(count as usize).min(displays.len())] {
                let bounds = CGDisplayBounds(id);
                if point.x >= bounds.origin.x
                    && point.x < bounds.origin.x + bounds.size.width
                    && point.y >= bounds.origin.y
                    && point.y < bounds.origin.y + bounds.size.height
                {
                    return (id, bounds);
                }
            }
        }
        let main = CGMainDisplayID();
        (main, CGDisplayBounds(main))
    }
}

fn display_uuid_string(display_id: CGDirectDisplayID) -> Option<String> {
    unsafe {
        let uuid = CGDisplayCreateUUIDFromDisplayID(display_id);
        if uuid.is_null() {
            return None;
        }
        let cf_str = CFUUIDCreateString(ptr::null(), uuid);
        CFRelease(uuid);
        if cf_str.is_null() {
            return None;
        }
        let res = cf_string_to_rust(cf_str);
        CFRelease(cf_str);
        res
    }
}

fn managed_spaces_count(display_id: CGDirectDisplayID) -> Option<usize> {
    let api = spaces_api()?;
    let target_uuid = display_uuid_string(display_id);
    unsafe {
        let cid = (api.main_connection)();
        let list = (api.copy_managed_display_spaces)(cid);
        if list.is_null() {
            return None;
        }
        if CFGetTypeID(list) != CFArrayGetTypeID() {
            CFRelease(list);
            return None;
        }

        let key_display = CfStr::new("Display Identifier");
        let key_spaces = CfStr::new("Spaces");
        let count = CFArrayGetCount(list);
        let mut fallback: Option<usize> = None;
        let mut matched: Option<usize> = None;

        for idx in 0..count {
            let entry = CFArrayGetValueAtIndex(list, idx);
            if entry.is_null() || CFGetTypeID(entry) != CFDictionaryGetTypeID() {
                continue;
            }
            let spaces = CFDictionaryGetValue(entry, key_spaces.0);
            if spaces.is_null() || CFGetTypeID(spaces) != CFArrayGetTypeID() {
                continue;
            }
            let spaces_len = CFArrayGetCount(spaces).max(0) as usize;
            if fallback.is_none() && spaces_len > 0 {
                fallback = Some(spaces_len);
            }
            let id_val = CFDictionaryGetValue(entry, key_display.0);
            if let Some(entry_id) = cf_string_to_rust(id_val) {
                if target_uuid.as_deref() == Some(entry_id.as_str()) || entry_id == "Main" {
                    matched = Some(spaces_len);
                    break;
                }
            }
        }

        CFRelease(list);
        matched.or(fallback)
    }
}

impl Swipe {
    pub fn post(self) {
        if objc2::available!(macos = 27.0) {
            self.post_macos27();
        } else {
            self.post_legacy();
        }
    }

    fn post_macos27(self) {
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
                // Anchor the Dock gesture to the display where dragging began so moving across monitors
                // mid-swipe does not split or stall Dock's gesture stream.
                CGEventSetLocation(event, self.origin);
                CGEventSetIntegerValueField(event, kCGEventSourceUserData, BETTERMAC_EVENT_USER_DATA);
                (api.attach)(event, hid);
                CGEventPost(kCGSessionEventTap, event);
                CFRelease(event);
            }
            CFRelease(hid);
        }
    }

    fn post_legacy(self) {
        const DOCK: i64 = 23;
        const VAL_41: f64 = 33231.0;
        unsafe {
            let e29 = CGEventCreate(ptr::null());
            if !e29.is_null() {
                CGEventSetDoubleValueField(e29, 55, 29.0);
                CGEventSetDoubleValueField(e29, 41, VAL_41);
                CGEventSetLocation(e29, self.origin);
                CGEventSetIntegerValueField(e29, kCGEventSourceUserData, BETTERMAC_EVENT_USER_DATA);
            }
            let e30 = CGEventCreate(ptr::null());
            if !e30.is_null() {
                CGEventSetDoubleValueField(e30, 55, 30.0);
                CGEventSetDoubleValueField(e30, 110, DOCK as f64);
                CGEventSetDoubleValueField(e30, 132, self.phase as u32 as f64);
                CGEventSetDoubleValueField(e30, 134, self.phase as u32 as f64);
                CGEventSetDoubleValueField(e30, 124, self.progress);
                let bits = (self.progress as f32).to_bits() as i64;
                CGEventSetIntegerValueField(e30, 135, bits);
                CGEventSetDoubleValueField(e30, 41, VAL_41);
                let encoded_axis = f32::from_bits(self.axis as u32) as f64;
                CGEventSetDoubleValueField(e30, 119, encoded_axis);
                CGEventSetDoubleValueField(e30, 139, encoded_axis);
                CGEventSetDoubleValueField(e30, 123, self.axis as u32 as f64);
                CGEventSetDoubleValueField(e30, 165, self.axis as u32 as f64);
                CGEventSetIntegerValueField(e30, 136, 0);
                CGEventSetLocation(e30, self.origin);
                CGEventSetIntegerValueField(e30, kCGEventSourceUserData, BETTERMAC_EVENT_USER_DATA);
                if matches!(self.phase, Phase::End | Phase::Cancel) {
                    CGEventSetDoubleValueField(e30, 129, self.velocity);
                    CGEventSetDoubleValueField(e30, 130, self.velocity);
                }
                CGEventPost(kCGSessionEventTap, e30);
                CFRelease(e30);
            }
            if !e29.is_null() {
                CGEventPost(kCGSessionEventTap, e29);
                CFRelease(e29);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn display_metrics_match_one_to_one_space_stride_across_space_counts() {
        for (spaces, expected_span) in [(1, 2.0), (2, 2.0), (3, 1.5), (5, 1.25)] {
            let m = DisplayMetrics {
                width: 1920.0,
                height: 1080.0,
                spaces_count: spaces,
            };
            assert!((m.one_space_progress() - expected_span).abs() < 1e-9);
            // Dragging by one full Space stride (1920 + 64 = 1984 pt) yields exactly one_space_progress.
            let full_space = 1984.0 * m.horizontal_scale();
            assert!((full_space - expected_span).abs() < 1e-9);
        }
    }

    #[test]
    fn live_display_metrics_query_returns_valid_geometry() {
        let m = display_metrics_at(CGPoint { x: 100.0, y: 100.0 });
        assert!(m.width >= 320.0);
        assert!(m.height >= 320.0);
        assert!(m.spaces_count >= 1);
    }
}
