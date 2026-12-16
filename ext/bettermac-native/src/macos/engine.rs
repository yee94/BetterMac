#![allow(non_upper_case_globals)]

use std::ffi::c_void;
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Condvar, Mutex, OnceLock, RwLock, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use crate::config::{
    AlreadyFrontAction, EngineConfig, EngineStatus, LauncherBinding, LauncherHudState,
    MouseButtonAction, ResizeMouseButton, WindowTriggerMode,
};
use crate::debounce::ClickDebouncer;
use crate::geometry::{Point2D, ResizeEdges, Size2D, compute_resized_frame, detect_resize_edges};
use crate::launcher::{LauncherEffect, QuickLauncherMachine};
use crate::macos::accessibility::{self, AxWindow};
use crate::macos::actions::{execute_launcher_binding, perform_button_action, post_single_key};
use crate::macos::ffi::*;
use crate::macos::pointer::PointerController;
use crate::smooth::{SmoothScrollState, quantize_nonzero_pixel, transform_scroll_deltas};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum WindowOpKind {
    Move,
    Resize(ResizeEdges),
}

struct ActiveWindowSession {
    window: AxWindow,
    kind: WindowOpKind,
    from_hover: bool,
    mouse_button: i64,
    initial_cursor: Point2D,
    initial_origin: Point2D,
    initial_size: Size2D,
    last_apply: Instant,
}

#[derive(Default)]
struct TapLocalState {
    window_session: Option<ActiveWindowSession>,
    /// Set when user presses Esc to cancel a Hover window session; cleared once modifiers are released.
    hover_cancelled: bool,
    /// Mouse button of a Drag window session cancelled via Esc so its remaining drag/up events are swallowed.
    swallow_cancelled_button: Option<i64>,
    /// Consume matching Esc KeyUp after cancelling a window session.
    swallow_esc_up: bool,
    /// Auxiliary mouse buttons whose Down event was intercepted for remapping; only swallow their matching Up.
    swallowed_remapped_buttons: Vec<i64>,
    debouncer: ClickDebouncer,
}

#[derive(Default)]
struct HudTelemetry {
    active_group_path: Vec<String>,
    breadcrumb: Vec<String>,
    last_key: Option<String>,
    last_label: Option<String>,
}

/// Pure Permission-Truth calculation shared by `status()` and unit tests.
pub(crate) fn compute_module_active_flags(
    cfg: &EngineConfig,
    accessibility_trusted: bool,
    tap_running: bool,
) -> (bool, bool, bool) {
    let ready = cfg.master_enabled && accessibility_trusted && tap_running;
    (
        ready && cfg.window.enabled,
        ready && cfg.mouse.enabled,
        ready && cfg.launcher.enabled,
    )
}

/// Unified BetterMac macOS runtime:
/// - Single CGEventTap (Window Control + Mouse Enhancement + Quick-Launcher Tap-Hold)
/// - 120Hz smooth-scroll emitter thread (Condvar-gated, 0% idle CPU)
/// - 20ms launcher hold/HUD timer thread (Condvar-gated, 0% idle CPU)
/// - IOKit pointer acceleration controller
pub struct BetterMacRuntime {
    config: RwLock<EngineConfig>,
    tap_running: AtomicBool,
    tap_starting: AtomicBool,
    tap_port_addr: AtomicUsize,
    run_loop_addr: AtomicUsize,
    pointer: PointerController,
    smooth_state: Mutex<SmoothScrollState>,
    smooth_wake: Condvar,
    tap_state: Mutex<TapLocalState>,
    launcher_state: Mutex<QuickLauncherMachine>,
    launcher_wake: Condvar,
    launcher_hud_visible: AtomicBool,
    launcher_leader_held: AtomicBool,
    launcher_trigger_seq: AtomicU64,
    hud_telemetry: Mutex<HudTelemetry>,
    last_error: Mutex<Option<String>>,
    window_actions_count: AtomicU64,
    smooth_scroll_frames: AtomicU64,
    debounced_clicks: AtomicU64,
    button_remaps_count: AtomicU64,
    launcher_triggers_count: AtomicU64,
}

static RUNTIME: OnceLock<Arc<BetterMacRuntime>> = OnceLock::new();

impl BetterMacRuntime {
    pub fn shared() -> Arc<Self> {
        RUNTIME
            .get_or_init(|| {
                let rt = Arc::new(Self {
                    config: RwLock::new(EngineConfig::default()),
                    tap_running: AtomicBool::new(false),
                    tap_starting: AtomicBool::new(false),
                    tap_port_addr: AtomicUsize::new(0),
                    run_loop_addr: AtomicUsize::new(0),
                    pointer: PointerController::default(),
                    smooth_state: Mutex::new(SmoothScrollState::default()),
                    smooth_wake: Condvar::new(),
                    tap_state: Mutex::new(TapLocalState::default()),
                    launcher_state: Mutex::new(QuickLauncherMachine::default()),
                    launcher_wake: Condvar::new(),
                    launcher_hud_visible: AtomicBool::new(false),
                    launcher_leader_held: AtomicBool::new(false),
                    launcher_trigger_seq: AtomicU64::new(0),
                    hud_telemetry: Mutex::new(HudTelemetry::default()),
                    last_error: Mutex::new(None),
                    window_actions_count: AtomicU64::new(0),
                    smooth_scroll_frames: AtomicU64::new(0),
                    debounced_clicks: AtomicU64::new(0),
                    button_remaps_count: AtomicU64::new(0),
                    launcher_triggers_count: AtomicU64::new(0),
                });
                rt.spawn_smooth_scroll_thread();
                rt.spawn_launcher_timer_thread();
                rt
            })
            .clone()
    }

