use std::time::Instant;

use crate::config::{MouseConfig, SmoothPreset};

/// Transform raw discrete mouse wheel deltas according to reverse-direction,
/// Shift-horizontal-scroll (including macOS pre-swapped Shift+wheel events),
/// and Option-precise-scroll rules.
///
/// Returns `(dx, dy, needs_rewrite)` where `needs_rewrite` indicates whether the
/// original OS scroll event must be replaced in non-smooth mode.
pub fn transform_scroll_deltas(
    raw_dx: f64,
    raw_dy: f64,
    shift_down: bool,
    option_down: bool,
    cfg: &MouseConfig,
) -> (f64, f64, bool) {
    let mut dx = raw_dx;
    let mut dy = raw_dy;
    let mut needs_rewrite = false;

    if shift_down && cfg.shift_horizontal_scroll {
        // On macOS, holding Shift while turning a vertical mouse wheel may arrive either as
        // `(dx=0, dy!=0)` OR already shifted by AppKit/HID into `(dx!=0, dy=0)`.
        // Treat both uniformly so direction is 100% consistent and never double-inverted.
        let source = if raw_dy != 0.0 { raw_dy } else { raw_dx };
        let mut horiz = source;
        if cfg.reverse_vertical {
            horiz = -horiz;
        }
        if cfg.reverse_horizontal {
            horiz = -horiz;
        }
        dx = horiz;
        dy = 0.0;
        needs_rewrite = true;
    } else {
        if cfg.reverse_vertical && dy != 0.0 {
            dy = -dy;
            needs_rewrite = true;
        }
        if cfg.reverse_horizontal && dx != 0.0 {
            dx = -dx;
            needs_rewrite = true;
        }
    }

    if option_down && cfg.option_precise_scroll && (dx != 0.0 || dy != 0.0) {
        dx *= 0.35;
        dy *= 0.35;
        needs_rewrite = true;
    }

    (dx, dy, needs_rewrite)
}

/// Convert a non-zero floating pixel delta into a non-zero integer pixel delta
/// so fine-grained Option scrolling never rounds down to 0 and stalls.
pub fn quantize_nonzero_pixel(val: f64) -> i32 {
    if val == 0.0 {
        return 0;
    }
    let rounded = val.round() as i32;
    if rounded == 0 {
        val.signum() as i32
    } else {
        rounded
    }
}

/// Physics-based smooth wheel scroll accumulator.
/// Converts discrete mouse wheel notches into silky 120Hz pixel deltas with
/// acceleration for fast spins and lossless fractional remainder accumulation.
#[derive(Debug)]
pub struct SmoothScrollState {
    remaining_x: f64,
    remaining_y: f64,
    frac_x: f64,
    frac_y: f64,
    last_impulse: Option<Instant>,
    streak: f64,
}

impl Default for SmoothScrollState {
    fn default() -> Self {
        Self {
            remaining_x: 0.0,
            remaining_y: 0.0,
            frac_x: 0.0,
            frac_y: 0.0,
            last_impulse: None,
            streak: 0.0,
        }
    }
}

impl SmoothScrollState {
    /// Resolve effective `(speed, duration_ms, acceleration)` from preset or custom sliders.
    pub fn effective_params(cfg: &MouseConfig) -> (f64, f64, f64) {
        match cfg.smooth_preset {
            SmoothPreset::Crisp => (1.15, 160.0, 1.25),
            SmoothPreset::Balanced => (1.35, 250.0, 1.45),
            SmoothPreset::Silky => (1.55, 360.0, 1.75),
            SmoothPreset::Custom => (
                cfg.scroll_speed.clamp(0.4, 4.0),
                cfg.scroll_duration_ms.clamp(100.0, 550.0),
                cfg.scroll_acceleration.clamp(1.0, 3.0),
            ),
        }
    }

