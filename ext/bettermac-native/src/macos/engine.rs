#![allow(non_upper_case_globals)]

use std::collections::VecDeque;
use std::ffi::c_void;
use std::future::Future;
use std::pin::Pin;
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Condvar, Mutex, OnceLock, RwLock, mpsc};
use std::task::{Context, Poll, Waker};
use std::thread;
use std::time::{Duration, Instant};

use crate::config::{
    EngineConfig, EngineStatus, LauncherBinding, LauncherHudState,
    MouseButtonAction, MouseGestureButton, WindowConfig, WindowShortcutAction, WindowTriggerMode,
};
use crate::debounce::ClickDebouncer;
use crate::geometry::{
    Point2D, Size2D, WindowFrameOp, WindowOpKind, compute_window_frame_op, detect_resize_edges,
    frame_matches,
};
use crate::launcher::{LauncherEffect, QuickLauncherMachine};
use crate::macos::accessibility::{self, AxWindow};
use crate::macos::actions::{execute_launcher_binding, perform_button_action, post_single_key};
use crate::macos::ffi::*;
use crate::macos::mouse_gesture::{MouseGesture, Outcome};
use crate::macos::pointer::PointerController;
use crate::macos::preview::PreviewInput;
use crate::macos::window_shortcuts::dispatch_window_shortcut;
use crate::smooth::{SmoothScrollState, quantize_nonzero_pixel, transform_scroll_deltas};
use crate::window_shortcuts::match_window_shortcut;

const MIN_WINDOW_SIZE: Size2D = Size2D {
    width: 180.0,
    height: 120.0,
};

struct ActiveWindowSession {
    window: Arc<AxWindow>,
    from_hover: bool,
    mouse_button: i64,
    initial_origin: Point2D,
    initial_size: Size2D,
    gesture: WindowGesture,
    cursor_override: Option<super::cursor::WindowCursor>,
    focus_pending: bool,
}

struct WindowGesture {
    kind: WindowOpKind,
    origin: Point2D,
    size: Size2D,
    anchor: Point2D,
    last: Point2D,
}

impl WindowGesture {
    fn frame(&self) -> WindowFrameOp {
        compute_window_frame_op(self.kind, self.origin, self.size, self.anchor, self.last, MIN_WINDOW_SIZE)
    }

    // Rebase on the last requested frame. AX may still be applying it on another thread.
    fn switch(&mut self, resize: bool) -> bool {
        if matches!(self.kind, WindowOpKind::Resize(_)) == resize {
            return false;
        }
        match self.frame() {
            WindowFrameOp::Move(origin) => self.origin = origin,
            WindowFrameOp::Resize { origin, size, .. } => {
                self.origin = origin;
                self.size = size;
            }
            WindowFrameOp::Restore { .. }
            | WindowFrameOp::VerifyRestore { .. }
            | WindowFrameOp::CenterIn { .. } => unreachable!(),
        }
        self.anchor = self.last;
        self.kind = if resize {
            WindowOpKind::Resize(detect_resize_edges(self.origin, self.size, self.anchor))
        } else {
            WindowOpKind::Move
        };
        true
    }
}

#[derive(Default)]
struct TapLocalState {
    snap: super::snap::SnapDrag,
    window_session: Option<ActiveWindowSession>,
    /// Set when user presses Esc to cancel a Hover window session; cleared once modifiers are released.
    hover_cancelled: bool,
    /// Mouse button of a Drag window session cancelled via Esc so its remaining drag/up events are swallowed.
    swallow_cancelled_button: Option<i64>,
    /// Consume matching Esc KeyUp after cancelling a window session.
    swallow_esc_up: bool,
    /// Window shortcut keys whose KeyDown was intercepted; only swallow their matching KeyUp.
    swallowed_window_shortcut_keys: Vec<u16>,
    /// Auxiliary mouse buttons whose Down event was intercepted for remapping; only swallow their matching Up.
    swallowed_remapped_buttons: Vec<i64>,
    debouncer: ClickDebouncer,
    mouse_gesture: MouseGesture,
    /// Consume matching Esc KeyUp after cancelling an active mouse drag swipe.
    swallow_gesture_esc_up: bool,
}

impl TapLocalState {
    #[inline]
    fn needs_window_lock(&self) -> bool {
        self.window_session.is_some()
            || self.swallow_esc_up
            || self.hover_cancelled
            || self.swallow_cancelled_button.is_some()
    }
}

struct WindowFrameTask<W> {
    window: Arc<W>,
    op: WindowFrameOp,
}

struct WindowQueueState<W> {
    restores: Vec<WindowFrameTask<W>>,
    pending: VecDeque<WindowFrameTask<W>>,
    retired: Vec<Arc<W>>,
    shutdown: bool,
}

impl<W> Default for WindowQueueState<W> {
    fn default() -> Self {
        Self {
            restores: Vec::new(),
            pending: VecDeque::new(),
            retired: Vec::new(),
            shutdown: false,
        }
    }
}

/// Latest-wins coalescing async queue for Accessibility window updates.
/// Keeps `CGEventTap` completely free of blocking AX IPC during high-frequency (125–1000Hz)
/// window drag/resize sessions while preserving exact final placement, `Esc` restore precedence,
/// and off-thread `AXEnhancedUserInterface` restoration on drop.
pub(crate) struct WindowFrameQueue<W> {
    state: Mutex<WindowQueueState<W>>,
    wake: Condvar,
}

impl<W> Default for WindowFrameQueue<W> {
    fn default() -> Self {
        Self {
            state: Mutex::new(WindowQueueState::default()),
            wake: Condvar::new(),
        }
    }
}

impl<W> WindowFrameQueue<W> {
    pub(crate) fn enqueue_frame(&self, window: Arc<W>, op: WindowFrameOp) {
        if let Ok(mut st) = self.state.lock() {
            // A move writes only position and a resize may write only size. Keep the
            // final frame of each phase when Shift changes faster than AX can respond.
            if let Some(last) = st.pending.back_mut()
                && Arc::ptr_eq(&last.window, &window)
                && std::mem::discriminant(&last.op) == std::mem::discriminant(&op)
            {
                last.op = op;
            } else {
                st.pending.push_back(WindowFrameTask { window, op });
            }
            self.wake.notify_one();
        }
    }

    pub(crate) fn enqueue_restore(&self, window: Arc<W>, origin: Point2D, size: Size2D) {
        if let Ok(mut st) = self.state.lock() {
            st.pending.retain(|task| !Arc::ptr_eq(&task.window, &window));
            st.restores.push(WindowFrameTask {
                window,
                op: WindowFrameOp::Restore { origin, size },
            });
            self.wake.notify_one();
        }
    }

    pub(crate) fn retire_window(&self, window: Arc<W>) {
        if let Ok(mut st) = self.state.lock() {
            st.retired.push(window);
            self.wake.notify_one();
        }
    }

    pub(crate) fn clear_pending(&self) {
        if let Ok(mut st) = self.state.lock() {
            st.pending.clear();
        }
    }

    #[cfg(test)]
    pub(crate) fn shutdown(&self) {
        if let Ok(mut st) = self.state.lock() {
            st.shutdown = true;
            self.wake.notify_all();
        }
    }

    /// Worker drain loop: applies restores first, then latest coalesced move/resize frame,
    /// and retires/drops finished window handles only after their pending frames complete.
    pub(crate) fn run_worker<F>(&self, mut apply_fn: F)
    where
        F: FnMut(&Arc<W>, WindowFrameOp),
    {
        loop {
            let mut task: Option<WindowFrameTask<W>> = None;
            let mut to_drop: Vec<Arc<W>> = Vec::new();
            {
                let mut st = match self.state.lock() {
                    Ok(g) => g,
                    Err(_) => break,
                };
                while st.restores.is_empty()
                    && st.pending.is_empty()
                    && st.retired.is_empty()
                    && !st.shutdown
                {
                    st = match self.wake.wait(st) {
                        Ok(g) => g,
                        Err(_) => return,
                    };
                }
                if !st.restores.is_empty() {
                    task = Some(st.restores.remove(0));
                } else if let Some(next) = st.pending.pop_front() {
                    task = Some(next);
                } else if !st.retired.is_empty() {
                    std::mem::swap(&mut to_drop, &mut st.retired);
                } else if st.shutdown {
                    break;
                }
            }

            if let Some(t) = task {
                apply_fn(&t.window, t.op);
                drop(t);
            }
            drop(to_drop);
        }
    }
}

