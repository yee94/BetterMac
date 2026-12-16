use std::{
    cell::RefCell,
    ffi::c_void,
    ptr,
    sync::{Arc, Weak},
};

use nsh_platform_macos::objc2_foundation::{NSPoint, NSRect, NSSize};
use objc2::{MainThreadMarker, MainThreadOnly, rc::Retained};
use objc2_app_kit::{
    NSBackingStoreType, NSBox, NSBoxType, NSColor, NSFloatingWindowLevel, NSPanel, NSScreen,
    NSTitlePosition, NSView, NSWindowAnimationBehavior, NSWindowStyleMask,
};

use super::ffi::{_dispatch_main_q, dispatch_async_f};
use crate::geometry::{Point2D, ResizeEdges, Size2D, WindowOpKind};

thread_local! {
    static PANEL: RefCell<Option<Retained<NSPanel>>> = const { RefCell::new(None) };
}

// The tap owns only the lifetime token. A fast first movement cancels a queued
// preview before AppKit creates it, so it cannot flash over a moving window.
pub(super) struct ResizePreview(Arc<()>);

impl ResizePreview {
    pub(super) fn begin(kind: WindowOpKind, origin: Point2D, size: Size2D) -> Option<Self> {
        let WindowOpKind::Resize(edges) = kind else {
            return None;
        };
        let token = Self(Arc::new(()));
        let request = Box::new(Request {
            live: Arc::downgrade(&token.0),
            edges,
            origin,
            size,
        });
        unsafe {
            dispatch_async_f(
                ptr::addr_of_mut!(_dispatch_main_q),
                Box::into_raw(request).cast(),
                show,
            )
        };
        Some(token)
    }
}

impl Drop for ResizePreview {
    fn drop(&mut self) {
        unsafe extern "C" fn hide(_: *mut c_void) {
            if let Some(panel) = PANEL.take() {
                panel.orderOut(None);
            }
        }
        unsafe { dispatch_async_f(ptr::addr_of_mut!(_dispatch_main_q), ptr::null_mut(), hide) };
    }
}

struct Request {
    live: Weak<()>,
    edges: ResizeEdges,
    origin: Point2D,
    size: Size2D,
}

unsafe extern "C" fn show(ctx: *mut c_void) {
    let Request {
        live,
        edges,
        origin,
        size,
    } = unsafe { *Box::from_raw(ctx.cast::<Request>()) };
    if live.upgrade().is_none() {
        return;
    }
    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    // AX uses the primary screen's upper left. AppKit uses its lower left.
    let Some(primary) = NSScreen::screens(mtm).firstObject() else {
        return;
    };
    let (w, h) = (size.width, size.height);
    let rect = |x, y, width, height| NSRect::new(NSPoint::new(x, y), NSSize::new(width, height));
    let frame = rect(
        origin.x - 6.0,
        primary.frame().size.height - origin.y - h - 6.0,
        w + 12.0,
        h + 12.0,
    );
    let (panel, view) = preview_panel(mtm, frame);
    let accent = NSColor::controlAccentColor();
    let draw = |bounds, radius, alpha| {
        rounded_box(
            &view,
            bounds,
            radius,
            &accent.colorWithAlphaComponent(alpha),
            &accent,
            2.0,
        );
    };
    draw(rect(6.0, 6.0, w, h), 12.0, 0.035);
    let x = if edges.left {
        0.0
    } else if edges.right {
        w
    } else {
        w / 2.0
    };
    let y = if edges.top {
        h
    } else if edges.bottom {
        0.0
    } else {
        h / 2.0
    };
    draw(rect(x, y, 12.0, 12.0), 6.0, 1.0);
    panel.orderFrontRegardless();
    PANEL.set(Some(panel));
}

pub(super) fn preview_panel(
    mtm: MainThreadMarker,
    frame: NSRect,
) -> (Retained<NSPanel>, Retained<NSView>) {
    let panel = NSPanel::initWithContentRect_styleMask_backing_defer(
        NSPanel::alloc(mtm),
        frame,
        NSWindowStyleMask::NonactivatingPanel,
        NSBackingStoreType::Buffered,
        false,
    );
    panel.setAnimationBehavior(NSWindowAnimationBehavior::None);
    panel.setIgnoresMouseEvents(true);
    panel.setHidesOnDeactivate(false);
    panel.setHasShadow(false);
    panel.setOpaque(false);
    panel.setBackgroundColor(Some(&NSColor::clearColor()));
    panel.setLevel(NSFloatingWindowLevel);
    let view = NSView::initWithFrame(
        NSView::alloc(mtm),
        NSRect::new(NSPoint::new(0.0, 0.0), frame.size),
    );
    panel.setContentView(Some(&view));
    (panel, view)
}

pub(super) fn rounded_box(
    view: &NSView,
    bounds: NSRect,
    radius: f64,
    fill: &NSColor,
    line: &NSColor,
    width: f64,
) {
    let shape = NSBox::initWithFrame(NSBox::alloc(view.mtm()), bounds);
    shape.setBoxType(NSBoxType::Custom);
    shape.setTitlePosition(NSTitlePosition::NoTitle);
    shape.setCornerRadius(radius);
    shape.setBorderWidth(width);
    shape.setBorderColor(line);
    shape.setFillColor(fill);
    view.addSubview(&shape);
}