    /// Update live configuration and start/stop OS hooks as needed.
    pub fn apply_config(&self, cfg: EngineConfig) -> EngineStatus {
        let should_run =
            cfg.master_enabled && (cfg.window.enabled || cfg.mouse.enabled || cfg.launcher.enabled);
        let window_enabled = cfg.master_enabled && cfg.window.enabled;
        let mouse_enabled = cfg.master_enabled && cfg.mouse.enabled;
        let launcher_enabled = cfg.master_enabled && cfg.launcher.enabled;
        let disable_accel = cfg.mouse.disable_pointer_acceleration;
        let pointer_speed = cfg.mouse.pointer_speed;
        let already_front = cfg.launcher.already_front_action;
        let new_leader = cfg.launcher.leader_key;

        let leader_changed = if let Ok(mut guard) = self.config.write() {
            let changed = guard.launcher.leader_key != new_leader;
            *guard = cfg;
            changed
        } else {
            false
        };

        // Apply or restore IOKit pointer acceleration immediately.
        let _ = self
            .pointer
            .apply(mouse_enabled, disable_accel, pointer_speed);

        // Immediately release any active window session (restoring AXEnhancedUserInterface via Drop)
        // if window control was turned off.
        if !window_enabled {
            if let Ok(mut local) = self.tap_state.lock() {
                local.window_session = None;
                local.hover_cancelled = false;
                local.swallow_cancelled_button = None;
                local.swallow_esc_up = false;
            }
        }

        if !mouse_enabled {
            if let Ok(mut smooth) = self.smooth_state.lock() {
                smooth.clear();
            }
            if let Ok(mut local) = self.tap_state.lock() {
                local.swallowed_remapped_buttons.clear();
            }
        }

        if !launcher_enabled || leader_changed {
            let effects = self
                .launcher_state
                .lock()
                .map(|mut sm| sm.reset())
                .unwrap_or_default();
            self.launcher_leader_held.store(false, Ordering::SeqCst);
            self.apply_launcher_effects(effects, already_front);
            if let Ok(mut tele) = self.hud_telemetry.lock() {
                tele.active_group_path.clear();
                tele.breadcrumb.clear();
            }
        }

        if should_run {
            self.ensure_tap_started();
        } else {
            self.stop_tap();
        }

        self.status()
    }

    pub fn ensure_tap_started(&self) {
        if self.tap_running.load(Ordering::SeqCst) {
            return;
        }
        if !accessibility::is_trusted() {
            if let Ok(mut err) = self.last_error.lock() {
                *err = Some("等待 macOS 辅助功能权限授权".to_owned());
            }
            return;
        }

        let rt = Self::shared();
        if rt
            .tap_starting
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }

        let (tx, rx) = mpsc::sync_channel::<bool>(1);
        let spawn_res = thread::Builder::new()
            .name("bettermac-event-tap".to_owned())
            .spawn(move || {
                rt.run_event_tap_loop(tx);
            });

        if spawn_res.is_err() {
            self.tap_starting.store(false, Ordering::SeqCst);
            return;
        }

