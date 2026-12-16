use crate::config::ResizeAnchorMode;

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

impl ResizeEdges {
    pub const BOTTOM_RIGHT: Self = Self {
        left: false,
        right: true,
        top: false,
        bottom: true,
    };
}

/// Determine which edges/corners to pull based on cursor position inside the window.
/// In `Quadrants` mode, uses a 3×3 grid where outer thirds grab their respective
/// edges/corners and the center cell defaults to bottom-right for predictable resizing.
pub fn detect_resize_edges(
    origin: Point2D,
    size: Size2D,
    cursor: Point2D,
    mode: ResizeAnchorMode,
) -> ResizeEdges {
    if mode == ResizeAnchorMode::BottomRight || size.width <= 1.0 || size.height <= 1.0 {
        return ResizeEdges::BOTTOM_RIGHT;
    }

    let rx = ((cursor.x - origin.x) / size.width).clamp(0.0, 1.0);
    let ry = ((cursor.y - origin.y) / size.height).clamp(0.0, 1.0);

    let left = rx < 1.0 / 3.0;
    let right = rx > 2.0 / 3.0;
    let top = ry < 1.0 / 3.0;
    let bottom = ry > 2.0 / 3.0;

    if !left && !right && !top && !bottom {
        // Center region: use nearest quadrant corner so user can always resize diagonally.
        ResizeEdges {
            left: rx < 0.5,
            right: rx >= 0.5,
            top: ry < 0.5,
            bottom: ry >= 0.5,
        }
    } else {
        ResizeEdges {
            left,
            right,
            top,
            bottom,
        }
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
    fn detects_top_left_and_top_edge_quadrants() {
        let origin = Point2D { x: 100.0, y: 100.0 };
        let size = Size2D {
            width: 900.0,
            height: 600.0,
        };

        let tl = detect_resize_edges(
            origin,
            size,
            Point2D { x: 150.0, y: 140.0 },
            ResizeAnchorMode::Quadrants,
        );
        assert!(tl.left && tl.top && !tl.right && !tl.bottom);

        let top = detect_resize_edges(
            origin,
            size,
            Point2D { x: 550.0, y: 150.0 },
            ResizeAnchorMode::Quadrants,
        );
        assert!(top.top && !top.left && !top.right && !top.bottom);
    }

    #[test]
    fn bottom_right_mode_always_returns_bottom_right_from_anywhere() {
        let origin = Point2D { x: 100.0, y: 100.0 };
        let size = Size2D {
            width: 900.0,
            height: 600.0,
        };
        let top_left_cursor = Point2D { x: 110.0, y: 110.0 };
        let edges = detect_resize_edges(origin, size, top_left_cursor, ResizeAnchorMode::BottomRight);
        assert_eq!(edges, ResizeEdges::BOTTOM_RIGHT);
    }

    #[test]
    fn detects_all_nine_quadrant_regions() {
        let origin = Point2D { x: 0.0, y: 0.0 };
        let size = Size2D {
            width: 900.0,
            height: 600.0,
        };
        // Top-right corner
        let tr = detect_resize_edges(origin, size, Point2D { x: 850.0, y: 50.0 }, ResizeAnchorMode::Quadrants);
        assert!(tr.right && tr.top && !tr.left && !tr.bottom);
        // Bottom-left corner
        let bl = detect_resize_edges(origin, size, Point2D { x: 50.0, y: 550.0 }, ResizeAnchorMode::Quadrants);
        assert!(bl.left && bl.bottom && !bl.right && !bl.top);
        // Right edge only
        let r = detect_resize_edges(origin, size, Point2D { x: 850.0, y: 300.0 }, ResizeAnchorMode::Quadrants);
        assert!(r.right && !r.left && !r.top && !r.bottom);
        // Center region picks nearest diagonal corner
        let center_br = detect_resize_edges(origin, size, Point2D { x: 460.0, y: 310.0 }, ResizeAnchorMode::Quadrants);
        assert!(center_br.right && center_br.bottom);
        let center_tl = detect_resize_edges(origin, size, Point2D { x: 440.0, y: 290.0 }, ResizeAnchorMode::Quadrants);
        assert!(center_tl.left && center_tl.top);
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

        let (new_origin, new_size) = compute_resized_frame(origin, size, 500.0, 0.0, edges, min_size);
        assert_eq!(new_size.width, 180.0);
        assert_eq!(new_origin.x, 200.0 + 220.0);
    }
}
