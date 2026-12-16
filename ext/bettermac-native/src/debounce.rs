use std::collections::HashMap;
use std::time::{Duration, Instant};

/// Filters accidental rapid double-clicks caused by aging mouse micro-switches.
/// Uses zero-allocation fixed arrays for standard buttons `0..8` (left/right/middle/side)
/// and falls back to a `HashMap` only for exotic button indices.
#[derive(Debug, Default)]
pub struct ClickDebouncer {
    fast_last_down: [Option<Instant>; 8],
    fast_suppressed: [u32; 8],
    extra_last_down: HashMap<i64, Instant>,
    extra_suppressed: HashMap<i64, u32>,
}

impl ClickDebouncer {
    /// Returns `true` if this mouse-down event should be dropped as switch bounce.
    #[inline]
    pub fn should_suppress_down(&mut self, button: i64, now: Instant, threshold_ms: u32) -> bool {
        let threshold = Duration::from_millis(threshold_ms as u64);
        if (0..8).contains(&button) {
            let idx = button as usize;
            if let Some(prev) = self.fast_last_down[idx] {
                if now.saturating_duration_since(prev) < threshold {
                    self.fast_suppressed[idx] = self.fast_suppressed[idx].saturating_add(1);
                    return true;
                }
            }
            self.fast_last_down[idx] = Some(now);
            return false;
        }

        if let Some(prev) = self.extra_last_down.get(&button) {
            if now.saturating_duration_since(*prev) < threshold {
                *self.extra_suppressed.entry(button).or_insert(0) += 1;
                return true;
            }
        }
        self.extra_last_down.insert(button, now);
        false
    }

    /// Returns `true` if this mouse-up matches a previously suppressed mouse-down.
    #[inline]
    pub fn should_suppress_up(&mut self, button: i64) -> bool {
        if (0..8).contains(&button) {
            let idx = button as usize;
            if self.fast_suppressed[idx] > 0 {
                self.fast_suppressed[idx] -= 1;
                return true;
            }
            return false;
        }

        if let Some(count) = self.extra_suppressed.get_mut(&button) {
            if *count > 0 {
                *count -= 1;
                if *count == 0 {
                    self.extra_suppressed.remove(&button);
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

    #[test]
    fn debounce_hot_path_throughput_stays_sub_microsecond() {
        let mut debouncer = ClickDebouncer::default();
        let base = Instant::now();
        let started = Instant::now();
        let mut suppressed = 0_u32;
        for i in 0..100_000_u64 {
            let t = base + Duration::from_millis(i * 60);
            if debouncer.should_suppress_down((i % 5) as i64, t, 40) {
                suppressed += 1;
            }
            let _ = debouncer.should_suppress_up((i % 5) as i64);
        }
        let elapsed = started.elapsed();
        assert_eq!(suppressed, 0);
        assert!(
            elapsed < Duration::from_millis(150),
            "100,000 debounce checks took {:?} — hot path regression",
            elapsed
        );
    }
}
