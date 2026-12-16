use super::dock_swipe::{self, Axis, Phase, Swipe};
use super::ffi::{CGEventFlags, CGPoint};
use crate::config::{ModifierMask, MouseButtonAction};
use std::time::{Duration, Instant};

const CONTROL_ONLY: ModifierMask = ModifierMask::new(true, false, false, false);
const THRESHOLD: f64 = 12.0;

#[derive(Default, Clone, Copy)]
pub(super) enum RightGesture {
    #[default]
    Idle,
    Tracking(CGPoint),
    Swiping {
        start: CGPoint,
        last: Swipe,
        sent: Instant,
    },
    Pending(MouseButtonAction),
    Cancelled,
}

#[derive(Debug, PartialEq)]
pub(super) enum Outcome {
    Pass,
    Swallow,
    Click,
    Trigger(MouseButtonAction),
    Swipe(Swipe),
}

impl RightGesture {
    pub fn start(&mut self, point: CGPoint, flags: CGEventFlags) -> bool {
        self.cancel();
        if !CONTROL_ONLY.matches_cg_flags(flags) {
            return false;
        }
        *self = Self::Tracking(point);
        true
    }

    pub fn update(&mut self, point: CGPoint, flags: CGEventFlags, released: bool) -> Outcome {
        self.advance(
            point,
            flags,
            released,
            Instant::now(),
            dock_swipe::available(),
        )
    }

    pub fn cancel(&mut self) {
        if let Self::Swiping { last, .. } = std::mem::take(self) {
            Swipe {
                phase: Phase::Cancel,
                velocity: 0.0,
                ..last
            }
            .post();
        }
    }

    fn advance(
        &mut self,
        point: CGPoint,
        flags: CGEventFlags,
        released: bool,
        now: Instant,
        continuous: bool,
    ) -> Outcome {
        let state = if released {
            std::mem::take(self)
        } else {
            *self
        };
        let start = match state {
            Self::Idle => return Outcome::Pass,
            Self::Swiping { start, last, sent } => {
                let elapsed = now.saturating_duration_since(sent);
                if !released && elapsed < Duration::from_millis(8) {
                    return Outcome::Swallow;
                }
                let progress = progress(start, point, last.axis);
                let change = progress - last.progress;
                let velocity = if change.abs() > 0.0001 {
                    (change / elapsed.as_secs_f64().max(0.008)).clamp(-3.0, 3.0)
                } else if elapsed < Duration::from_millis(70) {
                    last.velocity
                } else {
                    0.0
                };
                let phase = if !released {
                    Phase::Change
                } else if progress.abs() < 0.05 || velocity * progress.signum() < -0.35 {
                    Phase::Cancel
                } else {
                    Phase::End
                };
                let next = Swipe {
                    axis: last.axis,
                    phase,
                    progress,
                    velocity,
                };
                if !released {
                    *self = Self::Swiping {
                        start,
                        last: next,
                        sent: now,
                    };
                }
                return Outcome::Swipe(next);
            }
            Self::Cancelled => return Outcome::Swallow,
            Self::Pending(action) => {
                return if released {
                    Outcome::Trigger(action)
                } else {
                    Outcome::Swallow
                };
            }
            Self::Tracking(start) => start,
        };
        let dx = point.x - start.x;
        let dy = point.y - start.y;
        if dx.abs().max(dy.abs()) < THRESHOLD {
            if released {
                return Outcome::Click;
            }
            return Outcome::Swallow;
        }
        if !CONTROL_ONLY.matches_cg_flags(flags) {
            if !released {
                *self = Self::Cancelled;
            }
            return Outcome::Swallow;
        }
        use MouseButtonAction::*;
        if continuous && !released {
            let axis = if dx.abs() > dy.abs() {
                Axis::Horizontal
            } else {
                Axis::Vertical
            };
            let last = Swipe {
                axis,
                phase: Phase::Begin,
                progress: progress(start, point, axis),
                velocity: 0.0,
            };
            *self = Self::Swiping {
                start,
                last,
                sent: now,
            };
            return Outcome::Swipe(last);
        }
        let action = if dx.abs() > dy.abs() {
            if dx < 0.0 { SpaceRight } else { SpaceLeft }
        } else if dy < 0.0 {
            MissionControl
        } else {
            AppExpose
        };
        // Lock the first direction, but let the physical drag finish before posting the shortcut.
        if released {
            Outcome::Trigger(action)
        } else {
            *self = Self::Pending(action);
            Outcome::Swallow
        }
    }
}

