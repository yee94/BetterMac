use std::collections::BTreeMap;
use std::ffi::{CStr, c_char, c_void};
use std::process::{Command, Stdio};
use std::ptr;
use std::sync::Arc;

use crate::config::RunningAppInfo;
use crate::geometry::{Point2D, Size2D, apply_frame_steps};
use crate::macos::ffi::*;

/// Check whether this process currently holds macOS Accessibility permission.
pub fn is_trusted() -> bool {
    unsafe { AXIsProcessTrusted() != 0 }
}

/// Prompt the macOS system dialog requesting Accessibility permission.
pub fn prompt_trust() -> bool {
    unsafe {
        let keys = [kAXTrustedCheckOptionPrompt as CFTypeRef];
        let values = [kCFBooleanTrue];
        let dict = CFDictionaryCreate(
            ptr::null(),
            keys.as_ptr(),
            values.as_ptr(),
            1,
            &kCFTypeDictionaryKeyCallBacks as *const c_void,
            &kCFTypeDictionaryValueCallBacks as *const c_void,
        );
        let trusted = AXIsProcessTrustedWithOptions(dict) != 0;
        if !dict.is_null() {
            CFRelease(dict as CFTypeRef);
        }
        trusted
    }
}

/// Open System Settings directly to Privacy & Security -> Accessibility.
pub fn open_accessibility_settings() {
    spawn_open_and_reap(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
    );
}

/// Check whether this process currently holds macOS Input Monitoring permission.
pub fn is_input_monitoring_granted() -> bool {
    unsafe { CGPreflightListenEventAccess() }
}

/// Request macOS Input Monitoring permission (registers the app in System Settings -> Input Monitoring).
pub fn request_input_monitoring() -> bool {
    unsafe { CGRequestListenEventAccess() }
}

pub fn request_screen_capture() {
    if !unsafe { CGRequestScreenCaptureAccess() } {
        spawn_open_and_reap(
            "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
        );
    }
}

/// Open System Settings directly to Privacy & Security -> Input Monitoring.
pub fn open_input_monitoring_settings() {
    spawn_open_and_reap(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent",
    );
}

fn spawn_open_and_reap(url: &'static str) {
    let _ = std::thread::spawn(move || {
        let _ = Command::new("open")
            .arg(url)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    });
}

/// Check macOS built-in `NSWindowShouldDragOnGesture` preference (which conflicts with Ctrl+Cmd drag).
pub fn get_system_drag_gesture() -> bool {
    let output = Command::new("defaults")
        .args(["read", "-g", "NSWindowShouldDragOnGesture"])
        .output();
    match output {
        Ok(out) if out.status.success() => {
            let text = String::from_utf8_lossy(&out.stdout).trim().to_ascii_lowercase();
            text == "1" || text == "true" || text == "yes"
        }
        _ => false,
    }
}

