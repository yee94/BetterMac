//! Native macOS engine for BetterMac:
//! - Window Control Engine (modifier + drag/hover move & edge-aware resize)
//! - Mouse Enhancement Engine (independent discrete wheel direction, 120Hz physics smooth scroll,
//!   IOKit pointer acceleration control, auxiliary button remapping & micro-switch debouncing)
//! - Quick-Launcher Engine (Tap-Hold Leader-Key quick launcher with rollover protection,
//!   typing-cooldown guard, and multi-level shortcut groups)

mod config;
mod debounce;
mod geometry;
mod i18n;
mod launcher;
mod smooth;
mod window_shortcuts;

#[cfg(target_os = "macos")]
mod macos;

#[cfg(target_os = "macos")]
mod controls;

#[cfg(target_os = "macos")]
#[native_components(macos)]
fn register_controls(components: &nsh_platform_macos::Components) {
    controls::register(components);
}

use nsh_core::prelude::*;

pub use crate::config::{
    EngineConfig, EngineStatus, LauncherBinding, LauncherHudState, RunningAppInfo,
};

/// Exports BetterMac native engine controls to TSX via `import { BetterMacEngine } from "bettermac-native"`.
#[native_module("bettermac-native")]
fn native(registry: &mut Registry) {
    registry.module::<BetterMacEngine>();
}

/// Native macOS engine controller for BetterMac.
#[module]
pub struct BetterMacEngine;

#[module]
impl BetterMacEngine {
    /// Return default configuration serialized as JSON.
    pub fn default_config_json() -> String {
        serde_json::to_string(&EngineConfig::default()).unwrap_or_else(|_| "{}".to_owned())
    }

    /// Apply a JSON-encoded `EngineConfig`, hot-updating event taps and pointer settings,
    /// and return the updated `EngineStatus` as JSON.
    pub fn apply_config_json(config_json: String) -> String {
        let cfg: EngineConfig = serde_json::from_str(&config_json).unwrap_or_default();
        let status = apply_config_impl(cfg);
        serde_json::to_string(&status).unwrap_or_else(|_| "{}".to_owned())
    }

    /// Query live engine status, permissions, and telemetry counters as JSON.
    pub fn get_status_json() -> String {
        let status = get_status_impl();
        serde_json::to_string(&status).unwrap_or_else(|_| "{}".to_owned())
    }

    /// Ultra-lightweight poll for quick-launcher floating HUD visibility, group stack & trigger feedback.
    pub fn get_hud_state_json() -> String {
        let hud = get_hud_state_impl();
        serde_json::to_string(&hud).unwrap_or_else(|_| "{}".to_owned())
    }

    /// Single atomic counter incremented whenever HUD visibility, group stack, or trigger changes.
    /// Allows JS polling to skip JSON serialization/parsing completely while idle (0 allocs).
    pub fn get_hud_version() -> u64 {
        #[cfg(target_os = "macos")]
        {
            macos::engine::BetterMacRuntime::shared().hud_version()
        }
        #[cfg(not(target_os = "macos"))]
        {
            0
        }
    }

    /// Suspend asynchronously until the HUD version advances past `last_version` (zero idle wakeups).
    pub async fn wait_hud_change(last_version: u64) -> u64 {
        #[cfg(target_os = "macos")]
        {
            macos::engine::BetterMacRuntime::shared()
                .wait_hud_change(last_version)
                .await
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = last_version;
            std::future::pending().await
        }
    }

    /// Immediately execute a JSON-encoded `LauncherBinding` (for testing shortcuts from the UI).
    pub fn trigger_launcher_binding_json(binding_json: String) -> bool {
        let Ok(binding) = serde_json::from_str::<LauncherBinding>(&binding_json) else {
            return false;
        };
        #[cfg(target_os = "macos")]
        {
            macos::engine::BetterMacRuntime::shared().trigger_binding_now(binding);
            true
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = binding;
            false
        }
    }

    /// Temporarily pause global window shortcut interception while the UI records a keystroke.
    pub fn set_shortcut_recording(recording: bool) {
        #[cfg(target_os = "macos")]
        {
            macos::engine::BetterMacRuntime::shared().set_shortcut_recording(recording);
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = recording;
        }
    }

    /// Trigger the macOS Accessibility permission prompt and return whether permission is granted.
    pub fn request_accessibility() -> bool {
        #[cfg(target_os = "macos")]
        {
            let trusted = macos::accessibility::prompt_trust();
            if trusted {
                macos::engine::BetterMacRuntime::shared().ensure_tap_started();
            }
            trusted
        }
        #[cfg(not(target_os = "macos"))]
        {
            false
        }
    }

    /// Open macOS System Settings -> Privacy & Security -> Accessibility.
    pub fn open_accessibility_settings() {
        #[cfg(target_os = "macos")]
        macos::accessibility::open_accessibility_settings();
    }

