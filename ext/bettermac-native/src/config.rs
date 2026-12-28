use serde::{Deserialize, Serialize};

/// Keyboard modifier combination used to trigger window operations.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModifierMask {
    pub ctrl: bool,
    pub cmd: bool,
    pub opt: bool,
    pub shift: bool,
}

impl ModifierMask {
    pub const fn new(ctrl: bool, cmd: bool, opt: bool, shift: bool) -> Self {
        Self {
            ctrl,
            cmd,
            opt,
            shift,
        }
    }

    pub fn is_empty(&self) -> bool {
        !self.ctrl && !self.cmd && !self.opt && !self.shift
    }

    /// Returns true when the pressed CGEventFlags exactly match this modifier mask
    /// (ignoring non-modifier flags like Caps Lock or numeric pad).
    pub fn matches_cg_flags(&self, flags: u64) -> bool {
        if self.is_empty() {
            return false;
        }
        self.matches_cg_flags_exact(flags)
    }

    /// Returns true when the pressed CGEventFlags exactly match this modifier mask,
    /// including when the mask is empty (meaning no modifier keys are held).
    pub fn matches_cg_flags_exact(&self, flags: u64) -> bool {
        const SHIFT: u64 = 1 << 17;
        const CTRL: u64 = 1 << 18;
        const OPT: u64 = 1 << 19;
        const CMD: u64 = 1 << 20;

        let ctrl_down = (flags & CTRL) != 0;
        let cmd_down = (flags & CMD) != 0;
        let opt_down = (flags & OPT) != 0;
        let shift_down = (flags & SHIFT) != 0;

        ctrl_down == self.ctrl
            && cmd_down == self.cmd
            && opt_down == self.opt
            && shift_down == self.shift
    }
}

/// How window move/resize gestures are activated.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WindowTriggerMode {
    /// Hold modifiers + left-drag; the modifier combination selects move or resize.
    Drag,
    /// Hold modifiers and move pointer directly (no mouse click required).
    Hover,
}

/// Direction for relative window movement shortcuts (Moom's Move action).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MoveDirection {
    Left,
    Right,
    Up,
    Down,
}

/// Direction for cycling a window across displays.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DisplayDirection {
    Next,
    Previous,
}

/// Action performed when a global window shortcut triggers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum WindowShortcutAction {
    /// Move and resize the focused window to a rectangle on a `columns × rows` screen grid.
    #[serde(rename_all = "camelCase")]
    Grid {
        columns: u8,
        rows: u8,
        x: u8,
        y: u8,
        width: u8,
        height: u8,
    },
    /// Center the focused window on its current display without resizing.
    Center,
    /// Move the focused window by `step` points in one direction.
    #[serde(rename_all = "camelCase")]
    Move { direction: MoveDirection, step: u16 },
    /// Move the focused window to the next or previous display, scaling proportionally.
    #[serde(rename_all = "camelCase")]
    MoveDisplay { direction: DisplayDirection },
    /// Restore the focused window to its frame before window shortcuts moved it.
    Revert,
}

/// A user-defined global keyboard shortcut for arranging the active window.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowShortcut {
    pub id: String,
    pub label: String,
    pub enabled: bool,
    pub modifiers: ModifierMask,
    pub key: String,
    pub action: WindowShortcutAction,
}

/// Configuration for the native window move & resize engine.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowConfig {
    pub enabled: bool,
    #[serde(default = "snap_default")]
    pub snap_enabled: bool,
    #[serde(default)]
    pub switcher_enabled: bool,
    #[serde(default)]
    pub dock_preview_enabled: bool,
    #[serde(default = "window_shortcuts_enabled_default")]
    pub shortcuts_enabled: bool,
    #[serde(default = "default_window_shortcuts")]
    pub shortcuts: Vec<WindowShortcut>,
    pub move_enabled: bool,
    pub resize_enabled: bool,
    pub trigger_mode: WindowTriggerMode,
    pub move_modifiers: ModifierMask,
    pub resize_modifiers: ModifierMask,
    pub focus_on_action: bool,
    pub ignore_fullscreen: bool,
    pub disable_enhanced_ui: bool,
    pub esc_to_cancel: bool,
    pub excluded_apps: Vec<String>,
}

fn snap_default() -> bool {
    true
}

fn window_shortcuts_enabled_default() -> bool {
    true
}