/// Enable or disable macOS built-in `NSWindowShouldDragOnGesture` global default.
pub fn set_system_drag_gesture(enabled: bool) -> bool {
    let val = if enabled { "true" } else { "false" };
    Command::new("defaults")
        .args(["write", "-g", "NSWindowShouldDragOnGesture", "-bool", val])
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

/// Show (`Regular` policy) or hide (`Accessory` policy) the macOS Dock icon dynamically.
/// Safe to invoke from any thread and no-op in headless test processes without an `NSApplication`.
pub fn set_dock_icon_visible(visible: bool) -> bool {
    unsafe {
        if pthread_main_np() != 0 {
            apply_dock_icon_policy_on_main(visible)
        } else {
            let ctx = Box::into_raw(Box::new(visible)) as *mut c_void;
            dispatch_async_f(ptr::addr_of_mut!(_dispatch_main_q), ctx, dock_policy_trampoline);
            true
        }
    }
}

unsafe extern "C" fn dock_policy_trampoline(ctx: *mut c_void) {
    if ctx.is_null() {
        return;
    }
    let visible = unsafe { *Box::from_raw(ctx as *mut bool) };
    unsafe {
        let _ = apply_dock_icon_policy_on_main(visible);
    }
}

unsafe fn apply_dock_icon_policy_on_main(visible: bool) -> bool {
    let _pool = AutoreleasePool::new();
    let app = unsafe { NSApp };
    if app.is_null() {
        return false;
    }
    // NSApplicationActivationPolicyRegular = 0, NSApplicationActivationPolicyAccessory = 1
    let target_policy: isize = if visible { 0 } else { 1 };
    unsafe {
        let sel_get = sel_registerName(c"activationPolicy".as_ptr());
        let msg_get: extern "C" fn(*mut c_void, *mut c_void) -> isize =
            std::mem::transmute(objc_msgSend as *const ());
        let current = msg_get(app, sel_get);

        let mut ok = true;
        if current != target_policy {
            let sel_set = sel_registerName(c"setActivationPolicy:".as_ptr());
            let msg_set: extern "C" fn(*mut c_void, *mut c_void, isize) -> bool =
                std::mem::transmute(objc_msgSend as *const ());
            ok = msg_set(app, sel_set, target_policy);

            if visible && ok {
                let sel_activate = sel_registerName(c"activateIgnoringOtherApps:".as_ptr());
                let msg_activate: extern "C" fn(*mut c_void, *mut c_void, bool) =
                    std::mem::transmute(objc_msgSend as *const ());
                msg_activate(app, sel_activate, true);
            }
        }
        ok
    }
}

/// Resolve bundle identifier for a given process ID via `NSRunningApplication`.
pub fn bundle_id_for_pid(pid: i32) -> Option<String> {
    let _pool = AutoreleasePool::new();
    unsafe {
        let cls = objc_getClass(c"NSRunningApplication".as_ptr());
        if cls.is_null() {
            return None;
        }
        let sel_from_pid = sel_registerName(c"runningApplicationWithProcessIdentifier:".as_ptr());
        let msg_from_pid: extern "C" fn(*mut c_void, *mut c_void, i32) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let app = msg_from_pid(cls, sel_from_pid, pid);
        if app.is_null() {
            return None;
        }
        nsstring_prop(app, c"bundleIdentifier")
    }
}

/// Activate the owning application for a PID so the moved/resized window comes to front.
pub fn activate_pid(pid: i32) {
    let _pool = AutoreleasePool::new();
    unsafe {
        let cls = objc_getClass(c"NSRunningApplication".as_ptr());
        if cls.is_null() {
            return;
        }
        let sel_from_pid = sel_registerName(c"runningApplicationWithProcessIdentifier:".as_ptr());
        let msg_from_pid: extern "C" fn(*mut c_void, *mut c_void, i32) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let app = msg_from_pid(cls, sel_from_pid, pid);
        if app.is_null() {
            return;
        }
        // NSApplicationActivateIgnoringOtherApps = 1 << 1
        let sel_activate = sel_registerName(c"activateWithOptions:".as_ptr());
        let msg_activate: extern "C" fn(*mut c_void, *mut c_void, usize) -> bool =
            std::mem::transmute(objc_msgSend as *const ());
        let _ = msg_activate(app, sel_activate, 1 << 1);
    }
}

/// Return currently running regular GUI applications (sorted by name, deduplicated by bundle ID).
pub fn get_running_apps() -> Vec<RunningAppInfo> {
    let _pool = AutoreleasePool::new();
    let mut apps = BTreeMap::<String, String>::new();
    unsafe {
        let ws_cls = objc_getClass(c"NSWorkspace".as_ptr());
        if ws_cls.is_null() {
            return Vec::new();
        }
        let sel_shared = sel_registerName(c"sharedWorkspace".as_ptr());
        let msg_id: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let ws = msg_id(ws_cls, sel_shared);
        if ws.is_null() {
            return Vec::new();
        }
        let sel_running = sel_registerName(c"runningApplications".as_ptr());
        let list = msg_id(ws, sel_running);
        if list.is_null() {
            return Vec::new();
        }

        let sel_count = sel_registerName(c"count".as_ptr());
        let msg_usize: extern "C" fn(*mut c_void, *mut c_void) -> usize =
            std::mem::transmute(objc_msgSend as *const ());
        let count = msg_usize(list, sel_count);

        let sel_at = sel_registerName(c"objectAtIndex:".as_ptr());
        let msg_at: extern "C" fn(*mut c_void, *mut c_void, usize) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let sel_policy = sel_registerName(c"activationPolicy".as_ptr());
        let msg_isize: extern "C" fn(*mut c_void, *mut c_void) -> isize =
            std::mem::transmute(objc_msgSend as *const ());

        for idx in 0..count {
            let app = msg_at(list, sel_at, idx);
            if app.is_null() {
                continue;
            }
            // NSApplicationActivationPolicyRegular == 0
            if msg_isize(app, sel_policy) != 0 {
                continue;
            }
            let Some(bundle_id) = nsstring_prop(app, c"bundleIdentifier") else {
                continue;
            };
            if bundle_id == "com.yee.bettermac" {
                continue;
            }
            let name = nsstring_prop(app, c"localizedName").unwrap_or_else(|| bundle_id.clone());
            apps.entry(bundle_id).or_insert(name);
        }
    }

    let mut result: Vec<RunningAppInfo> = apps
        .into_iter()
        .map(|(bundle_id, name)| RunningAppInfo { name, bundle_id })
        .collect();
    result.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    result
}

/// Return the bundle identifier of the currently frontmost active macOS application.
pub fn frontmost_bundle_id() -> Option<String> {
    let _pool = AutoreleasePool::new();
    unsafe {
        let ws_cls = objc_getClass(c"NSWorkspace".as_ptr());
        if ws_cls.is_null() {
            return None;
        }
        let sel_shared = sel_registerName(c"sharedWorkspace".as_ptr());
        let msg_id: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let ws = msg_id(ws_cls, sel_shared);
        if ws.is_null() {
            return None;
        }
        let sel_front = sel_registerName(c"frontmostApplication".as_ptr());
        let app = msg_id(ws, sel_front);
        if app.is_null() {
            return None;
        }
        nsstring_prop(app, c"bundleIdentifier")
    }
}

/// Outcome of toggling a launcher target that may already be running.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AppToggle {
    /// No running regular app matched; the caller should launch it.
    NotRunning,
    /// Running in the background with visible state; the caller should ask the system to reopen it.
    Background,
    /// Was frontmost and got hidden, so macOS returns to the previous app.
    Hidden,
    /// Was hidden and got unhidden in place with all its windows, then activated.
    Restored,
    /// Was frontmost and the user chose to keep it there.
    Kept,
}

