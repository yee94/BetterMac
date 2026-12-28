use super::dock_swipe::{self, Axis, DisplayMetrics, Phase, Swipe};
use super::ffi::{CGEventFlags, CGPoint};
use crate::config::{
    GestureAxes, ModifierMask, MouseButtonAction, MouseDragGesture, MouseGestureButton,
};
use std::time::{Duration, Instant};

const THRESHOLD: f64 = 10.0;
const MIN_UPDATE_INTERVAL: Duration = Duration::from_millis(4);

#[derive(Clone, Copy, Debug)]
struct ActiveRule {
    button: MouseGestureButton,
    modifiers: ModifierMask,
    axes: GestureAxes,
    invert_horizontal: bool,
    invert_vertical: bool,
}

impl From<&MouseDragGesture> for ActiveRule {
    fn from(rule: &MouseDragGesture) -> Self {
        Self {
            button: rule.button,
            modifiers: rule.modifiers.clone(),
            axes: rule.axes,
            invert_horizontal: rule.invert_horizontal,
            invert_vertical: rule.invert_vertical,
        }
    }
}

#[derive(Default, Clone, Copy)]
pub(super) struct MouseGesture(GestureState);

#[derive(Default, Clone, Copy)]
enum GestureState {
    #[default]
    Idle,
    Tracking {
        rule: ActiveRule,
        start: CGPoint,
        last_point: CGPoint,
        started_at: Instant,
        accum_x: f64,
        accum_y: f64,
    },
    Swiping {
        rule: ActiveRule,
        origin: CGPoint,
        last_point: CGPoint,
        axis: Axis,
        metrics: DisplayMetrics,
        travel_pt: f64,
        last: Swipe,
        sent: Instant,
        ema_velocity: f64,
        last_move_at: Instant,
    },
    Pending {
        button: MouseGestureButton,
        action: MouseButtonAction,
    },
    Cancelled {
        button: MouseGestureButton,
    },
}

#[derive(Debug, PartialEq)]
pub(super) enum Outcome {
    Pass,
    Swallow,
    Click(MouseGestureButton),
    Trigger(MouseButtonAction),
    Swipe(Swipe),
}

impl MouseGesture {
    #[inline]
    pub fn is_active(&self) -> bool {
        !matches!(self.0, GestureState::Idle)
    }

    pub fn active_button(&self) -> Option<MouseGestureButton> {
        match self.0 {
            GestureState::Idle => None,
            GestureState::Tracking { rule, .. } | GestureState::Swiping { rule, .. } => {
                Some(rule.button)
            }
            GestureState::Pending { button, .. } | GestureState::Cancelled { button } => Some(button),
        }
    }

    /// Match a mouse button press against configured drag gesture rules.
    /// Returns `true` when the button down event is captured for click-vs-drag disambiguation.
    pub fn start(
        &mut self,
        button: MouseGestureButton,
        point: CGPoint,
        flags: CGEventFlags,
        rules: &[MouseDragGesture],
    ) -> bool {
        self.cancel();
        let Some(matched) = rules
            .iter()
            .find(|r| r.enabled && r.button == button && r.modifiers.matches_cg_flags_exact(flags))
        else {
            return false;
        };
        self.0 = GestureState::Tracking {
            rule: ActiveRule::from(matched),
            start: point,
            last_point: point,
            started_at: Instant::now(),
            accum_x: 0.0,
            accum_y: 0.0,
        };
        true
    }

    pub fn update(
        &mut self,
        button: Option<MouseGestureButton>,
        point: CGPoint,
        raw_delta: CGPoint,
        flags: CGEventFlags,
        released: bool,
    ) -> Outcome {
        let now = Instant::now();
        let continuous = dock_swipe::available();
        self.advance_with(
            button,
            point,
            raw_delta,
            flags,
            released,
            now,
            continuous,
            dock_swipe::display_metrics_at,
        )
    }

    /// Immediately abort an active gesture and reset to `Idle` (used on config disable / tap timeout).
    pub fn cancel(&mut self) {
        if let GestureState::Swiping { last, .. } = std::mem::take(&mut self.0) {
            Swipe {
                phase: Phase::Cancel,
                velocity: 0.0,
                ..last
            }
            .post();
        }
    }