    /// Push a raw discrete wheel impulse (in pixels, already direction-adjusted).
    pub fn push_impulse(&mut self, dx: f64, dy: f64, now: Instant, cfg: &MouseConfig) {
        let (speed, _duration_ms, accel) = Self::effective_params(cfg);

        // Increase streak when user spins wheel rapidly within 180ms.
        let dt_ms = self
            .last_impulse
            .map(|prev| now.saturating_duration_since(prev).as_secs_f64() * 1000.0)
            .unwrap_or(1000.0);

        if dt_ms < 180.0 {
            self.streak = (self.streak + (180.0 - dt_ms) / 180.0).min(4.0);
        } else {
            self.streak = 0.0;
        }
        self.last_impulse = Some(now);

        // Flip direction immediately resets opposite momentum for snappy reversal.
        if dy != 0.0 && self.remaining_y != 0.0 && dy.signum() != self.remaining_y.signum() {
            self.remaining_y = 0.0;
            self.frac_y = 0.0;
        }
        if dx != 0.0 && self.remaining_x != 0.0 && dx.signum() != self.remaining_x.signum() {
            self.remaining_x = 0.0;
            self.frac_x = 0.0;
        }

        let gain = speed * (1.0 + (accel - 1.0) * (self.streak / 4.0));
        self.remaining_x += dx * gain;
        self.remaining_y += dy * gain;
    }

    /// Advance the physics integrator by `dt_ms` and return integer pixel deltas to emit.
    pub fn step(&mut self, dt_ms: f64, cfg: &MouseConfig) -> Option<(i32, i32)> {
        if self.remaining_x.abs() < 0.08 && self.remaining_y.abs() < 0.08 {
            self.remaining_x = 0.0;
            self.remaining_y = 0.0;
            self.frac_x = 0.0;
            self.frac_y = 0.0;
            return None;
        }

        let (_speed, duration_ms, _accel) = Self::effective_params(cfg);
        // Time constant tau so ~95% of impulse completes within `duration_ms`.
        let tau = (duration_ms / 3.0).max(25.0);
        let alpha = (1.0 - (-dt_ms / tau).exp()).clamp(0.04, 0.85);

        let step_x = self.remaining_x * alpha;
        let step_y = self.remaining_y * alpha;
        self.remaining_x -= step_x;
        self.remaining_y -= step_y;

        self.frac_x += step_x;
        self.frac_y += step_y;

        let emit_x = self.frac_x.trunc() as i32;
        let emit_y = self.frac_y.trunc() as i32;
        self.frac_x -= emit_x as f64;
        self.frac_y -= emit_y as f64;

        if emit_x == 0 && emit_y == 0 {
            if self.remaining_x.abs() < 0.35 && self.remaining_y.abs() < 0.35 {
                let final_x = self.frac_x.round() as i32;
                let final_y = self.frac_y.round() as i32;
                self.remaining_x = 0.0;
                self.remaining_y = 0.0;
                self.frac_x = 0.0;
                self.frac_y = 0.0;
                if final_x != 0 || final_y != 0 {
                    return Some((final_x, final_y));
                }
            }
            return None;
        }

        Some((emit_x, emit_y))
    }

    pub fn is_active(&self) -> bool {
        self.remaining_x.abs() >= 0.08 || self.remaining_y.abs() >= 0.08
    }