/// Toggle a running app matched by bundle ID, localized name, or bundle path (case-insensitive).
/// Hidden apps are unhidden in place instead of being reopened, so their windows come back untouched.
pub fn toggle_running_app(candidates: &[String], hide_when_front: bool) -> AppToggle {
    let _pool = AutoreleasePool::new();
    unsafe {
        let Some(app) = find_running_app(candidates) else {
            return AppToggle::NotRunning;
        };
        let msg_bool: extern "C" fn(*mut c_void, *mut c_void) -> bool =
            std::mem::transmute(objc_msgSend as *const ());
        let is_hidden = msg_bool(app, sel_registerName(c"isHidden".as_ptr()));
        let is_active = msg_bool(app, sel_registerName(c"isActive".as_ptr()));
        let has_windows = app_has_windows(app);

        if is_hidden {
            msg_bool(app, sel_registerName(c"unhide".as_ptr()));
            activate_app_all_windows(app);
            return AppToggle::Restored;
        }
        if is_active && has_windows != Some(false) {
            if !hide_when_front {
                // An active application can still have its target window behind another window
                // or in a non-key state. Reactivate all windows so KeepFocus also repairs that state.
                activate_app_all_windows(app);
                return AppToggle::Kept;
            }
            msg_bool(app, sel_registerName(c"hide".as_ptr()));
            return AppToggle::Hidden;
        }
        AppToggle::Background
    }
}

/// Return whether a running application still owns any Accessibility windows.
/// A running app can remain active after its last document window has been closed.
unsafe fn app_has_windows(app: *mut c_void) -> Option<bool> {
    unsafe {
        let sel_pid = sel_registerName(c"processIdentifier".as_ptr());
        let msg_i32: extern "C" fn(*mut c_void, *mut c_void) -> i32 =
            std::mem::transmute(objc_msgSend as *const ());
        let pid = msg_i32(app, sel_pid);
        if pid <= 0 {
            return None;
        }

        let ax_app = AXUIElementCreateApplication(pid);
        if ax_app.is_null() {
            return None;
        }
        let windows = copy_window_attr(ax_app, "AXWindows");
        let has_windows = windows.map(|value| {
            let count = if CFGetTypeID(value as CFTypeRef) == CFArrayGetTypeID() {
                CFArrayGetCount(value as CFTypeRef)
            } else {
                0
            };
            CFRelease(value as CFTypeRef);
            count > 0
        });
        CFRelease(ax_app as CFTypeRef);
        has_windows
    }
}

unsafe fn activate_app_all_windows(app: *mut c_void) {
    unsafe {
        // NSApplicationActivateAllWindows (1 << 0) | NSApplicationActivateIgnoringOtherApps (1 << 1)
        let sel_activate = sel_registerName(c"activateWithOptions:".as_ptr());
        let msg_activate: extern "C" fn(*mut c_void, *mut c_void, usize) -> bool =
            std::mem::transmute(objc_msgSend as *const ());
        let _ = msg_activate(app, sel_activate, 0b11);
    }
}