pub fn default_window_shortcuts() -> Vec<WindowShortcut> {
    let ctrl_opt_cmd = ModifierMask::new(true, true, true, false);
    vec![
        WindowShortcut {
            id: "win-left".to_owned(),
            label: "左半屏".to_owned(),
            enabled: true,
            modifiers: ctrl_opt_cmd.clone(),
            key: "Left".to_owned(),
            action: WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 0,
                y: 0,
                width: 3,
                height: 4,
            },
        },
        WindowShortcut {
            id: "win-right".to_owned(),
            label: "右半屏".to_owned(),
            enabled: true,
            modifiers: ctrl_opt_cmd.clone(),
            key: "Right".to_owned(),
            action: WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 3,
                y: 0,
                width: 3,
                height: 4,
            },
        },
        WindowShortcut {
            id: "win-top".to_owned(),
            label: "上半屏".to_owned(),
            enabled: true,
            modifiers: ctrl_opt_cmd.clone(),
            key: "Up".to_owned(),
            action: WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 0,
                y: 0,
                width: 6,
                height: 2,
            },
        },
        WindowShortcut {
            id: "win-bottom".to_owned(),
            label: "下半屏".to_owned(),
            enabled: true,
            modifiers: ctrl_opt_cmd.clone(),
            key: "Down".to_owned(),
            action: WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 0,
                y: 2,
                width: 6,
                height: 2,
            },
        },
        WindowShortcut {
            id: "win-full".to_owned(),
            label: "铺满屏幕".to_owned(),
            enabled: true,
            modifiers: ctrl_opt_cmd.clone(),
            key: "F".to_owned(),
            action: WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 0,
                y: 0,
                width: 6,
                height: 4,
            },
        },
        WindowShortcut {
            id: "win-center".to_owned(),
            label: "居中".to_owned(),
            enabled: true,
            modifiers: ctrl_opt_cmd,
            key: "C".to_owned(),
            action: WindowShortcutAction::Center,
        },
    ]
}

impl Default for WindowConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            snap_enabled: snap_default(),
            switcher_enabled: false,
            dock_preview_enabled: false,
            shortcuts_enabled: window_shortcuts_enabled_default(),
            shortcuts: default_window_shortcuts(),
            move_enabled: true,
            resize_enabled: true,
            trigger_mode: WindowTriggerMode::Drag,
            move_modifiers: ModifierMask::new(true, true, false, false),
            resize_modifiers: ModifierMask::new(true, true, false, true),
            focus_on_action: true,
            ignore_fullscreen: true,
            disable_enhanced_ui: true,
            esc_to_cancel: true,
            excluded_apps: Vec::new(),
        }
    }
}

/// Preset curves for physics-based smooth wheel scrolling.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SmoothPreset {
    Crisp,
    Balanced,
    Silky,
    Custom,
}

/// Action assigned to auxiliary mouse buttons (Button 4 / Button 5 / Middle).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MouseButtonAction {
    Default,
    Back,
    Forward,
    MissionControl,
    SpaceLeft,
    SpaceRight,
    ShowDesktop,
    AppExpose,
    Disabled,
}

/// Physical mouse button used to initiate a hold-and-drag gesture.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MouseGestureButton {
    Right,
    Middle,
    Button4,
    Button5,
}

impl MouseGestureButton {
    /// CoreGraphics button number (Right=1, Middle=2, Button4/Back=3, Button5/Forward=4).
    pub const fn button_number(self) -> i64 {
        match self {
            Self::Right => 1,
            Self::Middle => 2,
            Self::Button4 => 3,
            Self::Button5 => 4,
        }
    }

    pub const fn from_button_number(button: i64) -> Option<Self> {
        match button {
            1 => Some(Self::Right),
            2 => Some(Self::Middle),
            3 => Some(Self::Button4),
            4 => Some(Self::Button5),
            _ => None,
        }
    }
}

/// Allowed swipe axes for a mouse drag gesture.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GestureAxes {
    Both,
    Horizontal,
    Vertical,
}

fn default_gesture_axes() -> GestureAxes {
    GestureAxes::Both
}

/// A configurable hold-button + mouse-swipe gesture rule.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MouseDragGesture {
    pub id: String,
    pub enabled: bool,
    pub button: MouseGestureButton,
    pub modifiers: ModifierMask,
    #[serde(default = "default_gesture_axes")]
    pub axes: GestureAxes,
    #[serde(default)]
    pub invert_horizontal: bool,
    #[serde(default)]
    pub invert_vertical: bool,
}

