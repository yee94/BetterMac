/// 2D point in macOS global display coordinates (top-left origin).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point2D {
    pub x: f64,
    pub y: f64,
}

/// 2D rectangle size in points.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Size2D {
    pub width: f64,
    pub height: f64,
}

/// Which edge(s) of a window are pulled during resize.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ResizeEdges {
    pub left: bool,
    pub right: bool,
    pub top: bool,
    pub bottom: bool,
}

/// Active window manipulation mode (Move or directional Resize).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WindowOpKind {
    Move,
    Resize(ResizeEdges),
}

/// Pure computed window frame operation dispatched asynchronously to the AX worker thread
/// so `CGEventTap` never blocks on target-app Accessibility IPC.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum WindowFrameOp {
    Move(Point2D),
    Resize {
        origin: Point2D,
        size: Size2D,
        edges: ResizeEdges,
    },
    Restore {
        origin: Point2D,
        size: Size2D,
    },
    /// Post-snap check: no-op if the window already matches `(origin, size)`,
    /// otherwise re-applies full frame placement (catches slow native drag teardowns).
    VerifyRestore {
        origin: Point2D,
        size: Size2D,
    },
    /// Place and size a window, then re-center inside `work` using its actual (possibly min-size-clamped) size.
    CenterIn {
        work_origin: Point2D,
        work_size: Size2D,
        size: Size2D,
    },
}

/// Returns true when actual origin and size both match target within `tolerance` points.
pub fn frame_matches(
    actual_origin: Option<Point2D>,
    actual_size: Option<Size2D>,
    target_origin: Point2D,
    target_size: Size2D,
    tolerance: f64,
) -> bool {
    let (Some(pos), Some(sz)) = (actual_origin, actual_size) else {
        return false;
    };
    (pos.x - target_origin.x).abs() <= tolerance
        && (pos.y - target_origin.y).abs() <= tolerance
        && (sz.width - target_size.width).abs() <= tolerance
        && (sz.height - target_size.height).abs() <= tolerance
}

/// Reliably place a window at `(origin, size)` across displays and constrained apps:
/// 1. Resize first so oversized windows shrink before moving (prevents screen-edge clamping).
/// 2. Move to `origin` (transfers window to target display / corner).
/// 3. Verify size; if clamped before the move (e.g. smaller source display or lower Y), resize again.
/// 4. Verify origin; if resizing shifted origin, re-apply origin (and final size if needed).
pub fn apply_frame_steps<FPos, FSize, GPos, GSize>(
    origin: Point2D,
    size: Size2D,
    mut set_pos: FPos,
    mut set_size: FSize,
    mut get_pos: GPos,
    mut get_size: GSize,
) where
    FPos: FnMut(Point2D),
    FSize: FnMut(Size2D),
    GPos: FnMut() -> Option<Point2D>,
    GSize: FnMut() -> Option<Size2D>,
{
    const TOL: f64 = 1.5;
    let size_ok = |actual: Option<Size2D>| {
        actual.is_some_and(|s| {
            (s.width - size.width).abs() <= TOL && (s.height - size.height).abs() <= TOL
        })
    };
    let pos_ok = |actual: Option<Point2D>| {
        actual.is_some_and(|p| (p.x - origin.x).abs() <= TOL && (p.y - origin.y).abs() <= TOL)
    };

    set_size(size);
    set_pos(origin);

    if !size_ok(get_size()) {
        set_size(size);
    }
    if !pos_ok(get_pos()) {
        set_pos(origin);
        if !size_ok(get_size()) {
            set_size(size);
        }
    }
}

/// Pure O(1) frame calculation for a move or resize drag/hover event.
pub fn compute_window_frame_op(
    kind: WindowOpKind,
    initial_origin: Point2D,
    initial_size: Size2D,
    initial_cursor: Point2D,
    cursor: Point2D,
    min_size: Size2D,
) -> WindowFrameOp {
    let dx = cursor.x - initial_cursor.x;
    let dy = cursor.y - initial_cursor.y;

    match kind {
        WindowOpKind::Move => WindowFrameOp::Move(Point2D {
            x: initial_origin.x + dx,
            y: initial_origin.y + dy,
        }),
        WindowOpKind::Resize(edges) => {
            let (origin, size) =
                compute_resized_frame(initial_origin, initial_size, dx, dy, edges, min_size);
            WindowFrameOp::Resize {
                origin,
                size,
                edges,
            }
        }
    }
}