/// First running regular app (not a helper process) whose identity matches any candidate.
unsafe fn find_running_app(candidates: &[String]) -> Option<*mut c_void> {
    unsafe {
        let ws_cls = objc_getClass(c"NSWorkspace".as_ptr());
        if ws_cls.is_null() {
            return None;
        }
        let msg_id: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let ws = msg_id(ws_cls, sel_registerName(c"sharedWorkspace".as_ptr()));
        if ws.is_null() {
            return None;
        }
        let list = msg_id(ws, sel_registerName(c"runningApplications".as_ptr()));
        if list.is_null() {
            return None;
        }
        let msg_usize: extern "C" fn(*mut c_void, *mut c_void) -> usize =
            std::mem::transmute(objc_msgSend as *const ());
        let count = msg_usize(list, sel_registerName(c"count".as_ptr()));
        let msg_at: extern "C" fn(*mut c_void, *mut c_void, usize) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let msg_isize: extern "C" fn(*mut c_void, *mut c_void) -> isize =
            std::mem::transmute(objc_msgSend as *const ());
        let sel_at = sel_registerName(c"objectAtIndex:".as_ptr());
        let sel_policy = sel_registerName(c"activationPolicy".as_ptr());
        let sel_url = sel_registerName(c"bundleURL".as_ptr());

        for idx in 0..count {
            let app = msg_at(list, sel_at, idx);
            // NSApplicationActivationPolicyRegular == 0
            if app.is_null() || msg_isize(app, sel_policy) != 0 {
                continue;
            }
            let bundle_id = nsstring_prop(app, c"bundleIdentifier");
            let name = nsstring_prop(app, c"localizedName");
            let url = msg_id(app, sel_url);
            let path = if url.is_null() { None } else { nsstring_prop(url, c"path") };
            let matched = candidates.iter().any(|c| {
                let c = c.trim_end_matches('/');
                bundle_id.as_deref().is_some_and(|v| v.eq_ignore_ascii_case(c))
                    || name.as_deref().is_some_and(|v| v.eq_ignore_ascii_case(c))
                    || path
                        .as_deref()
                        .is_some_and(|v| v.trim_end_matches('/').eq_ignore_ascii_case(c))
            });
            if matched {
                return Some(app);
            }
        }
        None
    }
}

pub fn launcher_app_info(path: &std::path::Path) -> Option<RunningAppInfo> {
    if !path.extension()?.eq_ignore_ascii_case("app") || !path.is_dir() {
        return None;
    }
    let name = path.file_stem()?.to_str()?.to_owned();
    let bundle_id = read_app_bundle_id(path).unwrap_or_else(|| path.to_string_lossy().into_owned());
    Some(RunningAppInfo { name, bundle_id })
}

pub fn read_app_bundle_id(app_path: &std::path::Path) -> Option<String> {
    let plist_path = app_path.join("Contents/Info.plist");
    let out = Command::new("/usr/libexec/PlistBuddy")
        .args(["-c", "Print :CFBundleIdentifier"])
        .arg(&plist_path)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let id = String::from_utf8_lossy(&out.stdout).trim().to_owned();
    (!id.is_empty()).then_some(id)
}

unsafe fn nsstring_prop(obj: *mut c_void, selector: &CStr) -> Option<String> {
    unsafe {
        let sel = sel_registerName(selector.as_ptr());
        let msg_id: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let ns_str = msg_id(obj, sel);
        if ns_str.is_null() {
            return None;
        }
        let sel_utf8 = sel_registerName(c"UTF8String".as_ptr());
        let msg_cstr: extern "C" fn(*mut c_void, *mut c_void) -> *const c_char =
            std::mem::transmute(objc_msgSend as *const ());
        let ptr = msg_cstr(ns_str, sel_utf8);
        if ptr.is_null() {
            return None;
        }
        Some(CStr::from_ptr(ptr).to_string_lossy().into_owned())
    }
}

/// Lightweight retained reference to a window's `AXUIElementRef` used only for identity matching
/// (e.g., per-window Revert history) without modifying or holding app-level AX state.
pub struct AxWindowHandle(AXUIElementRef);

unsafe impl Send for AxWindowHandle {}
unsafe impl Sync for AxWindowHandle {}

impl AxWindowHandle {
    pub fn matches(&self, win: &AxWindow) -> bool {
        !self.0.is_null()
            && !win.window.is_null()
            && unsafe { CFEqual(self.0 as CFTypeRef, win.window as CFTypeRef) != 0 }
    }
}

impl Drop for AxWindowHandle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { CFRelease(self.0 as CFTypeRef) };
        }
    }
}

/// RAII handle for a macOS Accessibility window and its owning application element.
pub struct AxWindow {
    window: AXUIElementRef,
    app: AXUIElementRef,
    pub pid: i32,
    pub bundle_id: Option<String>,
    enhanced_ui_was_enabled: bool,
    disable_enhanced_ui_on_restore: bool,
}

// SAFETY: AX handles support cross-thread IPC. Local writes go through perform_write.
// Enhanced UI is only changed for remote apps, before sharing and after the last drop.
unsafe impl Send for AxWindow {}
unsafe impl Sync for AxWindow {}

impl AxWindow {
    pub fn is_local(&self) -> bool {
        self.pid == std::process::id() as i32
    }