        // Wait briefly for CGEventTapCreate result so `status()` reflects the real tap state.
        let _ = rx.recv_timeout(Duration::from_millis(150));
    }

    pub fn stop_tap(&self) {
        let rl_addr = self.run_loop_addr.swap(0, Ordering::SeqCst);
        if rl_addr != 0 {
            unsafe { CFRunLoopStop(rl_addr as CFRunLoopRef) };
        }
        self.tap_running.store(false, Ordering::SeqCst);
        self.tap_starting.store(false, Ordering::SeqCst);
        if let Ok(mut local) = self.tap_state.lock() {
            local.window_session = None;
            local.hover_cancelled = false;
            local.swallow_cancelled_button = None;
            local.swallow_esc_up = false;
            local.swallowed_remapped_buttons.clear();
        }
        if let Ok(mut sm) = self.launcher_state.lock() {
            let _ = sm.reset();
        }
        self.launcher_hud_visible.store(false, Ordering::SeqCst);
        self.launcher_leader_held.store(false, Ordering::SeqCst);
        if let Ok(mut tele) = self.hud_telemetry.lock() {
            tele.active_group_path.clear();
            tele.breadcrumb.clear();
        }
    }

    pub fn status(&self) -> EngineStatus {
        let cfg = self.config.read().map(|g| g.clone()).unwrap_or_default();
        let trusted = accessibility::is_trusted();
        let input_monitoring = accessibility::is_input_monitoring_granted();
        let tap_running = self.tap_running.load(Ordering::SeqCst);

        // If system permission was revoked at runtime, stop any stale tap cleanly.
        if !trusted && tap_running {
            self.stop_tap();
        } else if trusted
            && !tap_running
            && cfg.master_enabled
            && (cfg.window.enabled || cfg.mouse.enabled || cfg.launcher.enabled)
        {
            // Automatically start tap once user grants Accessibility permission.
            self.ensure_tap_started();
        }

        let live_tap = self.tap_running.load(Ordering::SeqCst);
        let (window_active, mouse_active, launcher_active) =
            compute_module_active_flags(&cfg, trusted, live_tap);

        EngineStatus {
            accessibility_trusted: trusted,
            input_monitoring_granted: input_monitoring,
            tap_running: live_tap,
            master_enabled: cfg.master_enabled,
            window_active,
            mouse_active,
            launcher_active,
            system_drag_gesture_enabled: accessibility::get_system_drag_gesture(),
            pointer_accel_overridden: self.pointer.is_overridden(),
            window_actions_count: self.window_actions_count.load(Ordering::Relaxed),
            smooth_scroll_frames: self.smooth_scroll_frames.load(Ordering::Relaxed),
            debounced_clicks: self.debounced_clicks.load(Ordering::Relaxed),
            button_remaps_count: self.button_remaps_count.load(Ordering::Relaxed),
            launcher_triggers_count: self.launcher_triggers_count.load(Ordering::Relaxed),
            last_error: self.last_error.lock().ok().and_then(|g| g.clone()),
        }
    }

    /// Zero-syscall snapshot of the quick-launcher HUD state for ultra-responsive overlay rendering.
    pub fn hud_state(&self) -> LauncherHudState {
        let (active_group_path, breadcrumb, last_triggered_key, last_triggered_label) = self
            .hud_telemetry
            .lock()
            .map(|g| {
                (
                    g.active_group_path.clone(),
                    g.breadcrumb.clone(),
                    g.last_key.clone(),
                    g.last_label.clone(),
                )
            })
            .unwrap_or_else(|_| (Vec::new(), Vec::new(), None, None));
        LauncherHudState {
            visible: self.launcher_hud_visible.load(Ordering::Acquire),
            leader_held: self.launcher_leader_held.load(Ordering::Acquire),
            active_group_path,
            breadcrumb,
            last_triggered_key,
            last_triggered_label,
            trigger_seq: self.launcher_trigger_seq.load(Ordering::Acquire),
        }
    }

    /// Trigger a binding directly (used by "Test / Launch" button in UI).
    pub fn trigger_binding_now(&self, binding: LauncherBinding) {
        let already_front = self
            .config
            .read()
            .map(|g| g.launcher.already_front_action)
            .unwrap_or(AlreadyFrontAction::Hide);
        self.apply_launcher_effects(vec![LauncherEffect::Trigger(binding)], already_front);
    }

    fn spawn_smooth_scroll_thread(self: &Arc<Self>) {
        let rt = Arc::clone(self);
        thread::Builder::new()
            .name("bettermac-smooth-scroll".to_owned())
            .spawn(move || {
                let tick = Duration::from_micros(8_333); // ~120 Hz
                let mut last_tick = Instant::now();
                loop {
                    let guard = match rt.smooth_state.lock() {
                        Ok(g) => g,
                        Err(_) => break,
                    };
                    let mut state = if !state_active(&guard) {
                        match rt.smooth_wake.wait(guard) {
                            Ok(g) => {
                                last_tick = Instant::now();
                                g
                            }
                            Err(_) => break,
                        }
                    } else {
                        guard
                    };

                    let cfg = rt
                        .config
                        .read()
                        .map(|g| g.mouse.clone())
                        .unwrap_or_default();
                    let now = Instant::now();
                    let dt_ms = now
                        .saturating_duration_since(last_tick)
                        .as_secs_f64()
                        .clamp(0.002, 0.032)
                        * 1000.0;
                    last_tick = now;

                    let delta = state.step(dt_ms, &cfg);
                    let still_active = state.is_active();
                    drop(state);

                    if let Some((dx, dy)) = delta {
                        post_pixel_scroll(dx, dy);
                        rt.smooth_scroll_frames.fetch_add(1, Ordering::Relaxed);
                    }

                    if still_active {
                        thread::sleep(tick);
                    }
                }
            })
            .ok();
    }

    fn spawn_launcher_timer_thread(self: &Arc<Self>) {
        let rt = Arc::clone(self);
        thread::Builder::new()
            .name("bettermac-launcher-timer".to_owned())
            .spawn(move || {
                let tick = Duration::from_millis(20);
                loop {
                    let guard = match rt.launcher_state.lock() {
                        Ok(g) => g,
                        Err(_) => break,
                    };
                    let mut sm = if !sm_active(&guard) {
                        match rt.launcher_wake.wait(guard) {
                            Ok(g) => g,
                            Err(_) => break,
                        }
                    } else {
                        guard
                    };

                    let lcfg = rt
                        .config
                        .read()
                        .map(|g| g.launcher.clone())
                        .unwrap_or_default();
                    let effects = sm.on_tick(Instant::now(), &lcfg);
                    let still_active = sm.is_leader_active();
                    drop(sm);

                    if !effects.is_empty() {
                        rt.apply_launcher_effects(effects, lcfg.already_front_action);
                    }

                    if still_active {
                        thread::sleep(tick);
                    }
                }
            })
            .ok();
    }

    fn run_event_tap_loop(self: Arc<Self>, ready_tx: mpsc::SyncSender<bool>) {
        let mask = event_mask_bit(kCGEventLeftMouseDown)
            | event_mask_bit(kCGEventLeftMouseUp)
            | event_mask_bit(kCGEventLeftMouseDragged)
            | event_mask_bit(kCGEventRightMouseDown)
            | event_mask_bit(kCGEventRightMouseUp)
            | event_mask_bit(kCGEventRightMouseDragged)
            | event_mask_bit(kCGEventOtherMouseDown)
            | event_mask_bit(kCGEventOtherMouseUp)
            | event_mask_bit(kCGEventOtherMouseDragged)
            | event_mask_bit(kCGEventMouseMoved)
            | event_mask_bit(kCGEventScrollWheel)
            | event_mask_bit(kCGEventFlagsChanged)
            | event_mask_bit(kCGEventKeyDown)
            | event_mask_bit(kCGEventKeyUp);

        let user_info = Arc::into_raw(Arc::clone(&self)) as *mut c_void;

        unsafe {
            let port = CGEventTapCreate(
                kCGHIDEventTap,
                kCGHeadInsertEventTap,
                kCGEventTapOptionDefault,
                mask,
                event_tap_callback,
                user_info,
            );

            if port.is_null() {
                let _ = Arc::from_raw(user_info as *const BetterMacRuntime);
                self.tap_running.store(false, Ordering::SeqCst);
                self.tap_starting.store(false, Ordering::SeqCst);
                if let Ok(mut err) = self.last_error.lock() {
                    *err = Some(
                        "无法创建全局事件监听，请在系统设置 -> 隐私与安全性中允许「辅助功能」与「输入监控」"
                            .to_owned(),
                    );
                }
                let _ = ready_tx.send(false);
                return;
            }

            if let Ok(mut err) = self.last_error.lock() {
                *err = None;
            }

            self.tap_port_addr.store(port as usize, Ordering::SeqCst);
            let source = CFMachPortCreateRunLoopSource(ptr::null(), port, 0);
            let run_loop = CFRunLoopGetCurrent();
            self.run_loop_addr.store(run_loop as usize, Ordering::SeqCst);

            CFRunLoopAddSource(run_loop, source, kCFRunLoopCommonModes);
            CGEventTapEnable(port, true);

            // Only mark `tap_running = true` AFTER the tap port is created and enabled.
            self.tap_running.store(true, Ordering::SeqCst);
            self.tap_starting.store(false, Ordering::SeqCst);
            let _ = ready_tx.send(true);

            CFRunLoopRun();

            CGEventTapEnable(port, false);
            self.run_loop_addr.store(0, Ordering::SeqCst);
            self.tap_port_addr.store(0, Ordering::SeqCst);
            CFRelease(source as CFTypeRef);
            CFRelease(port as CFTypeRef);
            let _ = Arc::from_raw(user_info as *const BetterMacRuntime);
        }

        self.tap_running.store(false, Ordering::SeqCst);
        self.tap_starting.store(false, Ordering::SeqCst);
    }

    fn handle_event(&self, event_type: CGEventType, event: CGEventRef) -> CGEventRef {
        if event_type == kCGEventTapDisabledByTimeout || event_type == kCGEventTapDisabledByUserInput
        {
            let port_addr = self.tap_port_addr.load(Ordering::SeqCst);
            if port_addr != 0 {
                unsafe { CGEventTapEnable(port_addr as CFMachPortRef, true) };
            }
            return event;
        }

        if event.is_null() {
            return event;
        }

        // Ignore synthetic events created by BetterMac itself.
        let user_data = unsafe { CGEventGetIntegerValueField(event, kCGEventSourceUserData) };
        if user_data == BETTERMAC_EVENT_USER_DATA {
            return event;
        }

        let cfg = match self.config.read() {
            Ok(g) => g.clone(),
            Err(_) => return event,
        };
        if !cfg.master_enabled {
            return event;
        }

        // 1. Window Control Engine (Move & Resize)
        if cfg.window.enabled {
            if self.handle_window_event(&cfg, event_type, event) {
                return ptr::null_mut();
            }
        }

        // 2. Quick-Launcher Tap-Hold Engine (Leader + Key / Multi-Level Group Launch)
        if cfg.launcher.enabled {
            if self.handle_launcher_event(&cfg, event_type, event) {
                return ptr::null_mut();
            }
        }

        // 3. Mouse Enhancement Engine (Scroll, Debounce, Button Remap)
        if cfg.mouse.enabled {
            if self.handle_mouse_event(&cfg, event_type, event) {
                return ptr::null_mut();
            }
        }

        event
    }

    /// Returns `true` when the event is consumed by the Quick-Launcher Tap-Hold engine.
    fn handle_launcher_event(
        &self,
        cfg: &EngineConfig,
        event_type: CGEventType,
        event: CGEventRef,
    ) -> bool {
        let lcfg = &cfg.launcher;

        // Check per-app exclusions only when frontmost app is in excluded list and we're idle.
        if !lcfg.excluded_apps.is_empty() && !self.launcher_leader_held.load(Ordering::Relaxed) {
            if let Some(front) = accessibility::frontmost_bundle_id() {
                if lcfg.excluded_apps.iter().any(|ex| ex == &front) {
                    return false;
                }
            }
        }

        let now = Instant::now();
        match event_type {
            kCGEventLeftMouseDown | kCGEventRightMouseDown => {
                if !self.launcher_leader_held.load(Ordering::Relaxed) {
                    return false;
                }
                let effects = self
                    .launcher_state
                    .lock()
                    .map(|mut sm| {
                        let eff = sm.on_mouse_down(lcfg);
                        self.launcher_leader_held
                            .store(sm.is_leader_active(), Ordering::Release);
                        eff
                    })
                    .unwrap_or_default();
                if !effects.is_empty() {
                    self.apply_launcher_effects(effects, lcfg.already_front_action);
                }
                false
            }
            kCGEventFlagsChanged => {
                if !lcfg.leader_key.is_modifier_key() {
                    return false;
                }
                let key_code =
                    unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } as u16;
                let flags = unsafe { CGEventGetFlags(event) };
                let decision = match self.launcher_state.lock() {
                    Ok(mut sm) => {
                        let d = sm.on_flags_changed(key_code, flags, now, lcfg);
                        let active = sm.is_leader_active();
                        self.launcher_leader_held.store(active, Ordering::Release);
                        if active {
                            self.launcher_wake.notify_one();
                        }
                        d
                    }
                    Err(_) => return false,
                };
                if !decision.effects.is_empty() {
                    self.apply_launcher_effects(decision.effects, lcfg.already_front_action);
                }
                decision.consume
            }
            kCGEventKeyDown => {
                let key_code =
                    unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } as u16;
                let flags = unsafe { CGEventGetFlags(event) };
                let is_autorepeat =
                    unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventAutorepeat) } != 0;

                let decision = match self.launcher_state.lock() {
                    Ok(mut sm) => {
                        let d = sm.on_key_down(key_code, flags, is_autorepeat, now, lcfg);
                        let active = sm.is_leader_active();
                        self.launcher_leader_held.store(active, Ordering::Release);
                        if active {
                            self.launcher_wake.notify_one();
                        }
                        d
                    }
                    Err(_) => return false,
                };
                if !decision.effects.is_empty() {
                    self.apply_launcher_effects(decision.effects, lcfg.already_front_action);
                }
                decision.consume
            }
            kCGEventKeyUp => {
                let key_code =
                    unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } as u16;
                let decision = match self.launcher_state.lock() {
                    Ok(mut sm) => {
                        let d = sm.on_key_up(key_code, now, lcfg);
                        let active = sm.is_leader_active();
                        self.launcher_leader_held.store(active, Ordering::Release);
                        d
                    }
                    Err(_) => return false,
                };
                if !decision.effects.is_empty() {
                    self.apply_launcher_effects(decision.effects, lcfg.already_front_action);
                }
                decision.consume
            }
            _ => false,
        }
    }

    fn apply_launcher_effects(
        &self,
        effects: Vec<LauncherEffect>,
        already_front: AlreadyFrontAction,
    ) {
        for effect in effects {
            match effect {
                LauncherEffect::PostKey {
                    key_code,
                    key_down,
                    flags,
                } => {
                    post_single_key(key_code, key_down, flags);
                }
                LauncherEffect::SetHudVisible(visible) => {
                    self.launcher_hud_visible.store(visible, Ordering::Release);
                }
                LauncherEffect::SetGroupState {
                    active_group_path,
                    breadcrumb,
                } => {
                    if let Ok(mut tele) = self.hud_telemetry.lock() {
                        tele.active_group_path = active_group_path;
                        tele.breadcrumb = breadcrumb;
                    }
                }
                LauncherEffect::Trigger(binding) => {
                    self.launcher_hud_visible.store(false, Ordering::Release);
                    self.launcher_triggers_count.fetch_add(1, Ordering::Relaxed);
                    self.launcher_trigger_seq.fetch_add(1, Ordering::Release);
                    if let Ok(mut tele) = self.hud_telemetry.lock() {
                        tele.active_group_path.clear();
                        tele.breadcrumb.clear();
                        tele.last_key = Some(binding.key.clone());
                        tele.last_label = Some(binding.label.clone());
                    }
                    execute_launcher_binding(binding, already_front);
                }
            }
        }
    }

    /// Returns `true` when the event is consumed by the Window Engine.
    fn handle_window_event(
        &self,
        cfg: &EngineConfig,
        event_type: CGEventType,
        event: CGEventRef,
    ) -> bool {
        let wcfg = &cfg.window;
        let flags = unsafe { CGEventGetFlags(event) };
        let loc = unsafe { CGEventGetLocation(event) };
        let cursor = Point2D { x: loc.x, y: loc.y };

        let Ok(mut local) = self.tap_state.lock() else {
            return false;
        };

        // Swallow matching Esc KeyUp after cancelling a window session.
        if event_type == kCGEventKeyUp && local.swallow_esc_up {
            let key_code = unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) };
            if key_code == 53 {
                local.swallow_esc_up = false;
                return true;
            }
        }

        // Esc cancels active move/resize and restores the original frame.
        if event_type == kCGEventKeyDown && wcfg.esc_to_cancel {
            let key_code = unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) };
            if key_code == 53 {
                if let Some(session) = local.window_session.take() {
                    session.window.set_position(session.initial_origin);
                    session.window.set_size(session.initial_size);
                    session.window.set_position(session.initial_origin);
                    local.swallow_esc_up = true;
                    if session.from_hover {
                        local.hover_cancelled = true;
                    } else {
                        local.swallow_cancelled_button = Some(session.mouse_button);
                    }
                    return true;
                }
            }
            return false;
        }

        // Release hover session (and reset hover_cancelled latch) as soon as modifier keys are released.
        if event_type == kCGEventFlagsChanged {
            if let Some(session) = &local.window_session {
                if session.from_hover {
                    let still_held = match session.kind {
                        WindowOpKind::Move => wcfg.move_modifiers.matches_cg_flags(flags),
                        WindowOpKind::Resize(_) => wcfg.resize_modifiers.matches_cg_flags(flags),
                    };
                    if !still_held {
                        local.window_session = None;
                    }
                }
            }
            if local.hover_cancelled {
                let any_match = (wcfg.move_enabled && wcfg.move_modifiers.matches_cg_flags(flags))
                    || (wcfg.resize_enabled && wcfg.resize_modifiers.matches_cg_flags(flags));
                if !any_match {
                    local.hover_cancelled = false;
                }
            }
            return false;
        }

        match wcfg.trigger_mode {
            WindowTriggerMode::Drag => match event_type {
                kCGEventLeftMouseDown => {
                    local.swallow_cancelled_button = None;
                    if wcfg.move_enabled && wcfg.move_modifiers.matches_cg_flags(flags) {
                        if let Some(session) = start_window_session(cursor, false, 0, wcfg, false) {
                            local.window_session = Some(session);
                            self.window_actions_count.fetch_add(1, Ordering::Relaxed);
                            return true;
                        }
                    }
                    false
                }
                kCGEventRightMouseDown => {
                    local.swallow_cancelled_button = None;
                    if wcfg.resize_enabled
                        && wcfg.resize_mouse_button == ResizeMouseButton::Right
                        && wcfg.resize_modifiers.matches_cg_flags(flags)
                    {
                        if let Some(session) = start_window_session(cursor, true, 1, wcfg, false) {
                            local.window_session = Some(session);
                            self.window_actions_count.fetch_add(1, Ordering::Relaxed);
                            return true;
                        }
                    }
                    false
                }
                kCGEventOtherMouseDown => {
                    let btn =
                        unsafe { CGEventGetIntegerValueField(event, kCGMouseEventButtonNumber) };
                    if local.swallow_cancelled_button == Some(btn) {
                        local.swallow_cancelled_button = None;
                    }
                    if btn == 2
                        && wcfg.resize_enabled
                        && wcfg.resize_mouse_button == ResizeMouseButton::Middle
                        && wcfg.resize_modifiers.matches_cg_flags(flags)
                    {
                        if let Some(session) = start_window_session(cursor, true, 2, wcfg, false) {
                            local.window_session = Some(session);
                            self.window_actions_count.fetch_add(1, Ordering::Relaxed);
                            return true;
                        }
                    }
                    false
                }
                kCGEventLeftMouseDragged
                | kCGEventRightMouseDragged
                | kCGEventOtherMouseDragged => {
                    let btn = match event_type {
                        kCGEventLeftMouseDragged => 0,
                        kCGEventRightMouseDragged => 1,
                        _ => unsafe {
                            CGEventGetIntegerValueField(event, kCGMouseEventButtonNumber)
                        },
                    };
                    if local.swallow_cancelled_button == Some(btn) {
                        return true;
                    }
                    if let Some(session) = local.window_session.as_mut() {
                        if !session.from_hover && session.mouse_button == btn {
                            apply_session_delta(session, cursor);
                            return true;
                        }
                    }
                    false
                }
                kCGEventLeftMouseUp => {
                    if local.swallow_cancelled_button == Some(0) {
                        local.swallow_cancelled_button = None;
                        return true;
                    }
                    if local
                        .window_session
                        .as_ref()
                        .is_some_and(|s| !s.from_hover && s.mouse_button == 0)
                    {
                        local.window_session = None;
                        return true;
                    }
                    false
                }
                kCGEventRightMouseUp => {
                    if local.swallow_cancelled_button == Some(1) {
                        local.swallow_cancelled_button = None;
                        return true;
                    }
                    if local
                        .window_session
                        .as_ref()
                        .is_some_and(|s| !s.from_hover && s.mouse_button == 1)
                    {
                        local.window_session = None;
                        return true;
                    }
                    false
                }
                kCGEventOtherMouseUp => {
                    let btn =
                        unsafe { CGEventGetIntegerValueField(event, kCGMouseEventButtonNumber) };
                    if local.swallow_cancelled_button == Some(btn) {
                        local.swallow_cancelled_button = None;
                        return true;
                    }
                    if local
                        .window_session
                        .as_ref()
                        .is_some_and(|s| !s.from_hover && s.mouse_button == btn)
                    {
                        local.window_session = None;
                        return true;
                    }
                    false
                }
                _ => false,
            },
            WindowTriggerMode::Hover => {
                if event_type != kCGEventMouseMoved {
                    return false;
                }
                let resize_match = wcfg.resize_enabled
                    && wcfg.resize_modifiers != wcfg.move_modifiers
                    && wcfg.resize_modifiers.matches_cg_flags(flags);
                let move_match = wcfg.move_enabled && wcfg.move_modifiers.matches_cg_flags(flags);

                let desired = if resize_match {
                    Some(true)
                } else if move_match {
                    Some(false)
                } else {
                    None
                };

                match desired {
                    None => {
                        local.window_session = None;
                        local.hover_cancelled = false;
                        false
                    }
                    Some(is_resize) => {
                        if local.hover_cancelled {
                            return false;
                        }
                        let needs_new = match &local.window_session {
                            None => true,
                            Some(s) => {
                                !s.from_hover
                                    || matches!(s.kind, WindowOpKind::Resize(_)) != is_resize
                            }
                        };
                        if needs_new {
                            local.window_session =
                                start_window_session(cursor, is_resize, -1, wcfg, true);
                            if local.window_session.is_some() {
                                self.window_actions_count.fetch_add(1, Ordering::Relaxed);
                            }
                        } else if let Some(session) = local.window_session.as_mut() {
                            apply_session_delta(session, cursor);
                        }
                        false
                    }
                }
            }
        }
    }

    /// Returns `true` when the event is consumed by the Mouse Enhancement Engine.
    fn handle_mouse_event(
        &self,
        cfg: &EngineConfig,
        event_type: CGEventType,
        event: CGEventRef,
    ) -> bool {
        let mcfg = &cfg.mouse;

        match event_type {
            kCGEventScrollWheel => {
                // Only process discrete mouse scroll wheel events; leave trackpads completely native.
                let is_continuous =
                    unsafe { CGEventGetIntegerValueField(event, kCGScrollWheelEventIsContinuous) };
                if is_continuous != 0 {
                    return false;
                }

                // Preserve native Cmd+Wheel / Ctrl+Wheel zoom gestures untouched.
                let flags = unsafe { CGEventGetFlags(event) };
                if (flags & (kCGEventFlagMaskCommand | kCGEventFlagMaskControl)) != 0 {
                    return false;
                }

                if !mcfg.excluded_apps.is_empty()
                    && is_cursor_app_excluded(event, &mcfg.excluded_apps)
                {
                    return false;
                }

                let mut raw_dy = unsafe {
                    CGEventGetIntegerValueField(event, kCGScrollWheelEventPointDeltaAxis1)
                } as f64;
                let mut raw_dx = unsafe {
                    CGEventGetIntegerValueField(event, kCGScrollWheelEventPointDeltaAxis2)
                } as f64;

                if raw_dy == 0.0 {
                    let line_y = unsafe {
                        CGEventGetIntegerValueField(event, kCGScrollWheelEventDeltaAxis1)
                    };
                    raw_dy = (line_y as f64) * 18.0;
                }
                if raw_dx == 0.0 {
                    let line_x = unsafe {
                        CGEventGetIntegerValueField(event, kCGScrollWheelEventDeltaAxis2)
                    };
                    raw_dx = (line_x as f64) * 18.0;
                }

                if raw_dx == 0.0 && raw_dy == 0.0 {
                    return false;
                }

                let shift_down = (flags & kCGEventFlagMaskShift) != 0;
                let option_down = (flags & kCGEventFlagMaskAlternate) != 0;
                let (dx, dy, needs_rewrite) =
                    transform_scroll_deltas(raw_dx, raw_dy, shift_down, option_down, mcfg);

                if mcfg.smooth_scroll {
                    if let Ok(mut smooth) = self.smooth_state.lock() {
                        smooth.push_impulse(dx, dy, Instant::now(), mcfg);
                        self.smooth_wake.notify_one();
                    }
                    return true;
                }

                if needs_rewrite {
                    post_pixel_scroll(quantize_nonzero_pixel(dx), quantize_nonzero_pixel(dy));
                    return true;
                }
                false
            }
            kCGEventLeftMouseDown | kCGEventRightMouseDown | kCGEventOtherMouseDown => {
                let button = match event_type {
                    kCGEventLeftMouseDown => 0,
                    kCGEventRightMouseDown => 1,
                    _ => unsafe { CGEventGetIntegerValueField(event, kCGMouseEventButtonNumber) },
                };

                // 1. Hardware micro-switch debouncing
                if mcfg.debounce_enabled {
                    if let Ok(mut local) = self.tap_state.lock() {
                        if local.debouncer.should_suppress_down(
                            button,
                            Instant::now(),
                            mcfg.debounce_ms,
                        ) {
                            self.debounced_clicks.fetch_add(1, Ordering::Relaxed);
                            return true;
                        }
                    }
                }

                // 2. Auxiliary button remapping (Middle=2, Back/Btn4=3, Forward/Btn5=4)
                if event_type == kCGEventOtherMouseDown {
                    let action = action_for_button(button, mcfg);
                    if action != MouseButtonAction::Default {
                        if !mcfg.excluded_apps.is_empty()
                            && is_cursor_app_excluded(event, &mcfg.excluded_apps)
                        {
                            return false;
                        }
                        if let Ok(mut local) = self.tap_state.lock() {
                            local.swallowed_remapped_buttons.push(button);
                        }
                        if action != MouseButtonAction::Disabled {
                            perform_button_action(action);
                            self.button_remaps_count.fetch_add(1, Ordering::Relaxed);
                        }
                        return true;
                    }
                }
                false
            }
            kCGEventLeftMouseUp | kCGEventRightMouseUp | kCGEventOtherMouseUp => {
                let button = match event_type {
                    kCGEventLeftMouseUp => 0,
                    kCGEventRightMouseUp => 1,
                    _ => unsafe { CGEventGetIntegerValueField(event, kCGMouseEventButtonNumber) },
                };

                if mcfg.debounce_enabled {
                    if let Ok(mut local) = self.tap_state.lock() {
                        if local.debouncer.should_suppress_up(button) {
                            return true;
                        }
                    }
                }

                if event_type == kCGEventOtherMouseUp {
                    if let Ok(mut local) = self.tap_state.lock() {
                        if let Some(pos) = local
                            .swallowed_remapped_buttons
                            .iter()
                            .position(|&b| b == button)
                        {
                            local.swallowed_remapped_buttons.remove(pos);
                            return true;
                        }
                    }
                }
                false
            }
            _ => false,
        }
    }
}