pub fn default_mouse_drag_gestures() -> Vec<MouseDragGesture> {
    vec![
        MouseDragGesture {
            id: "gesture-button4".to_owned(),
            enabled: true,
            button: MouseGestureButton::Button4,
            modifiers: ModifierMask::new(false, false, false, false),
            axes: GestureAxes::Both,
            invert_horizontal: false,
            invert_vertical: false,
        },
        MouseDragGesture {
            id: "gesture-ctrl-right".to_owned(),
            enabled: true,
            button: MouseGestureButton::Right,
            modifiers: ModifierMask::new(true, false, false, false),
            axes: GestureAxes::Both,
            invert_horizontal: false,
            invert_vertical: false,
        },
    ]
}

/// Configuration for the native mouse enhancement engine.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MouseConfig {
    pub enabled: bool,
    #[serde(default = "default_control_right_gestures")]
    pub control_right_gestures: bool,
    #[serde(default)]
    pub drag_gestures: Option<Vec<MouseDragGesture>>,
    pub reverse_vertical: bool,
    pub reverse_horizontal: bool,
    pub smooth_scroll: bool,
    pub smooth_preset: SmoothPreset,
    pub scroll_speed: f64,
    pub scroll_duration_ms: f64,
    pub scroll_acceleration: f64,
    pub shift_horizontal_scroll: bool,
    pub option_precise_scroll: bool,
    pub disable_pointer_acceleration: bool,
    pub pointer_speed: f64,
    pub button4_action: MouseButtonAction,
    pub button5_action: MouseButtonAction,
    pub middle_button_action: MouseButtonAction,
    pub debounce_enabled: bool,
    pub debounce_ms: u32,
    pub excluded_apps: Vec<String>,
}

fn default_control_right_gestures() -> bool {
    true
}

impl MouseConfig {
    /// Resolve active drag gesture rules, migrating legacy `control_right_gestures`
    /// preferences when `drag_gestures` has not yet been persisted.
    pub fn resolved_drag_gestures(&self) -> Vec<MouseDragGesture> {
        if let Some(list) = &self.drag_gestures {
            return list.clone();
        }
        let mut defaults = default_mouse_drag_gestures();
        for g in &mut defaults {
            if g.id == "gesture-ctrl-right" {
                g.enabled = self.control_right_gestures;
            }
        }
        defaults
    }

    pub fn has_enabled_drag_gestures(&self) -> bool {
        match &self.drag_gestures {
            Some(list) => list.iter().any(|g| g.enabled),
            None => true,
        }
    }
}

impl Default for MouseConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            control_right_gestures: default_control_right_gestures(),
            drag_gestures: Some(default_mouse_drag_gestures()),
            reverse_vertical: true,
            reverse_horizontal: false,
            smooth_scroll: true,
            smooth_preset: SmoothPreset::Balanced,
            scroll_speed: 2.0,
            scroll_duration_ms: 250.0,
            scroll_acceleration: 1.45,
            shift_horizontal_scroll: true,
            option_precise_scroll: true,
            disable_pointer_acceleration: false,
            pointer_speed: 1.0,
            button4_action: MouseButtonAction::Back,
            button5_action: MouseButtonAction::Forward,
            middle_button_action: MouseButtonAction::Default,
            debounce_enabled: false,
            debounce_ms: 40,
            excluded_apps: Vec::new(),
        }
    }
}

/// Leader key that activates BetterMac's hold-to-launch layer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LeaderKeyKind {
    /// Dual-role Spacebar: quick tap types a normal space, hold + letter launches instantly.
    Space,
    /// Caps Lock key as hold-to-launch trigger.
    CapsLock,
    /// Right Option key as hold-to-launch trigger.
    RightOption,
    /// Right Command key as hold-to-launch trigger.
    RightCommand,
}

impl LeaderKeyKind {
    /// macOS virtual key code for this leader key.
    pub const fn key_code(self) -> u16 {
        match self {
            Self::Space => 49,
            Self::CapsLock => 57,
            Self::RightOption => 61,
            Self::RightCommand => 54,
        }
    }

    /// True when this leader is reported via `CGEventFlagsChanged` instead of `KeyDown`/`KeyUp`.
    pub const fn is_modifier_key(self) -> bool {
        matches!(self, Self::CapsLock | Self::RightOption | Self::RightCommand)
    }
}

/// Kind of target triggered by a quick-launcher binding.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LauncherActionType {
    App,
    Url,
    Folder,
    Command,
    Group,
}