    // In-process AX writes invoke AppKit directly on the calling thread. Keep the
    // window alive until the main queue runs the write without blocking the event tap.
    pub fn perform_write<F>(self: &Arc<Self>, write: F)
    where
        F: FnOnce(&AxWindow) + Send + 'static,
    {
        if !self.is_local() || unsafe { pthread_main_np() != 0 } {
            write(self);
            return;
        }
        unsafe extern "C" fn run<F: FnOnce(&AxWindow)>(ctx: *mut c_void) {
            let (window, write) = unsafe { *Box::from_raw(ctx.cast::<(Arc<AxWindow>, F)>()) };
            write(&window);
        }
        let ctx = Box::into_raw(Box::new((Arc::clone(self), write)));
        unsafe {
            dispatch_async_f(ptr::addr_of_mut!(_dispatch_main_q), ctx.cast(), run::<F>);
        }
    }

    /// Lightweight lookup of the owning application's bundle ID beneath `(x, y)`
    /// without allocating an `AXUIElementCreateApplication` handle.
    pub fn bundle_id_under_cursor(x: f64, y: f64) -> Option<String> {
        unsafe {
            let sys = AXUIElementCreateSystemWide();
            if sys.is_null() {
                return None;
            }
            let mut elem: AXUIElementRef = ptr::null_mut();
            let err = AXUIElementCopyElementAtPosition(sys, x as f32, y as f32, &mut elem);
            CFRelease(sys as CFTypeRef);
            if err != kAXErrorSuccess || elem.is_null() {
                return None;
            }
            let mut pid: i32 = 0;
            let ok = AXUIElementGetPid(elem, &mut pid) == kAXErrorSuccess && pid > 0;
            CFRelease(elem as CFTypeRef);
            if !ok {
                return None;
            }
            bundle_id_for_pid(pid)
        }
    }

    /// Locate the window currently beneath screen point `(x, y)`.
    pub fn under_cursor(x: f64, y: f64) -> Option<Self> {
        unsafe {
            let sys = AXUIElementCreateSystemWide();
            if sys.is_null() {
                return None;
            }
            let mut elem: AXUIElementRef = ptr::null_mut();
            let err = AXUIElementCopyElementAtPosition(sys, x as f32, y as f32, &mut elem);
            CFRelease(sys as CFTypeRef);
            if err != kAXErrorSuccess || elem.is_null() {
                return None;
            }

            let window = find_enclosing_window(elem);
            CFRelease(elem as CFTypeRef);
            let window = window?;

            let mut pid: i32 = 0;
            if AXUIElementGetPid(window, &mut pid) != kAXErrorSuccess || pid <= 0 {
                CFRelease(window as CFTypeRef);
                return None;
            }
            let app = AXUIElementCreateApplication(pid);
            let bundle_id = bundle_id_for_pid(pid);

            Some(Self {
                window,
                app,
                pid,
                bundle_id,
                enhanced_ui_was_enabled: false,
                disable_enhanced_ui_on_restore: false,
            })
        }
    }

/// Return the process identifier of macOS's currently frontmost application via `NSWorkspace`.
fn frontmost_app_pid() -> Option<i32> {
    let _pool = AutoreleasePool::new();
    unsafe {
        let ws_cls = objc_getClass(c"NSWorkspace".as_ptr());
        if ws_cls.is_null() {
            return None;
        }
        let sel_shared = sel_registerName(c"sharedWorkspace".as_ptr());
        let msg_id: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let ws = msg_id(ws_cls, sel_shared);
        if ws.is_null() {
            return None;
        }
        let sel_front = sel_registerName(c"frontmostApplication".as_ptr());
        let app = msg_id(ws, sel_front);
        if app.is_null() {
            return None;
        }
        let sel_pid = sel_registerName(c"processIdentifier".as_ptr());
        let msg_i32: extern "C" fn(*mut c_void, *mut c_void) -> i32 =
            std::mem::transmute(objc_msgSend as *const ());
        let pid = msg_i32(app, sel_pid);
        (pid > 0).then_some(pid)
    }
}

/// Locate the currently focused (or main) window of the frontmost application.
    /// Uses `NSWorkspace.frontmostApplication` first because `AXFocusedApplication` on the
    /// SystemWide element frequently fails with `kAXErrorCannotComplete` (-25204) on macOS.
    pub fn focused(require_resizable: bool) -> Option<Self> {
        unsafe {
            let app = if let Some(pid) = Self::frontmost_app_pid() {
                let elem = AXUIElementCreateApplication(pid);
                if elem.is_null() {
                    copy_system_focused_app()?
                } else {
                    elem
                }
            } else {
                copy_system_focused_app()?
            };

            let mut candidates: Vec<AXUIElementRef> = Vec::with_capacity(8);
            if let Some(w) = copy_window_attr(app, "AXFocusedWindow") {
                candidates.push(w);
            }
            if let Some(w) = copy_window_attr(app, "AXMainWindow") {
                if !candidates
                    .iter()
                    .any(|&c| CFEqual(c as CFTypeRef, w as CFTypeRef) != 0)
                {
                    candidates.push(w);
                } else {
                    CFRelease(w as CFTypeRef);
                }
            }
            append_app_windows(app, &mut candidates, 16);

            let mut selected: Option<Self> = None;
            for window in candidates {
                if selected.is_some() {
                    CFRelease(window as CFTypeRef);
                    continue;
                }
                let mut pid: i32 = 0;
                if AXUIElementGetPid(window, &mut pid) != kAXErrorSuccess || pid <= 0 {
                    CFRelease(window as CFTypeRef);
                    continue;
                }
                let candidate = Self {
                    window,
                    app: CFRetain(app as CFTypeRef) as AXUIElementRef,
                    pid,
                    bundle_id: bundle_id_for_pid(pid),
                    enhanced_ui_was_enabled: false,
                    disable_enhanced_ui_on_restore: false,
                };
                let usable = candidate.position().is_some()
                    && candidate.size().is_some()
                    && if require_resizable {
                        candidate.can_snap()
                    } else {
                        candidate.can_move()
                    };
                if usable {
                    selected = Some(candidate);
                }
            }

            CFRelease(app as CFTypeRef);
            selected
        }
    }