    /// Cancel an in-progress swipe on `Esc` while continuing to swallow events until the button releases.
    pub fn cancel_on_escape(&mut self) -> bool {
        let GestureState::Swiping { rule, last, .. } = self.0 else {
            return false;
        };
        Swipe {
            phase: Phase::Cancel,
            velocity: 0.0,
            ..last
        }
        .post();
        self.0 = GestureState::Cancelled {
            button: rule.button,
        };
        true
    }

    #[allow(clippy::too_many_arguments)]
    fn advance_with<M>(
        &mut self,
        button: Option<MouseGestureButton>,
        point: CGPoint,
        raw_delta: CGPoint,
        flags: CGEventFlags,
        released: bool,
        now: Instant,
        continuous: bool,
        metrics_for: M,
    ) -> Outcome
    where
        M: FnOnce(CGPoint) -> DisplayMetrics,
    {
        let Some(active_btn) = self.active_button() else {
            return Outcome::Pass;
        };
        if let Some(btn) = button
            && btn != active_btn
        {
            return Outcome::Pass;
        }

        let state = if released {
            std::mem::take(&mut self.0)
        } else {
            self.0
        };

        let (rule, start, last_point, started_at, mut accum_x, mut accum_y) = match state {
            GestureState::Idle => return Outcome::Pass,
            GestureState::Cancelled { .. } => return Outcome::Swallow,
            GestureState::Pending { action, .. } => {
                return if released {
                    Outcome::Trigger(action)
                } else {
                    Outcome::Swallow
                };
            }
            GestureState::Swiping {
                rule,
                origin,
                last_point,
                axis,
                metrics,
                mut travel_pt,
                last,
                sent,
                mut ema_velocity,
                mut last_move_at,
            } => {
                let (step_dx, step_dy) = effective_step(last_point, point, raw_delta);
                let step = axis_step(axis, step_dx, step_dy, rule);
                travel_pt += step;

                let scale = axis_scale(axis, metrics);
                let clamp_limit = axis_clamp(axis, metrics);
                let progress = (travel_pt * scale).clamp(-clamp_limit, clamp_limit);

                if step.abs() > 0.001 {
                    let dt = now.saturating_duration_since(last_move_at).as_secs_f64();
                    let inst_vel = ((step * scale) / dt.max(0.004)).clamp(-8.0, 8.0);
                    // Time-constant EMA (tau = 35ms) gives consistent flick feel across 125Hz–1000Hz mice.
                    // Immediately reset velocity on direction reversal so pulling back cancels cleanly.
                    let alpha = 1.0 - (-dt / 0.035).exp();
                    ema_velocity = if dt > 0.12
                        || (ema_velocity != 0.0 && inst_vel.signum() != ema_velocity.signum())
                    {
                        inst_vel
                    } else {
                        ema_velocity + alpha * (inst_vel - ema_velocity)
                    };
                    last_move_at = now;
                }

                if !released {
                    let elapsed = now.saturating_duration_since(sent);
                    if elapsed < MIN_UPDATE_INTERVAL || (progress - last.progress).abs() < 1e-5 {
                        self.0 = GestureState::Swiping {
                            rule,
                            origin,
                            last_point: point,
                            axis,
                            metrics,
                            travel_pt,
                            last,
                            sent,
                            ema_velocity,
                            last_move_at,
                        };
                        return Outcome::Swallow;
                    }
                    let next = Swipe {
                        axis,
                        phase: Phase::Change,
                        progress,
                        velocity: 0.0,
                        origin,
                    };
                    self.0 = GestureState::Swiping {
                        rule,
                        origin,
                        last_point: point,
                        axis,
                        metrics,
                        travel_pt,
                        last: next,
                        sent: now,
                        ema_velocity,
                        last_move_at,
                    };
                    return Outcome::Swipe(next);
                }

                // Release decision: preserve crisp flicks, commit past 50%, and cleanly cancel
                // when dragged back toward origin or stopped short of halfway.
                let idle_s = now.saturating_duration_since(last_move_at).as_secs_f64();
                let raw_vel = if idle_s > 0.08 {
                    0.0
                } else {
                    (ema_velocity * (-idle_s / 0.045).exp()).clamp(-6.0, 6.0)
                };

                let unit = match axis {
                    Axis::Horizontal => metrics.one_space_progress(),
                    Axis::Vertical => 1.0,
                };
                let min_progress = 0.03 * unit;
                let half_unit = 0.5 * unit;
                let reversing = progress != 0.0 && raw_vel * progress.signum() < -0.15 * unit;

                let (phase, velocity) = if (progress.abs() < min_progress && raw_vel.abs() < 0.6 * unit)
                    || reversing
                {
                    (Phase::Cancel, if reversing { raw_vel } else { 0.0 })
                } else if progress.abs() < half_unit && raw_vel.abs() < 0.45 * unit {
                    // Slow/deliberate release before crossing 50%: zero velocity so Dock snaps back smoothly.
                    (Phase::End, 0.0)
                } else {
                    (Phase::End, raw_vel)
                };

                return Outcome::Swipe(Swipe {
                    axis,
                    phase,
                    progress,
                    velocity,
                    origin,
                });
            }
            GestureState::Tracking {
                rule,
                start,
                last_point,
                started_at,
                accum_x,
                accum_y,
            } => (rule, start, last_point, started_at, accum_x, accum_y),
        };

        let (step_dx, step_dy) = effective_step(last_point, point, raw_delta);
        accum_x += step_dx;
        accum_y += step_dy;

        let chosen_axis = match rule.axes {
            GestureAxes::Both => {
                if accum_x.abs().max(accum_y.abs()) < THRESHOLD {
                    None
                } else if accum_x.abs() >= accum_y.abs() {
                    Some(Axis::Horizontal)
                } else {
                    Some(Axis::Vertical)
                }
            }
            GestureAxes::Horizontal => {
                if accum_x.abs() >= THRESHOLD {
                    Some(Axis::Horizontal)
                } else if accum_y.abs() >= THRESHOLD * 2.0 {
                    if !released {
                        self.0 = GestureState::Cancelled {
                            button: rule.button,
                        };
                    }
                    return Outcome::Swallow;
                } else {
                    None
                }
            }
            GestureAxes::Vertical => {
                if accum_y.abs() >= THRESHOLD {
                    Some(Axis::Vertical)
                } else if accum_x.abs() >= THRESHOLD * 2.0 {
                    if !released {
                        self.0 = GestureState::Cancelled {
                            button: rule.button,
                        };
                    }
                    return Outcome::Swallow;
                } else {
                    None
                }
            }
        };

        let Some(axis) = chosen_axis else {
            if released {
                return Outcome::Click(rule.button);
            }
            self.0 = GestureState::Tracking {
                rule,
                start,
                last_point: point,
                started_at,
                accum_x,
                accum_y,
            };
            return Outcome::Swallow;
        };

        // If the rule requires modifiers, ensure they are still held when the drag activates.
        if !rule.modifiers.is_empty() && !rule.modifiers.matches_cg_flags_exact(flags) {
            if !released {
                self.0 = GestureState::Cancelled {
                    button: rule.button,
                };
            }
            return Outcome::Swallow;
        }

        if continuous && !released {
            let metrics = metrics_for(start);
            let travel_pt = axis_step(axis, accum_x, accum_y, rule);
            let scale = axis_scale(axis, metrics);
            let clamp_limit = axis_clamp(axis, metrics);
            let progress = (travel_pt * scale).clamp(-clamp_limit, clamp_limit);
            let init_dt = now
                .saturating_duration_since(started_at)
                .as_secs_f64()
                .clamp(0.012, 0.25);
            let init_velocity = (progress / init_dt).clamp(-6.0, 6.0);
            let last = Swipe {
                axis,
                phase: Phase::Begin,
                progress,
                velocity: 0.0,
                origin: start,
            };
            self.0 = GestureState::Swiping {
                rule,
                origin: start,
                last_point: point,
                axis,
                metrics,
                travel_pt,
                last,
                sent: now,
                ema_velocity: init_velocity,
                last_move_at: now,
            };
            return Outcome::Swipe(last);
        }

        let action = fallback_action(axis, accum_x, accum_y, rule);
        // Lock the first direction, but let the physical drag finish before posting the shortcut.
        if released {
            Outcome::Trigger(action)
        } else {
            self.0 = GestureState::Pending {
                button: rule.button,
                action,
            };
            Outcome::Swallow
        }
    }
}