impl ResizeEdges {
    /// Keep the opposite edge fixed when the app rounds or clamps the requested size.
    pub fn adjusted_origin(self, origin: Point2D, requested: Size2D, actual: Size2D) -> Point2D {
        Point2D {
            x: if self.left {
                origin.x + requested.width - actual.width
            } else {
                origin.x
            },
            y: if self.top {
                origin.y + requested.height - actual.height
            } else {
                origin.y
            },
        }
    }

    pub const BOTTOM_RIGHT: Self = Self {
        left: false,
        right: true,
        top: false,
        bottom: true,
    };
}

/// Determine which corner to pull based on cursor position inside the window.
/// Only the outer 15% of each axis grabs an edge; the other axis defaults to the
/// bottom/right edge, so every drag point resizes width and height freely instead
/// of locking to a single axis.
pub fn detect_resize_edges(origin: Point2D, size: Size2D, cursor: Point2D) -> ResizeEdges {
    const BAND: f64 = 0.15;
    if size.width <= 1.0 || size.height <= 1.0 {
        return ResizeEdges::BOTTOM_RIGHT;
    }
    let rx = (cursor.x - origin.x) / size.width;
    let ry = (cursor.y - origin.y) / size.height;
    let left = rx < BAND;
    let top = ry < BAND;
    ResizeEdges {
        left,
        right: !left,
        top,
        bottom: !top,
    }
}

