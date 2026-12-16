use std::collections::HashMap;
use std::time::{Duration, Instant};

/// Filters accidental rapid double-clicks caused by aging mouse micro-switches.
#[derive(Debug, Default)]
pub struct ClickDebouncer {
    last_down: HashMap<i64, Instant>,
    suppressed_count: HashMap<i64, u32>,
}

impl ClickDebouncer {
    /// Returns `true` if this mouse-down event should be dropped as switch bounce.
    pub fn should_suppress_down(&mut self, button: i64, now: Instant, threshold_ms: u32) -> bool {
        let threshold = Duration::from_millis(threshold_ms as u64);
        if let Some(prev) = self.last_down.get(&button) {
            if now.saturating_duration_since(*prev) < threshold {
                *self.suppressed_count.entry(button).or_insert(0) += 1;
                return true;
            }
        }
        self.last_down.insert(button, now);
        false
    }

    /// Returns `true` if this mouse-up matches a previously suppressed mouse-down.
    pub fn should_suppress_up(&mut self, button: i64) -> bool {
        if let Some(count) = self.suppressed_count.get_mut(&button) {
            if *count > 0 {
                *count -= 1;
                if *count == 0 {
                    self.suppressed_count.remove(&button);
                }
                return true;
            }
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn suppresses_rapid_bounce_and_its_matching_up() {
        let mut debouncer = ClickDebouncer::default();
        let t0 = Instant::now();
        assert!(!debouncer.should_suppress_down(0, t0, 40));
        assert!(!debouncer.should_suppress_up(0));

        let t1 = t0 + Duration::from_millis(12);
        assert!(debouncer.should_suppress_down(0, t1, 40));
        assert!(debouncer.should_suppress_up(0));

        let t2 = t0 + Duration::from_millis(60);
        assert!(!debouncer.should_suppress_down(0, t2, 40));
        assert!(!debouncer.should_suppress_up(0));
    }

    #[test]
    fn tracks_multiple_consecutive_bounces_without_leaking_up() {
        let mut debouncer = ClickDebouncer::default();
        let t0 = Instant::now();
        assert!(!debouncer.should_suppress_down(0, t0, 50));
        assert!(debouncer.should_suppress_down(0, t0 + Duration::from_millis(8), 50));
        assert!(debouncer.should_suppress_down(0, t0 + Duration::from_millis(16), 50));

        // Two suppressed ups followed by the genuine release
        assert!(debouncer.should_suppress_up(0));
        assert!(debouncer.should_suppress_up(0));
        assert!(!debouncer.should_suppress_up(0));
    }
}