    pub fn set_disable_enhanced_ui_on_restore(&mut self, enabled: bool) {
        self.disable_enhanced_ui_on_restore = enabled;
    }

    pub fn handle(&self) -> AxWindowHandle {
        AxWindowHandle(unsafe { CFRetain(self.window as CFTypeRef) as AXUIElementRef })
    }

    pub fn is_fullscreen(&self) -> bool {
        unsafe {
            let attr = CfStr::new("AXFullScreen");
            let mut val: CFTypeRef = ptr::null();
            if AXUIElementCopyAttributeValue(self.window, attr.0, &mut val) == kAXErrorSuccess
                && !val.is_null()
            {
                let res = CFGetTypeID(val) == CFBooleanGetTypeID() && CFBooleanGetValue(val) != 0;
                CFRelease(val);
                return res;
            }
            false
        }
    }

    pub fn can_move(&self) -> bool {
        let mut settable = 0;
        let attr = CfStr::new("AXPosition");
        unsafe {
            AXUIElementIsAttributeSettable(self.window, attr.0, &mut settable) == kAXErrorSuccess
                && settable != 0
        }
    }

    pub fn can_snap(&self) -> bool {
        ["AXSize", "AXPosition"].iter().all(|name| {
            let mut settable = 0;
            let attr = CfStr::new(name);
            unsafe {
                AXUIElementIsAttributeSettable(self.window, attr.0, &mut settable) == kAXErrorSuccess
                    && settable != 0
            }
        })
    }

    pub fn position(&self) -> Option<Point2D> {
        unsafe {
            let attr = CfStr::new("AXPosition");
            let mut val: CFTypeRef = ptr::null();
            if AXUIElementCopyAttributeValue(self.window, attr.0, &mut val) != kAXErrorSuccess
                || val.is_null()
            {
                return None;
            }
            let mut pt = CGPoint::default();
            let ok = AXValueGetValue(
                val as AXValueRef,
                kAXValueCGPointType,
                &mut pt as *mut _ as *mut c_void,
            ) != 0;
            CFRelease(val);
            ok.then_some(Point2D { x: pt.x, y: pt.y })
        }
    }

    pub fn size(&self) -> Option<Size2D> {
        unsafe {
            let attr = CfStr::new("AXSize");
            let mut val: CFTypeRef = ptr::null();
            if AXUIElementCopyAttributeValue(self.window, attr.0, &mut val) != kAXErrorSuccess
                || val.is_null()
            {
                return None;
            }
            let mut sz = CGSize::default();
            let ok = AXValueGetValue(
                val as AXValueRef,
                kAXValueCGSizeType,
                &mut sz as *mut _ as *mut c_void,
            ) != 0;
            CFRelease(val);
            ok.then_some(Size2D {
                width: sz.width,
                height: sz.height,
            })
        }
    }

    pub fn set_position(&self, pos: Point2D) {
        unsafe {
            let pt = CGPoint { x: pos.x, y: pos.y };
            let ax_val = AXValueCreate(kAXValueCGPointType, &pt as *const _ as *const c_void);
            if ax_val.is_null() {
                return;
            }
            let attr = CfStr::new("AXPosition");
            let _ = AXUIElementSetAttributeValue(self.window, attr.0, ax_val as CFTypeRef);
            CFRelease(ax_val as CFTypeRef);
        }
    }

    pub fn set_size(&self, size: Size2D) {
        unsafe {
            let sz = CGSize {
                width: size.width,
                height: size.height,
            };
            let ax_val = AXValueCreate(kAXValueCGSizeType, &sz as *const _ as *const c_void);
            if ax_val.is_null() {
                return;
            }
            let attr = CfStr::new("AXSize");
            let _ = AXUIElementSetAttributeValue(self.window, attr.0, ax_val as CFTypeRef);
            CFRelease(ax_val as CFTypeRef);
        }
    }