    /// Trigger the macOS Input Monitoring permission prompt and return whether permission is granted.
    pub fn request_input_monitoring() -> bool {
        #[cfg(target_os = "macos")]
        {
            let granted = macos::accessibility::request_input_monitoring();
            if granted && macos::accessibility::is_trusted() {
                macos::engine::BetterMacRuntime::shared().ensure_tap_started();
            }
            granted
        }
        #[cfg(not(target_os = "macos"))]
        {
            false
        }
    }

    /// Open macOS System Settings -> Privacy & Security -> Input Monitoring.
    pub fn open_input_monitoring_settings() {
        #[cfg(target_os = "macos")]
        macos::accessibility::open_input_monitoring_settings();
    }

    /// Only called when the user explicitly requests window thumbnails.
    pub fn request_screen_capture() {
        #[cfg(target_os = "macos")]
        macos::accessibility::request_screen_capture();
    }

    /// Batch resolve real macOS app / folder / command / browser icons as 64×64 PNG data URIs.
    /// Input JSON: `Array<{ cacheKey, actionType, target }>`
    /// Output JSON: `Record<string, string>` (`cacheKey -> "data:image/png;base64,..."`)
    pub fn get_target_icons_json(requests_json: String) -> String {
        #[cfg(target_os = "macos")]
        {
            macos::icons::resolve_target_icons_json(&requests_json)
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = requests_json;
            "{}".to_owned()
        }
    }

    /// Read macOS built-in `NSWindowShouldDragOnGesture` preference.
    pub fn get_system_drag_gesture() -> bool {
        #[cfg(target_os = "macos")]
        {
            macos::accessibility::get_system_drag_gesture()
        }
        #[cfg(not(target_os = "macos"))]
        {
            false
        }
    }

    /// Set macOS built-in `NSWindowShouldDragOnGesture` preference (`false` avoids conflict with Ctrl+Cmd drag).
    pub fn set_system_drag_gesture(enabled: bool) -> bool {
        #[cfg(target_os = "macos")]
        {
            let ok = macos::accessibility::set_system_drag_gesture(enabled);
            macos::engine::BetterMacRuntime::shared().invalidate_system_drag_cache();
            ok
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = enabled;
            false
        }
    }

    /// List currently running desktop applications as JSON (`RunningAppInfo[]`) for exclusion pickers.
    pub fn get_running_apps_json() -> String {
        #[cfg(target_os = "macos")]
        let apps = macos::accessibility::get_running_apps();
        #[cfg(not(target_os = "macos"))]
        let apps: Vec<RunningAppInfo> = Vec::new();
        serde_json::to_string(&apps).unwrap_or_else(|_| "[]".to_owned())
    }

    /// Update localized strings used by native dialogs, error messages, and window previews.
    pub fn set_localized_strings_json(strings_json: String) {
        let strings = i18n::update_from_json(&strings_json);
        #[cfg(target_os = "macos")]
        macos::preview::set_preview_strings(&strings);
        #[cfg(not(target_os = "macos"))]
        let _ = strings;
    }

    /// Select a single application for a launcher binding. Cancellation returns JSON null.
    pub async fn pick_application_json() -> Result<String, String> {
        use nsh_core::file_dialog::{FileFilter, OpenDialog};
        let strings = i18n::current();
        let dialog = OpenDialog::files()
            .directory("/Applications")
            .title(strings.picker_title)
            .button_label(strings.picker_button)
            .filter(FileFilter::new(strings.picker_filter_apps, ["app"]));
        let Some(paths) = pick_paths(dialog).await? else {
            return Ok("null".into());
        };
        let Some(path) = paths.into_iter().next() else {
            return Ok("null".into());
        };
        #[cfg(target_os = "macos")]
        return blocking(move || {
            let app = macos::accessibility::launcher_app_info(&path)
                .ok_or(strings.invalid_app_error)?;
            serde_json::to_string(&app).map_err(|err| err.to_string())
        })
        .await
        .map_err(|err| err.to_string())?;
        #[cfg(not(target_os = "macos"))]
        Err(format!(
            "{} {}",
            strings.unsupported_app_path_prefix,
            path.display()
        ))
    }

    /// Dynamically toggle the macOS Dock icon (`Regular` when settings window is open, `Accessory` when hidden).
    pub fn set_dock_icon_visible(visible: bool) -> bool {
        #[cfg(target_os = "macos")]
        {
            macos::accessibility::set_dock_icon_visible(visible)
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = visible;
            false
        }
    }

    /// Cleanly stop event taps and restore system pointer settings.
    pub fn shutdown() {
        #[cfg(target_os = "macos")]
        {
            let rt = macos::engine::BetterMacRuntime::shared();
            let mut off = EngineConfig::default();
            off.master_enabled = false;
            let _ = rt.apply_config(off);
        }
    }
}