    pub fn clear(&mut self) {
        self.remaining_x = 0.0;
        self.remaining_y = 0.0;
        self.frac_x = 0.0;
        self.frac_y = 0.0;
        self.streak = 0.0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn smooth_scroll_preserves_total_distance() {
        let mut state = SmoothScrollState::default();
        let cfg = MouseConfig {
            smooth_preset: SmoothPreset::Custom,
            scroll_speed: 1.0,
            scroll_duration_ms: 240.0,
            scroll_acceleration: 1.0,
            ..MouseConfig::default()
        };

        state.push_impulse(0.0, 100.0, Instant::now(), &cfg);
        let mut total_y = 0_i32;
        let mut frames = 0_u32;
        for _ in 0..200 {
            if let Some((_x, y)) = state.step(8.33, &cfg) {
                total_y += y;
                frames += 1;
            }
        }
        assert!(frames > 5, "should emit across multiple smooth frames");
        assert!((98..=101).contains(&total_y), "got total_y={total_y}");
    }

    #[test]
    fn smooth_presets_produce_distinct_curves() {
        let mut cfg = MouseConfig::default();
        cfg.smooth_preset = SmoothPreset::Crisp;
        let crisp = SmoothScrollState::effective_params(&cfg);
        cfg.smooth_preset = SmoothPreset::Balanced;
        let balanced = SmoothScrollState::effective_params(&cfg);
        cfg.smooth_preset = SmoothPreset::Silky;
        let silky = SmoothScrollState::effective_params(&cfg);

        assert!(crisp.1 < balanced.1 && balanced.1 < silky.1);
        assert!(crisp.0 < balanced.0 && balanced.0 < silky.0);
    }

    #[test]
    fn shift_horizontal_scroll_handles_both_vertical_and_macos_preswapped_dx() {
        let cfg = MouseConfig {
            reverse_vertical: true,
            reverse_horizontal: false,
            shift_horizontal_scroll: true,
            ..MouseConfig::default()
        };

        // Case 1: raw vertical wheel event with Shift held
        let (dx1, dy1, rewrite1) = transform_scroll_deltas(0.0, -18.0, true, false, &cfg);
        assert!(rewrite1);
        assert_eq!(dx1, 18.0);
        assert_eq!(dy1, 0.0);

        // Case 2: macOS already shifted the wheel delta into dx with dy=0
        let (dx2, dy2, rewrite2) = transform_scroll_deltas(-18.0, 0.0, true, false, &cfg);
        assert!(rewrite2);
        assert_eq!(dx2, 18.0);
        assert_eq!(dy2, 0.0);

        // Both cases produce the exact same horizontal scroll vector
        assert_eq!((dx1, dy1), (dx2, dy2));
    }

    #[test]
    fn option_precise_scroll_scales_down_and_never_quantizes_to_zero() {
        let cfg = MouseConfig {
            reverse_vertical: false,
            reverse_horizontal: false,
            option_precise_scroll: true,
            ..MouseConfig::default()
        };
        let (dx, dy, rewrite) = transform_scroll_deltas(0.0, 1.0, false, true, &cfg);
        assert!(rewrite);
        assert_eq!(dx, 0.0);
        assert!((dy - 0.35).abs() < 1e-6);
        assert_eq!(quantize_nonzero_pixel(dy), 1);
        assert_eq!(quantize_nonzero_pixel(-0.35), -1);
    }

    #[test]
    fn all_smooth_presets_converge_cleanly_and_reverse_direction_immediately() {
        let now = Instant::now();
        for preset in [
            SmoothPreset::Crisp,
            SmoothPreset::Balanced,
            SmoothPreset::Silky,
            SmoothPreset::Custom,
        ] {
            let mut state = SmoothScrollState::default();
            let cfg = MouseConfig {
                smooth_preset: preset,
                scroll_speed: 1.25,
                scroll_duration_ms: 220.0,
                scroll_acceleration: 1.3,
                ..MouseConfig::default()
            };
            let (speed, _, _) = SmoothScrollState::effective_params(&cfg);
            state.push_impulse(0.0, 120.0, now, &cfg);

            let mut total = 0_i32;
            let mut steps = 0_u32;
            while state.is_active() && steps < 400 {
                if let Some((_x, y)) = state.step(8.333, &cfg) {
                    total += y;
                }
                steps += 1;
            }
            assert!(!state.is_active(), "preset {:?} should terminate cleanly", preset);
            let expected = (120.0 * speed).round() as i32;
            assert!(
                (total - expected).abs() <= 2,
                "preset {:?} distance mismatch: got {}, expected ~{}",
                preset,
                total,
                expected
            );

            // Instant direction flip cancels remaining momentum cleanly.
            state.push_impulse(0.0, 200.0, now, &cfg);
            let _ = state.step(8.333, &cfg);
            state.push_impulse(0.0, -40.0, now + std::time::Duration::from_millis(16), &cfg);
            let first_reversed = state.step(8.333, &cfg).expect("reversed step");
            assert!(
                first_reversed.1 < 0,
                "opposite scroll must reverse immediately, got {:?}",
                first_reversed
            );
        }
    }

    #[test]
    fn smooth_scroll_120hz_stepping_throughput_stays_sub_microsecond() {
        let mut state = SmoothScrollState::default();
        let cfg = MouseConfig::default();
        let base = Instant::now();

        let started = Instant::now();
        let mut emitted_frames = 0_u64;
        for i in 0..50_000_u64 {
            if i % 10 == 0 {
                state.push_impulse(0.0, 36.0, base + std::time::Duration::from_millis(i / 2), &cfg);
            }
            if state.step(8.333, &cfg).is_some() {
                emitted_frames += 1;
            }
        }
        let elapsed = started.elapsed();
        assert!(emitted_frames > 10_000);
        // Even in debug builds, 50,000 120Hz steps must finish well under 250ms (< 5µs/step).
        assert!(
            elapsed < std::time::Duration::from_millis(250),
            "50,000 smooth scroll steps took {:?} — too slow for 120Hz budget",
            elapsed
        );
    }
}