/// A single `Leader + Key` shortcut rule (or nested multi-key group).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherBinding {
    pub id: String,
    pub key: String,
    pub label: String,
    pub action_type: LauncherActionType,
    pub target: String,
    pub enabled: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub children: Vec<LauncherBinding>,
}

/// Configuration for the Tap-Hold Leader-Key quick-launch engine.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherConfig {
    pub enabled: bool,
    pub leader_key: LeaderKeyKind,
    pub keep_tap_behavior: bool,
    /// Minimum hold duration (ms) to commit a simultaneous chord or enter armed hold.
    pub hold_delay_ms: u32,
    /// Rollover protection window (ms): keys pressed within this window resolve by release order
    /// (releasing Space first emits Space + key; releasing letter first launches or enters group).
    pub rollover_grace_ms: u32,
    /// Active typing cooldown (ms): if a normal key was typed recently,
    /// rapid Space + letter sequences immediately pass through as typing.
    pub typing_cooldown_ms: u32,
    pub repeat_space_with_shift: bool,
    pub allow_space_mouse_pan: bool,
    pub show_hud: bool,
    pub hud_delay_ms: u32,
    pub bindings: Vec<LauncherBinding>,
    pub excluded_apps: Vec<String>,
}

impl Default for LauncherConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            leader_key: LeaderKeyKind::Space,
            keep_tap_behavior: true,
            hold_delay_ms: 170,
            rollover_grace_ms: 130,
            typing_cooldown_ms: 240,
            repeat_space_with_shift: true,
            allow_space_mouse_pan: true,
            show_hud: true,
            hud_delay_ms: 220,
            bindings: default_launcher_bindings(),
            excluded_apps: Vec::new(),
        }
    }
}

pub fn default_launcher_bindings() -> Vec<LauncherBinding> {
    vec![
        LauncherBinding {
            id: "bind-s".to_owned(),
            key: "S".to_owned(),
            label: "Safari".to_owned(),
            action_type: LauncherActionType::App,
            target: "com.apple.Safari".to_owned(),
            enabled: true,
            children: Vec::new(),
        },
        LauncherBinding {
            id: "bind-f".to_owned(),
            key: "F".to_owned(),
            label: "访达与目录".to_owned(),
            action_type: LauncherActionType::Group,
            target: String::new(),
            enabled: true,
            children: vec![
                LauncherBinding {
                    id: "bind-f-finder".to_owned(),
                    key: "F".to_owned(),
                    label: "访达".to_owned(),
                    action_type: LauncherActionType::App,
                    target: "com.apple.finder".to_owned(),
                    enabled: true,
                    children: Vec::new(),
                },
                LauncherBinding {
                    id: "bind-f-downloads".to_owned(),
                    key: "D".to_owned(),
                    label: "下载目录".to_owned(),
                    action_type: LauncherActionType::Folder,
                    target: "~/Downloads".to_owned(),
                    enabled: true,
                    children: Vec::new(),
                },
                LauncherBinding {
                    id: "bind-f-apps".to_owned(),
                    key: "A".to_owned(),
                    label: "应用程序".to_owned(),
                    action_type: LauncherActionType::Folder,
                    target: "/Applications".to_owned(),
                    enabled: true,
                    children: Vec::new(),
                },
                LauncherBinding {
                    id: "bind-f-desktop".to_owned(),
                    key: "K".to_owned(),
                    label: "桌面".to_owned(),
                    action_type: LauncherActionType::Folder,
                    target: "~/Desktop".to_owned(),
                    enabled: true,
                    children: Vec::new(),
                },
            ],
        },
        LauncherBinding {
            id: "bind-t".to_owned(),
            key: "T".to_owned(),
            label: "终端".to_owned(),
            action_type: LauncherActionType::App,
            target: "com.apple.Terminal".to_owned(),
            enabled: true,
            children: Vec::new(),
        },
        LauncherBinding {
            id: "bind-w".to_owned(),
            key: "W".to_owned(),
            label: "微信".to_owned(),
            action_type: LauncherActionType::App,
            target: "com.tencent.xinWeChat".to_owned(),
            enabled: true,
            children: Vec::new(),
        },
        LauncherBinding {
            id: "bind-c".to_owned(),
            key: "C".to_owned(),
            label: "Chrome".to_owned(),
            action_type: LauncherActionType::App,
            target: "com.google.Chrome".to_owned(),
            enabled: true,
            children: Vec::new(),
        },
        LauncherBinding {
            id: "bind-n".to_owned(),
            key: "N".to_owned(),
            label: "备忘录".to_owned(),
            action_type: LauncherActionType::App,
            target: "com.apple.Notes".to_owned(),
            enabled: true,
            children: Vec::new(),
        },
    ]
}

