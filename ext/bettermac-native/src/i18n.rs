use serde::{Deserialize, Serialize};
use std::sync::{OnceLock, RwLock};

/// Localized strings pushed from the TypeScript i18n facade into the native engine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NativeLocalizedStrings {
    pub picker_title: String,
    pub picker_button: String,
    pub picker_filter_apps: String,
    pub invalid_app_error: String,
    pub unsupported_app_path_prefix: String,
    #[serde(rename = "macOSOnlyError")]
    pub mac_os_only_error: String,
    pub waiting_accessibility_error: String,
    pub event_tap_failed_error: String,
    pub preview_minimized: String,
    pub preview_untitled_window: String,
    pub preview_close_window: String,
    pub preview_minimize_window: String,
}

impl Default for NativeLocalizedStrings {
    fn default() -> Self {
        Self {
            picker_title: "选择应用".to_owned(),
            picker_button: "选择".to_owned(),
            picker_filter_apps: "应用程序".to_owned(),
            invalid_app_error: "无效的应用程序".to_owned(),
            unsupported_app_path_prefix: "不支持的应用路径".to_owned(),
            mac_os_only_error: "BetterMac 原生引擎仅支持 macOS".to_owned(),
            waiting_accessibility_error: "等待 macOS 辅助功能权限授权".to_owned(),
            event_tap_failed_error:
                "无法创建全局事件监听，请在系统设置 -> 隐私与安全性中允许「辅助功能」与「输入监控」"
                    .to_owned(),
            preview_minimized: "已最小化".to_owned(),
            preview_untitled_window: "未命名窗口".to_owned(),
            preview_close_window: "关闭窗口".to_owned(),
            preview_minimize_window: "最小化".to_owned(),
        }
    }
}

impl NativeLocalizedStrings {
    /// Parse localized strings from JSON, filling missing or blank fields with defaults.
    pub fn from_json_str(json: &str) -> Option<Self> {
        let parsed: Self = serde_json::from_str(json).ok()?;
        Some(parsed.with_non_empty_fallbacks())
    }

    fn with_non_empty_fallbacks(self) -> Self {
        let defaults = Self::default();
        Self {
            picker_title: fallback_if_blank(self.picker_title, defaults.picker_title),
            picker_button: fallback_if_blank(self.picker_button, defaults.picker_button),
            picker_filter_apps: fallback_if_blank(
                self.picker_filter_apps,
                defaults.picker_filter_apps,
            ),
            invalid_app_error: fallback_if_blank(
                self.invalid_app_error,
                defaults.invalid_app_error,
            ),
            unsupported_app_path_prefix: fallback_if_blank(
                self.unsupported_app_path_prefix,
                defaults.unsupported_app_path_prefix,
            ),
            mac_os_only_error: fallback_if_blank(
                self.mac_os_only_error,
                defaults.mac_os_only_error,
            ),
            waiting_accessibility_error: fallback_if_blank(
                self.waiting_accessibility_error,
                defaults.waiting_accessibility_error,
            ),
            event_tap_failed_error: fallback_if_blank(
                self.event_tap_failed_error,
                defaults.event_tap_failed_error,
            ),
            preview_minimized: fallback_if_blank(
                self.preview_minimized,
                defaults.preview_minimized,
            ),
            preview_untitled_window: fallback_if_blank(
                self.preview_untitled_window,
                defaults.preview_untitled_window,
            ),
            preview_close_window: fallback_if_blank(
                self.preview_close_window,
                defaults.preview_close_window,
            ),
            preview_minimize_window: fallback_if_blank(
                self.preview_minimize_window,
                defaults.preview_minimize_window,
            ),
        }
    }
}

fn fallback_if_blank(value: String, fallback: String) -> String {
    if value.trim().is_empty() {
        fallback
    } else {
        value
    }
}

static STRINGS: OnceLock<RwLock<NativeLocalizedStrings>> = OnceLock::new();

fn store() -> &'static RwLock<NativeLocalizedStrings> {
    STRINGS.get_or_init(|| RwLock::new(NativeLocalizedStrings::default()))
}

