use crate::config::{DisplayDirection, MoveDirection, WindowShortcut, WindowShortcutAction};
use crate::geometry::{Point2D, Size2D};

/// Axis-aligned rectangle in macOS global AX coordinates (top-left origin).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect2D {
    pub origin: Point2D,
    pub size: Size2D,
}

impl Rect2D {
    pub const fn new(x: f64, y: f64, width: f64, height: f64) -> Self {
        Self {
            origin: Point2D { x, y },
            size: Size2D { width, height },
        }
    }

    #[inline]
    pub fn right(self) -> f64 {
        self.origin.x + self.size.width
    }

    #[inline]
    pub fn bottom(self) -> f64 {
        self.origin.y + self.size.height
    }

    #[inline]
    pub fn center(self) -> Point2D {
        Point2D {
            x: self.origin.x + self.size.width * 0.5,
            y: self.origin.y + self.size.height * 0.5,
        }
    }

    #[inline]
    pub fn contains(self, p: Point2D) -> bool {
        p.x >= self.origin.x
            && p.x < self.right()
            && p.y >= self.origin.y
            && p.y < self.bottom()
    }

    #[inline]
    pub fn intersection_area(self, other: Self) -> f64 {
        let x0 = self.origin.x.max(other.origin.x);
        let y0 = self.origin.y.max(other.origin.y);
        let x1 = self.right().min(other.right());
        let y1 = self.bottom().min(other.bottom());
        if x1 > x0 && y1 > y0 {
            (x1 - x0) * (y1 - y0)
        } else {
            0.0
        }
    }
}

/// Bounds of a single macOS display in global AX coordinates.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DisplayBounds {
    pub frame: Rect2D,
    pub visible_frame: Rect2D,
}

/// Map macOS US ANSI virtual key codes to canonical shortcut key names.
pub fn shortcut_key_from_macos_keycode(code: u16) -> Option<&'static str> {
    match code {
        0 => Some("A"),
        11 => Some("B"),
        8 => Some("C"),
        2 => Some("D"),
        14 => Some("E"),
        3 => Some("F"),
        5 => Some("G"),
        4 => Some("H"),
        34 => Some("I"),
        38 => Some("J"),
        40 => Some("K"),
        37 => Some("L"),
        46 => Some("M"),
        45 => Some("N"),
        31 => Some("O"),
        35 => Some("P"),
        12 => Some("Q"),
        15 => Some("R"),
        1 => Some("S"),
        17 => Some("T"),
        32 => Some("U"),
        9 => Some("V"),
        13 => Some("W"),
        7 => Some("X"),
        16 => Some("Y"),
        6 => Some("Z"),
        29 => Some("0"),
        18 => Some("1"),
        19 => Some("2"),
        20 => Some("3"),
        21 => Some("4"),
        23 => Some("5"),
        22 => Some("6"),
        26 => Some("7"),
        28 => Some("8"),
        25 => Some("9"),
        123 => Some("Left"),
        124 => Some("Right"),
        125 => Some("Down"),
        126 => Some("Up"),
        36 => Some("Return"),
        49 => Some("Space"),
        48 => Some("Tab"),
        51 => Some("Backspace"),
        44 => Some("Slash"),
        42 => Some("Backslash"),
        27 => Some("Minus"),
        24 => Some("Equal"),
        33 => Some("LeftBracket"),
        30 => Some("RightBracket"),
        41 => Some("Semicolon"),
        39 => Some("Quote"),
        43 => Some("Comma"),
        47 => Some("Period"),
        50 => Some("Grave"),
        _ => None,
    }
}

/// Fast zero-allocation matcher for global window shortcuts.
/// Requires at least one of Control / Option / Command so normal typing and Shift-caps never match.
#[inline]
pub fn match_window_shortcut(
    shortcuts: &[WindowShortcut],
    key_code: u16,
    flags: u64,
) -> Option<&WindowShortcut> {
    const CTRL_OPT_CMD: u64 = (1 << 18) | (1 << 19) | (1 << 20);
    if (flags & CTRL_OPT_CMD) == 0 || shortcuts.is_empty() {
        return None;
    }
    let key_name = shortcut_key_from_macos_keycode(key_code)?;
    shortcuts.iter().find(|s| {
        s.enabled
            && (s.modifiers.ctrl || s.modifiers.opt || s.modifiers.cmd)
            && s.modifiers.matches_cg_flags(flags)
            && s.key.eq_ignore_ascii_case(key_name)
    })
}