/// Complete BetterMac engine configuration shared across Rust and TSX.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineConfig {
    pub master_enabled: bool,
    pub window: WindowConfig,
    pub mouse: MouseConfig,
    #[serde(default)]
    pub launcher: LauncherConfig,
}

impl Default for EngineConfig {
    fn default() -> Self {
        Self {
            master_enabled: true,
            window: WindowConfig::default(),
            mouse: MouseConfig::default(),
            launcher: LauncherConfig::default(),
        }
    }
}

/// Live telemetry and permission status returned to TSX.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub accessibility_trusted: bool,
    #[serde(default)]
    pub input_monitoring_granted: bool,
    #[serde(default)]
    pub screen_capture_granted: bool,
    pub tap_running: bool,
    pub master_enabled: bool,
    pub window_active: bool,
    pub mouse_active: bool,
    pub launcher_active: bool,
    pub system_drag_gesture_enabled: bool,
    pub pointer_accel_overridden: bool,
    pub window_actions_count: u64,
    pub smooth_scroll_frames: u64,
    pub debounced_clicks: u64,
    pub button_remaps_count: u64,
    pub launcher_triggers_count: u64,
    pub last_error: Option<String>,
}

/// Ultra-lightweight snapshot polled at ~50ms for instant floating HUD show/hide & group navigation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherHudState {
    pub visible: bool,
    pub leader_held: bool,
    #[serde(default)]
    pub active_group_path: Vec<String>,
    #[serde(default)]
    pub breadcrumb: Vec<String>,
    pub last_triggered_key: Option<String>,
    pub last_triggered_label: Option<String>,
    pub trigger_seq: u64,
}

