use std::{cell::Cell, ffi::c_void, ptr};

use objc2::rc::Retained;
use objc2_app_kit::{
    NSCursor, NSCursorFrameResizeDirections, NSCursorFrameResizePosition as Position,
};

use super::ffi::{_dispatch_main_q, dispatch_after_f, dispatch_async_f, dispatch_time};
use crate::geometry::WindowOpKind;

// One push per gesture, including any number of Shift transitions.
pub(super) struct WindowCursor;

thread_local! {
    static ACTIVE: Cell<Option<WindowOpKind>> = const { Cell::new(None) };
    static REFRESH_PENDING: Cell<bool> = const { Cell::new(false) };
}

impl WindowCursor {
    pub(super) fn new(kind: WindowOpKind) -> Self {
        dispatch(Update::Begin(kind));
        Self
    }

    pub(super) fn change(&self, kind: WindowOpKind) {
        dispatch(Update::Change(kind));
    }

    // AppKit can reset the cursor after layout, even after the last mouse event.
    // Only monitor during a gesture and never queue more than one main-thread check.
    fn schedule_refresh() {
        if REFRESH_PENDING.replace(true) {
            return;
        }
        unsafe extern "C" fn refresh_on_main(_: *mut c_void) {
            REFRESH_PENDING.set(false);
            if let Some(kind) = ACTIVE.get() {
                let desired = cursor(kind);
                #[allow(deprecated)]
                let current =
                    NSCursor::currentSystemCursor().unwrap_or_else(NSCursor::currentCursor);
                if current.hotSpot() != desired.hotSpot() {
                    desired.set();
                }
                WindowCursor::schedule_refresh();
            }
        }
        unsafe {
            dispatch_after_f(
                dispatch_time(0, 16_666_667),
                ptr::addr_of_mut!(_dispatch_main_q),
                ptr::null_mut(),
                refresh_on_main,
            );
        }
    }
}

impl Drop for WindowCursor {
    fn drop(&mut self) {
        dispatch(Update::End);
    }
}

enum Update {
    Begin(WindowOpKind),
    Change(WindowOpKind),
    End,
}

fn dispatch(update: Update) {
    unsafe extern "C" fn apply(ctx: *mut c_void) {
        let update = unsafe { *Box::from_raw(ctx.cast::<Update>()) };
        match update {
            Update::Begin(kind) => {
                ACTIVE.set(Some(kind));
                cursor(kind).push();
                WindowCursor::schedule_refresh();
            }
            Update::Change(kind) => {
                ACTIVE.set(Some(kind));
                cursor(kind).set();
            }
            Update::End => {
                ACTIVE.set(None);
                NSCursor::pop_class();
            }
        }
    }
    let ctx = Box::into_raw(Box::new(update));
    unsafe { dispatch_async_f(ptr::addr_of_mut!(_dispatch_main_q), ctx.cast(), apply) };
}

#[allow(deprecated)]
fn cursor(kind: WindowOpKind) -> Retained<NSCursor> {
    let WindowOpKind::Resize(e) = kind else {
        return NSCursor::closedHandCursor();
    };
    if !objc2::available!(macos = 15.0) {
        return if e.left || e.right {
            NSCursor::resizeLeftRightCursor()
        } else {
            NSCursor::resizeUpDownCursor()
        };
    }
    let position = match (e.top, e.bottom, e.left, e.right) {
        (true, _, true, _) => Position::TopLeft,
        (true, _, _, true) => Position::TopRight,
        (_, true, true, _) => Position::BottomLeft,
        (_, true, _, true) => Position::BottomRight,
        (true, ..) => Position::Top,
        (_, true, ..) => Position::Bottom,
        (_, _, true, _) => Position::Left,
        _ => Position::Right,
    };
    NSCursor::frameResizeCursorFromPosition_inDirections(
        position,
        NSCursorFrameResizeDirections::All,
    )
}
