use std::{
    cell::RefCell,
    ffi::c_void,
    ptr,
    sync::{Arc, Mutex, Weak},
};

use nsh_platform_macos::objc2_foundation::{NSArray, NSPoint, NSRect, NSSize};
use objc2::{MainThreadMarker, MainThreadOnly, rc::Retained, runtime::AnyObject};
use objc2_app_kit::{
    NSBackingStoreType, NSBox, NSBoxType, NSColor, NSFloatingWindowLevel, NSPanel, NSScreen,
    NSTitlePosition, NSView, NSWindowAnimationBehavior, NSWindowStyleMask,
};
use objc2_quartz_core::{CAGradientLayer, CALayer};

use super::{
    accessibility::AxWindow,
    engine::BetterMacRuntime,
    ffi::*,
};
use crate::{
    config::WindowConfig,
    geometry::{Point2D, Size2D, WindowFrameOp},
};

fn preview_panel(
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

fn rounded_box(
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

#[derive(Clone, Copy, Debug, PartialEq)]
struct Target {
    origin: Point2D,
    size: Size2D,
    column: i8,
    row: i8,
}

// All hit testing uses global AX coordinates, including displays left of or above the primary.
fn target(p: Point2D, screen: NSRect, work: NSRect) -> Option<Target> {
    let x = p.x - screen.origin.x;
    let y = p.y - screen.origin.y;
    if !(0.0..screen.size.width).contains(&x) || !(0.0..screen.size.height).contains(&y) {
        return None;
    }
    let edge = 32.0;
    let corner = 84.0;
    let right = screen.size.width - x;
    let bottom = screen.size.height - y;
    let horizontal = x.min(right);
    let vertical = y.min(bottom);
    let side = if x < right { -1 } else { 1 };
    let (column, row) = if horizontal.min(vertical) <= edge && horizontal.max(vertical) <= corner {
        (side, if y < bottom { -1 } else { 1 })
    } else if horizontal <= edge {
        (side, 0)
    } else if y <= edge {
        (0, 0)
    } else {
        return None;
    };
    let (mut x, mut y) = (work.origin.x, work.origin.y);
    let (mut width, mut height) = (work.size.width, work.size.height);
    if column != 0 {
        let half = (width / 2.0).floor();
        if column > 0 {
            x += half;
            width -= half;
        } else {
            width = half;
        }
    }
    if row != 0 {
        let half = (height / 2.0).floor();
        if row > 0 {
            y += half;
            height -= half;
        } else {
            height = half;
        }
    }
    Some(Target {
        origin: Point2D { x, y },
        size: Size2D { width, height },
        column,
        row,
    })
}

fn rect(x: f64, y: f64, w: f64, h: f64) -> NSRect {
    NSRect::new(NSPoint::new(x, y), NSSize::new(w, h))
}

fn glass(parent: &CALayer, frame: NSRect, radius: f64, stops: &[Retained<NSColor>], glow: f32) {
    let layer = CAGradientLayer::new();
    layer.setFrame(frame);
    layer.setCornerRadius(radius);
    layer.setStartPoint(NSPoint::new(0.45, 1.0));
    layer.setEndPoint(NSPoint::new(0.55, 0.0));
    let colors: Vec<_> = stops.iter().map(|c| c.CGColor()).collect();
    // CGColor is an Objective-C object. The array retains each color for the layer.
    let refs: Vec<&AnyObject> = colors
        .iter()
        .map(|c| unsafe { &*ptr::from_ref(&**c).cast::<AnyObject>() })
        .collect();
    unsafe { layer.setColors(Some(&NSArray::from_slice(&refs))) };
    layer.setBorderWidth(1.5);
    layer.setBorderColor(Some(
        &NSColor::whiteColor()
            .colorWithAlphaComponent(0.72)
            .CGColor(),
    ));
    layer.setShadowColor(Some(&NSColor::systemBlueColor().CGColor()));
    layer.setShadowOffset(NSSize::new(0.0, 0.0));
    layer.setShadowRadius(9.0);
    layer.setShadowOpacity(glow);
    parent.addSublayer(&layer);
}

fn preview(mtm: MainThreadMarker, t: Target, primary_height: f64) -> Retained<NSPanel> {
    let (w, h) = (t.size.width, t.size.height);
    let (panel, view) = preview_panel(mtm, rect(t.origin.x, primary_height - t.origin.y - h, w, h));
    let blue = NSColor::systemBlueColor();
    let white = NSColor::whiteColor();
    let clear = NSColor::clearColor();
    view.setWantsLayer(true);
    let (cx, cy) = (w / 2.0, h / 2.0);
    if let Some(root) = view.layer() {
        let tint = |a| blue.colorWithAlphaComponent(a);
        let ice = |a| NSColor::colorWithSRGBRed_green_blue_alpha(0.51, 0.87, 1.0, a);
        glass(
            &root,
            rect(12.0, 12.0, w - 24.0, h - 24.0),
            38.0,
            &[ice(0.34), tint(0.09), tint(0.035), tint(0.10), ice(0.24)],
            0.95,
        );
        glass(
            &root,
            rect(cx - 42.0, cy - 42.0, 84.0, 84.0),
            42.0,
            &[white.colorWithAlphaComponent(0.52), ice(0.13), tint(0.28)],
            0.62,
        );
        glass(
            &root,
            rect(cx - 34.0, cy - 34.0, 68.0, 68.0),
            34.0,
            &[
                ice(0.97),
                tint(0.94),
                NSColor::colorWithSRGBRed_green_blue_alpha(0.14, 0.29, 0.84, 0.92),
            ],
            0.85,
        );
    }
    rounded_box(
        &view,
        rect(cx - 16.0, cy - 11.0, 32.0, 22.0),
        4.5,
        &clear,
        &white,
        1.5,
    );
    let x = if t.column > 0 { cx + 1.0 } else { cx - 12.5 };
    let y = if t.row < 0 { cy + 1.0 } else { cy - 7.5 };
    rounded_box(
        &view,
        rect(
            x,
            y,
            if t.column == 0 { 25.0 } else { 11.5 },
            if t.row == 0 { 15.0 } else { 6.5 },
        ),
        2.0,
        &white,
        &white,
        0.0,
    );
    panel.orderFrontRegardless();
    panel
}

#[derive(Default)]
struct Pending {
    point: Option<Point2D>,
    native_zone: Option<(NSRect, NSRect)>,
}

#[derive(Default)]
pub(super) struct SnapDrag {
    down: Option<Point2D>,
    pending: Option<Arc<Mutex<Pending>>>,
    release: Option<Arc<()>>,
}

impl SnapDrag {
    pub fn active(&self) -> bool {
        self.pending.is_some()
    }

    pub fn press(&mut self, p: Point2D) {
        self.cancel();
        self.down = Some(p);
    }

    pub fn motion(&mut self, p: Point2D, managed: Option<&Arc<AxWindow>>, cfg: &WindowConfig) {
        if self.pending.is_none() {
            self.release = None;
            let source = if let Some(window) = managed {
                Source::Managed(window.clone())
            } else if let Some(down) = self.down.take() {
                Source::Native(down, cfg.clone())
            } else {
                return;
            };
            send(Event::Begin(source));
            self.pending = Some(Arc::default());
        }
        if let Some(pending) = &self.pending
            && let Ok(mut slot) = pending.lock()
        {
            if slot.point.replace(p).is_none() {
                send(Event::Move(pending.clone()));
            }
        }
    }

    pub fn finish(&mut self, p: Point2D) {
        self.down = None;
        if self.pending.take().is_some() {
            let release = Arc::new(());
            send(Event::Release(p, Arc::downgrade(&release)));
            self.release = Some(release);
        }
    }

    /// AppKit tiles according to the last drag sample, even when the up event
    /// lands elsewhere. Exit that band before forwarding the original mouse-up.
    pub fn finish_native(&mut self, p: Point2D, proxy: CGEventTapProxy, event: CGEventRef) {
        let zone = self
            .pending
            .as_ref()
            .and_then(|state| state.lock().ok()?.native_zone);
        if let Some((screen, work)) = zone
            && target(p, screen, work).is_some()
        {
            let inset = |v: f64, start: f64, len: f64| {
                let margin = 88.0_f64.min(len / 2.0);
                v.clamp(start + margin, start + len - margin)
            };
            let inside = CGPoint {
                x: inset(p.x, work.origin.x, work.size.width),
                y: inset(p.y, work.origin.y, work.size.height),
            };
            unsafe {
                let sample = CGEventCreateCopy(event);
                if !sample.is_null() {
                    CGEventSetType(sample, kCGEventLeftMouseDragged);
                    CGEventSetLocation(sample, inside);
                    CGEventSetIntegerValueField(
                        sample,
                        kCGEventSourceUserData,
                        BETTERMAC_EVENT_USER_DATA,
                    );
                    CGEventTapPostEvent(proxy, sample);
                    CFRelease(sample as CFTypeRef);
                }
            }
        }
        self.finish(p);
    }

    pub fn cancel(&mut self) {
        self.release = None;
        self.down = None;
        if self.pending.take().is_some() {
            send(Event::Cancel);
        }
    }

    pub fn escape(&mut self) {
        self.down = None;
        if self.active() {
            send(Event::Escape);
        }
    }
}

enum Source {
    Native(Point2D, WindowConfig),
    Managed(Arc<AxWindow>),
}
enum Event {
    Begin(Source),
    Move(Arc<Mutex<Pending>>),
    Release(Point2D, Weak<()>),
    Escape,
    Cancel,
}

struct Drag {
    window: Arc<AxWindow>,
    baseline: Option<(Point2D, Point2D, Size2D)>,
    native: bool,
    escaped: Option<Point2D>,
    screens: Vec<(NSRect, NSRect)>,
    primary_height: f64,
    shown: Option<(Target, Retained<NSPanel>)>,
}

impl Drop for Drag {
    fn drop(&mut self) {
        if let Some((_, panel)) = self.shown.take() {
            panel.orderOut(None);
        }
    }
}

impl Drag {
    fn begin(mtm: MainThreadMarker, source: Source) -> Option<Self> {
        let (window, baseline) = match source {
            Source::Managed(win) => (win, None),
            Source::Native(p, cfg) => {
                let mut win = AxWindow::under_cursor(p.x, p.y)?;
                if win
                    .bundle_id
                    .as_ref()
                    .is_some_and(|id| cfg.excluded_apps.contains(id))
                    || (cfg.ignore_fullscreen && win.is_fullscreen())
                {
                    return None;
                }
                win.set_disable_enhanced_ui_on_restore(cfg.disable_enhanced_ui);
                let start = (p, win.position()?, win.size()?);
                (Arc::new(win), Some(start))
            }
        };
        let displays = NSScreen::screens(mtm);
        let primary_height = displays.firstObject()?.frame().size.height;
        let ax = |r: NSRect| {
            rect(
                r.origin.x,
                primary_height - r.origin.y - r.size.height,
                r.size.width,
                r.size.height,
            )
        };
        let screens = displays
            .iter()
            .map(|screen| (ax(screen.frame()), ax(screen.visibleFrame())))
            .collect();
        Some(Self {
            window,
            native: baseline.is_some(),
            escaped: None,
            baseline,
            screens,
            primary_height,
            shown: None,
        })
    }

    fn destination(&self, p: Point2D) -> Option<Target> {
        self.screens
            .iter()
            .find_map(|(screen, work)| target(p, *screen, *work))
    }

    fn update(&mut self, mtm: MainThreadMarker, p: Point2D) {
        if self.escaped.is_some() {
            self.escaped = self.window.position();
            return;
        }
        let next = self.destination(p);
        if next == self.shown.as_ref().map(|(t, _)| *t) {
            return;
        }
        if let Some((_, panel)) = self.shown.take() {
            panel.orderOut(None);
        }
        let Some(t) = next else { return };
        // Normal mouse events are never consumed. Only a translated window qualifies,
        // not a text selection, a dragged file, or a resize of its existing frame.
        if let Some((down, origin, size)) = self.baseline {
            let Some(now) = self.window.position() else {
                return;
            };
            if !followed_pointer(down, p, origin, now) || self.window.size() != Some(size) {
                return;
            }
            self.baseline = None;
        }
        if self.window.can_snap() {
            self.shown = Some((t, preview(mtm, t, self.primary_height)));
        }
    }
}

fn followed_pointer(down: Point2D, p: Point2D, start: Point2D, now: Point2D) -> bool {
    let (dx, dy) = (now.x - start.x, now.y - start.y);
    dx.hypot(dy) >= 4.0 && dx * (p.x - down.x) + dy * (p.y - down.y) > 0.0
}

thread_local! {static DRAG:RefCell<Option<Drag>> = const { RefCell::new(None) };}

fn send(event: Event) {
    unsafe extern "C" fn handle(ctx: *mut c_void) {
        let event = unsafe { *Box::from_raw(ctx.cast::<Event>()) };
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        match event {
            Event::Begin(source) => DRAG.set(Drag::begin(mtm, source)),
            Event::Cancel => drop(DRAG.take()),
            Event::Escape => {
                if let Some(mut drag) = DRAG.take() {
                    if let Some((_, panel)) = drag.shown.take() {
                        panel.orderOut(None);
                        drag.escaped = drag.window.position();
                        DRAG.set(Some(drag));
                    }
                }
            }
            Event::Move(pending) => {
                let Some(p) = pending.lock().ok().and_then(|mut slot| slot.point.take()) else {
                    return;
                };
                if let Some(mut drag) = DRAG.take() {
                    drag.update(mtm, p);
                    if drag.native
                        && let Ok(mut slot) = pending.lock()
                    {
                        slot.native_zone = if drag.shown.is_some() || drag.escaped.is_some() {
                            drag.screens
                                .iter()
                                .copied()
                                .find(|(screen, work)| target(p, *screen, *work).is_some())
                        } else {
                            None
                        };
                    }
                    DRAG.set(Some(drag));
                }
            }
            Event::Release(p, live) => {
                let Some(drag) = DRAG.take() else { return };
                let Some(t) = drag.destination(p) else { return };
                let op = if let Some(origin) = drag.escaped {
                    WindowFrameOp::Move(origin)
                } else if drag.shown.as_ref().is_some_and(|(shown, _)| *shown == t) {
                    WindowFrameOp::Restore {
                        origin: t.origin,
                        size: t.size,
                    }
                } else {
                    return;
                };
                if drag.native {
                    // The target app finishes its own title-bar drag after the event tap returns.
                    // Keep its last movement from overwriting the snap. A new drag invalidates it.
                    struct Placement(Weak<()>, Arc<AxWindow>, WindowFrameOp);
                    unsafe extern "C" fn apply(ctx: *mut c_void) {
                        let Placement(live, window, op) =
                            unsafe { *Box::from_raw(ctx.cast::<Placement>()) };
                        if live.upgrade().is_some() {
                            BetterMacRuntime::shared().snap_window(window, op);
                        }
                    }
                    let schedule = |delay_ns: i64, live: Weak<()>, window: Arc<AxWindow>, op: WindowFrameOp| {
                        let request = Box::new(Placement(live, window, op));
                        unsafe {
                            dispatch_after_f(
                                dispatch_time(0, delay_ns),
                                ptr::addr_of_mut!(_dispatch_main_q),
                                Box::into_raw(request).cast(),
                                apply,
                            )
                        };
                    };
                    schedule(40_000_000, live.clone(), drag.window.clone(), op);
                    if let WindowFrameOp::Restore { origin, size } = op {
                        schedule(
                            120_000_000,
                            live,
                            drag.window.clone(),
                            WindowFrameOp::VerifyRestore { origin, size },
                        );
                    }
                } else {
                    BetterMacRuntime::shared().snap_window(drag.window.clone(), op);
                }
            }
        }
    }
    unsafe {
        dispatch_async_f(
            ptr::addr_of_mut!(_dispatch_main_q),
            Box::into_raw(Box::new(event)).cast(),
            handle,
        )
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn partitions_visible_frame_on_the_display_under_the_pointer() {
        let screen = rect(-1440.0, -100.0, 1440.0, 900.0);
        let work = rect(-1440.0, -70.0, 1399.0, 869.0);
        let at = |x, y| target(Point2D { x, y }, screen, work);
        let left = at(-1420.0, 300.0).unwrap();
        let right = at(-10.0, 300.0).unwrap();
        assert_eq!(left.origin.x + left.size.width, right.origin.x);
        assert_eq!(right.origin.x + right.size.width, -41.0);
        assert_eq!(left.size.height, 869.0);
        let top = at(-750.0, -80.0).unwrap();
        assert_eq!(top.origin.y, -70.0);
        assert_eq!(top.size.width, 1399.0);
        for x in [-1420.0, -15.0] {
            let upper = at(x, -48.0).unwrap();
            let lower = at(x, 790.0).unwrap();
            assert_eq!(upper.origin.y + upper.size.height, lower.origin.y);
            assert_eq!(lower.origin.y + lower.size.height, 799.0);
            assert_eq!(upper.size.width, lower.size.width);
        }
        assert!(at(-750.0, 300.0).is_none());
        assert!(at(5.0, 300.0).is_none());
        assert!(at(-750.0, 799.0).is_none());
    }

    #[test]
    fn native_drag_requires_the_window_to_follow_the_pointer() {
        let down = Point2D { x: 300.0, y: 100.0 };
        let edge = Point2D { x: 12.0, y: 100.0 };
        let origin = Point2D { x: 120.0, y: 80.0 };
        assert!(!followed_pointer(down, edge, origin, origin));
        assert!(!followed_pointer(
            down,
            edge,
            origin,
            Point2D { x: 150.0, ..origin }
        ));
        assert!(followed_pointer(
            down,
            edge,
            origin,
            Point2D {
                x: -168.0,
                ..origin
            }
        ));
    }
}