fn progress(start: CGPoint, point: CGPoint, axis: Axis) -> f64 {
    // Positive Dock motion reveals the previous Space or enters Mission Control.
    match axis {
        Axis::Horizontal => ((point.x - start.x) / 360.0).clamp(-1.8, 1.8),
        Axis::Vertical => ((start.y - point.y) / 440.0).clamp(-1.0, 1.0),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::macos::ffi::{
        kCGEventFlagMaskCommand, kCGEventFlagMaskControl as CTRL, kCGEventFlagMaskShift,
    };

    #[test]
    fn live_swipe_tracks_reversal_without_switching_axes_or_sending_keys() {
        let mut gesture = RightGesture::default();
        let start = Instant::now();
        gesture.start(CGPoint::default(), CTRL);
        for (ms, y, phase, expected) in [
            (0, -22., Phase::Begin, 0.05),
            (20, -220., Phase::Change, 0.5),
            (600, -110., Phase::Change, 0.25),
            (650, 0., Phase::Cancel, 0.),
        ] {
            let point = CGPoint {
                x: if ms == 0 { 0. } else { 300. },
                y,
            };
            let Outcome::Swipe(event) = gesture.advance(
                point,
                CTRL,
                ms == 650,
                start + Duration::from_millis(ms),
                true,
            ) else {
                panic!("expected live gesture at {ms}ms")
            };
            assert_eq!(event.axis, Axis::Vertical);
            assert_eq!(event.phase, phase);
            assert_eq!(event.progress, expected);
        }
        assert_eq!(
            gesture.update(CGPoint::default(), CTRL, true),
            Outcome::Pass
        );
    }

    #[test]
    fn horizontal_swipe_keeps_final_distance_and_loses_momentum_after_pause() {
        for x in [-180., 180.] {
            let mut gesture = RightGesture::default();
            gesture.start(CGPoint::default(), CTRL);
            let start = Instant::now();
            let point = CGPoint { x, y: 10. };
            gesture.advance(CGPoint { x: x / 3., y: 0. }, CTRL, false, start, true);
            gesture.advance(point, CTRL, false, start + Duration::from_millis(20), true);
            let result = gesture.advance(point, 0, true, start + Duration::from_millis(300), true);
            assert_eq!(
                result,
                Outcome::Swipe(Swipe {
                    axis: Axis::Horizontal,
                    phase: Phase::End,
                    progress: if x < 0.0 { -0.5 } else { 0.5 },
                    velocity: 0.,
                })
            );
        }
    }

    #[test]
    fn fallback_fires_once_on_release_even_after_ctrl_up() {
        use MouseButtonAction::*;
        for (x, y, action) in [
            (4., -30., MissionControl),
            (-7., 24., AppExpose),
            (-26., 2., SpaceRight),
            (40., -20., SpaceLeft),
        ] {
            let mut gesture = RightGesture::default();
            assert!(gesture.start(CGPoint::default(), CTRL));
            assert_eq!(
                gesture.advance(CGPoint { x, y }, CTRL, false, Instant::now(), false),
                Outcome::Swallow
            );
            assert_eq!(
                gesture.update(CGPoint { x: -x, y: -y }, CTRL, false),
                Outcome::Swallow
            );
            assert_eq!(
                gesture.update(CGPoint::default(), 0, true),
                Outcome::Trigger(action)
            );
            assert_eq!(gesture.update(CGPoint::default(), 0, true), Outcome::Pass);
        }
    }

    #[test]
    fn ordinary_clicks_and_window_shortcuts_are_preserved() {
        let mut gesture = RightGesture::default();
        for flags in [
            0,
            CTRL | kCGEventFlagMaskCommand,
            CTRL | kCGEventFlagMaskShift,
        ] {
            assert!(!gesture.start(CGPoint::default(), flags));
            assert_eq!(
                gesture.update(CGPoint::default(), flags, true),
                Outcome::Pass
            );
        }
        assert!(gesture.start(CGPoint::default(), CTRL));
        let jitter = CGPoint { x: 2., y: -5. };
        assert_eq!(gesture.update(jitter, CTRL, false), Outcome::Swallow);
        assert_eq!(gesture.update(jitter, CTRL, true), Outcome::Click);
        assert!(gesture.start(CGPoint::default(), CTRL));
        assert_eq!(
            gesture.update(CGPoint { x: -30., y: 1. }, CTRL, true),
            Outcome::Trigger(MouseButtonAction::SpaceRight)
        );
    }
}