struct CursorAppCacheEntry {
    x: f64,
    y: f64,
    checked_at: Instant,
    bundle_id: Option<String>,
}

/// Pure fast-path pre-filter used before acquiring `tap_state.lock()` on high-frequency
/// mouse move, drag, click, and modifier events when no window session is active.
#[inline]
pub(crate) fn window_event_may_activate(
    wcfg: &WindowConfig,
    event_type: CGEventType,
    flags: u64,
) -> bool {
    match wcfg.trigger_mode {
        WindowTriggerMode::Hover => {
            (event_type == kCGEventMouseMoved
                && wcfg.move_enabled && wcfg.move_modifiers.matches_cg_flags(flags))
                || (matches!(event_type, kCGEventMouseMoved | kCGEventFlagsChanged)
                    && wcfg.resize_enabled && wcfg.resize_modifiers.matches_cg_flags(flags))
        }
        WindowTriggerMode::Drag => match event_type {
            kCGEventLeftMouseDown => {
                (wcfg.move_enabled && wcfg.move_modifiers.matches_cg_flags(flags))
                    || (wcfg.resize_enabled && wcfg.resize_modifiers.matches_cg_flags(flags))
            }
            _ => false,
        },
    }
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
/// - Coalesced async Accessibility window-frame worker (Condvar-gated, 0% idle CPU, zero tap blocking)
/// - 120Hz deadline-paced smooth-scroll emitter thread (Condvar-gated, 0% idle CPU)
/// - 20ms launcher hold/HUD timer thread (Condvar-gated, 0% idle CPU)
/// - IOKit pointer acceleration controller
pub struct BetterMacRuntime {
    started_at: Instant,
    config: RwLock<Arc<EngineConfig>>,
    tap_running: AtomicBool,
    tap_starting: AtomicBool,
    tap_port_addr: AtomicUsize,
    run_loop_addr: AtomicUsize,
    pointer: PointerController,
    preview: PreviewInput,
    window_queue: WindowFrameQueue<AxWindow>,
    smooth_state: Mutex<SmoothScrollState>,
    smooth_wake: Condvar,
    tap_state: Mutex<TapLocalState>,
    window_session_active: AtomicBool,
    window_needs_lock: AtomicBool,
    window_shortcut_swallowed_count: AtomicUsize,
    shortcut_recording: AtomicBool,
    remapped_swallowed_count: AtomicUsize,
    mouse_gesture_active: AtomicBool,
    cursor_app_cache: Mutex<Option<CursorAppCacheEntry>>,
    launcher_state: Mutex<QuickLauncherMachine>,
    launcher_wake: Condvar,
    launcher_hud_visible: AtomicBool,
    launcher_leader_held: AtomicBool,
    launcher_swallowed_count: AtomicUsize,
    launcher_trigger_seq: AtomicU64,
    hud_version: AtomicU64,
    hud_waiters: Mutex<Vec<Waker>>,
    last_typing_us: AtomicU64,
    hud_telemetry: Mutex<HudTelemetry>,
    system_drag_cached: AtomicBool,
    system_drag_checked_at: Mutex<Option<Instant>>,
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
                    started_at: Instant::now(),
                    config: RwLock::new(Arc::new(EngineConfig::default())),
                    tap_running: AtomicBool::new(false),
                    tap_starting: AtomicBool::new(false),
                    tap_port_addr: AtomicUsize::new(0),
                    run_loop_addr: AtomicUsize::new(0),
                    pointer: PointerController::default(),
                    preview: PreviewInput::default(),
                    window_queue: WindowFrameQueue::default(),
                    smooth_state: Mutex::new(SmoothScrollState::default()),
                    smooth_wake: Condvar::new(),
                    tap_state: Mutex::new(TapLocalState::default()),
                    window_session_active: AtomicBool::new(false),
                    window_needs_lock: AtomicBool::new(false),
                    window_shortcut_swallowed_count: AtomicUsize::new(0),
                    shortcut_recording: AtomicBool::new(false),
                    remapped_swallowed_count: AtomicUsize::new(0),
                    mouse_gesture_active: AtomicBool::new(false),
                    cursor_app_cache: Mutex::new(None),
                    launcher_state: Mutex::new(QuickLauncherMachine::default()),
                    launcher_wake: Condvar::new(),
                    launcher_hud_visible: AtomicBool::new(false),
                    launcher_leader_held: AtomicBool::new(false),
                    launcher_swallowed_count: AtomicUsize::new(0),
                    launcher_trigger_seq: AtomicU64::new(0),
                    hud_version: AtomicU64::new(1),
                    hud_waiters: Mutex::new(Vec::new()),
                    last_typing_us: AtomicU64::new(0),
                    hud_telemetry: Mutex::new(HudTelemetry::default()),
                    system_drag_cached: AtomicBool::new(false),
                    system_drag_checked_at: Mutex::new(None),
                    last_error: Mutex::new(None),
                    window_actions_count: AtomicU64::new(0),
                    smooth_scroll_frames: AtomicU64::new(0),
                    debounced_clicks: AtomicU64::new(0),
                    button_remaps_count: AtomicU64::new(0),
                    launcher_triggers_count: AtomicU64::new(0),
                });
                rt.spawn_window_worker_thread();
                rt.spawn_smooth_scroll_thread();
                rt.spawn_launcher_timer_thread();
                rt
            })
            .clone()
    }

    #[inline]
    pub fn hud_version(&self) -> u64 {
        self.hud_version.load(Ordering::Acquire)
    }

    #[inline]
    fn bump_hud_version(&self) {
        self.hud_version.fetch_add(1, Ordering::SeqCst);
        let waiters: Vec<Waker> = match self.hud_waiters.lock() {
            Ok(mut list) if !list.is_empty() => std::mem::take(&mut *list),
            _ => return,
        };
        for waker in waiters {
            waker.wake();
        }
    }

    pub fn wait_hud_change(self: &Arc<Self>, last_version: u64) -> HudChangeFuture {
        HudChangeFuture {
            runtime: Arc::clone(self),
            last_version,
        }
    }

    #[inline]
    fn config_snapshot(&self) -> Arc<EngineConfig> {
        self.config
            .read()
            .map(|g| Arc::clone(&*g))
            .unwrap_or_else(|_| Arc::new(EngineConfig::default()))
    }

    #[inline]
    fn record_fast_typing(&self, now: Instant) {
        let us = now
            .saturating_duration_since(self.started_at)
            .as_micros()
            .max(1) as u64;
        self.last_typing_us.store(us, Ordering::Relaxed);
    }

    #[inline]
    fn last_fast_typing_instant(&self) -> Option<Instant> {
        let us = self.last_typing_us.load(Ordering::Relaxed);
        if us == 0 {
            None
        } else {
            Some(self.started_at + Duration::from_micros(us))
        }
    }

    pub fn invalidate_system_drag_cache(&self) {
        if let Ok(mut ts) = self.system_drag_checked_at.lock() {
            *ts = None;
        }
    }

    fn cached_system_drag_gesture(&self) -> bool {
        let now = Instant::now();
        let needs_refresh = self
            .system_drag_checked_at
            .lock()
            .map(|ts| {
                ts.map(|t| now.saturating_duration_since(t) >= Duration::from_secs(30))
                    .unwrap_or(true)
            })
            .unwrap_or(true);
        if needs_refresh {
            let val = accessibility::get_system_drag_gesture();
            self.system_drag_cached.store(val, Ordering::Relaxed);
            if let Ok(mut ts) = self.system_drag_checked_at.lock() {
                *ts = Some(now);
            }
            val
        } else {
            self.system_drag_cached.load(Ordering::Relaxed)
        }
    }

    /// Update live configuration and start/stop OS hooks as needed.
    pub fn apply_config(&self, cfg: EngineConfig) -> EngineStatus {
        let should_run =
            cfg.master_enabled && (cfg.window.enabled || cfg.mouse.enabled || cfg.launcher.enabled);
        let window_enabled = cfg.master_enabled && cfg.window.enabled;
        let mouse_enabled = cfg.master_enabled && cfg.mouse.enabled;
        let gestures_enabled = mouse_enabled && cfg.mouse.has_enabled_drag_gestures();
        let launcher_enabled = cfg.master_enabled && cfg.launcher.enabled;
        let disable_accel = cfg.mouse.disable_pointer_acceleration;
        let pointer_speed = cfg.mouse.pointer_speed;
        let new_leader = cfg.launcher.leader_key;

        let (leader_changed, window_changed, gestures_changed) = if let Ok(mut guard) = self.config.write() {
            let changed = guard.launcher.leader_key != new_leader;
            let window_changed = guard.window != cfg.window;
            let gestures_changed =
                guard.mouse.drag_gestures != cfg.mouse.drag_gestures
                    || guard.mouse.control_right_gestures != cfg.mouse.control_right_gestures;
            if self.tap_running.load(Ordering::Acquire)
                && (guard.master_enabled != cfg.master_enabled
                    || guard.window.enabled != cfg.window.enabled
                    || guard.window.switcher_enabled != cfg.window.switcher_enabled
                    || guard.window.dock_preview_enabled != cfg.window.dock_preview_enabled
                    || guard.window.excluded_apps != cfg.window.excluded_apps)
            {
                self.preview.configure(&cfg.window, window_enabled);
            }
            *guard = Arc::new(cfg);
            (changed, window_changed, gestures_changed)
        } else {
            (false, false, false)
        };

        // Apply or restore IOKit pointer acceleration immediately.
        let _ = self
            .pointer
            .apply(mouse_enabled, disable_accel, pointer_speed);

        // Immediately release any active window session (restoring AXEnhancedUserInterface off-thread)
        // if window control was turned off or its bindings changed.
        if !window_enabled || window_changed {
            self.window_session_active.store(false, Ordering::Release);
            self.window_needs_lock.store(false, Ordering::Release);
            self.window_queue.clear_pending();
            if let Ok(mut local) = self.tap_state.lock() {
                local.snap.cancel();
                if let Some(session) = local.window_session.take() {
                    self.window_queue.retire_window(session.window);
                }
                local.hover_cancelled = false;
                local.swallow_cancelled_button = None;
                local.swallow_esc_up = false;
                local.swallowed_window_shortcut_keys.clear();
            }
            self.window_shortcut_swallowed_count.store(0, Ordering::Release);
        }

        if (!gestures_enabled || gestures_changed) && let Ok(mut local) = self.tap_state.lock() {
            local.mouse_gesture.cancel();
            local.swallow_gesture_esc_up = false;
            self.mouse_gesture_active.store(false, Ordering::Release);
        }

        if !mouse_enabled {
            if let Ok(mut smooth) = self.smooth_state.lock() {
                smooth.clear();
            }
            if let Ok(mut local) = self.tap_state.lock() {
                local.swallowed_remapped_buttons.clear();
            }
            self.remapped_swallowed_count.store(0, Ordering::Release);
        }

        if !launcher_enabled || leader_changed {
            let effects = self
                .launcher_state
                .lock()
                .map(|mut sm| sm.reset())
                .unwrap_or_default();
            self.launcher_leader_held.store(false, Ordering::SeqCst);
            self.launcher_swallowed_count.store(0, Ordering::SeqCst);
            self.apply_launcher_effects(effects);
            if let Ok(mut tele) = self.hud_telemetry.lock() {
                tele.active_group_path.clear();
                tele.breadcrumb.clear();
            }
            self.bump_hud_version();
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
        self.preview.configure(&self.config_snapshot().window, false);
        self.preview.reset();
        let rl_addr = self.run_loop_addr.swap(0, Ordering::SeqCst);
        if rl_addr != 0 {
            unsafe { CFRunLoopStop(rl_addr as CFRunLoopRef) };
        }
        self.tap_running.store(false, Ordering::SeqCst);
        self.tap_starting.store(false, Ordering::SeqCst);
        self.window_session_active.store(false, Ordering::SeqCst);
        self.window_needs_lock.store(false, Ordering::SeqCst);
        self.window_shortcut_swallowed_count.store(0, Ordering::SeqCst);
        self.remapped_swallowed_count.store(0, Ordering::SeqCst);
        self.window_queue.clear_pending();
        if let Ok(mut local) = self.tap_state.lock() {
            local.snap.cancel();
            if let Some(session) = local.window_session.take() {
                self.window_queue.retire_window(session.window);
            }
            local.hover_cancelled = false;
            local.swallow_cancelled_button = None;
            local.swallow_esc_up = false;
            local.swallowed_window_shortcut_keys.clear();
            local.swallowed_remapped_buttons.clear();
            local.mouse_gesture.cancel();
            local.swallow_gesture_esc_up = false;
        }
        self.mouse_gesture_active.store(false, Ordering::SeqCst);
        if let Ok(mut sm) = self.launcher_state.lock() {
            let _ = sm.reset();
        }
        self.launcher_hud_visible.store(false, Ordering::SeqCst);
        self.launcher_leader_held.store(false, Ordering::SeqCst);
        self.launcher_swallowed_count.store(0, Ordering::SeqCst);
        if let Ok(mut tele) = self.hud_telemetry.lock() {
            tele.active_group_path.clear();
            tele.breadcrumb.clear();
        }
        self.bump_hud_version();
    }

    pub fn status(&self) -> EngineStatus {
        let cfg = self.config_snapshot();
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
            screen_capture_granted: (cfg.window.switcher_enabled || cfg.window.dock_preview_enabled)
                && unsafe { CGPreflightScreenCaptureAccess() },
            tap_running: live_tap,
            master_enabled: cfg.master_enabled,
            window_active,
            mouse_active,
            launcher_active,
            system_drag_gesture_enabled: self.cached_system_drag_gesture(),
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
        let visible = self.launcher_hud_visible.load(Ordering::Acquire);
        let leader_held = self.launcher_leader_held.load(Ordering::Acquire);
        let trigger_seq = self.launcher_trigger_seq.load(Ordering::Acquire);
        if !visible && !leader_held && trigger_seq == 0 {
            return LauncherHudState {
                visible: false,
                leader_held: false,
                active_group_path: Vec::new(),
                breadcrumb: Vec::new(),
                last_triggered_key: None,
                last_triggered_label: None,
                trigger_seq: 0,
            };
        }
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
            visible,
            leader_held,
            active_group_path,
            breadcrumb,
            last_triggered_key,
            last_triggered_label,
            trigger_seq,
        }
    }

    /// Pause global window shortcut interception while the settings UI records a hotkey.
    pub fn set_shortcut_recording(&self, recording: bool) {
        self.shortcut_recording.store(recording, Ordering::Release);
        if recording {
            self.preview.cancel();
        }
    }

    /// Trigger a binding directly (used by "Test / Launch" button in UI).
    pub fn trigger_binding_now(&self, binding: LauncherBinding) {
        self.apply_launcher_effects(vec![LauncherEffect::Trigger(binding)]);
    }

    fn spawn_window_worker_thread(self: &Arc<Self>) {
        let rt = Arc::clone(self);
        thread::Builder::new()
            .name("bettermac-window-worker".to_owned())
            .spawn(move || {
                rt.window_queue.run_worker(|window, op| {
                    window.perform_write(move |win| apply_window_frame_op(win, op));
                });
            })
            .ok();
    }

    fn spawn_smooth_scroll_thread(self: &Arc<Self>) {
        let rt = Arc::clone(self);
        thread::Builder::new()
            .name("bettermac-smooth-scroll".to_owned())
            .spawn(move || {
                let tick = Duration::from_micros(8_333); // ~120 Hz
                let mut last_tick = Instant::now();
                let mut next_deadline = last_tick;
                loop {
                    let guard = match rt.smooth_state.lock() {
                        Ok(g) => g,
                        Err(_) => break,
                    };
                    let mut state = if !state_active(&guard) {
                        match rt.smooth_wake.wait(guard) {
                            Ok(g) => {
                                let woke = Instant::now();
                                last_tick = woke;
                                next_deadline = woke;
                                g
                            }
                            Err(_) => break,
                        }
                    } else {
                        guard
                    };

                    let cfg = rt.config_snapshot();
                    let now = Instant::now();
                    let dt_ms = now
                        .saturating_duration_since(last_tick)
                        .as_secs_f64()
                        .clamp(0.002, 0.032)
                        * 1000.0;
                    last_tick = now;

                    let delta = state.step(dt_ms, &cfg.mouse);
                    let still_active = state.is_active();
                    drop(state);

                    if let Some((dx, dy)) = delta {
                        post_pixel_scroll(dx, dy);
                        rt.smooth_scroll_frames.fetch_add(1, Ordering::Relaxed);
                    }

                    if still_active {
                        // Deadline-based 120Hz pacing prevents drift from CGEventPost jitter.
                        next_deadline += tick;
                        let after = Instant::now();
                        if next_deadline > after {
                            thread::sleep(next_deadline - after);
                        } else {
                            next_deadline = after;
                        }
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

                    let cfg = rt.config_snapshot();
                    let effects = sm.on_tick(Instant::now(), &cfg.launcher);
                    let still_active = sm.is_leader_active();
                    let swallowed = sm.swallowed_keys_count();
                    drop(sm);

                    rt.launcher_leader_held.store(still_active, Ordering::Release);
                    rt.launcher_swallowed_count.store(swallowed, Ordering::Release);
                    if !still_active {
                        rt.bump_hud_version();
                    }

                    if !effects.is_empty() {
                        rt.apply_launcher_effects(effects);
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
            let cfg = self.config_snapshot();
            self.preview.configure(&cfg.window, cfg.master_enabled && cfg.window.enabled);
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

    fn handle_event(&self, proxy: CGEventTapProxy, event_type: CGEventType, event: CGEventRef) -> CGEventRef {
        if event_type == kCGEventTapDisabledByTimeout || event_type == kCGEventTapDisabledByUserInput
        {
            self.preview.reset();
            if let Ok(mut local) = self.tap_state.lock() {
                self.end_window_session(&mut local);
                local.snap.cancel();
                local.hover_cancelled = false;
                local.mouse_gesture.cancel();
                local.swallow_gesture_esc_up = false;
            }
            self.mouse_gesture_active.store(false, Ordering::Release);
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

        // Zero-allocation Arc refcount bump instead of deep-cloning EngineConfig on every event.
        let cfg = self.config_snapshot();
        if !cfg.master_enabled {
            return event;
        }

        if cfg.window.enabled {
            match event_type {
                kCGEventFlagsChanged if cfg.window.switcher_enabled => {
                    self.preview.flags_changed(event);
                }
                kCGEventMouseMoved if cfg.window.dock_preview_enabled => self.preview.pointer(event_type, event),
                kCGEventLeftMouseUp if cfg.window.switcher_enabled => self.preview.pointer(event_type, event),
                kCGEventLeftMouseDown | kCGEventRightMouseDown
                    if cfg.window.switcher_enabled || cfg.window.dock_preview_enabled => {
                        self.preview.pointer(event_type, event);
                    }
                _ => {}
            }
        }

        // Route by event class so unrelated engines never execute syscalls or acquire locks:
        match event_type {
            // Keyboard hot path: guaranteed sub-microsecond pass-through for normal typing.
            kCGEventKeyDown | kCGEventKeyUp => {
                if self.mouse_gesture_active.load(Ordering::Relaxed) {
                    let key_code =
                        unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) };
                    if key_code == 53
                        && let Ok(mut local) = self.tap_state.lock()
                    {
                        if event_type == kCGEventKeyDown && local.mouse_gesture.cancel_on_escape() {
                            local.swallow_gesture_esc_up = true;
                            return ptr::null_mut();
                        }
                        if event_type == kCGEventKeyUp && local.swallow_gesture_esc_up {
                            local.swallow_gesture_esc_up = false;
                            return ptr::null_mut();
                        }
                    }
                }
                if cfg.window.enabled {
                    if self.preview.handle_key(
                        event_type,
                        event,
                        &cfg.window,
                        self.shortcut_recording.load(Ordering::Acquire),
                    ) {
                        // Right Command may also be a launcher leader. Do not open a
                        // second HUD while it is held to cycle windows.
                        if event_type == kCGEventKeyDown && self.launcher_leader_held.load(Ordering::Acquire) {
                            let effects = self.launcher_state.lock()
                                .map(|mut sm| sm.reset()).unwrap_or_default();
                            self.launcher_leader_held.store(false, Ordering::Release);
                            self.launcher_swallowed_count.store(0, Ordering::Release);
                            self.apply_launcher_effects(effects);
                        }
                        return ptr::null_mut();
                    }
                    if self.handle_window_shortcut_event(&cfg, event_type, event) {
                        return ptr::null_mut();
                    }
                    if self.window_session_active.load(Ordering::Relaxed) {
                        if self.handle_window_event(&cfg, proxy, event_type, event) {
                            return ptr::null_mut();
                        }
                    }
                }
                if cfg.launcher.enabled {
                    if self.handle_launcher_event(&cfg, event_type, event) {
                        return ptr::null_mut();
                    }
                }
                return event;
            }
            // High-frequency pointer movement (125–1000Hz): zero-lock fast-path when idle.
            kCGEventMouseMoved => {
                if cfg.mouse.enabled && self.mouse_gesture_active.load(Ordering::Relaxed) {
                    if let Some(res) =
                        self.handle_active_mouse_gesture(proxy, &cfg, event_type, event)
                    {
                        return res;
                    }
                }
                if cfg.window.enabled
                    && (cfg.window.trigger_mode == WindowTriggerMode::Hover
                        || self.window_needs_lock.load(Ordering::Relaxed))
                {
                    if self.handle_window_event(&cfg, proxy, event_type, event) {
                        return ptr::null_mut();
                    }
                }
                return event;
            }
            // Scroll wheel events only concern the Mouse Enhancement engine.
            kCGEventScrollWheel => {
                if cfg.mouse.enabled && self.handle_mouse_event(&cfg, event_type, event) {
                    return ptr::null_mut();
                }
                return event;
            }
            _ => {}
        }

        // 1. Window Control Engine (Move & Resize)
        if cfg.window.enabled {
            if self.handle_window_event(&cfg, proxy, event_type, event) {
                return ptr::null_mut();
            }
        }

        // 2. Quick-Launcher Tap-Hold Engine (Leader + Key / Multi-Level Group Launch)
        if cfg.launcher.enabled {
            if self.handle_launcher_event(&cfg, event_type, event) {
                return ptr::null_mut();
            }
        }

        // 3. Mouse Enhancement Engine (Debounce, Drag Gestures, Button Remap)
        if cfg.mouse.enabled {
            if self.mouse_gesture_active.load(Ordering::Relaxed)
                && matches!(
                    event_type,
                    kCGEventRightMouseDragged
                        | kCGEventRightMouseUp
                        | kCGEventOtherMouseDragged
                        | kCGEventOtherMouseUp
                )
            {
                if let Some(res) = self.handle_active_mouse_gesture(proxy, &cfg, event_type, event)
                {
                    return res;
                }
            }
            if self.handle_mouse_event(&cfg, event_type, event) {
                return ptr::null_mut();
            }
        }

        event
    }

    fn handle_active_mouse_gesture(
        &self,
        proxy: CGEventTapProxy,
        cfg: &EngineConfig,
        event_type: CGEventType,
        event: CGEventRef,
    ) -> Option<CGEventRef> {
        let released = matches!(event_type, kCGEventRightMouseUp | kCGEventOtherMouseUp);
        let button = match event_type {
            kCGEventRightMouseDragged | kCGEventRightMouseUp => Some(MouseGestureButton::Right),
            kCGEventOtherMouseDragged | kCGEventOtherMouseUp => {
                let raw = unsafe { CGEventGetIntegerValueField(event, kCGMouseEventButtonNumber) };
                MouseGestureButton::from_button_number(raw)
            }
            kCGEventMouseMoved => None,
            _ => return None,
        };
        let point = unsafe { CGEventGetLocation(event) };
        let raw_delta = unsafe {
            CGPoint {
                x: CGEventGetDoubleValueField(event, kCGMouseEventDeltaX),
                y: CGEventGetDoubleValueField(event, kCGMouseEventDeltaY),
            }
        };
        let flags = unsafe { CGEventGetFlags(event) };

        let (outcome, still_active) = self
            .tap_state
            .lock()
            .map(|mut local| {
                let out = local
                    .mouse_gesture
                    .update(button, point, raw_delta, flags, released);
                let active = local.mouse_gesture.is_active();
                if !active {
                    local.swallow_gesture_esc_up = false;
                }
                (out, active)
            })
            .unwrap_or((Outcome::Pass, false));

        self.mouse_gesture_active
            .store(still_active, Ordering::Release);

        match outcome {
            Outcome::Pass => None,
            Outcome::Swipe(swipe) => {
                swipe.post();
                if released {
                    self.button_remaps_count.fetch_add(1, Ordering::Relaxed);
                }
                Some(ptr::null_mut())
            }
            Outcome::Swallow => Some(ptr::null_mut()),
            Outcome::Trigger(action) => {
                // Post outside the mouse-up callback, after WindowServer has processed release.
                unsafe extern "C" fn perform(ctx: *mut c_void) {
                    let action = unsafe { *Box::from_raw(ctx.cast::<MouseButtonAction>()) };
                    perform_button_action(action);
                }
                unsafe {
                    dispatch_after_f(
                        dispatch_time(0, 20_000_000),
                        ptr::addr_of_mut!(_dispatch_main_q),
                        Box::into_raw(Box::new(action)).cast(),
                        perform,
                    );
                }
                self.button_remaps_count.fetch_add(1, Ordering::Relaxed);
                Some(ptr::null_mut())
            }
            Outcome::Click(btn) => match btn {
                MouseGestureButton::Right => unsafe {
                    // Deliver the deferred down before the original up, bypassing our own tap.
                    let down = CGEventCreateCopy(event);
                    if !down.is_null() {
                        CGEventSetType(down, kCGEventRightMouseDown);
                        CGEventTapPostEvent(proxy, down);
                        CFRelease(down as CFTypeRef);
                    }
                    Some(event)
                },
                MouseGestureButton::Middle
                | MouseGestureButton::Button4
                | MouseGestureButton::Button5 => {
                    let action = action_for_button(btn.button_number(), &cfg.mouse);
                    match action {
                        MouseButtonAction::Default => unsafe {
                            let down = CGEventCreateCopy(event);
                            if !down.is_null() {
                                CGEventSetType(down, kCGEventOtherMouseDown);
                                CGEventTapPostEvent(proxy, down);
                                CFRelease(down as CFTypeRef);
                            }
                            Some(event)
                        },
                        MouseButtonAction::Disabled => Some(ptr::null_mut()),
                        mapped => {
                            perform_button_action(mapped);
                            self.button_remaps_count.fetch_add(1, Ordering::Relaxed);
                            Some(ptr::null_mut())
                        }
                    }
                }
            },
        }
    }

    /// Returns `true` when the event is consumed by the Quick-Launcher Tap-Hold engine.
    fn handle_launcher_event(
        &self,
        cfg: &EngineConfig,
        event_type: CGEventType,
        event: CGEventRef,
    ) -> bool {
        let lcfg = &cfg.launcher;
        let leader_active = self.launcher_leader_held.load(Ordering::Acquire);

        match event_type {
            kCGEventLeftMouseDown | kCGEventRightMouseDown => {
                if !leader_active {
                    return false;
                }
                let effects = self
                    .launcher_state
                    .lock()
                    .map(|mut sm| {
                        let eff = sm.on_mouse_down(lcfg);
                        self.launcher_leader_held
                            .store(sm.is_leader_active(), Ordering::Release);
                        self.launcher_swallowed_count
                            .store(sm.swallowed_keys_count(), Ordering::Release);
                        eff
                    })
                    .unwrap_or_default();
                if !effects.is_empty() {
                    self.apply_launcher_effects(effects);
                }
                false
            }
            kCGEventFlagsChanged => {
                if !lcfg.leader_key.is_modifier_key() {
                    return false;
                }
                let key_code =
                    unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } as u16;
                if key_code != lcfg.leader_key.key_code() {
                    return false;
                }
                // Check per-app exclusions only when modifier leader is being activated while idle.
                if !leader_active && !lcfg.excluded_apps.is_empty() {
                    if let Some(front) = accessibility::frontmost_bundle_id() {
                        if lcfg.excluded_apps.iter().any(|ex| ex == &front) {
                            return false;
                        }
                    }
                }
                let flags = unsafe { CGEventGetFlags(event) };
                let now = Instant::now();
                let fast_typing = self.last_fast_typing_instant();
                let decision = match self.launcher_state.lock() {
                    Ok(mut sm) => {
                        sm.sync_last_typing_at(fast_typing);
                        let d = sm.on_flags_changed(key_code, flags, now, lcfg);
                        let active = sm.is_leader_active();
                        self.launcher_leader_held.store(active, Ordering::Release);
                        self.launcher_swallowed_count
                            .store(sm.swallowed_keys_count(), Ordering::Release);
                        if active {
                            self.launcher_wake.notify_one();
                        }
                        d
                    }
                    Err(_) => return false,
                };
                if !decision.effects.is_empty() {
                    self.apply_launcher_effects(decision.effects);
                }
                decision.consume
            }
            kCGEventKeyDown => {
                let key_code =
                    unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } as u16;
                let flags = unsafe { CGEventGetFlags(event) };
                let is_autorepeat =
                    unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventAutorepeat) } != 0;

                // Lock-free fast path for 99.9% of normal typing:
                // When leader is NOT active and this key is NOT the non-modifier leader key,
                // just record the typing timestamp atomically and return immediately (0 mutexes, 0 allocs).
                let is_non_mod_leader =
                    !lcfg.leader_key.is_modifier_key() && key_code == lcfg.leader_key.key_code();
                if !leader_active && !is_non_mod_leader {
                    const MOD_MASK: u64 =
                        kCGEventFlagMaskControl | kCGEventFlagMaskAlternate | kCGEventFlagMaskCommand;
                    if (flags & MOD_MASK) == 0 && !is_autorepeat {
                        self.record_fast_typing(Instant::now());
                    }
                    return false;
                }

                // Check per-app exclusions only when leader key goes down while idle.
                if !leader_active && is_non_mod_leader && !lcfg.excluded_apps.is_empty() {
                    if let Some(front) = accessibility::frontmost_bundle_id() {
                        if lcfg.excluded_apps.iter().any(|ex| ex == &front) {
                            return false;
                        }
                    }
                }

                let now = Instant::now();
                let fast_typing = self.last_fast_typing_instant();
                let decision = match self.launcher_state.lock() {
                    Ok(mut sm) => {
                        sm.sync_last_typing_at(fast_typing);
                        let d = sm.on_key_down(key_code, flags, is_autorepeat, now, lcfg);
                        let active = sm.is_leader_active();
                        self.launcher_leader_held.store(active, Ordering::Release);
                        self.launcher_swallowed_count
                            .store(sm.swallowed_keys_count(), Ordering::Release);
                        if active {
                            self.launcher_wake.notify_one();
                        }
                        d
                    }
                    Err(_) => return false,
                };
                if !decision.effects.is_empty() {
                    self.apply_launcher_effects(decision.effects);
                }
                decision.consume
            }
            kCGEventKeyUp => {
                // Lock-free fast path for normal KeyUp: zero mutexes when idle with no swallowed keys.
                let key_code =
                    unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } as u16;
                let is_non_mod_leader =
                    !lcfg.leader_key.is_modifier_key() && key_code == lcfg.leader_key.key_code();
                if !leader_active
                    && !is_non_mod_leader
                    && self.launcher_swallowed_count.load(Ordering::Acquire) == 0
                {
                    return false;
                }

                let now = Instant::now();
                let decision = match self.launcher_state.lock() {
                    Ok(mut sm) => {
                        let d = sm.on_key_up(key_code, now, lcfg);
                        let active = sm.is_leader_active();
                        self.launcher_leader_held.store(active, Ordering::Release);
                        self.launcher_swallowed_count
                            .store(sm.swallowed_keys_count(), Ordering::Release);
                        if active {
                            self.launcher_wake.notify_one();
                        }
                        d
                    }
                    Err(_) => return false,
                };
                if !decision.effects.is_empty() {
                    self.apply_launcher_effects(decision.effects);
                }
                decision.consume
            }
            _ => false,
        }
    }

    fn apply_launcher_effects(&self, effects: Vec<LauncherEffect>) {
        let mut hud_changed = false;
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
                    hud_changed = true;
                }
                LauncherEffect::SetGroupState {
                    active_group_path,
                    breadcrumb,
                } => {
                    if let Ok(mut tele) = self.hud_telemetry.lock() {
                        tele.active_group_path = active_group_path;
                        tele.breadcrumb = breadcrumb;
                    }
                    hud_changed = true;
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
                    hud_changed = true;
                    execute_launcher_binding(binding);
                }
            }
        }
        if hud_changed {
            self.bump_hud_version();
        }
    }

    /// Lock-free fast-path handler for global window layout/movement shortcuts.
    fn handle_window_shortcut_event(
        &self,
        cfg: &EngineConfig,
        event_type: CGEventType,
        event: CGEventRef,
    ) -> bool {
        if event_type == kCGEventKeyUp {
            if self.window_shortcut_swallowed_count.load(Ordering::Acquire) == 0 {
                return false;
            }
            let key_code =
                unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } as u16;
            if let Ok(mut local) = self.tap_state.lock() {
                if let Some(pos) = local
                    .swallowed_window_shortcut_keys
                    .iter()
                    .position(|&k| k == key_code)
                {
                    local.swallowed_window_shortcut_keys.remove(pos);
                    self.window_shortcut_swallowed_count
                        .store(local.swallowed_window_shortcut_keys.len(), Ordering::Release);
                    return true;
                }
            }
            return false;
        }

        if event_type != kCGEventKeyDown
            || !cfg.window.shortcuts_enabled
            || cfg.window.shortcuts.is_empty()
            || self.shortcut_recording.load(Ordering::Acquire)
        {
            return false;
        }

        let flags = unsafe { CGEventGetFlags(event) };
        let key_code =
            unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } as u16;
        let Some(matched) = match_window_shortcut(&cfg.window.shortcuts, key_code, flags) else {
            return false;
        };

        let is_repeat =
            unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventAutorepeat) } != 0;
        let allow_repeat = matches!(matched.action, WindowShortcutAction::Move { .. });

        if !is_repeat {
            if let Ok(mut local) = self.tap_state.lock() {
                // Cancel any Hover move/resize session started while pressing overlapping modifiers
                // (e.g. Hover uses Ctrl+Cmd while shortcuts use Ctrl+Opt+Cmd) and suppress Hover
                // until modifiers are released so releasing Opt first never drags the tiled window.
                self.end_window_session(&mut local);
                local.snap.cancel();
                if cfg.window.trigger_mode == WindowTriggerMode::Hover {
                    local.hover_cancelled = true;
                }
                if !local.swallowed_window_shortcut_keys.contains(&key_code) {
                    local.swallowed_window_shortcut_keys.push(key_code);
                    self.window_shortcut_swallowed_count
                        .store(local.swallowed_window_shortcut_keys.len(), Ordering::Release);
                }
                self.window_session_active.store(local.swallow_esc_up, Ordering::Release);
                self.window_needs_lock.store(local.needs_window_lock(), Ordering::Release);
            }
        }

        if !is_repeat || allow_repeat {
            self.window_actions_count.fetch_add(1, Ordering::Relaxed);
            dispatch_window_shortcut(matched.action.clone(), cfg.window.clone());
        }
        true
    }

    /// Returns `true` when the event is consumed by the Window Engine.
    fn handle_window_event(
        &self,
        cfg: &EngineConfig,
        proxy: CGEventTapProxy,
        event_type: CGEventType,
        event: CGEventRef,
    ) -> bool {
        let watch_drag = cfg.window.snap_enabled && matches!(event_type,
            kCGEventLeftMouseDown | kCGEventLeftMouseDragged | kCGEventLeftMouseUp);
        if !watch_drag && !self.window_needs_lock.load(Ordering::Acquire) {
            let flags = unsafe { CGEventGetFlags(event) };
            if !window_event_may_activate(&cfg.window, event_type, flags) {
                return false;
            }
        }

        let Ok(mut local) = self.tap_state.lock() else {
            return false;
        };
        let moving = local.window_session.as_ref().is_some_and(|s| s.gesture.kind == WindowOpKind::Move);
        let consumed = self.handle_window_event_locked(cfg, event_type, event, &mut local);
        if cfg.window.snap_enabled {
            let loc = unsafe { CGEventGetLocation(event) };
            let p = Point2D { x: loc.x, y: loc.y };
            let state = &mut *local;
            let session = state.window_session.as_ref();
            if event_type == kCGEventKeyDown && unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) } == 53 {
                if moving { state.snap.cancel(); } else { state.snap.escape(); }
            } else if session.is_some_and(|s| matches!(s.gesture.kind, WindowOpKind::Resize(_))) {
                state.snap.cancel();
            } else if moving && session.is_none() {
                state.snap.finish(p);
            } else if let Some(s) = session {
                if matches!(event_type,kCGEventMouseMoved | kCGEventLeftMouseDragged) {
                    state.snap.motion(p,Some(&s.window),&cfg.window);
                }
            } else {
                match event_type {
                    kCGEventLeftMouseDown if !consumed => state.snap.press(p),
                    kCGEventLeftMouseDragged if !consumed => state.snap.motion(p,None,&cfg.window),
                    kCGEventLeftMouseUp => state.snap.finish_native(p, proxy, event),
                    _ => {}
                }
            }
        }
        self.window_session_active.store(
            local.window_session.is_some() || local.swallow_esc_up || local.snap.active(),
            Ordering::Release,
        );
        self.window_needs_lock
            .store(local.needs_window_lock() || local.snap.active(), Ordering::Release);
        consumed
    }

    pub(super) fn snap_window(&self, window: Arc<AxWindow>, op: WindowFrameOp) {
        self.window_queue.enqueue_frame(window, op);
    }

    #[inline]
    fn end_window_session(&self, local: &mut TapLocalState) {
        if let Some(session) = local.window_session.take() {
            self.window_queue.retire_window(session.window);
        }
    }

    #[inline]
    fn dispatch_window_delta(&self, session: &mut ActiveWindowSession, cursor: Point2D) {
        if session.gesture.last == cursor {
            return;
        }
        if std::mem::take(&mut session.focus_pending) {
            session.window.perform_write(AxWindow::raise_and_focus);
        }
        session.gesture.last = cursor;
        let op = session.gesture.frame();
        self.window_queue
            .enqueue_frame(Arc::clone(&session.window), op);
    }

    fn handle_window_event_locked(
        &self,
        cfg: &EngineConfig,
        event_type: CGEventType,
        event: CGEventRef,
        local: &mut TapLocalState,
    ) -> bool {
        let wcfg = &cfg.window;
        let flags = unsafe { CGEventGetFlags(event) };
        let loc = unsafe { CGEventGetLocation(event) };
        let cursor = Point2D { x: loc.x, y: loc.y };

        // Swallow matching Esc KeyUp after cancelling a window session.
        if event_type == kCGEventKeyUp && local.swallow_esc_up {
            let key_code = unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) };
            if key_code == 53 {
                local.swallow_esc_up = false;
                return true;
            }
        }

        // Esc cancels active move/resize and restores the original frame asynchronously off-tap.
        if event_type == kCGEventKeyDown && wcfg.esc_to_cancel {
            let key_code = unsafe { CGEventGetIntegerValueField(event, kCGKeyboardEventKeycode) };
            if key_code == 53 {
                if let Some(session) = local.window_session.take() {
                    self.window_queue.enqueue_restore(
                        Arc::clone(&session.window),
                        session.initial_origin,
                        session.initial_size,
                    );
                    self.window_queue.retire_window(session.window);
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

        match wcfg.trigger_mode {
            WindowTriggerMode::Drag => match event_type {
                kCGEventLeftMouseDown => {
                    local.swallow_cancelled_button = None;
                    if wcfg.move_enabled && wcfg.move_modifiers.matches_cg_flags(flags) {
                        if let Some(session) = start_window_session(cursor, false, 0, wcfg, false) {
                            self.end_window_session(local);
                            local.window_session = Some(session);
                            self.window_actions_count.fetch_add(1, Ordering::Relaxed);
                            return true;
                        }
                    }
                    if wcfg.resize_enabled && wcfg.resize_modifiers.matches_cg_flags(flags) {
                        if let Some(session) = start_window_session(cursor, true, 0, wcfg, false) {
                            self.end_window_session(local);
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
                            self.dispatch_window_delta(session, cursor);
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
                        self.end_window_session(local);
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
                        self.end_window_session(local);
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
                        self.end_window_session(local);
                        return true;
                    }
                    false
                }
                _ => false,
            },
            WindowTriggerMode::Hover => {
                if !matches!(event_type, kCGEventMouseMoved | kCGEventFlagsChanged) {
                    return false;
                }
                let resize_match = wcfg.resize_enabled
                    && (!wcfg.move_enabled || wcfg.resize_modifiers != wcfg.move_modifiers)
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
                        self.end_window_session(local);
                        const ALL_MODS: u64 = kCGEventFlagMaskShift
                            | kCGEventFlagMaskControl
                            | kCGEventFlagMaskAlternate
                            | kCGEventFlagMaskCommand;
                        if (flags & ALL_MODS) == 0 {
                            local.hover_cancelled = false;
                        }
                        false
                    }
                    Some(is_resize) => {
                        if local.hover_cancelled {
                            return false;
                        }
                        if let Some(session) = local.window_session.as_mut() {
                            if session.gesture.switch(is_resize) {
                                if let Some(indicator) = &session.cursor_override {
                                    indicator.change(session.gesture.kind);
                                }
                            }
                            if event_type == kCGEventMouseMoved {
                                self.dispatch_window_delta(session, cursor);
                            }
                        } else if event_type == kCGEventMouseMoved || is_resize {
                            local.window_session =
                                start_window_session(cursor, is_resize, -1, wcfg, true);
                            if local.window_session.is_some() {
                                self.window_actions_count.fetch_add(1, Ordering::Relaxed);
                            }
                        }
                        false
                    }
                }
            }
        }
    }

    fn is_cursor_app_excluded_cached(&self, event: CGEventRef, excluded: &[String]) -> bool {
        let loc = unsafe { CGEventGetLocation(event) };
        let now = Instant::now();
        if let Ok(cache) = self.cursor_app_cache.lock() {
            if let Some(entry) = cache.as_ref() {
                let fresh = now.saturating_duration_since(entry.checked_at)
                    < Duration::from_millis(150);
                let nearby = (loc.x - entry.x).abs() <= 8.0 && (loc.y - entry.y).abs() <= 8.0;
                if fresh && nearby {
                    return entry
                        .bundle_id
                        .as_deref()
                        .is_some_and(|id| excluded.iter().any(|ex| ex == id));
                }
            }
        }

        let bundle_id = AxWindow::bundle_id_under_cursor(loc.x, loc.y);
        let matched = bundle_id
            .as_deref()
            .is_some_and(|id| excluded.iter().any(|ex| ex == id));
        if let Ok(mut cache) = self.cursor_app_cache.lock() {
            *cache = Some(CursorAppCacheEntry {
                x: loc.x,
                y: loc.y,
                checked_at: now,
                bundle_id,
            });
        }
        matched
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
                    && self.is_cursor_app_excluded_cached(event, &mcfg.excluded_apps)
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

                if matches!(event_type, kCGEventRightMouseDown | kCGEventOtherMouseDown)
                    && mcfg.has_enabled_drag_gestures()
                    && let Some(gesture_btn) = MouseGestureButton::from_button_number(button)
                {
                    let rules = mcfg.resolved_drag_gestures();
                    let flags = unsafe { CGEventGetFlags(event) };
                    let has_match = rules.iter().any(|r| {
                        r.enabled
                            && r.button == gesture_btn
                            && r.modifiers.matches_cg_flags_exact(flags)
                    });
                    if has_match
                        && (mcfg.excluded_apps.is_empty()
                            || !self.is_cursor_app_excluded_cached(event, &mcfg.excluded_apps))
                        && let Ok(mut local) = self.tap_state.lock()
                    {
                        if local.mouse_gesture.start(
                            gesture_btn,
                            unsafe { CGEventGetLocation(event) },
                            flags,
                            &rules,
                        ) {
                            self.mouse_gesture_active.store(true, Ordering::Release);
                            return true;
                        }
                    }
                }

                // 2. Auxiliary button remapping (Middle=2, Back/Btn4=3, Forward/Btn5=4)
                if event_type == kCGEventOtherMouseDown {
                    let action = action_for_button(button, mcfg);
                    if action != MouseButtonAction::Default {
                        if !mcfg.excluded_apps.is_empty()
                            && self.is_cursor_app_excluded_cached(event, &mcfg.excluded_apps)
                        {
                            return false;
                        }
                        if let Ok(mut local) = self.tap_state.lock() {
                            local.swallowed_remapped_buttons.push(button);
                            self.remapped_swallowed_count
                                .store(local.swallowed_remapped_buttons.len(), Ordering::Release);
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
                // Lock-free fast path when debouncing is off and no remapped button is held.
                if !mcfg.debounce_enabled
                    && (event_type != kCGEventOtherMouseUp
                        || self.remapped_swallowed_count.load(Ordering::Acquire) == 0)
                {
                    return false;
                }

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

                if event_type == kCGEventOtherMouseUp
                    && self.remapped_swallowed_count.load(Ordering::Acquire) > 0
                {
                    if let Ok(mut local) = self.tap_state.lock() {
                        if let Some(pos) = local
                            .swallowed_remapped_buttons
                            .iter()
                            .position(|&b| b == button)
                        {
                            local.swallowed_remapped_buttons.remove(pos);
                            self.remapped_swallowed_count
                                .store(local.swallowed_remapped_buttons.len(), Ordering::Release);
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

pub struct HudChangeFuture {
    runtime: Arc<BetterMacRuntime>,
    last_version: u64,
}

impl Future for HudChangeFuture {
    type Output = u64;

    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        let cur = self.runtime.hud_version.load(Ordering::SeqCst);
        if cur != self.last_version {
            return Poll::Ready(cur);
        }
        if let Ok(mut waiters) = self.runtime.hud_waiters.lock() {
            let cur = self.runtime.hud_version.load(Ordering::SeqCst);
            if cur != self.last_version {
                return Poll::Ready(cur);
            }
            if !waiters.iter().any(|w| w.will_wake(cx.waker())) {
                if waiters.len() >= 32 {
                    waiters.remove(0);
                }
                waiters.push(cx.waker().clone());
            }
        }
        Poll::Pending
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

    if wcfg.disable_enhanced_ui && !win.is_local() {
        win.suspend_enhanced_ui();
    }
    let window = Arc::new(win);
    let focus_pending = from_hover && is_resize && wcfg.focus_on_action;
    if wcfg.focus_on_action && !focus_pending {
        window.perform_write(AxWindow::raise_and_focus);
    }

    let kind = if is_resize {
        let edges = detect_resize_edges(initial_origin, initial_size, cursor);
        WindowOpKind::Resize(edges)
    } else {
        WindowOpKind::Move
    };

    Some(ActiveWindowSession {
        window,
        from_hover,
        mouse_button,
        initial_origin,
        initial_size,
        gesture: WindowGesture {
            kind, origin: initial_origin, size: initial_size, anchor: cursor, last: cursor,
        },
        cursor_override: from_hover.then(|| super::cursor::WindowCursor::new(kind)),
        focus_pending,
    })
}

fn apply_window_frame_op(window: &AxWindow, op: WindowFrameOp) {
    match op {
        WindowFrameOp::Move(origin) => {
            window.set_position(origin);
        }
        WindowFrameOp::Resize { origin, size, edges } => {
            window.set_size(size);
            if edges.left || edges.top {
                let actual = window.size().unwrap_or(size);
                window.set_position(edges.adjusted_origin(origin, size, actual));
            }
        }
        WindowFrameOp::Restore { origin, size } => {
            window.set_frame_reliably(origin, size);
        }
        WindowFrameOp::VerifyRestore { origin, size } => {
            if !frame_matches(window.position(), window.size(), origin, size, 2.0) {
                window.set_frame_reliably(origin, size);
            }
        }
        WindowFrameOp::CenterIn {
            work_origin,
            work_size,
            size,
        } => {
            window.set_centered_frame_reliably(work_origin, work_size, size);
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
    proxy: CGEventTapProxy,
    event_type: CGEventType,
    event: CGEventRef,
    user_info: *mut c_void,
) -> CGEventRef {
    if user_info.is_null() {
        return event;
    }
    let rt = unsafe { &*(user_info as *const BetterMacRuntime) };
    rt.handle_event(proxy, event_type, event)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typing_fast_path_passes_original_ime_space_and_overlapping_letter() {
        let rt = BetterMacRuntime::shared();
        let cfg = rt.config_snapshot();
        assert!(cfg.master_enabled && cfg.launcher.enabled && cfg.window.enabled);
        // Feed the callback directly, without posting keystrokes to the user's session.
        for (code, down) in [(31, true), (31, false), (49, true), (13, true), (49, false), (13, false)] {
            unsafe {
                let event = CGEventCreateKeyboardEvent(ptr::null(), code, down);
                assert!(!event.is_null());
                CGEventSetFlags(event, 0);
                let kind = if down { kCGEventKeyDown } else { kCGEventKeyUp };
                let result = rt.handle_event(ptr::null_mut(), kind, event);
                CFRelease(event as CFTypeRef);
                assert_eq!(result, event, "code={code}, down={down}");
            }
        }
        assert!(!rt.launcher_leader_held.load(Ordering::Acquire));
        assert!(!rt.mouse_gesture_active.load(Ordering::Acquire));
    }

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

    #[test]
    fn window_fast_path_skips_locking_on_normal_mouse_move_drag_and_clicks() {
        let mut wcfg = WindowConfig::default();
        let ctrl_cmd = kCGEventFlagMaskControl | kCGEventFlagMaskCommand;

        // Normal unmodified mouse events must NEVER require acquiring tap_state lock.
        assert!(!window_event_may_activate(&wcfg, kCGEventMouseMoved, 0));
        assert!(!window_event_may_activate(&wcfg, kCGEventLeftMouseDragged, 0));
        assert!(!window_event_may_activate(&wcfg, kCGEventLeftMouseDown, 0));
        assert!(!window_event_may_activate(&wcfg, kCGEventLeftMouseUp, 0));
        assert!(!window_event_may_activate(&wcfg, kCGEventRightMouseDown, 0));
        assert!(!window_event_may_activate(&wcfg, kCGEventFlagsChanged, ctrl_cmd));
        assert!(!window_event_may_activate(&wcfg, kCGEventLeftMouseDragged, ctrl_cmd));

        // Exact modifier + click activates Drag mode.
        assert!(window_event_may_activate(&wcfg, kCGEventLeftMouseDown, ctrl_cmd));
        assert!(window_event_may_activate(&wcfg, kCGEventLeftMouseDown, ctrl_cmd | kCGEventFlagMaskShift));
        assert!(!window_event_may_activate(&wcfg, kCGEventRightMouseDown, ctrl_cmd));
        assert!(!window_event_may_activate(&wcfg, kCGEventRightMouseDown, kCGEventFlagMaskControl));
        assert!(!window_event_may_activate(&wcfg, kCGEventOtherMouseDown, ctrl_cmd));

        // Hover mode skips all unmodified 1000Hz mouse moves, activates only when modifiers match.
        wcfg.trigger_mode = WindowTriggerMode::Hover;
        assert!(!window_event_may_activate(&wcfg, kCGEventMouseMoved, 0));
        assert!(!window_event_may_activate(
            &wcfg,
            kCGEventMouseMoved,
            kCGEventFlagMaskShift
        ));
        assert!(window_event_may_activate(&wcfg, kCGEventMouseMoved, ctrl_cmd));
        assert!(!window_event_may_activate(&wcfg, kCGEventLeftMouseDown, ctrl_cmd));
    }

    #[test]
    fn only_resize_modifiers_capture_the_anchor_before_mouse_motion() {
        let mut cfg = WindowConfig::default();
        cfg.trigger_mode = WindowTriggerMode::Hover;
        cfg.resize_modifiers.shift = true;
        let movement = kCGEventFlagMaskControl | kCGEventFlagMaskCommand;
        let resize = movement | kCGEventFlagMaskShift;
        assert!(!window_event_may_activate(&cfg, kCGEventFlagsChanged, movement));
        assert!(window_event_may_activate(&cfg, kCGEventFlagsChanged, resize));
        cfg.resize_enabled = false;
        assert!(!window_event_may_activate(&cfg, kCGEventFlagsChanged, resize));
    }

    #[test]
    fn shift_switch_preserves_first_delta_and_queued_phase_boundaries() {
        let mut gesture = WindowGesture {
            kind: WindowOpKind::Move,
            origin: Point2D { x: 100.0, y: 80.0 },
            size: Size2D { width: 900.0, height: 600.0 },
            anchor: Point2D { x: 120.0, y: 100.0 },
            last: Point2D { x: 132.0, y: 105.0 },
        };
        let queue = WindowFrameQueue::default();
        let window = Arc::new(());
        queue.enqueue_frame(window.clone(), gesture.frame());
        assert!(gesture.switch(true));
        gesture.last = Point2D { x: 152.0, y: 117.0 };
        assert!(!gesture.switch(true));
        queue.enqueue_frame(window.clone(), gesture.frame());
        assert!(gesture.switch(false));
        gesture.last = Point2D { x: 140.0, y: 112.0 };
        queue.enqueue_frame(window, gesture.frame());
        queue.shutdown();
        let mut frames = Vec::new();
        queue.run_worker(|_, op| frames.push(op));
        assert_eq!(frames.len(), 3);
        assert_eq!(frames[0], WindowFrameOp::Move(Point2D { x: 112.0, y: 85.0 }));
        let WindowFrameOp::Resize { origin, size, edges } = frames[1] else { panic!() };
        assert!(edges.top && edges.left);
        assert_eq!(origin, Point2D { x: 132.0, y: 97.0 });
        assert_eq!(size, Size2D { width: 880.0, height: 588.0 });
        assert_eq!(frames[2], WindowFrameOp::Move(Point2D { x: 120.0, y: 92.0 }));
    }

    #[test]
    fn window_frame_queue_coalesces_1000hz_frames_without_blocking_and_prioritizes_restore() {
        struct MockWindow {
            applied: Mutex<Vec<WindowFrameOp>>,
            dropped: Arc<AtomicBool>,
        }
        impl Drop for MockWindow {
            fn drop(&mut self) {
                self.dropped.store(true, Ordering::SeqCst);
            }
        }

        let queue = Arc::new(WindowFrameQueue::<MockWindow>::default());
        let dropped = Arc::new(AtomicBool::new(false));
        let win = Arc::new(MockWindow {
            applied: Mutex::new(Vec::new()),
            dropped: Arc::clone(&dropped),
        });

        let worker_queue = Arc::clone(&queue);
        let worker = thread::spawn(move || {
            worker_queue.run_worker(|w, op| {
                // Simulate a slow Electron/Chrome AX IPC taking 2ms per call.
                thread::sleep(Duration::from_millis(2));
                w.applied.lock().unwrap().push(op);
            });
        });

        // Enqueue 500 rapid 1000Hz drag/resize frames — producer must NEVER block on slow AX IPC.
        let t0 = Instant::now();
        for i in 1..=500_u32 {
            queue.enqueue_frame(
                Arc::clone(&win),
                WindowFrameOp::Move(Point2D {
                    x: i as f64,
                    y: (i * 2) as f64,
                }),
            );
        }
        let enqueue_elapsed = t0.elapsed();
        assert!(
            enqueue_elapsed < Duration::from_millis(25),
            "500 coalesced window frames took {:?} on producer thread — would stall CGEventTap",
            enqueue_elapsed
        );

        // Give worker time to finish the coalesced final frame.
        thread::sleep(Duration::from_millis(25));
        {
            let applied = win.applied.lock().unwrap();
            assert!(!applied.is_empty());
            assert!(
                applied.len() < 50,
                "expected heavy coalescing under slow AX IPC, got {} calls",
                applied.len()
            );
            assert_eq!(
                applied.last().copied(),
                Some(WindowFrameOp::Move(Point2D {
                    x: 500.0,
                    y: 1000.0
                })),
                "worker must land on exact final cursor position"
            );
        }

        // Now test Esc cancel: Restore supersedes pending drag and runs BEFORE window retires/drops.
        queue.enqueue_frame(
            Arc::clone(&win),
            WindowFrameOp::Move(Point2D { x: 999.0, y: 999.0 }),
        );
        queue.enqueue_restore(
            Arc::clone(&win),
            Point2D { x: 10.0, y: 20.0 },
            Size2D {
                width: 800.0,
                height: 600.0,
            },
        );
        let win_log_check = Arc::clone(&win);
        queue.retire_window(win);
        drop(win_log_check); // Now only worker holds Arc<MockWindow>

        // Wait until worker finishes restore + retirement drop.
        let deadline = Instant::now() + Duration::from_millis(200);
        while !dropped.load(Ordering::SeqCst) && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(5));
        }
        assert!(
            dropped.load(Ordering::SeqCst),
            "retired window must drop off-thread after pending restore completes"
        );

        queue.shutdown();
        let _ = worker.join();
    }

    #[test]
    fn hud_change_future_wakes_immediately_on_version_bump() {
        use std::task::Wake;

        struct FlagWaker(AtomicBool);
        impl Wake for FlagWaker {
            fn wake(self: Arc<Self>) {
                self.0.store(true, Ordering::SeqCst);
            }
        }

        let rt = BetterMacRuntime::shared();
        let initial = rt.hud_version();
        let mut fut = rt.wait_hud_change(initial);

        let flag = Arc::new(FlagWaker(AtomicBool::new(false)));
        let waker = Waker::from(Arc::clone(&flag));
        let mut cx = Context::from_waker(&waker);

        assert_eq!(Pin::new(&mut fut).poll(&mut cx), Poll::Pending);
        assert!(!flag.0.load(Ordering::SeqCst));

        rt.bump_hud_version();
        assert!(flag.0.load(Ordering::SeqCst), "bump_hud_version must wake registered waiter");

        match Pin::new(&mut fut).poll(&mut cx) {
            Poll::Ready(next) => assert!(next > initial),
            Poll::Pending => panic!("future must resolve immediately after version bump"),
        }
    }
}