    pub fn raise_and_focus(&self) {
        unsafe {
            let raise = CfStr::new("AXRaise");
            let _ = AXUIElementPerformAction(self.window, raise.0);
        }
        activate_pid(self.pid);
    }

    /// Temporarily disable `AXEnhancedUserInterface` for the duration of `f` if needed,
    /// then restore it immediately afterward. Prevents `AXSize` from being ignored or animated
    /// in Chrome / Electron / VS Code / accessibility-enabled apps during snap or shortcut placement.
    fn with_suspended_enhanced_ui<R>(&self, f: impl FnOnce() -> R) -> R {
        struct Guard(AXUIElementRef);
        impl Drop for Guard {
            fn drop(&mut self) {
                if !self.0.is_null() {
                    unsafe {
                        let attr = CfStr::new("AXEnhancedUserInterface");
                        let _ = AXUIElementSetAttributeValue(self.0, attr.0, kCFBooleanTrue);
                    }
                }
            }
        }

        let mut _guard = Guard(ptr::null_mut());
        if self.disable_enhanced_ui_on_restore
            && !self.enhanced_ui_was_enabled
            && !self.is_local()
            && !self.app.is_null()
        {
            unsafe {
                let attr = CfStr::new("AXEnhancedUserInterface");
                let mut val: CFTypeRef = ptr::null();
                if AXUIElementCopyAttributeValue(self.app, attr.0, &mut val) == kAXErrorSuccess
                    && !val.is_null()
                {
                    let was_on =
                        CFGetTypeID(val) == CFBooleanGetTypeID() && CFBooleanGetValue(val) != 0;
                    CFRelease(val);
                    if was_on {
                        let _ = AXUIElementSetAttributeValue(self.app, attr.0, kCFBooleanFalse);
                        _guard = Guard(self.app);
                    }
                }
            }
        }
        f()
    }

    /// Reliably apply both target `origin` and `size`, suspending `AXEnhancedUserInterface`
    /// if configured and verifying readback across display / edge constraints.
    pub fn set_frame_reliably(&self, origin: Point2D, size: Size2D) {
        self.with_suspended_enhanced_ui(|| {
            apply_frame_steps(
                origin,
                size,
                |p| self.set_position(p),
                |s| self.set_size(s),
                || self.position(),
                || self.size(),
            );
        });
    }

    /// Resize and center the window inside `(work_origin, work_size)`, re-centering using
    /// the window's actual size if the app enforced a minimum width or height.
    pub fn set_centered_frame_reliably(
        &self,
        work_origin: Point2D,
        work_size: Size2D,
        size: Size2D,
    ) {
        self.with_suspended_enhanced_ui(|| {
            let initial_origin = Point2D {
                x: (work_origin.x + (work_size.width - size.width) * 0.5).round(),
                y: (work_origin.y + (work_size.height - size.height) * 0.5).round(),
            };
            apply_frame_steps(
                initial_origin,
                size,
                |p| self.set_position(p),
                |s| self.set_size(s),
                || self.position(),
                || self.size(),
            );
            if let Some(actual) = self.size() {
                let centered = Point2D {
                    x: (work_origin.x + (work_size.width - actual.width).max(0.0) * 0.5).round(),
                    y: (work_origin.y + (work_size.height - actual.height).max(0.0) * 0.5).round(),
                };
                if let Some(pos) = self.position() {
                    if (pos.x - centered.x).abs() > 1.5 || (pos.y - centered.y).abs() > 1.5 {
                        self.set_position(centered);
                    }
                }
            }
        });
    }

    /// Temporarily disable `AXEnhancedUserInterface` (prevents lag on Chrome / Electron / VS Code).
    pub fn suspend_enhanced_ui(&mut self) {
        if self.app.is_null() {
            return;
        }
        unsafe {
            let attr = CfStr::new("AXEnhancedUserInterface");
            let mut val: CFTypeRef = ptr::null();
            if AXUIElementCopyAttributeValue(self.app, attr.0, &mut val) == kAXErrorSuccess
                && !val.is_null()
            {
                let was_on = CFGetTypeID(val) == CFBooleanGetTypeID() && CFBooleanGetValue(val) != 0;
                CFRelease(val);
                if was_on {
                    let _ = AXUIElementSetAttributeValue(self.app, attr.0, kCFBooleanFalse);
                    self.enhanced_ui_was_enabled = true;
                }
            }
        }
    }