/// A desktop application (running or installed) shown in pickers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningAppInfo {
    pub name: String,
    pub bundle_id: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn existing_mouse_preferences_enable_gestures_without_resetting_other_settings() {
        let mut saved = serde_json::to_value(MouseConfig::default()).unwrap();
        saved.as_object_mut().unwrap().remove("controlRightGestures");
        saved.as_object_mut().unwrap().remove("dragGestures");
        saved["scrollSpeed"] = serde_json::json!(3.5);
        let mouse: MouseConfig = serde_json::from_value(saved).unwrap();
        assert!(mouse.control_right_gestures);
        assert_eq!(mouse.scroll_speed, 3.5);
        let gestures = mouse.resolved_drag_gestures();
        assert!(gestures.iter().any(|g| g.button == MouseGestureButton::Button4 && g.enabled));
        assert!(gestures.iter().any(|g| g.button == MouseGestureButton::Right && g.modifiers.ctrl && g.enabled));
    }

    #[test]
    fn legacy_disabled_control_right_gesture_migrates_disabled_while_keeping_button4() {
        let mut saved = serde_json::to_value(MouseConfig::default()).unwrap();
        saved.as_object_mut().unwrap().remove("dragGestures");
        saved["controlRightGestures"] = serde_json::json!(false);
        let mouse: MouseConfig = serde_json::from_value(saved).unwrap();
        let gestures = mouse.resolved_drag_gestures();
        let ctrl_right = gestures
            .iter()
            .find(|g| g.id == "gesture-ctrl-right")
            .expect("migrated ctrl-right rule");
        assert!(!ctrl_right.enabled);
        let btn4 = gestures
            .iter()
            .find(|g| g.id == "gesture-button4")
            .expect("default button4 rule");
        assert!(btn4.enabled && btn4.modifiers.is_empty());
    }

    #[test]
    fn empty_modifier_mask_matches_exact_zero_flags_only() {
        let empty = ModifierMask::new(false, false, false, false);
        assert!(!empty.matches_cg_flags(0));
        assert!(empty.matches_cg_flags_exact(0));
        assert!(!empty.matches_cg_flags_exact(1_u64 << 18));
        assert!(!empty.matches_cg_flags_exact(1_u64 << 20));
    }

    #[test]
    fn default_config_roundtrips_json() {
        let cfg = EngineConfig::default();
        let json = serde_json::to_string(&cfg).expect("serialize");
        let back: EngineConfig = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(cfg, back);
    }

    #[test]
    fn legacy_resize_preferences_preserve_custom_window_bindings() {
        let mut cfg = EngineConfig::default();
        cfg.window.trigger_mode = WindowTriggerMode::Hover;
        cfg.window.resize_modifiers.shift = true;
        let mut json = serde_json::to_value(&cfg).unwrap();
        assert!(json["window"].get("resizeMode").is_none());
        for mode in ["quadrants", "bottomRight"] {
            json["window"]["resizeMode"] = mode.into();
            assert_eq!(serde_json::from_value::<EngineConfig>(json.clone()).unwrap(), cfg);
        }
    }

    #[test]
    fn default_bindings_include_nested_finder_group() {
        let bindings = default_launcher_bindings();
        let group = bindings
            .iter()
            .find(|b| b.key == "F")
            .expect("F group binding");
        assert_eq!(group.action_type, LauncherActionType::Group);
        assert_eq!(group.label, "访达与目录");
        assert!(group.target.is_empty());
        let child_keys: Vec<&str> = group.children.iter().map(|c| c.key.as_str()).collect();
        assert_eq!(child_keys, vec!["F", "D", "A", "K"]);

        assert!(bindings
            .iter()
            .any(|b| b.key == "T" && b.target == "com.apple.Terminal"));
        assert!(bindings
            .iter()
            .any(|b| b.key == "W" && b.target == "com.tencent.xinWeChat"));
        assert!(bindings
            .iter()
            .any(|b| b.key == "C" && b.target == "com.google.Chrome"));
    }

    #[test]
    fn legacy_binding_without_children_field_deserializes() {
        let legacy = r#"{"id":"x","key":"S","label":"Safari","actionType":"app","target":"com.apple.Safari","enabled":true}"#;
        let parsed: LauncherBinding = serde_json::from_str(legacy).expect("parse legacy");
        assert!(parsed.children.is_empty());
        let re = serde_json::to_string(&parsed).expect("serialize");
        assert!(!re.contains("children"), "empty children should be skipped");
    }

    #[test]
    fn legacy_window_preferences_enable_default_shortcuts_without_resetting_other_fields() {
        let mut saved = serde_json::to_value(WindowConfig::default()).unwrap();
        let obj = saved.as_object_mut().unwrap();
        obj.remove("shortcutsEnabled");
        obj.remove("shortcuts");
        obj.insert("snapEnabled".to_owned(), serde_json::json!(false));
        let window: WindowConfig = serde_json::from_value(saved).unwrap();
        assert!(window.shortcuts_enabled);
        assert_eq!(window.shortcuts.len(), default_window_shortcuts().len());
        assert!(!window.snap_enabled);
    }

    #[test]
    fn upgrading_never_takes_over_command_tab_or_enables_dock_previews() {
        let mut saved = serde_json::to_value(WindowConfig::default()).unwrap();
        let obj = saved.as_object_mut().unwrap();
        obj.remove("switcherEnabled");
        obj.remove("dockPreviewEnabled");
        saved["excludedApps"] = serde_json::json!(["test.app"]);
        let window: WindowConfig = serde_json::from_value(saved).unwrap();
        assert!(!window.switcher_enabled && !window.dock_preview_enabled);
        assert_eq!(window.excluded_apps, ["test.app"]);
    }

    #[test]
    fn modifier_mask_matches_exact_ctrl_cmd() {
        let ctrl_cmd = ModifierMask::new(true, true, false, false);
        let flags_ctrl_cmd = (1_u64 << 18) | (1_u64 << 20);
        let flags_ctrl_cmd_shift = flags_ctrl_cmd | (1_u64 << 17);
        assert!(ctrl_cmd.matches_cg_flags(flags_ctrl_cmd));
        assert!(!ctrl_cmd.matches_cg_flags(flags_ctrl_cmd_shift));
        assert!(!ctrl_cmd.matches_cg_flags(1_u64 << 20));
    }

    #[test]
    fn legacy_already_front_action_is_ignored_without_resetting_launcher() {
        let mut saved = serde_json::to_value(EngineConfig::default()).unwrap();
        saved["launcher"]["alreadyFrontAction"] = serde_json::json!("hide");
        saved["launcher"]["hudDelayMs"] = serde_json::json!(320);
        let parsed: EngineConfig = serde_json::from_value(saved).unwrap();
        assert_eq!(parsed.launcher.hud_delay_ms, 320);
    }
}
