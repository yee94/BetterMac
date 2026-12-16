use std::{cell::RefCell, ffi::c_void, ptr, sync::Arc};

use nsh_platform_macos::objc2_foundation::NSRect;
use objc2::MainThreadMarker;
use objc2_app_kit::NSScreen;

use super::{
    accessibility::{AxWindow, AxWindowHandle},
    engine::BetterMacRuntime,
    ffi::{_dispatch_main_q, dispatch_async_f},
};
use crate::{
    config::{WindowConfig, WindowShortcutAction},
    geometry::{Point2D, Size2D, WindowFrameOp},
    window_shortcuts::{DisplayBounds, Rect2D, active_display_index, compute_shortcut_frame},
};

const MAX_HISTORY_WINDOWS: usize = 24;

struct RevertRecord {
    handle: AxWindowHandle,
    saved: (Point2D, Size2D),
    last_applied: (Point2D, Size2D),
}

thread_local! {
    static REVERT_HISTORY: RefCell<Vec<RevertRecord>> = const { RefCell::new(Vec::new()) };
}

fn frames_close(a: (Point2D, Size2D), b: (Point2D, Size2D)) -> bool {
    (a.0.x - b.0.x).abs() <= 4.0
        && (a.0.y - b.0.y).abs() <= 4.0
        && (a.1.width - b.1.width).abs() <= 4.0
        && (a.1.height - b.1.height).abs() <= 4.0
}

fn read_displays(mtm: MainThreadMarker) -> Vec<DisplayBounds> {
    let screens = NSScreen::screens(mtm);
    let Some(primary) = screens.firstObject() else {
        return Vec::new();
    };
    let primary_height = primary.frame().size.height;
    let to_ax = |r: NSRect| {
        Rect2D::new(
            r.origin.x,
            primary_height - r.origin.y - r.size.height,
            r.size.width,
            r.size.height,
        )
    };
    screens
        .iter()
        .map(|s| DisplayBounds {
            frame: to_ax(s.frame()),
            visible_frame: to_ax(s.visibleFrame()),
        })
        .collect()
}

fn execute_on_main(mtm: MainThreadMarker, action: WindowShortcutAction, cfg: WindowConfig) {
    let is_position_only = matches!(action, WindowShortcutAction::Move { .. });
    let mut win = match AxWindow::focused(!is_position_only) {
        Some(w) => w,
        None => return,
    };

    if win
        .bundle_id
        .as_deref()
        .is_some_and(|id| cfg.excluded_apps.iter().any(|ex| ex == id))
    {
        return;
    }
    if cfg.ignore_fullscreen && win.is_fullscreen() {
        return;
    }

    let (Some(cur_origin), Some(cur_size)) = (win.position(), win.size()) else {
        return;
    };
    let displays = read_displays(mtm);
    if displays.is_empty() {
        return;
    }

    let previous_frame = if matches!(action, WindowShortcutAction::Revert) {
        REVERT_HISTORY.with(|cell| {
            let mut list = cell.borrow_mut();
            let pos = list.iter().position(|rec| rec.handle.matches(&win))?;
            Some(list.remove(pos).saved)
        })
    } else {
        None
    };

    let Some((next_origin, next_size)) =
        compute_shortcut_frame(&action, cur_origin, cur_size, &displays, previous_frame)
    else {
        return;
    };

    if !matches!(action, WindowShortcutAction::Revert) {
        let cur_frame = (cur_origin, cur_size);
        let applied_frame = (next_origin, next_size);
        REVERT_HISTORY.with(|cell| {
            let mut list = cell.borrow_mut();
            if let Some(pos) = list.iter().position(|rec| rec.handle.matches(&win)) {
                let mut rec = list.remove(pos);
                if !frames_close(cur_frame, rec.last_applied) {
                    rec.saved = cur_frame;
                }
                rec.last_applied = applied_frame;
                list.push(rec);
            } else {
                if list.len() >= MAX_HISTORY_WINDOWS {
                    list.remove(0);
                }
                list.push(RevertRecord {
                    handle: win.handle(),
                    saved: cur_frame,
                    last_applied: applied_frame,
                });
            }
        });
    }

    win.set_disable_enhanced_ui_on_restore(cfg.disable_enhanced_ui);

    let op = if is_position_only {
        WindowFrameOp::Move(next_origin)
    } else if matches!(action, WindowShortcutAction::Center) {
        let current = Rect2D {
            origin: cur_origin,
            size: cur_size,
        };
        if let Some(work) = active_display_index(current, &displays).map(|i| displays[i].visible_frame) {
            WindowFrameOp::CenterIn {
                work_origin: work.origin,
                work_size: work.size,
                size: next_size,
            }
        } else {
            WindowFrameOp::Restore {
                origin: next_origin,
                size: next_size,
            }
        }
    } else {
        WindowFrameOp::Restore {
            origin: next_origin,
            size: next_size,
        }
    };

    BetterMacRuntime::shared().snap_window(Arc::new(win), op);
}

/// Dispatch a window shortcut asynchronously onto the main thread (required for `NSScreen`)
/// and then apply the AX frame update on the window worker thread.
pub(super) fn dispatch_window_shortcut(action: WindowShortcutAction, cfg: WindowConfig) {
    struct Payload {
        action: WindowShortcutAction,
        cfg: WindowConfig,
    }
    unsafe extern "C" fn handle(ctx: *mut c_void) {
        let payload = unsafe { *Box::from_raw(ctx.cast::<Payload>()) };
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        execute_on_main(mtm, payload.action, payload.cfg);
    }
    let payload = Box::new(Payload { action, cfg });
    unsafe {
        dispatch_async_f(
            ptr::addr_of_mut!(_dispatch_main_q),
            Box::into_raw(payload).cast(),
            handle,
        );
    }
}