/// Use exact floating-point cursor displacement while inside the display, and seamlessly fall
/// back to raw hardware mouse deltas whenever the cursor is clamped at a screen edge.
#[inline]
fn effective_step(last_point: CGPoint, point: CGPoint, raw_delta: CGPoint) -> (f64, f64) {
    let loc_dx = point.x - last_point.x;
    let loc_dy = point.y - last_point.y;
    let dx = if loc_dx.abs() > 0.001 {
        loc_dx
    } else {
        raw_delta.x
    };
    let dy = if loc_dy.abs() > 0.001 {
        loc_dy
    } else {
        raw_delta.y
    };
    (dx, dy)
}

#[inline]
fn axis_step(axis: Axis, dx: f64, dy: f64, rule: ActiveRule) -> f64 {
    match axis {
        // Positive Dock horizontal progress shifts the desktop right (revealing the left Space).
        Axis::Horizontal => {
            if rule.invert_horizontal {
                -dx
            } else {
                dx
            }
        }
        // Positive Dock vertical progress enters Mission Control (dragging cursor upward = negative dy).
        Axis::Vertical => {
            if rule.invert_vertical {
                dy
            } else {
                -dy
            }
        }
    }
}

#[inline]
fn axis_scale(axis: Axis, metrics: DisplayMetrics) -> f64 {
    match axis {
        Axis::Horizontal => metrics.horizontal_scale(),
        Axis::Vertical => metrics.vertical_scale(),
    }
}