/// Update the active native strings from a JSON payload and return the effective snapshot.
/// Invalid JSON leaves the existing strings unchanged.
pub fn update_from_json(json: &str) -> NativeLocalizedStrings {
    let Some(next) = NativeLocalizedStrings::from_json_str(json) else {
        return current();
    };
    if let Ok(mut guard) = store().write() {
        *guard = next.clone();
    }
    next
}

/// Return a snapshot of the currently configured native localized strings.
/// Must never be called inside CGEventTap hot paths.
pub fn current() -> NativeLocalizedStrings {
    store()
        .read()
        .map(|guard| guard.clone())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_full_contract_json_payload() {
        let json = r#"{
            "pickerTitle": "Choose Application",
            "pickerButton": "Choose",
            "pickerFilterApps": "Applications",
            "invalidAppError": "Invalid application",
            "unsupportedAppPathPrefix": "Unsupported application path",
            "macOSOnlyError": "BetterMac native engine only supports macOS",
            "waitingAccessibilityError": "Waiting for macOS Accessibility permission",
            "eventTapFailedError": "Unable to create global event tap.",
            "previewMinimized": "Minimized",
            "previewUntitledWindow": "Untitled Window",
            "previewCloseWindow": "Close Window",
            "previewMinimizeWindow": "Minimize"
        }"#;
        let parsed = NativeLocalizedStrings::from_json_str(json).expect("valid payload");
        assert_eq!(parsed.picker_title, "Choose Application");
        assert_eq!(parsed.picker_button, "Choose");
        assert_eq!(parsed.picker_filter_apps, "Applications");
        assert_eq!(parsed.invalid_app_error, "Invalid application");
        assert_eq!(
            parsed.unsupported_app_path_prefix,
            "Unsupported application path"
        );
        assert_eq!(
            parsed.mac_os_only_error,
            "BetterMac native engine only supports macOS"
        );
        assert_eq!(
            parsed.waiting_accessibility_error,
            "Waiting for macOS Accessibility permission"
        );
        assert_eq!(
            parsed.event_tap_failed_error,
            "Unable to create global event tap."
        );
        assert_eq!(parsed.preview_minimized, "Minimized");
        assert_eq!(parsed.preview_untitled_window, "Untitled Window");
        assert_eq!(parsed.preview_close_window, "Close Window");
        assert_eq!(parsed.preview_minimize_window, "Minimize");

        let serialized: serde_json::Value =
            serde_json::to_value(&parsed).expect("serialize localized strings");
        assert_eq!(
            serialized["macOSOnlyError"],
            "BetterMac native engine only supports macOS"
        );
    }

    #[test]
    fn partial_and_blank_fields_fall_back_to_defaults() {
        let defaults = NativeLocalizedStrings::default();
        let json = r#"{
            "pickerTitle": "Choose App",
            "previewMinimized": "   ",
            "previewCloseWindow": "Close"
        }"#;
        let parsed = NativeLocalizedStrings::from_json_str(json).expect("valid partial payload");
        assert_eq!(parsed.picker_title, "Choose App");
        assert_eq!(parsed.picker_button, defaults.picker_button);
        assert_eq!(parsed.mac_os_only_error, defaults.mac_os_only_error);
        assert_eq!(parsed.preview_minimized, defaults.preview_minimized);
        assert_eq!(parsed.preview_close_window, "Close");
        assert_eq!(
            parsed.preview_minimize_window,
            defaults.preview_minimize_window
        );
    }

    #[test]
    fn invalid_json_is_rejected_safely_and_store_updates_cleanly() {
        assert!(NativeLocalizedStrings::from_json_str("{not valid json").is_none());

        let updated = update_from_json(r#"{"pickerTitle":"Pick App","previewMinimized":"Min"}"#);
        assert_eq!(updated.picker_title, "Pick App");
        assert_eq!(updated.preview_minimized, "Min");
        assert_eq!(current(), updated);

        let after_invalid = update_from_json("not-json");
        assert_eq!(after_invalid, updated);
        assert_eq!(current(), updated);

        // Restore defaults so other tests see a clean initial state.
        let defaults_json =
            serde_json::to_string(&NativeLocalizedStrings::default()).expect("serialize defaults");
        let restored = update_from_json(&defaults_json);
        assert_eq!(restored, NativeLocalizedStrings::default());
    }
}