fn state_active(state: &SmoothScrollState) -> bool {
    state.is_active()
}

fn sm_active(sm: &QuickLauncherMachine) -> bool {
    sm.is_leader_active()
}

fn action_for_button(button: i64, mcfg: &crate::config::MouseConfig) -> MouseButtonAction {
    match button {
        2 => mcfg.middle_button_action,
        3 => mcfg.button4_action,
        4 => mcfg.button5_action,
        _ => MouseButtonAction::Default,
    }
}

fn is_cursor_app_excluded(event: CGEventRef, excluded: &[String]) -> bool {
    let loc = unsafe { CGEventGetLocation(event) };
    let Some(win) = AxWindow::under_cursor(loc.x, loc.y) else {
        return false;
    };
    win.bundle_id
        .as_deref()
        .is_some_and(|id| excluded.iter().any(|ex| ex == id))
}

fn start_window_session(
    cursor: Point2D,
    is_resize: bool,
    mouse_button: i64,
    wcfg: &crate::config::WindowConfig,
    from_hover: bool,
) -> Option<ActiveWindowSession> {
    let mut win = AxWindow::under_cursor(cursor.x, cursor.y)?;
    if let Some(bundle_id) = win.bundle_id.as_deref() {
        if wcfg.excluded_apps.iter().any(|ex| ex == bundle_id) {
            return None;
        }
    }
    if wcfg.ignore_fullscreen && win.is_fullscreen() {
        return None;
    }

    let initial_origin = win.position()?;
    let initial_size = win.size()?;

    if wcfg.focus_on_action {
        win.raise_and_focus();
    }
    if wcfg.disable_enhanced_ui {
        win.suspend_enhanced_ui();
    }

    let kind = if is_resize {
        let edges = detect_resize_edges(initial_origin, initial_size, cursor, wcfg.resize_mode);
        WindowOpKind::Resize(edges)
    } else {
        WindowOpKind::Move
    };

    Some(ActiveWindowSession {
        window: win,
        kind,
        from_hover,
        mouse_button,
        initial_cursor: cursor,
        initial_origin,
        initial_size,
        last_apply: Instant::now() - Duration::from_millis(10),
    })
}