    pub fn restore_enhanced_ui(&mut self) {
        if !self.enhanced_ui_was_enabled || self.app.is_null() {
            return;
        }
        unsafe {
            let attr = CfStr::new("AXEnhancedUserInterface");
            let _ = AXUIElementSetAttributeValue(self.app, attr.0, kCFBooleanTrue);
        }
        self.enhanced_ui_was_enabled = false;
    }
}

impl Drop for AxWindow {
    fn drop(&mut self) {
        self.restore_enhanced_ui();
        unsafe {
            if !self.window.is_null() {
                CFRelease(self.window as CFTypeRef);
            }
            if !self.app.is_null() {
                CFRelease(self.app as CFTypeRef);
            }
        }
    }
}

unsafe fn copy_system_focused_app() -> Option<AXUIElementRef> {
    unsafe {
        let sys = AXUIElementCreateSystemWide();
        if sys.is_null() {
            return None;
        }
        let attr = CfStr::new("AXFocusedApplication");
        let mut val: CFTypeRef = ptr::null();
        let err = AXUIElementCopyAttributeValue(sys, attr.0, &mut val);
        CFRelease(sys as CFTypeRef);
        if err == kAXErrorSuccess && !val.is_null() {
            Some(val as AXUIElementRef)
        } else {
            None
        }
    }
}

unsafe fn copy_window_attr(app: AXUIElementRef, attr_name: &str) -> Option<AXUIElementRef> {
    unsafe {
        let attr = CfStr::new(attr_name);
        let mut val: CFTypeRef = ptr::null();
        if AXUIElementCopyAttributeValue(app, attr.0, &mut val) == kAXErrorSuccess && !val.is_null() {
            return Some(val as AXUIElementRef);
        }
        None
    }
}

unsafe fn append_app_windows(
    app: AXUIElementRef,
    out: &mut Vec<AXUIElementRef>,
    max_count: usize,
) {
    unsafe {
        let attr = CfStr::new("AXWindows");
        let mut val: CFTypeRef = ptr::null();
        if AXUIElementCopyAttributeValue(app, attr.0, &mut val) != kAXErrorSuccess || val.is_null() {
            return;
        }
        if CFGetTypeID(val) == CFArrayGetTypeID() {
            let count = (CFArrayGetCount(val).max(0) as usize).min(max_count);
            for idx in 0..count {
                let elem = CFArrayGetValueAtIndex(val, idx as CFIndex);
                if !elem.is_null()
                    && !out
                        .iter()
                        .any(|&existing| CFEqual(existing as CFTypeRef, elem) != 0)
                {
                    out.push(CFRetain(elem) as AXUIElementRef);
                }
            }
        }
        CFRelease(val);
    }
}

unsafe fn find_enclosing_window(start: AXUIElementRef) -> Option<AXUIElementRef> {
    unsafe {
        let role_attr = CfStr::new("AXRole");
        let win_attr = CfStr::new("AXWindow");
        let parent_attr = CfStr::new("AXParent");

        // Fast path: check `AXWindow` attribute directly first.
        let mut direct_win: CFTypeRef = ptr::null();
        if AXUIElementCopyAttributeValue(start, win_attr.0, &mut direct_win) == kAXErrorSuccess
            && !direct_win.is_null()
        {
            return Some(direct_win as AXUIElementRef);
        }

        // Walk up `AXParent` chain looking for `AXRole == "AXWindow"`.
        let mut current = CFRetain(start as CFTypeRef) as AXUIElementRef;
        for _ in 0..16 {
            let mut role_val: CFTypeRef = ptr::null();
            if AXUIElementCopyAttributeValue(current, role_attr.0, &mut role_val) == kAXErrorSuccess
                && !role_val.is_null()
            {
                let is_win = cf_string_to_rust(role_val).as_deref() == Some("AXWindow");
                CFRelease(role_val);
                if is_win {
                    return Some(current);
                }
            }

            let mut parent: CFTypeRef = ptr::null();
            let err = AXUIElementCopyAttributeValue(current, parent_attr.0, &mut parent);
            CFRelease(current as CFTypeRef);
            if err != kAXErrorSuccess || parent.is_null() {
                return None;
            }
            current = parent as AXUIElementRef;
        }
        CFRelease(current as CFTypeRef);
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn permission_preflight_apis_execute_cleanly() {
        // Real macOS API calls should return deterministic booleans without crashing.
        let _ax = is_trusted();
        let _im = is_input_monitoring_granted();
        let _drag = get_system_drag_gesture();
        let _dock = set_dock_icon_visible(false);
    }

    #[test]
    fn launcher_selection_reads_the_selected_bundle_only() {
        let app = launcher_app_info(std::path::Path::new("/System/Applications/Utilities/Terminal.app")).unwrap();
        assert_eq!(app.name, "Terminal");
        assert_eq!(app.bundle_id, "com.apple.Terminal");
        assert!(launcher_app_info(std::path::Path::new("/Applications")).is_none());
    }
}