/// Compute the new window origin and size after applying pointer delta `(dx, dy)`
/// while clamping to `min_size` so pulling top/left edges never pushes the window past its opposite border.
pub fn compute_resized_frame(
    initial_origin: Point2D,
    initial_size: Size2D,
    dx: f64,
    dy: f64,
    edges: ResizeEdges,
    min_size: Size2D,
) -> (Point2D, Size2D) {
    let mut x = initial_origin.x;
    let mut y = initial_origin.y;
    let mut w = initial_size.width;
    let mut h = initial_size.height;

    if edges.right {
        w = (initial_size.width + dx).max(min_size.width);
    } else if edges.left {
        let max_dx = (initial_size.width - min_size.width).max(0.0);
        let clamped_dx = dx.min(max_dx);
        x = initial_origin.x + clamped_dx;
        w = initial_size.width - clamped_dx;
    }

    if edges.bottom {
        h = (initial_size.height + dy).max(min_size.height);
    } else if edges.top {
        let max_dy = (initial_size.height - min_size.height).max(0.0);
        let clamped_dy = dy.min(max_dy);
        y = initial_origin.y + clamped_dy;
        h = initial_size.height - clamped_dy;
    }

    (
        Point2D { x, y },
        Size2D {
            width: w,
            height: h,
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_zone_resolves_to_a_corner_without_single_axis_resize() {
        let origin = Point2D {
            x: -500.0,
            y: 120.0,
        };
        let size = Size2D {
            width: 1000.0,
            height: 600.0,
        };
        let at = |x: f64, y: f64| {
            detect_resize_edges(
                origin,
                size,
                Point2D {
                    x: origin.x + x,
                    y: origin.y + y,
                },
            )
        };
        for (y, row) in [
            (89.0, [(-1, -1), (1, -1), (1, -1)]),
            (300.0, [(-1, 1), (1, 1), (1, 1)]),
            (511.0, [(-1, 1), (1, 1), (1, 1)]),
        ] {
            for (x, (dx, dy)) in [149.0, 500.0, 851.0].into_iter().zip(row) {
                assert_eq!(
                    at(x, y),
                    ResizeEdges {
                        left: dx < 0,
                        right: dx > 0,
                        top: dy < 0,
                        bottom: dy > 0,
                    }
                );
            }
        }
        for (x, y) in [
            (149.0, 89.0),
            (150.0, 90.0),
            (500.0, 300.0),
            (850.0, 510.0),
            (210.0, 132.0),
            (495.0, 299.0),
        ] {
            let edges = at(x, y);
            assert!(edges.left != edges.right && edges.top != edges.bottom);
        }
    }

    #[test]
    fn top_left_resize_keeps_opposite_corner_when_app_enforces_minimum_size() {
        let start = Point2D { x: 100.0, y: 80.0 };
        let size = Size2D {
            width: 1000.0,
            height: 700.0,
        };
        let edges = detect_resize_edges(start, size, start);
        let min = Size2D {
            width: 180.0,
            height: 120.0,
        };
        let actual = Size2D {
            width: 880.0,
            height: 600.0,
        };
        for delta in [130.0, 400.0, 900.0, 145.0] {
            let (origin, requested) = compute_resized_frame(start, size, delta, delta, edges, min);
            assert_eq!(
                edges.adjusted_origin(origin, requested, actual),
                Point2D { x: 220.0, y: 180.0 }
            );
        }
    }

    #[test]
    fn left_edge_resize_clamps_origin_at_min_width() {
        let origin = Point2D { x: 200.0, y: 100.0 };
        let size = Size2D {
            width: 400.0,
            height: 300.0,
        };
        let min_size = Size2D {
            width: 180.0,
            height: 120.0,
        };
        let edges = ResizeEdges {
            left: true,
            right: false,
            top: false,
            bottom: false,
        };

        let (new_origin, new_size) =
            compute_resized_frame(origin, size, 500.0, 0.0, edges, min_size);
        assert_eq!(new_size.width, 180.0);
        assert_eq!(new_origin.x, 200.0 + 220.0);
    }

    #[test]
    fn apply_frame_steps_handles_cross_display_clamping_and_normal_fast_path() {
        use std::cell::Cell;

        // 1. Normal same-display snap: succeeds in exactly 2 writes (size + pos).
        let pos = Cell::new(Point2D { x: 100.0, y: 100.0 });
        let sz = Cell::new(Size2D { width: 1200.0, height: 800.0 });
        let writes = Cell::new(0usize);
        let target_pos = Point2D { x: 756.0, y: 38.0 };
        let target_sz = Size2D { width: 756.0, height: 944.0 };
        apply_frame_steps(
            target_pos,
            target_sz,
            |p| {
                pos.set(p);
                writes.set(writes.get() + 1);
            },
            |s| {
                sz.set(s);
                writes.set(writes.get() + 1);
            },
            || Some(pos.get()),
            || Some(sz.get()),
        );
        assert_eq!((pos.get(), sz.get(), writes.get()), (target_pos, target_sz, 2));

        // 2. Growing across displays: first set_size is clamped by 900px source display,
        //    set_pos moves to 1440px display, second set_size succeeds!
        let pos = Cell::new(Point2D { x: 50.0, y: 50.0 });
        let sz = Cell::new(Size2D { width: 800.0, height: 600.0 });
        let ext_pos = Point2D { x: 1440.0, y: 25.0 };
        let ext_sz = Size2D { width: 1280.0, height: 1415.0 };
        apply_frame_steps(
            ext_pos,
            ext_sz,
            |p| pos.set(p),
            |s| {
                let max_h = if pos.get().x < 1440.0 { 875.0 } else { 1415.0 };
                sz.set(Size2D {
                    width: s.width,
                    height: s.height.min(max_h),
                });
            },
            || Some(pos.get()),
            || Some(sz.get()),
        );
        assert_eq!((pos.get(), sz.get()), (ext_pos, ext_sz));
    }

    #[test]
    fn window_frame_op_resize_and_move_throughput_stays_sub_microsecond() {
        let initial_origin = Point2D { x: 120.0, y: 80.0 };
        let initial_size = Size2D {
            width: 1000.0,
            height: 700.0,
        };
        let initial_cursor = Point2D { x: 160.0, y: 120.0 };
        let min_size = Size2D {
            width: 180.0,
            height: 120.0,
        };
        let edges = detect_resize_edges(initial_origin, initial_size, initial_cursor);
        assert!(edges.left && edges.top);

        let started = std::time::Instant::now();
        let mut checksum = 0.0_f64;
        for i in 0..100_000_u32 {
            let cursor = Point2D {
                x: initial_cursor.x + ((i % 400) as f64) - 200.0,
                y: initial_cursor.y + ((i % 300) as f64) - 150.0,
            };
            let op = compute_window_frame_op(
                WindowOpKind::Resize(edges),
                initial_origin,
                initial_size,
                initial_cursor,
                cursor,
                min_size,
            );
            if let WindowFrameOp::Resize { origin, size, .. } = op {
                checksum += origin.x + size.width + size.height;
            }
        }
        let elapsed = started.elapsed();
        assert!(checksum > 0.0);
        // 100,000 resize frames (equivalent to 100 seconds at 1000Hz) must compute in < 100ms.
        assert!(
            elapsed < std::time::Duration::from_millis(100),
            "100,000 window resize geometry ops took {:?} — hot path regression",
            elapsed
        );
    }
}
