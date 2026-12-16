use super::ffi::{CGEventFlags, CGPoint};
use crate::config::{ModifierMask, MouseButtonAction};

const CONTROL_ONLY: ModifierMask = ModifierMask::new(true, false, false, false);
const THRESHOLD: f64 = 24.0;

#[derive(Default, Clone, Copy)]
pub(super) enum RightGesture {
    #[default]
    Idle,
    Tracking(CGPoint),
    Consumed,
}

#[derive(Debug, PartialEq)]
pub(super) enum Outcome {
    Pass,
    Swallow,
    Click,
    Trigger(MouseButtonAction),
}

impl RightGesture {
    pub fn start(&mut self, point: CGPoint, flags: CGEventFlags) -> bool {
        if !CONTROL_ONLY.matches_cg_flags(flags) {
            return false;
        }
        *self = Self::Tracking(point);
        true
    }

    pub fn update(&mut self, point: CGPoint, flags: CGEventFlags, released: bool) -> Outcome {
        let state = if released {
            std::mem::take(self)
        } else {
            *self
        };
        let start = match state {
            Self::Idle => return Outcome::Pass,
            Self::Consumed => return Outcome::Swallow,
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
        if !released {
            *self = Self::Consumed;
        }
        if !CONTROL_ONLY.matches_cg_flags(flags) {
            return Outcome::Swallow;
        }
        use MouseButtonAction::*;
        Outcome::Trigger(if dx.abs() > dy.abs() {
            if dx < 0.0 { SpaceLeft } else { SpaceRight }
        } else if dy < 0.0 {
            MissionControl
        } else {
            AppExpose
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::macos::ffi::{
        kCGEventFlagMaskCommand, kCGEventFlagMaskControl as CTRL, kCGEventFlagMaskShift,
    };

    #[test]
    fn dominant_direction_fires_once_and_swallows_release_even_after_ctrl_up() {
        use MouseButtonAction::*;
        for (x, y, action) in [
            (4., -30., MissionControl),
            (-7., 24., AppExpose),
            (-26., 2., SpaceLeft),
            (40., -20., SpaceRight),
        ] {
            let mut gesture = RightGesture::default();
            assert!(gesture.start(CGPoint::default(), CTRL));
            assert_eq!(
                gesture.update(CGPoint { x, y }, CTRL, false),
                Outcome::Trigger(action)
            );
            assert_eq!(
                gesture.update(CGPoint { x: -x, y: -y }, CTRL, false),
                Outcome::Swallow
            );
            assert_eq!(
                gesture.update(CGPoint::default(), 0, true),
                Outcome::Swallow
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
            Outcome::Trigger(MouseButtonAction::SpaceLeft)
        );
    }
}
