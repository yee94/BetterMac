//! Native macOS engine for BetterMac:
//! - Window Control Engine (BetterTouchTool / Swift Shift parity: modifier + drag/hover move & quadrant resize)
//! - Mouse Enhancement Engine (BetterMouse / LinearMouse / Mos parity: independent scroll reverse,
//!   120Hz physics smooth scroll, IOKit pointer acceleration control, button remapping & micro-switch debouncing)
//! - SpaceLauncher Engine (Tap-Hold Space / Leader-Key quick launcher with Kanata-grade rollover & typing-cooldown protection)

mod config;
mod debounce;
mod geometry;
mod launcher;
mod smooth;

#[cfg(target_os = "macos")]
mod macos;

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

    /// Ultra-lightweight poll for SpaceLauncher floating HUD visibility & recent trigger feedback.
    pub fn get_hud_state_json() -> String {
        let hud = get_hud_state_impl();
        serde_json::to_string(&hud).unwrap_or_else(|_| "{}".to_owned())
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
            macos::accessibility::set_system_drag_gesture(enabled)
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

    /// List installed macOS applications as JSON (`RunningAppInfo[]`) for SpaceLauncher binding pickers.
    pub fn get_installed_apps_json() -> String {
        #[cfg(target_os = "macos")]
        let apps = macos::accessibility::get_installed_apps();
        #[cfg(not(target_os = "macos"))]
        let apps: Vec<RunningAppInfo> = Vec::new();
        serde_json::to_string(&apps).unwrap_or_else(|_| "[]".to_owned())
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
            last_error: Some("BetterMac 原生引擎仅支持 macOS".to_owned()),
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
            last_error: Some("BetterMac 原生引擎仅支持 macOS".to_owned()),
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
            last_triggered_key: None,
            last_triggered_label: None,
            trigger_seq: 0,
        }
    }
}