/// Determine which display currently owns a window (largest overlap area, falling back to center / index 0).
pub fn active_display_index(window: Rect2D, displays: &[DisplayBounds]) -> Option<usize> {
    if displays.is_empty() {
        return None;
    }
    let mut best_idx = None;
    let mut best_area = 0.0_f64;
    for (idx, d) in displays.iter().enumerate() {
        let area = window.intersection_area(d.frame);
        if area > best_area {
            best_area = area;
            best_idx = Some(idx);
        }
    }
    if best_idx.is_some() {
        return best_idx;
    }
    let center = window.center();
    displays
        .iter()
        .position(|d| d.frame.contains(center))
        .or(Some(0))
}

/// Compute target `(origin, size)` for a window shortcut in global AX coordinates.
pub fn compute_shortcut_frame(
    action: &WindowShortcutAction,
    current_origin: Point2D,
    current_size: Size2D,
    displays: &[DisplayBounds],
    previous_frame: Option<(Point2D, Size2D)>,
) -> Option<(Point2D, Size2D)> {
    if displays.is_empty() {
        return None;
    }

    if let WindowShortcutAction::Revert = action {
        return previous_frame;
    }

    let current = Rect2D {
        origin: current_origin,
        size: current_size,
    };
    let display_idx = active_display_index(current, displays)?;
    let work = displays[display_idx].visible_frame;

    match *action {
        WindowShortcutAction::Grid {
            columns,
            rows,
            x,
            y,
            width,
            height,
        } => {
            let cols = columns.clamp(1, 24);
            let rows = rows.clamp(1, 24);
            let gx = x.min(cols - 1);
            let gy = y.min(rows - 1);
            let gw = width.clamp(1, cols - gx);
            let gh = height.clamp(1, rows - gy);

            let x0 = (work.origin.x + work.size.width * (gx as f64) / (cols as f64)).round();
            let x1 =
                (work.origin.x + work.size.width * ((gx + gw) as f64) / (cols as f64)).round();
            let y0 = (work.origin.y + work.size.height * (gy as f64) / (rows as f64)).round();
            let y1 =
                (work.origin.y + work.size.height * ((gy + gh) as f64) / (rows as f64)).round();

            Some((
                Point2D { x: x0, y: y0 },
                Size2D {
                    width: (x1 - x0).max(1.0),
                    height: (y1 - y0).max(1.0),
                },
            ))
        }
        WindowShortcutAction::Center => {
            // If an axis fills the display (e.g. from Maximize or Top/Bottom half),
            // shrink it to a balanced floating proportion so margins appear on both sides.
            let width = if current_size.width >= work.size.width * 0.92 {
                (work.size.width * 0.72).round().max(1.0)
            } else {
                current_size.width.min(work.size.width).max(1.0)
            };
            let height = if current_size.height >= work.size.height * 0.92 {
                (work.size.height * 0.82).round().max(1.0)
            } else {
                current_size.height.min(work.size.height).max(1.0)
            };
            let x = (work.origin.x + (work.size.width - width) * 0.5).round();
            let y = (work.origin.y + (work.size.height - height) * 0.5).round();
            Some((Point2D { x, y }, Size2D { width, height }))
        }
        WindowShortcutAction::Move { direction, step } => {
            let delta = (step.max(1)) as f64;
            let (mut x, mut y) = (current_origin.x, current_origin.y);
            match direction {
                MoveDirection::Left => x -= delta,
                MoveDirection::Right => x += delta,
                MoveDirection::Up => y -= delta,
                MoveDirection::Down => y += delta,
            }
            let max_x = (work.origin.x + work.size.width - current_size.width).max(work.origin.x);
            let max_y = (work.origin.y + work.size.height - current_size.height).max(work.origin.y);
            x = x.clamp(work.origin.x, max_x).round();
            y = y.clamp(work.origin.y, max_y).round();
            Some((Point2D { x, y }, current_size))
        }
        WindowShortcutAction::MoveDisplay { direction } => {
            if displays.len() <= 1 {
                return None;
            }
            let mut order: Vec<usize> = (0..displays.len()).collect();
            order.sort_by(|&a, &b| {
                displays[a]
                    .frame
                    .origin
                    .x
                    .total_cmp(&displays[b].frame.origin.x)
                    .then_with(|| {
                        displays[a]
                            .frame
                            .origin
                            .y
                            .total_cmp(&displays[b].frame.origin.y)
                    })
            });
            let pos = order.iter().position(|&idx| idx == display_idx)?;
            let next_pos = match direction {
                DisplayDirection::Next => (pos + 1) % order.len(),
                DisplayDirection::Previous => (pos + order.len() - 1) % order.len(),
            };
            let dst = displays[order[next_pos]].visible_frame;
            if work.size.width <= 1.0 || work.size.height <= 1.0 {
                return None;
            }

            let rx = (current_origin.x - work.origin.x) / work.size.width;
            let ry = (current_origin.y - work.origin.y) / work.size.height;
            let rw = current_size.width / work.size.width;
            let rh = current_size.height / work.size.height;

            let width = (rw * dst.size.width).round().clamp(1.0, dst.size.width);
            let height = (rh * dst.size.height).round().clamp(1.0, dst.size.height);
            let max_x = (dst.origin.x + dst.size.width - width).max(dst.origin.x);
            let max_y = (dst.origin.y + dst.size.height - height).max(dst.origin.y);
            let x = (dst.origin.x + rx * dst.size.width)
                .round()
                .clamp(dst.origin.x, max_x);
            let y = (dst.origin.y + ry * dst.size.height)
                .round()
                .clamp(dst.origin.y, max_y);

            Some((Point2D { x, y }, Size2D { width, height }))
        }
        WindowShortcutAction::Revert => unreachable!(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{ModifierMask, default_window_shortcuts};

    const SHIFT: u64 = 1 << 17;
    const CTRL: u64 = 1 << 18;
    const OPT: u64 = 1 << 19;
    const CMD: u64 = 1 << 20;
    const NUMPAD: u64 = 1 << 21;
    const FN: u64 = 1 << 23;

    fn display(x: f64, y: f64, w: f64, h: f64, top_bar: f64) -> DisplayBounds {
        DisplayBounds {
            frame: Rect2D::new(x, y, w, h),
            visible_frame: Rect2D::new(x, y + top_bar, w, h - top_bar),
        }
    }

    #[test]
    fn matches_arrow_and_slash_shortcuts_even_with_macos_numpad_fn_bits() {
        let mut shortcuts = default_window_shortcuts();
        shortcuts.push(WindowShortcut {
            id: "top-slash".to_owned(),
            label: "上半屏".to_owned(),
            enabled: true,
            modifiers: ModifierMask::new(true, true, true, false),
            key: "Slash".to_owned(),
            action: WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 0,
                y: 0,
                width: 6,
                height: 2,
            },
        });

        let flags = CTRL | OPT | CMD | NUMPAD | FN;
        let matched = match_window_shortcut(&shortcuts, 124, flags).expect("right half");
        assert_eq!(matched.id, "win-right");

        let slash = match_window_shortcut(&shortcuts, 44, CTRL | OPT | CMD).expect("slash");
        assert_eq!(slash.id, "top-slash");

        // Normal typing and Shift-only keys never match
        assert!(match_window_shortcut(&shortcuts, 3, 0).is_none());
        assert!(match_window_shortcut(&shortcuts, 3, SHIFT).is_none());
    }

    #[test]
    fn grid_cells_tile_seamlessly_across_halves_thirds_and_quarters() {
        let displays = [display(0.0, 0.0, 1512.0, 982.0, 38.0)];
        let cur_pos = Point2D { x: 100.0, y: 120.0 };
        let cur_size = Size2D {
            width: 800.0,
            height: 600.0,
        };

        let (lo, ls) = compute_shortcut_frame(
            &WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 0,
                y: 0,
                width: 3,
                height: 4,
            },
            cur_pos,
            cur_size,
            &displays,
            None,
        )
        .unwrap();
        let (ro, rs) = compute_shortcut_frame(
            &WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 3,
                y: 0,
                width: 3,
                height: 4,
            },
            cur_pos,
            cur_size,
            &displays,
            None,
        )
        .unwrap();
        assert_eq!(lo.x, 0.0);
        assert_eq!(lo.x + ls.width, ro.x);
        assert_eq!(ro.x + rs.width, 1512.0);
        assert_eq!(lo.y, 38.0);
        assert_eq!(ls.height, 944.0);

        // Thirds on a 6x4 grid
        let (t1o, t1s) = compute_shortcut_frame(
            &WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 0,
                y: 0,
                width: 2,
                height: 4,
            },
            cur_pos,
            cur_size,
            &displays,
            None,
        )
        .unwrap();
        let (t2o, t2s) = compute_shortcut_frame(
            &WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 2,
                y: 0,
                width: 2,
                height: 4,
            },
            cur_pos,
            cur_size,
            &displays,
            None,
        )
        .unwrap();
        let (t3o, t3s) = compute_shortcut_frame(
            &WindowShortcutAction::Grid {
                columns: 6,
                rows: 4,
                x: 4,
                y: 0,
                width: 2,
                height: 4,
            },
            cur_pos,
            cur_size,
            &displays,
            None,
        )
        .unwrap();
        assert_eq!(t1o.x + t1s.width, t2o.x);
        assert_eq!(t2o.x + t2s.width, t3o.x);
        assert_eq!(t3o.x + t3s.width, 1512.0);
    }

    #[test]
    fn center_move_move_display_and_revert_behave_accurately() {
        let displays = [
            display(-1440.0, 0.0, 1440.0, 900.0, 25.0),
            display(0.0, 0.0, 2560.0, 1440.0, 25.0),
        ];

        // Center on primary display (index 1) keeps floating size when smaller than screen
        let (co, cs) = compute_shortcut_frame(
            &WindowShortcutAction::Center,
            Point2D { x: 100.0, y: 100.0 },
            Size2D {
                width: 1000.0,
                height: 700.0,
            },
            &displays,
            None,
        )
        .unwrap();
        assert_eq!(co, Point2D { x: 780.0, y: 383.0 });
        assert_eq!(
            cs,
            Size2D {
                width: 1000.0,
                height: 700.0
            }
        );

        // Center from full size shrinks both axes so margins appear on all four sides
        let (fco, fcs) = compute_shortcut_frame(
            &WindowShortcutAction::Center,
            Point2D { x: 0.0, y: 25.0 },
            Size2D {
                width: 2560.0,
                height: 1415.0,
            },
            &displays,
            None,
        )
        .unwrap();
        assert!(fcs.width < 2560.0 && fcs.height < 1415.0);
        assert!(fco.x > 0.0 && fco.y > 25.0);
        assert!(((fco.x * 2.0 + fcs.width) - 2560.0).abs() <= 1.0);

        // Center from full-width top half shrinks width so left/right margins appear while keeping height
        let (tco, tcs) = compute_shortcut_frame(
            &WindowShortcutAction::Center,
            Point2D { x: 0.0, y: 25.0 },
            Size2D {
                width: 2560.0,
                height: 600.0,
            },
            &displays,
            None,
        )
        .unwrap();
        assert!(tcs.width < 2560.0);
        assert_eq!(tcs.height, 600.0);
        assert!(tco.x > 0.0);

        // Move left clamps to visible frame edge
        let (mo, ms) = compute_shortcut_frame(
            &WindowShortcutAction::Move {
                direction: MoveDirection::Left,
                step: 150,
            },
            Point2D { x: 60.0, y: 100.0 },
            Size2D {
                width: 800.0,
                height: 600.0,
            },
            &displays,
            None,
        )
        .unwrap();
        assert_eq!(mo, Point2D { x: 0.0, y: 100.0 });
        assert_eq!(ms, Size2D { width: 800.0, height: 600.0 });

        // Move to next display scales proportionally from right display (2560) to left display (1440)
        let (do_, ds) = compute_shortcut_frame(
            &WindowShortcutAction::MoveDisplay {
                direction: DisplayDirection::Next,
            },
            Point2D { x: 0.0, y: 25.0 },
            Size2D {
                width: 1280.0,
                height: 1415.0,
            },
            &displays,
            None,
        )
        .unwrap();
        assert_eq!(do_, Point2D { x: -1440.0, y: 25.0 });
        assert_eq!(
            ds,
            Size2D {
                width: 720.0,
                height: 875.0
            }
        );

        // Revert restores saved frame
        let saved = (
            Point2D { x: 320.0, y: 200.0 },
            Size2D {
                width: 900.0,
                height: 640.0,
            },
        );
        let reverted = compute_shortcut_frame(
            &WindowShortcutAction::Revert,
            Point2D { x: 0.0, y: 25.0 },
            Size2D {
                width: 1280.0,
                height: 1415.0,
            },
            &displays,
            Some(saved),
        );
        assert_eq!(reverted, Some(saved));
    }
}