#[inline]
fn axis_clamp(axis: Axis, metrics: DisplayMetrics) -> f64 {
    match axis {
        Axis::Horizontal => metrics.max_horizontal_progress(),
        Axis::Vertical => 1.25,
    }
}

fn fallback_action(axis: Axis, dx: f64, dy: f64, rule: ActiveRule) -> MouseButtonAction {
    use MouseButtonAction::*;
    match axis {
        Axis::Horizontal => {
            let signed = if rule.invert_horizontal { -dx } else { dx };
            if signed < 0.0 { SpaceRight } else { SpaceLeft }
        }
        Axis::Vertical => {
            let signed = if rule.invert_vertical { dy } else { -dy };
            if signed > 0.0 {
                MissionControl
            } else {
                AppExpose
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::default_mouse_drag_gestures;
    use crate::macos::ffi::{
        kCGEventFlagMaskCommand, kCGEventFlagMaskControl as CTRL, kCGEventFlagMaskShift,
    };

    const METRICS_1920_2SPACES: DisplayMetrics = DisplayMetrics {
        width: 1920.0,
        height: 1080.0,
        spaces_count: 2,
    };

    fn metrics_2(_: CGPoint) -> DisplayMetrics {
        METRICS_1920_2SPACES
    }

    #[test]
    fn button4_drag_tracks_one_to_one_and_cancels_halfway_on_pause_or_reversal() {
        let rules = default_mouse_drag_gestures();
        let mut gesture = MouseGesture::default();
        let t0 = Instant::now();
        let origin = CGPoint { x: 960.0, y: 540.0 };

        // Hold Side Button 4 (Back) with NO modifiers.
        assert!(gesture.start(MouseGestureButton::Button4, origin, 0, &rules));

        // Cross threshold 20pt left -> Begin with exact 1:1 progress (-20 * 2/1984).
        let p1 = CGPoint { x: 940.0, y: 540.0 };
        let Outcome::Swipe(begin) = gesture.advance_with(
            Some(MouseGestureButton::Button4),
            p1,
            CGPoint::default(),
            0,
            false,
            t0,
            true,
            metrics_2,
        ) else {
            panic!("expected Begin swipe");
        };
        assert_eq!(begin.axis, Axis::Horizontal);
        assert_eq!(begin.phase, Phase::Begin);
        assert_eq!(begin.origin, origin);
        assert!((begin.progress - (-20.0 * 2.0 / 1984.0)).abs() < 1e-9);

        // Drag to 496pt left (exactly 25% of one Space = -0.50 progress).
        let p2 = CGPoint { x: 464.0, y: 540.0 };
        let Outcome::Swipe(mid) = gesture.advance_with(
            Some(MouseGestureButton::Button4),
            p2,
            CGPoint::default(),
            0,
            false,
            t0 + Duration::from_millis(50),
            true,
            metrics_2,
        ) else {
            panic!("expected Change swipe");
        };
        assert_eq!(mid.phase, Phase::Change);
        assert!((mid.progress - (-0.5)).abs() < 1e-9);

        // Pause 150ms and release before halfway -> End with velocity 0.0 (Dock springs back).
        let Outcome::Swipe(end) = gesture.advance_with(
            Some(MouseGestureButton::Button4),
            p2,
            CGPoint::default(),
            0,
            true,
            t0 + Duration::from_millis(200),
            true,
            metrics_2,
        ) else {
            panic!("expected End swipe");
        };
        assert_eq!(end.phase, Phase::End);
        assert!((end.progress - (-0.5)).abs() < 1e-9);
        assert_eq!(end.velocity, 0.0);

        // Now test dragging past halfway (1100pt left), then pulling back 150pt and releasing -> Cancel!
        assert!(gesture.start(MouseGestureButton::Button4, origin, 0, &rules));
        gesture.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 940.0, y: 540.0 },
            CGPoint::default(),
            0,
            false,
            t0,
            true,
            metrics_2,
        );
        gesture.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: -140.0, y: 540.0 },
            CGPoint::default(),
            0,
            false,
            t0 + Duration::from_millis(40),
            true,
            metrics_2,
        );
        // Pull back rightward 150pt quickly over 30ms.
        gesture.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 10.0, y: 540.0 },
            CGPoint::default(),
            0,
            false,
            t0 + Duration::from_millis(70),
            true,
            metrics_2,
        );
        let Outcome::Swipe(cancelled) = gesture.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 10.0, y: 540.0 },
            CGPoint::default(),
            0,
            true,
            t0 + Duration::from_millis(80),
            true,
            metrics_2,
        ) else {
            panic!("expected Cancel swipe on reversal");
        };
        assert_eq!(cancelled.phase, Phase::Cancel);
        assert!(cancelled.velocity > 0.0);
    }

    #[test]
    fn screen_edge_clamping_falls_back_to_raw_mouse_deltas() {
        let rules = default_mouse_drag_gestures();
        let mut gesture = MouseGesture::default();
        let t0 = Instant::now();
        let edge_origin = CGPoint { x: 20.0, y: 500.0 };

        assert!(gesture.start(MouseGestureButton::Button4, edge_origin, 0, &rules));
        // Cursor moves from x=20 to screen edge x=0.
        let _ = gesture.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 0.0, y: 500.0 },
            CGPoint { x: -20.0, y: 0.0 },
            0,
            false,
            t0,
            true,
            metrics_2,
        );
        // Cursor is pinned at x=0, but raw mouse delta keeps reporting -476pt.
        let Outcome::Swipe(ev) = gesture.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 0.0, y: 500.0 },
            CGPoint { x: -476.0, y: 0.0 },
            0,
            false,
            t0 + Duration::from_millis(20),
            true,
            metrics_2,
        ) else {
            panic!("expected Change swipe using raw delta");
        };
        // Total travel = -20 + -476 = -496pt = -0.5 progress.
        assert!((ev.progress - (-0.5)).abs() < 1e-9);
    }

    #[test]
    fn short_click_on_button4_returns_click_and_unrelated_buttons_pass_through() {
        let rules = default_mouse_drag_gestures();
        let mut gesture = MouseGesture::default();
        let t0 = Instant::now();

        assert!(gesture.start(MouseGestureButton::Button4, CGPoint::default(), 0, &rules));
        // Unrelated right click while Button 4 is down passes through without disturbing tracking.
        assert_eq!(
            gesture.advance_with(
                Some(MouseGestureButton::Right),
                CGPoint { x: 2.0, y: 2.0 },
                CGPoint::default(),
                0,
                true,
                t0 + Duration::from_millis(5),
                true,
                metrics_2,
            ),
            Outcome::Pass
        );
        // Small jitter below threshold -> Swallow while held, Click(Button4) on release.
        assert_eq!(
            gesture.advance_with(
                Some(MouseGestureButton::Button4),
                CGPoint { x: 3.0, y: -4.0 },
                CGPoint::default(),
                0,
                false,
                t0 + Duration::from_millis(10),
                true,
                metrics_2,
            ),
            Outcome::Swallow
        );
        assert_eq!(
            gesture.advance_with(
                Some(MouseGestureButton::Button4),
                CGPoint { x: 3.0, y: -4.0 },
                CGPoint::default(),
                0,
                true,
                t0 + Duration::from_millis(20),
                true,
                metrics_2,
            ),
            Outcome::Click(MouseGestureButton::Button4)
        );
        assert!(!gesture.is_active());
    }

    #[test]
    fn horizontal_only_rule_ignores_vertical_drag_and_inverts_when_configured() {
        let rules = vec![MouseDragGesture {
            id: "h-only".to_owned(),
            enabled: true,
            button: MouseGestureButton::Button5,
            modifiers: ModifierMask::new(false, false, false, false),
            axes: GestureAxes::Horizontal,
            invert_horizontal: true,
            invert_vertical: false,
        }];
        let mut gesture = MouseGesture::default();
        let t0 = Instant::now();

        assert!(gesture.start(MouseGestureButton::Button5, CGPoint::default(), 0, &rules));
        // Pure vertical move > 2*THRESHOLD cancels without firing swipe or click.
        assert_eq!(
            gesture.advance_with(
                Some(MouseGestureButton::Button5),
                CGPoint { x: 0.0, y: -30.0 },
                CGPoint::default(),
                0,
                false,
                t0,
                true,
                metrics_2,
            ),
            Outcome::Swallow
        );
        assert_eq!(
            gesture.advance_with(
                Some(MouseGestureButton::Button5),
                CGPoint { x: 0.0, y: -30.0 },
                CGPoint::default(),
                0,
                true,
                t0 + Duration::from_millis(20),
                true,
                metrics_2,
            ),
            Outcome::Swallow
        );

        // Inverted horizontal move: dragging left (-496pt) produces +0.5 progress.
        assert!(gesture.start(MouseGestureButton::Button5, CGPoint::default(), 0, &rules));
        let Outcome::Swipe(ev) = gesture.advance_with(
            Some(MouseGestureButton::Button5),
            CGPoint { x: -496.0, y: 0.0 },
            CGPoint::default(),
            0,
            false,
            t0,
            true,
            metrics_2,
        ) else {
            panic!("expected inverted horizontal swipe");
        };
        assert!((ev.progress - 0.5).abs() < 1e-9);
    }

    #[test]
    fn fallback_fires_once_on_release_even_after_ctrl_up() {
        use MouseButtonAction::*;
        let rules = default_mouse_drag_gestures();
        for (x, y, action) in [
            (4., -30., MissionControl),
            (-7., 24., AppExpose),
            (-26., 2., SpaceRight),
            (40., -20., SpaceLeft),
        ] {
            let mut gesture = MouseGesture::default();
            let t0 = Instant::now();
            assert!(gesture.start(MouseGestureButton::Right, CGPoint::default(), CTRL, &rules));
            assert_eq!(
                gesture.advance_with(
                    Some(MouseGestureButton::Right),
                    CGPoint { x, y },
                    CGPoint::default(),
                    CTRL,
                    false,
                    t0,
                    false,
                    metrics_2,
                ),
                Outcome::Swallow
            );
            assert_eq!(
                gesture.advance_with(
                    Some(MouseGestureButton::Right),
                    CGPoint { x: -x, y: -y },
                    CGPoint::default(),
                    CTRL,
                    false,
                    t0 + Duration::from_millis(10),
                    false,
                    metrics_2,
                ),
                Outcome::Swallow
            );
            assert_eq!(
                gesture.advance_with(
                    Some(MouseGestureButton::Right),
                    CGPoint::default(),
                    CGPoint::default(),
                    0,
                    true,
                    t0 + Duration::from_millis(20),
                    false,
                    metrics_2,
                ),
                Outcome::Trigger(action)
            );
            assert_eq!(
                gesture.advance_with(
                    Some(MouseGestureButton::Right),
                    CGPoint::default(),
                    CGPoint::default(),
                    0,
                    true,
                    t0 + Duration::from_millis(30),
                    false,
                    metrics_2,
                ),
                Outcome::Pass
            );
        }
    }

    #[test]
    fn ordinary_right_clicks_and_window_shortcuts_are_preserved() {
        let rules = default_mouse_drag_gestures();
        let mut gesture = MouseGesture::default();
        let t0 = Instant::now();
        for flags in [
            0,
            CTRL | kCGEventFlagMaskCommand,
            CTRL | kCGEventFlagMaskShift,
        ] {
            assert!(!gesture.start(MouseGestureButton::Right, CGPoint::default(), flags, &rules));
            assert_eq!(
                gesture.advance_with(
                    Some(MouseGestureButton::Right),
                    CGPoint::default(),
                    CGPoint::default(),
                    flags,
                    true,
                    t0,
                    true,
                    metrics_2,
                ),
                Outcome::Pass
            );
        }
        assert!(gesture.start(MouseGestureButton::Right, CGPoint::default(), CTRL, &rules));
        let jitter = CGPoint { x: 2., y: -5. };
        assert_eq!(
            gesture.advance_with(
                Some(MouseGestureButton::Right),
                jitter,
                CGPoint::default(),
                CTRL,
                false,
                t0,
                true,
                metrics_2,
            ),
            Outcome::Swallow
        );
        assert_eq!(
            gesture.advance_with(
                Some(MouseGestureButton::Right),
                jitter,
                CGPoint::default(),
                CTRL,
                true,
                t0 + Duration::from_millis(10),
                true,
                metrics_2,
            ),
            Outcome::Click(MouseGestureButton::Right)
        );
    }

    #[test]
    fn quick_flick_preserves_momentum_and_slow_sub_half_release_zeros_velocity() {
        let rules = default_mouse_drag_gestures();
        let origin = CGPoint { x: 960.0, y: 540.0 };
        let t0 = Instant::now();

        // Fast flick: 240pt left over 60ms (~4000 pt/s -> ~4.0 progress/s) and release immediately.
        let mut flick = MouseGesture::default();
        assert!(flick.start(MouseGestureButton::Button4, origin, 0, &rules));
        let _ = flick.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 930.0, y: 540.0 },
            CGPoint::default(),
            0,
            false,
            t0,
            true,
            metrics_2,
        );
        let _ = flick.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 720.0, y: 540.0 },
            CGPoint::default(),
            0,
            false,
            t0 + Duration::from_millis(55),
            true,
            metrics_2,
        );
        let Outcome::Swipe(end_flick) = flick.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 720.0, y: 540.0 },
            CGPoint::default(),
            0,
            true,
            t0 + Duration::from_millis(60),
            true,
            metrics_2,
        ) else {
            panic!("expected End swipe for flick");
        };
        assert_eq!(end_flick.phase, Phase::End);
        assert!(end_flick.velocity < -1.0, "expected strong negative flick velocity, got {}", end_flick.velocity);

        // Slow drag to 30% (600pt over 1200ms = 500 pt/s) and release without pausing -> velocity zeroed so Dock springs back.
        let mut slow = MouseGesture::default();
        assert!(slow.start(MouseGestureButton::Button4, origin, 0, &rules));
        let _ = slow.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 940.0, y: 540.0 },
            CGPoint::default(),
            0,
            false,
            t0,
            true,
            metrics_2,
        );
        for step in 1..=20 {
            let x = 940.0 - (step as f64) * 28.0;
            let _ = slow.advance_with(
                Some(MouseGestureButton::Button4),
                CGPoint { x, y: 540.0 },
                CGPoint::default(),
                0,
                false,
                t0 + Duration::from_millis(step * 60),
                true,
                metrics_2,
            );
        }
        let Outcome::Swipe(end_slow) = slow.advance_with(
            Some(MouseGestureButton::Button4),
            CGPoint { x: 380.0, y: 540.0 },
            CGPoint::default(),
            0,
            true,
            t0 + Duration::from_millis(1210),
            true,
            metrics_2,
        ) else {
            panic!("expected End swipe for slow drag");
        };
        assert_eq!(end_slow.phase, Phase::End);
        assert_eq!(end_slow.velocity, 0.0);
    }

    #[test]
    fn mouse_moved_events_update_active_gesture_when_button_is_none() {
        let rules = default_mouse_drag_gestures();
        let mut gesture = MouseGesture::default();
        let origin = CGPoint { x: 960.0, y: 540.0 };
        let t0 = Instant::now();

        assert!(gesture.start(MouseGestureButton::Button4, origin, 0, &rules));
        // Simulate OS delivering MouseMoved (button=None) while Button4 is held after Down was swallowed.
        let Outcome::Swipe(begin) = gesture.advance_with(
            None,
            CGPoint { x: 940.0, y: 540.0 },
            CGPoint::default(),
            0,
            false,
            t0,
            true,
            metrics_2,
        ) else {
            panic!("expected Begin swipe from MouseMoved");
        };
        assert_eq!(begin.phase, Phase::Begin);
        let Outcome::Swipe(change) = gesture.advance_with(
            None,
            CGPoint { x: 464.0, y: 540.0 },
            CGPoint::default(),
            0,
            false,
            t0 + Duration::from_millis(20),
            true,
            metrics_2,
        ) else {
            panic!("expected Change swipe from MouseMoved");
        };
        assert!((change.progress - (-0.5)).abs() < 1e-9);
    }
}