fn apply_session_delta(session: &mut ActiveWindowSession, cursor: Point2D) {
    let now = Instant::now();
    if now.saturating_duration_since(session.last_apply) < Duration::from_millis(4) {
        return;
    }
    session.last_apply = now;

    let dx = cursor.x - session.initial_cursor.x;
    let dy = cursor.y - session.initial_cursor.y;

    match session.kind {
        WindowOpKind::Move => {
            session.window.set_position(Point2D {
                x: session.initial_origin.x + dx,
                y: session.initial_origin.y + dy,
            });
        }
        WindowOpKind::Resize(edges) => {
            let (new_origin, new_size) = compute_resized_frame(
                session.initial_origin,
                session.initial_size,
                dx,
                dy,
                edges,
                Size2D {
                    width: 180.0,
                    height: 120.0,
                },
            );
            if edges.left || edges.top {
                let shrinking = new_size.width < session.initial_size.width
                    || new_size.height < session.initial_size.height;
                if shrinking {
                    session.window.set_size(new_size);
                    session.window.set_position(new_origin);
                } else {
                    session.window.set_position(new_origin);
                    session.window.set_size(new_size);
                }
            } else {
                session.window.set_size(new_size);
            }
        }
    }
}

fn post_pixel_scroll(dx: i32, dy: i32) {
    if dx == 0 && dy == 0 {
        return;
    }
    unsafe {
        let ev = CGEventCreateScrollWheelEvent2(ptr::null(), kCGScrollEventUnitPixel, 2, dy, dx, 0);
        if ev.is_null() {
            return;
        }
        CGEventSetIntegerValueField(ev, kCGEventSourceUserData, BETTERMAC_EVENT_USER_DATA);
        CGEventPost(kCGHIDEventTap, ev);
        CFRelease(ev as CFTypeRef);
    }
}