fn apply_config_impl(cfg: EngineConfig) -> EngineStatus {
    #[cfg(target_os = "macos")]
    {
        macos::engine::BetterMacRuntime::shared().apply_config(cfg)
    }
    #[cfg(not(target_os = "macos"))]
    {
        EngineStatus {
            accessibility_trusted: false,
            input_monitoring_granted: false,
            screen_capture_granted: false,
            tap_running: false,
            master_enabled: cfg.master_enabled,
            window_active: false,
            mouse_active: false,
            launcher_active: false,
            system_drag_gesture_enabled: false,
            pointer_accel_overridden: false,
            window_actions_count: 0,
            smooth_scroll_frames: 0,
            debounced_clicks: 0,
            button_remaps_count: 0,
            launcher_triggers_count: 0,
            last_error: Some(i18n::current().mac_os_only_error),
        }
    }
}

fn get_status_impl() -> EngineStatus {
    #[cfg(target_os = "macos")]
    {
        macos::engine::BetterMacRuntime::shared().status()
    }
    #[cfg(not(target_os = "macos"))]
    {
        EngineStatus {
            accessibility_trusted: false,
            input_monitoring_granted: false,
            screen_capture_granted: false,
            tap_running: false,
            master_enabled: false,
            window_active: false,
            mouse_active: false,
            launcher_active: false,
            system_drag_gesture_enabled: false,
            pointer_accel_overridden: false,
            window_actions_count: 0,
            smooth_scroll_frames: 0,
            debounced_clicks: 0,
            button_remaps_count: 0,
            launcher_triggers_count: 0,
            last_error: Some(i18n::current().mac_os_only_error),
        }
    }
}

fn get_hud_state_impl() -> LauncherHudState {
    #[cfg(target_os = "macos")]
    {
        macos::engine::BetterMacRuntime::shared().hud_state()
    }
    #[cfg(not(target_os = "macos"))]
    {
        LauncherHudState {
            visible: false,
            leader_held: false,
            active_group_path: Vec::new(),
            breadcrumb: Vec::new(),
            last_triggered_key: None,
            last_triggered_label: None,
            trigger_seq: 0,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exported_json_contracts_match_shared_schema() {
        let cfg_json = BetterMacEngine::default_config_json();
        let cfg_val: serde_json::Value = serde_json::from_str(&cfg_json).expect("valid config json");
        assert_eq!(cfg_val["window"]["shortcutsEnabled"], true);
        let win_shortcuts = cfg_val["window"]["shortcuts"]
            .as_array()
            .expect("window shortcuts array");
        assert!(win_shortcuts.iter().any(|s| s["id"] == "win-left" && s["key"] == "Left"));
        let drag_gestures = cfg_val["mouse"]["dragGestures"]
            .as_array()
            .expect("mouse drag gestures array");
        assert!(drag_gestures.iter().any(|g| {
            g["id"] == "gesture-button4"
                && g["button"] == "button4"
                && g["enabled"] == true
                && g["modifiers"]["ctrl"] == false
        }));
        assert!(drag_gestures.iter().any(|g| {
            g["id"] == "gesture-ctrl-right"
                && g["button"] == "right"
                && g["enabled"] == true
                && g["modifiers"]["ctrl"] == true
        }));
        let bindings = cfg_val["launcher"]["bindings"]
            .as_array()
            .expect("bindings array");
        let f_group = bindings
            .iter()
            .find(|b| b["key"] == "F")
            .expect("F group binding");
        assert_eq!(f_group["actionType"], "group");
        assert_eq!(f_group["label"], "访达与目录");
        assert_eq!(f_group["children"].as_array().map(|a| a.len()), Some(4));

        let hud_json = BetterMacEngine::get_hud_state_json();
        let hud_val: serde_json::Value = serde_json::from_str(&hud_json).expect("valid hud json");
        assert!(hud_val["activeGroupPath"].is_array());

        let v1 = BetterMacEngine::get_hud_version();
        let v2 = BetterMacEngine::get_hud_version();
        assert_eq!(v1, v2, "idle HUD version must remain stable for zero-alloc JS polling");
        assert!(hud_val["breadcrumb"].is_array());

        let status_json = BetterMacEngine::get_status_json();
        let status_val: serde_json::Value =
            serde_json::from_str(&status_json).expect("valid status json");
        assert!(status_val["inputMonitoringGranted"].is_boolean());
        assert!(status_val["accessibilityTrusted"].is_boolean());
        assert!(status_val["tapRunning"].is_boolean());
        if !status_val["accessibilityTrusted"].as_bool().unwrap_or(false)
            || !status_val["tapRunning"].as_bool().unwrap_or(false)
        {
            assert_eq!(status_val["windowActive"], false);
            assert_eq!(status_val["mouseActive"], false);
            assert_eq!(status_val["launcherActive"], false);
        }

        let icons_json = BetterMacEngine::get_target_icons_json(
            r#"[{"cacheKey":"app:com.apple.finder","actionType":"app","target":"com.apple.finder"}]"#
                .to_owned(),
        );
        let icons_val: serde_json::Value =
            serde_json::from_str(&icons_json).expect("valid icons json");
        let finder_uri = icons_val["app:com.apple.finder"]
            .as_str()
            .expect("finder icon data URI");
        assert!(finder_uri.starts_with("data:image/png;base64,"));
    }
}