unsafe extern "C" fn event_tap_callback(
    _proxy: CGEventTapProxy,
    event_type: CGEventType,
    event: CGEventRef,
    user_info: *mut c_void,
) -> CGEventRef {
    if user_info.is_null() {
        return event;
    }
    let rt = unsafe { &*(user_info as *const BetterMacRuntime) };
    rt.handle_event(event_type, event)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn permission_truth_never_reports_active_without_trust_and_live_tap() {
        let cfg = EngineConfig::default();

        // Untrusted -> all false even if tap flag were somehow true
        assert_eq!(
            compute_module_active_flags(&cfg, false, false),
            (false, false, false)
        );
        assert_eq!(
            compute_module_active_flags(&cfg, false, true),
            (false, false, false)
        );

        // Trusted but tap NOT running -> all false
        assert_eq!(
            compute_module_active_flags(&cfg, true, false),
            (false, false, false)
        );

        // Trusted AND tap running -> respects master + per-module enabled flags
        assert_eq!(
            compute_module_active_flags(&cfg, true, true),
            (true, true, true)
        );

        let mut partial = cfg.clone();
        partial.mouse.enabled = false;
        assert_eq!(
            compute_module_active_flags(&partial, true, true),
            (true, false, true)
        );

        let mut paused = cfg;
        paused.master_enabled = false;
        assert_eq!(
            compute_module_active_flags(&paused, true, true),
            (false, false, false)
        );
    }
}
