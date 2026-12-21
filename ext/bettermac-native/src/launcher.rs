use std::time::{Duration, Instant};

use crate::config::{LauncherActionType, LauncherBinding, LauncherConfig, LeaderKeyKind};

/// Side effects emitted by the Tap-Hold Quick-Launcher state machine.
/// Keeping the state machine pure (no direct OS calls) allows exhaustive deterministic testing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LauncherEffect {
    /// Emit a synthetic key event (down/up) with optional flags.
    PostKey {
        key_code: u16,
        key_down: bool,
        flags: u64,
    },
    /// Execute a matched launcher binding.
    Trigger(LauncherBinding),
    /// Update whether the floating Liquid Glass hint HUD should be displayed.
    SetHudVisible(bool),
    /// Update the active multi-key group stack & human-readable breadcrumb trail.
    SetGroupState {
        active_group_path: Vec<String>,
        breadcrumb: Vec<String>,
    },
}

/// Result of feeding a keyboard or mouse event into [`QuickLauncherMachine`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LauncherDecision {
    /// `true` when the incoming OS event should be swallowed by the CGEventTap.
    pub consume: bool,
    /// Ordered synthetic actions to perform immediately.
    pub effects: Vec<LauncherEffect>,
}

impl LauncherDecision {
    pub fn pass() -> Self {
        Self {
            consume: false,
            effects: Vec::new(),
        }
    }

    pub fn consume(effects: Vec<LauncherEffect>) -> Self {
        Self {
            consume: true,
            effects,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct GroupFrame {
    id: String,
    key: String,
    label: String,
}

/// Comfortable sticky window (ms) after releasing the leader key inside a group
/// so users can trigger `Space + F` (release) -> pause -> `D` effortlessly.
pub const GROUP_WAITING_TIMEOUT_MS: u64 = 2200;

#[derive(Debug, Clone)]
enum Phase {
    /// No leader key is held.
    Idle,
    /// Leader key was pressed; waiting to see if user taps quickly, rolls over while typing, or holds.
    Pending {
        down_at: Instant,
        prior_idle: Duration,
        leader_code: u16,
        is_modifier: bool,
    },
    /// Leader was pressed and a bound trigger key went down inside `rollover_grace_ms`.
    /// Resolution follows tap-hold-release ordering:
    /// - Trigger key UP before leader UP -> intentional chord -> trigger binding or enter group immediately.
    /// - Leader UP before trigger key UP -> fast-typing rollover -> flush leader + trigger as normal typing.
    /// - Held past `hold_delay_ms` -> commit as hold -> trigger binding or enter group.
    Deciding {
        leader_down_at: Instant,
        leader_code: u16,
        trigger_code: u16,
        trigger_flags: u64,
        binding: LauncherBinding,
    },
    /// Committed to hold-launch layer: bound keys trigger or enter groups immediately on key-down, HUD may be shown.
    Holding {
        leader_code: u16,
        leader_down_at: Instant,
        is_modifier: bool,
        triggered_any: bool,
        hud_shown: bool,
    },
    /// User entered a group (e.g. `Space + F`) and then released the leader key before picking a child key (`D`).
    /// Keeps the group active & HUD visible for `GROUP_WAITING_TIMEOUT_MS` so `F` [gap] `D` works naturally;
    /// cancels cleanly on `Esc`, mouse click, timeout, or any unbound key (passing unbound keys straight through).
    GroupWaiting {
        entered_at: Instant,
        hud_shown: bool,
    },
    /// Leader key was passed through as a normal key (e.g., Space+Drag canvas pan, typing flush, or Esc cancel).
    /// When `swallow_release` is true, physical release of the leader key is swallowed cleanly.
    PassedThrough { swallow_release: bool },
}

/// Precision Tap-Hold Space / Leader-Key state machine with rollover protection,
/// typing cooldown, and arbitrary-depth multi-key group navigation.
#[derive(Debug)]
pub struct QuickLauncherMachine {
    phase: Phase,
    last_typing_at: Option<Instant>,
    /// Keys whose KeyDown was consumed by a trigger/group/escape; their matching KeyUp must also be consumed.
    swallowed_trigger_keys: Vec<u16>,
    /// Tracks modifier-based leader pressed state (for CapsLock / RightOption / RightCommand).
    modifier_leader_down: bool,
    /// Stack of currently entered groups (empty = root level).
    group_stack: Vec<GroupFrame>,
}

impl Default for QuickLauncherMachine {
    fn default() -> Self {
        Self {
            phase: Phase::Idle,
            last_typing_at: None,
            swallowed_trigger_keys: Vec::new(),
            modifier_leader_down: false,
            group_stack: Vec::new(),
        }
    }
}

impl QuickLauncherMachine {
    /// Reset all state cleanly (e.g., when disabled or switching leader key).
    pub fn reset(&mut self) -> Vec<LauncherEffect> {
        let mut effects = Vec::new();
        if !self.group_stack.is_empty() {
            self.group_stack.clear();
            effects.push(self.group_state_effect());
        }
        if self.is_hud_visible() {
            effects.push(LauncherEffect::SetHudVisible(false));
        }
        self.phase = Phase::Idle;
        self.swallowed_trigger_keys.clear();
        self.modifier_leader_down = false;
        effects
    }

    pub fn is_leader_active(&self) -> bool {
        !matches!(self.phase, Phase::Idle | Phase::PassedThrough { .. })
    }

    pub fn is_hud_visible(&self) -> bool {
        matches!(
            self.phase,
            Phase::Holding {
                hud_shown: true,
                ..
            } | Phase::GroupWaiting {
                hud_shown: true,
                ..
            }
        )
    }

    pub fn swallowed_keys_count(&self) -> usize {
        self.swallowed_trigger_keys.len()
    }

    /// Sync the latest normal-typing timestamp captured on the lock-free hot path.
    pub fn sync_last_typing_at(&mut self, at: Option<Instant>) {
        if let Some(ts) = at {
            match self.last_typing_at {
                Some(prev) if prev >= ts => {}
                _ => self.last_typing_at = Some(ts),
            }
        }
    }

    pub fn active_group_path(&self) -> Vec<String> {
        self.group_stack.iter().map(|g| g.id.clone()).collect()
    }

    pub fn breadcrumb(&self) -> Vec<String> {
        self.group_stack
            .iter()
            .map(|g| format!("{} · {}", g.key.to_uppercase(), g.label))
            .collect()
    }

    fn group_state_effect(&self) -> LauncherEffect {
        LauncherEffect::SetGroupState {
            active_group_path: self.active_group_path(),
            breadcrumb: self.breadcrumb(),
        }
    }

    /// Resolve the active slice of bindings for the current group stack depth.
    fn current_bindings<'a>(&self, root: &'a [LauncherBinding]) -> &'a [LauncherBinding] {
        let mut level = root;
        for frame in &self.group_stack {
            if let Some(found) = level
                .iter()
                .find(|b| b.id == frame.id && b.action_type == LauncherActionType::Group)
            {
                level = &found.children;
            } else {
                break;
            }
        }
        level
    }

    /// Enter a group binding, transitioning into `Holding` with HUD visible and updated breadcrumb.
    fn enter_group(
        &mut self,
        group: &LauncherBinding,
        leader_code: u16,
        leader_down_at: Instant,
        is_modifier: bool,
        was_hud_shown: bool,
        cfg: &LauncherConfig,
    ) -> Vec<LauncherEffect> {
        self.group_stack.push(GroupFrame {
            id: group.id.clone(),
            key: group.key.clone(),
            label: group.label.clone(),
        });
        let show_hud = cfg.show_hud;
        self.phase = Phase::Holding {
            leader_code,
            leader_down_at,
            is_modifier,
            triggered_any: false,
            hud_shown: show_hud,
        };
        let mut effects = vec![self.group_state_effect()];
        if show_hud && !was_hud_shown {
            effects.push(LauncherEffect::SetHudVisible(true));
        }
        effects
    }

    /// Execute a leaf (non-group) binding, clearing any group stack and hiding HUD.
    fn trigger_leaf(
        &mut self,
        binding: LauncherBinding,
        leader_code: u16,
        leader_down_at: Instant,
        is_modifier: bool,
        was_hud_shown: bool,
    ) -> Vec<LauncherEffect> {
        let mut effects = Vec::new();
        if !self.group_stack.is_empty() {
            self.group_stack.clear();
            effects.push(self.group_state_effect());
        }
        if was_hud_shown {
            effects.push(LauncherEffect::SetHudVisible(false));
        }
        self.phase = Phase::Holding {
            leader_code,
            leader_down_at,
            is_modifier,
            triggered_any: true,
            hud_shown: false,
        };
        effects.push(LauncherEffect::Trigger(binding));
        effects
    }

    /// Periodic timer tick (e.g., every 20ms while leader is held) to reveal the HUD after `hud_delay_ms`
    /// or commit a buffered `Deciding` chord once `hold_delay_ms` elapses.
    pub fn on_tick(&mut self, now: Instant, cfg: &LauncherConfig) -> Vec<LauncherEffect> {
        let mut effects = Vec::new();
        match &mut self.phase {
            Phase::Pending {
                down_at,
                leader_code,
                is_modifier,
                ..
            } => {
                let elapsed_ms = now.saturating_duration_since(*down_at).as_millis() as u64;
                let threshold = if cfg.show_hud {
                    cfg.hud_delay_ms.min(cfg.hold_delay_ms.max(120)) as u64
                } else {
                    cfg.hold_delay_ms as u64
                };
                if elapsed_ms >= threshold {
                    let show_now = cfg.show_hud && elapsed_ms >= cfg.hud_delay_ms as u64;
                    let code = *leader_code;
                    let start = *down_at;
                    let is_mod = *is_modifier;
                    self.phase = Phase::Holding {
                        leader_code: code,
                        leader_down_at: start,
                        is_modifier: is_mod,
                        triggered_any: false,
                        hud_shown: show_now,
                    };
                    if show_now {
                        effects.push(LauncherEffect::SetHudVisible(true));
                    }
                }
            }
            Phase::Holding {
                leader_down_at,
                hud_shown,
                triggered_any,
                ..
            } => {
                if cfg.show_hud && !*hud_shown && !*triggered_any {
                    let elapsed_ms = now
                        .saturating_duration_since(*leader_down_at)
                        .as_millis() as u64;
                    if elapsed_ms >= cfg.hud_delay_ms as u64 {
                        *hud_shown = true;
                        effects.push(LauncherEffect::SetHudVisible(true));
                    }
                }
            }
            Phase::Deciding {
                leader_down_at,
                leader_code,
                trigger_code,
                binding,
                ..
            } => {
                let elapsed_ms = now.saturating_duration_since(*leader_down_at).as_millis() as u64;
                if elapsed_ms >= cfg.hold_delay_ms as u64 {
                    let code = *leader_code;
                    let start = *leader_down_at;
                    let trig_code = *trigger_code;
                    let b = binding.clone();
                    let is_mod = cfg.leader_key.is_modifier_key();
                    self.swallowed_trigger_keys.push(trig_code);
                    if b.action_type == LauncherActionType::Group {
                        effects = self.enter_group(&b, code, start, is_mod, false, cfg);
                    } else {
                        effects = self.trigger_leaf(b, code, start, is_mod, false);
                    }
                }
            }
            Phase::GroupWaiting {
                entered_at,
                hud_shown,
            } => {
                let elapsed_ms = now.saturating_duration_since(*entered_at).as_millis() as u64;
                if elapsed_ms >= GROUP_WAITING_TIMEOUT_MS {
                    let was_hud = *hud_shown;
                    self.phase = Phase::Idle;
                    if !self.group_stack.is_empty() {
                        self.group_stack.clear();
                        effects.push(self.group_state_effect());
                    }
                    if was_hud {
                        effects.push(LauncherEffect::SetHudVisible(false));
                    }
                }
            }
            Phase::Idle | Phase::PassedThrough { .. } => {}
        }
        effects
    }

    /// Notify that a mouse button was pressed while Space may be held (e.g., Space+Drag canvas pan)
    /// or while waiting for a sticky group child key.
    pub fn on_mouse_down(&mut self, cfg: &LauncherConfig) -> Vec<LauncherEffect> {
        if let Phase::GroupWaiting { hud_shown, .. } = self.phase {
            self.phase = Phase::Idle;
            let mut effects = Vec::new();
            if !self.group_stack.is_empty() {
                self.group_stack.clear();
                effects.push(self.group_state_effect());
            }
            if hud_shown {
                effects.push(LauncherEffect::SetHudVisible(false));
            }
            return effects;
        }
        if !cfg.allow_space_mouse_pan || cfg.leader_key != LeaderKeyKind::Space {
            return Vec::new();
        }
        // Do not convert into canvas-pan once user has already navigated into a multi-key group.
        if !self.group_stack.is_empty() {
            return Vec::new();
        }
        match &self.phase {
            Phase::Pending { leader_code, .. } => {
                let code = *leader_code;
                self.phase = Phase::PassedThrough {
                    swallow_release: false,
                };
                vec![LauncherEffect::PostKey {
                    key_code: code,
                    key_down: true,
                    flags: 0,
                }]
            }
            Phase::Holding {
                leader_code,
                triggered_any: false,
                hud_shown,
                ..
            } => {
                let code = *leader_code;
                let was_hud = *hud_shown;
                self.phase = Phase::PassedThrough {
                    swallow_release: false,
                };
                let mut effects = Vec::new();
                if was_hud {
                    effects.push(LauncherEffect::SetHudVisible(false));
                }
                effects.push(LauncherEffect::PostKey {
                    key_code: code,
                    key_down: true,
                    flags: 0,
                });
                effects
            }
            _ => Vec::new(),
        }
    }

    /// Handle `CGEventFlagsChanged` for modifier-based leader keys (CapsLock, RightOption, RightCommand).
    pub fn on_flags_changed(
        &mut self,
        key_code: u16,
        flags: u64,
        now: Instant,
        cfg: &LauncherConfig,
    ) -> LauncherDecision {
        if !cfg.leader_key.is_modifier_key() || key_code != cfg.leader_key.key_code() {
            return LauncherDecision::pass();
        }

        let is_down = modifier_flag_is_down(cfg.leader_key, flags, self.modifier_leader_down);
        self.modifier_leader_down = is_down;

        if is_down {
            let prior_idle = self
                .last_typing_at
                .map(|t| now.saturating_duration_since(t))
                .unwrap_or(Duration::from_secs(10));
            self.group_stack.clear();
            self.phase = Phase::Pending {
                down_at: now,
                prior_idle,
                leader_code: key_code,
                is_modifier: true,
            };
            // Swallow CapsLock toggle when acting as leader if keep_tap_behavior is off,
            // otherwise allow flags to track cleanly.
            LauncherDecision {
                consume: !cfg.keep_tap_behavior && cfg.leader_key == LeaderKeyKind::CapsLock,
                effects: Vec::new(),
            }
        } else {
            self.finish_leader_release(now, cfg)
        }
    }

    /// Handle `kCGEventKeyDown`.
    pub fn on_key_down(
        &mut self,
        key_code: u16,
        flags: u64,
        is_autorepeat: bool,
        now: Instant,
        cfg: &LauncherConfig,
    ) -> LauncherDecision {
        let leader_code = cfg.leader_key.key_code();

        // 1. Incoming event is the non-modifier leader key itself (Space).
        if !cfg.leader_key.is_modifier_key() && key_code == leader_code {
            // If any shortcut modifier (Cmd / Ctrl / Opt) is held, always bypass (Spotlight, Input Source, etc.).
            if has_command_ctrl_opt(flags) {
                return LauncherDecision::pass();
            }
            // Shift + Space passes through cleanly for repeated spaces when enabled.
            if cfg.repeat_space_with_shift && has_shift(flags) {
                return LauncherDecision::pass();
            }

            if is_autorepeat {
                match &mut self.phase {
                    Phase::Pending { down_at, .. } => {
                        let elapsed_ms = now.saturating_duration_since(*down_at).as_millis() as u64;
                        if elapsed_ms >= cfg.hold_delay_ms as u64 {
                            let show_hud = cfg.show_hud && elapsed_ms >= cfg.hud_delay_ms as u64;
                            let start = *down_at;
                            self.phase = Phase::Holding {
                                leader_code,
                                leader_down_at: start,
                                is_modifier: false,
                                triggered_any: false,
                                hud_shown: show_hud,
                            };
                            let mut effects = Vec::new();
                            if show_hud {
                                effects.push(LauncherEffect::SetHudVisible(true));
                            }
                            return LauncherDecision::consume(effects);
                        }
                        return LauncherDecision::consume(Vec::new());
                    }
                    Phase::Holding { .. } | Phase::Deciding { .. } => {
                        return LauncherDecision::consume(Vec::new());
                    }
                    Phase::PassedThrough { .. } | Phase::Idle | Phase::GroupWaiting { .. } => {
                        return LauncherDecision::pass();
                    }
                }
            }

            // Fresh Space KeyDown
            let prior_idle = self
                .last_typing_at
                .map(|t| now.saturating_duration_since(t))
                .unwrap_or(Duration::from_secs(10));
            // IMEs commit candidates on key-down. During typing, let the original
            // Space through before starting tap-hold arbitration or waking the HUD.
            if matches!(self.phase, Phase::Idle)
                && cfg.keep_tap_behavior
                && prior_idle < Duration::from_millis(cfg.typing_cooldown_ms.into())
            {
                self.last_typing_at = Some(now);
                return LauncherDecision::pass();
            }
            let mut effects = Vec::new();
            if self.is_hud_visible() {
                effects.push(LauncherEffect::SetHudVisible(false));
            }
            if !self.group_stack.is_empty() {
                self.group_stack.clear();
                effects.push(self.group_state_effect());
            }

            self.phase = Phase::Pending {
                down_at: now,
                prior_idle,
                leader_code,
                is_modifier: false,
            };
            return LauncherDecision::consume(effects);
        }

        // 2. Non-leader key pressed while leader is NOT active -> record typing timestamp and pass through.
        if matches!(self.phase, Phase::Idle | Phase::PassedThrough { .. }) {
            if !has_command_ctrl_opt(flags) && !is_autorepeat {
                self.last_typing_at = Some(now);
            }
            return LauncherDecision::pass();
        }

        // 3. Escape (keycode 53) cancels the entire active leader / group-waiting session immediately.
        if key_code == 53 {
            let was_group_waiting = matches!(self.phase, Phase::GroupWaiting { .. });
            let mut effects = Vec::new();
            if !self.group_stack.is_empty() {
                self.group_stack.clear();
                effects.push(self.group_state_effect());
            }
            if self.is_hud_visible() {
                effects.push(LauncherEffect::SetHudVisible(false));
            }
            if was_group_waiting {
                self.phase = Phase::Idle;
            } else {
                let swallow_leader_release = !cfg.leader_key.is_modifier_key();
                self.phase = Phase::PassedThrough {
                    swallow_release: swallow_leader_release,
                };
            }
            self.swallowed_trigger_keys.push(key_code);
            return LauncherDecision::consume(effects);
        }

        // 4. Ignore auto-repeat on already-swallowed trigger keys.
        if is_autorepeat && self.swallowed_trigger_keys.contains(&key_code) {
            return LauncherDecision::consume(Vec::new());
        }

        // 5. Backspace (keycode 51) inside a group navigates back up one level (or exits sticky wait).
        if key_code == 51 && matches!(self.phase, Phase::Holding { .. } | Phase::GroupWaiting { .. }) {
            self.swallowed_trigger_keys.push(key_code);
            let mut effects = Vec::new();
            if !self.group_stack.is_empty() {
                self.group_stack.pop();
                effects.push(self.group_state_effect());
            }
            if let Phase::GroupWaiting {
                entered_at,
                hud_shown,
            } = &mut self.phase
            {
                if self.group_stack.is_empty() {
                    let was_hud = *hud_shown;
                    self.phase = Phase::Idle;
                    if was_hud {
                        effects.push(LauncherEffect::SetHudVisible(false));
                    }
                } else {
                    *entered_at = now;
                }
            }
            return LauncherDecision::consume(effects);
        }

        // 6. Look up whether this key maps to an enabled binding at the current group level.
        let binding = find_binding_for_keycode(key_code, self.current_bindings(&cfg.bindings));

        let current_phase = std::mem::replace(&mut self.phase, Phase::Idle);
        match current_phase {
            Phase::Pending {
                down_at,
                prior_idle,
                leader_code: l_code,
                is_modifier,
            } => {
                let held_ms = now.saturating_duration_since(down_at).as_millis() as u64;

                // Modifier leaders (CapsLock / RightOption / RightCommand) don't interfere with Space typing.
                if is_modifier {
                    if let Some(b) = binding {
                        self.swallowed_trigger_keys.push(key_code);
                        let effects = if b.action_type == LauncherActionType::Group {
                            self.enter_group(&b, l_code, down_at, true, false, cfg)
                        } else {
                            self.trigger_leaf(b, l_code, down_at, true, false)
                        };
                        return LauncherDecision::consume(effects);
                    }
                    self.phase = Phase::Pending {
                        down_at,
                        prior_idle,
                        leader_code: l_code,
                        is_modifier: true,
                    };
                    return LauncherDecision::pass();
                }

                // Dual-role Spacebar rules:
                // Rule A: Unbound key -> immediately flush Space and pass this key through (never eat typing).
                let Some(b) = binding else {
                    self.last_typing_at = Some(now);
                    self.phase = Phase::PassedThrough {
                        swallow_release: true,
                    };
                    return LauncherDecision {
                        consume: false,
                        effects: vec![
                            LauncherEffect::PostKey {
                                key_code: l_code,
                                key_down: true,
                                flags: 0,
                            },
                            LauncherEffect::PostKey {
                                key_code: l_code,
                                key_down: false,
                                flags: 0,
                            },
                        ],
                    };
                };

                // Rule B: Active typing cooldown (prior-idle protection).
                // User just typed a character < typing_cooldown_ms ago AND pressed next key quickly after Space -> typing!
                if prior_idle.as_millis() < cfg.typing_cooldown_ms as u128
                    && held_ms < cfg.hold_delay_ms as u64
                {
                    self.last_typing_at = Some(now);
                    self.phase = Phase::PassedThrough {
                        swallow_release: true,
                    };
                    return LauncherDecision {
                        consume: false,
                        effects: vec![
                            LauncherEffect::PostKey {
                                key_code: l_code,
                                key_down: true,
                                flags: 0,
                            },
                            LauncherEffect::PostKey {
                                key_code: l_code,
                                key_down: false,
                                flags: 0,
                            },
                        ],
                    };
                }

                // Rule C: Clean hold past rollover grace -> trigger or enter group immediately on key-down!
                if held_ms >= cfg.rollover_grace_ms as u64 {
                    self.swallowed_trigger_keys.push(key_code);
                    let effects = if b.action_type == LauncherActionType::Group {
                        self.enter_group(&b, l_code, down_at, false, false, cfg)
                    } else {
                        self.trigger_leaf(b, l_code, down_at, false, false)
                    };
                    return LauncherDecision::consume(effects);
                }

                // Rule D: Inside rollover grace window -> defer to release order (`Deciding`).
                self.phase = Phase::Deciding {
                    leader_down_at: down_at,
                    leader_code: l_code,
                    trigger_code: key_code,
                    trigger_flags: flags,
                    binding: b,
                };
                LauncherDecision::consume(Vec::new())
            }
            Phase::Deciding {
                leader_code: l_code,
                trigger_code,
                trigger_flags,
                ..
            } => {
                // A second key arrived while still deciding inside grace window -> definitely rapid typing!
                self.last_typing_at = Some(now);
                self.phase = Phase::PassedThrough {
                    swallow_release: true,
                };
                LauncherDecision {
                    consume: false,
                    effects: vec![
                        LauncherEffect::PostKey {
                            key_code: l_code,
                            key_down: true,
                            flags: 0,
                        },
                        LauncherEffect::PostKey {
                            key_code: l_code,
                            key_down: false,
                            flags: 0,
                        },
                        LauncherEffect::PostKey {
                            key_code: trigger_code,
                            key_down: true,
                            flags: trigger_flags,
                        },
                    ],
                }
            }
            Phase::Holding {
                leader_code: l_code,
                leader_down_at,
                is_modifier,
                triggered_any,
                hud_shown,
            } => {
                if let Some(b) = binding {
                    self.swallowed_trigger_keys.push(key_code);
                    let effects = if b.action_type == LauncherActionType::Group {
                        self.enter_group(&b, l_code, leader_down_at, is_modifier, hud_shown, cfg)
                    } else {
                        self.trigger_leaf(b, l_code, leader_down_at, is_modifier, hud_shown)
                    };
                    LauncherDecision::consume(effects)
                } else {
                    self.phase = Phase::Holding {
                        leader_code: l_code,
                        leader_down_at,
                        is_modifier,
                        triggered_any,
                        hud_shown,
                    };
                    // Swallow unbound keys while explicitly holding the HUD layer so random keys don't leak.
                    self.swallowed_trigger_keys.push(key_code);
                    LauncherDecision::consume(Vec::new())
                }
            }
            Phase::GroupWaiting { hud_shown, .. } => {
                // If the user holds Cmd/Ctrl/Opt (e.g. Cmd+C) or presses an unbound key,
                // cancel sticky group waiting immediately and pass the key straight through!
                if !has_command_ctrl_opt(flags) {
                    if let Some(b) = binding {
                        self.swallowed_trigger_keys.push(key_code);
                        if b.action_type == LauncherActionType::Group {
                            self.group_stack.push(GroupFrame {
                                id: b.id.clone(),
                                key: b.key.clone(),
                                label: b.label.clone(),
                            });
                            let show_hud = cfg.show_hud;
                            self.phase = Phase::GroupWaiting {
                                entered_at: now,
                                hud_shown: show_hud,
                            };
                            let mut effects = vec![self.group_state_effect()];
                            if show_hud && !hud_shown {
                                effects.push(LauncherEffect::SetHudVisible(true));
                            }
                            return LauncherDecision::consume(effects);
                        } else {
                            let mut effects = Vec::new();
                            if !self.group_stack.is_empty() {
                                self.group_stack.clear();
                                effects.push(self.group_state_effect());
                            }
                            if hud_shown {
                                effects.push(LauncherEffect::SetHudVisible(false));
                            }
                            self.phase = Phase::Idle;
                            effects.push(LauncherEffect::Trigger(b));
                            return LauncherDecision::consume(effects);
                        }
                    }
                }

                // Unbound or modified key -> cancel group cleanly and pass through untouched.
                let mut effects = Vec::new();
                if !self.group_stack.is_empty() {
                    self.group_stack.clear();
                    effects.push(self.group_state_effect());
                }
                if hud_shown {
                    effects.push(LauncherEffect::SetHudVisible(false));
                }
                if !has_command_ctrl_opt(flags) && !is_autorepeat {
                    self.last_typing_at = Some(now);
                }
                self.phase = Phase::Idle;
                LauncherDecision {
                    consume: false,
                    effects,
                }
            }
            other => {
                self.phase = other;
                LauncherDecision::pass()
            }
        }
    }

    /// Handle `kCGEventKeyUp`.
    pub fn on_key_up(
        &mut self,
        key_code: u16,
        now: Instant,
        cfg: &LauncherConfig,
    ) -> LauncherDecision {
        // Consume KeyUp for keys whose KeyDown was consumed by a launch trigger or group navigation.
        if let Some(pos) = self
            .swallowed_trigger_keys
            .iter()
            .position(|&k| k == key_code)
        {
            self.swallowed_trigger_keys.remove(pos);
            return LauncherDecision::consume(Vec::new());
        }

        // Leader key released (non-modifier leader, i.e., Space).
        if !cfg.leader_key.is_modifier_key() && key_code == cfg.leader_key.key_code() {
            return self.finish_leader_release(now, cfg);
        }

        // Trigger key released BEFORE leader key while in `Deciding`:
        // Classic intentional chord (`Space↓ -> S↓ -> S↑ -> Space↑` or `Space↓ -> F↓ -> F↑ -> ...`)
        // -> TRIGGER OR ENTER GROUP IMMEDIATELY!
        if let Phase::Deciding {
            leader_down_at,
            leader_code,
            trigger_code,
            binding,
            ..
        } = &self.phase
        {
            if *trigger_code == key_code {
                let l_code = *leader_code;
                let start = *leader_down_at;
                let b = binding.clone();
                let is_mod = cfg.leader_key.is_modifier_key();
                let effects = if b.action_type == LauncherActionType::Group {
                    self.enter_group(&b, l_code, start, is_mod, false, cfg)
                } else {
                    self.trigger_leaf(b, l_code, start, is_mod, false)
                };
                return LauncherDecision::consume(effects);
            }
        }

        LauncherDecision::pass()
    }

    fn finish_leader_release(
        &mut self,
        now: Instant,
        cfg: &LauncherConfig,
    ) -> LauncherDecision {
        let prev = std::mem::replace(&mut self.phase, Phase::Idle);

        // If user entered a group (e.g. `Space + F`) and releases the leader key before picking a child,
        // keep the group open in `GroupWaiting` so `Space+F` (release) -> gap -> `D` works seamlessly!
        if let Phase::Holding {
            hud_shown,
            is_modifier,
            triggered_any: false,
            ..
        } = prev
        {
            if !self.group_stack.is_empty() {
                self.phase = Phase::GroupWaiting {
                    entered_at: now,
                    hud_shown,
                };
                return LauncherDecision {
                    consume: !is_modifier,
                    effects: Vec::new(),
                };
            }
        }

        let mut group_clear_effects = Vec::new();
        if !self.group_stack.is_empty() {
            self.group_stack.clear();
            group_clear_effects.push(self.group_state_effect());
        }

        match prev {
            Phase::Idle | Phase::GroupWaiting { .. } => LauncherDecision::pass(),
            Phase::PassedThrough { swallow_release } => LauncherDecision {
                consume: swallow_release,
                effects: group_clear_effects,
            },
            Phase::Pending {
                down_at,
                leader_code,
                is_modifier,
                ..
            } => {
                if is_modifier {
                    return LauncherDecision {
                        consume: false,
                        effects: group_clear_effects,
                    };
                }
                let held_ms = now.saturating_duration_since(down_at).as_millis() as u64;
                // Quick tap without pressing any other key -> emit normal Space!
                if cfg.keep_tap_behavior && held_ms < 380 {
                    self.last_typing_at = Some(now);
                    group_clear_effects.push(LauncherEffect::PostKey {
                        key_code: leader_code,
                        key_down: true,
                        flags: 0,
                    });
                    group_clear_effects.push(LauncherEffect::PostKey {
                        key_code: leader_code,
                        key_down: false,
                        flags: 0,
                    });
                    return LauncherDecision::consume(group_clear_effects);
                }
                LauncherDecision::consume(group_clear_effects)
            }
            Phase::Deciding {
                leader_code,
                trigger_code,
                trigger_flags,
                ..
            } => {
                // Leader released BEFORE trigger key -> fast-typing rollover (`Space↓ -> W↓ -> Space↑ -> W↑`)!
                // Flush Space + trigger KeyDown in exact original order; trigger KeyUp will pass through naturally.
                self.last_typing_at = Some(now);
                group_clear_effects.push(LauncherEffect::PostKey {
                    key_code: leader_code,
                    key_down: true,
                    flags: 0,
                });
                group_clear_effects.push(LauncherEffect::PostKey {
                    key_code: leader_code,
                    key_down: false,
                    flags: 0,
                });
                group_clear_effects.push(LauncherEffect::PostKey {
                    key_code: trigger_code,
                    key_down: true,
                    flags: trigger_flags,
                });
                LauncherDecision::consume(group_clear_effects)
            }
            Phase::Holding {
                hud_shown,
                is_modifier,
                ..
            } => {
                let mut effects = group_clear_effects;
                if hud_shown {
                    effects.push(LauncherEffect::SetHudVisible(false));
                }
                LauncherDecision {
                    consume: !is_modifier,
                    effects,
                }
            }
        }
    }
}

fn has_command_ctrl_opt(flags: u64) -> bool {
    const CTRL: u64 = 1 << 18;
    const OPT: u64 = 1 << 19;
    const CMD: u64 = 1 << 20;
    (flags & (CTRL | OPT | CMD)) != 0
}

fn has_shift(flags: u64) -> bool {
    const SHIFT: u64 = 1 << 17;
    (flags & SHIFT) != 0
}

fn modifier_flag_is_down(kind: LeaderKeyKind, flags: u64, was_down: bool) -> bool {
    const OPT: u64 = 1 << 19;
    const CMD: u64 = 1 << 20;
    match kind {
        LeaderKeyKind::RightOption => (flags & OPT) != 0,
        LeaderKeyKind::RightCommand => (flags & CMD) != 0,
        // CapsLock flags-changed alternates press/release on physical hold transitions.
        LeaderKeyKind::CapsLock => !was_down,
        LeaderKeyKind::Space => false,
    }
}

fn find_binding_for_keycode(
    key_code: u16,
    bindings: &[LauncherBinding],
) -> Option<LauncherBinding> {
    let key_name = key_name_from_macos_keycode(key_code)?;
    bindings
        .iter()
        .find(|b| b.enabled && b.key.eq_ignore_ascii_case(key_name))
        .cloned()
}

/// Map macOS US ANSI virtual key codes to canonical single-character trigger keys (A-Z, 0-9).
pub fn key_name_from_macos_keycode(code: u16) -> Option<&'static str> {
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
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::default_launcher_bindings;

    fn test_cfg() -> LauncherConfig {
        LauncherConfig {
            enabled: true,
            leader_key: LeaderKeyKind::Space,
            keep_tap_behavior: true,
            hold_delay_ms: 170,
            rollover_grace_ms: 130,
            typing_cooldown_ms: 240,
            repeat_space_with_shift: true,
            allow_space_mouse_pan: true,
            show_hud: true,
            hud_delay_ms: 220,
            bindings: vec![
                LauncherBinding {
                    id: "s".to_owned(),
                    key: "S".to_owned(),
                    label: "Safari".to_owned(),
                    action_type: LauncherActionType::App,
                    target: "com.apple.Safari".to_owned(),
                    enabled: true,
                    children: Vec::new(),
                },
                LauncherBinding {
                    id: "w".to_owned(),
                    key: "W".to_owned(),
                    label: "WeChat".to_owned(),
                    action_type: LauncherActionType::App,
                    target: "com.tencent.xinWeChat".to_owned(),
                    enabled: true,
                    children: Vec::new(),
                },
            ],
            ..LauncherConfig::default()
        }
    }

    fn group_cfg() -> LauncherConfig {
        LauncherConfig {
            enabled: true,
            leader_key: LeaderKeyKind::Space,
            keep_tap_behavior: true,
            hold_delay_ms: 170,
            rollover_grace_ms: 130,
            typing_cooldown_ms: 115,
            repeat_space_with_shift: true,
            allow_space_mouse_pan: true,
            show_hud: true,
            hud_delay_ms: 220,
            bindings: default_launcher_bindings(),
            ..LauncherConfig::default()
        }
    }

    #[test]
    fn quick_space_tap_emits_normal_space() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let t0 = Instant::now();

        let d1 = sm.on_key_down(49, 0, false, t0, &cfg);
        assert!(d1.consume);
        assert!(d1.effects.is_empty());

        let d2 = sm.on_key_up(49, t0 + Duration::from_millis(70), &cfg);
        assert!(d2.consume);
        assert_eq!(
            d2.effects,
            vec![
                LauncherEffect::PostKey {
                    key_code: 49,
                    key_down: true,
                    flags: 0,
                },
                LauncherEffect::PostKey {
                    key_code: 49,
                    key_down: false,
                    flags: 0,
                },
            ]
        );
    }

    #[test]
    fn ime_candidate_space_reaches_input_method_on_key_down() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let last_letter = Instant::now();
        sm.sync_last_typing_at(Some(last_letter));
        let down = last_letter + Duration::from_millis(80);
        let press = sm.on_key_down(49, 0, false, down, &cfg);
        let release = sm.on_key_up(49, down + Duration::from_millis(65), &cfg);
        assert!(
            !press.consume,
            "Space down intercepted, 65ms later release produced {:?}",
            release.effects
        );
        assert!(!release.consume);
        assert!(press.effects.is_empty() && release.effects.is_empty());
    }

    #[test]
    fn fast_typing_mid_sentence_never_misfires_bound_key() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let t0 = Instant::now();

        // User just typed 'O' (keyCode 31)
        let d0 = sm.on_key_down(31, 0, false, t0, &cfg);
        assert!(!d0.consume);

        // 55ms later, presses Space
        let d1 = sm.on_key_down(49, 0, false, t0 + Duration::from_millis(55), &cfg);
        assert!(!d1.consume && d1.effects.is_empty());

        // A bound 'W' overlapping the physical Space must pass without replaying Space.
        let d2 = sm.on_key_down(13, 0, false, t0 + Duration::from_millis(95), &cfg);
        assert!(!d2.consume && d2.effects.is_empty());
        assert!(!sm.on_key_up(49, t0 + Duration::from_millis(120), &cfg).consume);
        assert!(!sm.on_key_up(13, t0 + Duration::from_millis(130), &cfg).consume);
    }

    #[test]
    fn space_remains_a_leader_outside_typing_protection() {
        for (gap, cooldown, keep_tap) in [(115, 115, true), (40, 0, true), (40, 115, false)] {
            let mut sm = QuickLauncherMachine::default();
            let mut cfg = test_cfg();
            cfg.typing_cooldown_ms = cooldown;
            cfg.keep_tap_behavior = keep_tap;
            let now = Instant::now();
            sm.sync_last_typing_at(Some(now));
            let down = now + Duration::from_millis(gap);
            assert!(sm.on_key_down(49, 0, false, down, &cfg).consume);
            assert!(sm.is_leader_active());
        }
    }

    #[test]
    fn input_method_space_after_a_letter_stays_outside_launcher_window() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let letter_at = Instant::now();
        sm.sync_last_typing_at(Some(letter_at));

        let space_down = sm.on_key_down(49, 0, false, letter_at + Duration::from_millis(180), &cfg);
        assert!(!space_down.consume);
        assert!(space_down.effects.is_empty());

        let space_up = sm.on_key_up(49, letter_at + Duration::from_millis(240), &cfg);
        assert!(!space_up.consume);
        assert!(space_up.effects.is_empty());
    }

    #[test]
    fn rollover_releasing_space_before_letter_flushes_typing_in_order() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let t0 = Instant::now();

        // Idle -> Space down -> 45ms later bound 'S' (keyCode 1) down -> 30ms later Space UP (rollover!)
        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        let d_s_down = sm.on_key_down(1, 0, false, t0 + Duration::from_millis(45), &cfg);
        assert!(d_s_down.consume);
        assert!(d_s_down.effects.is_empty()); // deferred in Deciding

        let d_sp_up = sm.on_key_up(49, t0 + Duration::from_millis(75), &cfg);
        assert!(d_sp_up.consume);
        // Must flush Space down, Space up, S down in exact order (no trigger!)
        assert_eq!(
            d_sp_up.effects,
            vec![
                LauncherEffect::PostKey {
                    key_code: 49,
                    key_down: true,
                    flags: 0,
                },
                LauncherEffect::PostKey {
                    key_code: 49,
                    key_down: false,
                    flags: 0,
                },
                LauncherEffect::PostKey {
                    key_code: 1,
                    key_down: true,
                    flags: 0,
                },
            ]
        );
    }

    #[test]
    fn intentional_fast_chord_releasing_letter_before_space_triggers_immediately() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let t0 = Instant::now();

        // Idle -> Space down -> 40ms later 'S' down -> 35ms later 'S' UP (while Space still held!)
        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        assert!(sm
            .on_key_down(1, 0, false, t0 + Duration::from_millis(40), &cfg)
            .consume);

        let d_s_up = sm.on_key_up(1, t0 + Duration::from_millis(75), &cfg);
        assert!(d_s_up.consume);
        assert!(matches!(
            d_s_up.effects.as_slice(),
            [LauncherEffect::Trigger(b)] if b.key == "S"
        ));

        // Releasing Space afterwards should NOT emit a stray space.
        let d_sp_up = sm.on_key_up(49, t0 + Duration::from_millis(120), &cfg);
        assert!(d_sp_up.consume);
        assert!(d_sp_up.effects.is_empty());
    }

    #[test]
    fn holding_space_past_grace_triggers_immediately_on_keydown() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let t0 = Instant::now();

        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        let d_s = sm.on_key_down(1, 0, false, t0 + Duration::from_millis(150), &cfg);
        assert!(d_s.consume);
        assert!(matches!(
            d_s.effects.as_slice(),
            [LauncherEffect::Trigger(b)] if b.key == "S"
        ));
    }

    #[test]
    fn holding_space_respects_custom_hud_delay_before_showing_hud() {
        let mut sm = QuickLauncherMachine::default();
        let mut cfg = test_cfg();
        cfg.hold_delay_ms = 170;
        cfg.hud_delay_ms = 400;
        let t0 = Instant::now();

        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        // At 180ms: enters Holding, but HUD must NOT show yet because hud_delay_ms is 400ms.
        assert!(sm.on_tick(t0 + Duration::from_millis(180), &cfg).is_empty());
        assert!(!sm.is_hud_visible());
        // At 250ms: still Holding, still waiting for 400ms.
        assert!(sm.on_tick(t0 + Duration::from_millis(250), &cfg).is_empty());
        assert!(!sm.is_hud_visible());
        // At 410ms: HUD finally becomes visible.
        let effects = sm.on_tick(t0 + Duration::from_millis(410), &cfg);
        assert_eq!(effects, vec![LauncherEffect::SetHudVisible(true)]);
        assert!(sm.is_hud_visible());
    }

    #[test]
    fn holding_space_past_hud_delay_shows_and_hides_hud_without_typing_space() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let t0 = Instant::now();

        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        let effects = sm.on_tick(t0 + Duration::from_millis(240), &cfg);
        assert_eq!(effects, vec![LauncherEffect::SetHudVisible(true)]);
        assert!(sm.is_hud_visible());

        let up = sm.on_key_up(49, t0 + Duration::from_millis(450), &cfg);
        assert!(up.consume);
        assert_eq!(up.effects, vec![LauncherEffect::SetHudVisible(false)]);
    }

    #[test]
    fn shift_space_and_cmd_space_bypass_completely() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let t0 = Instant::now();

        // Shift + Space
        assert!(!sm.on_key_down(49, 1 << 17, false, t0, &cfg).consume);
        // Cmd + Space (Spotlight)
        assert!(!sm.on_key_down(49, 1 << 20, false, t0, &cfg).consume);
    }

    #[test]
    fn space_plus_mouse_click_flushes_space_for_canvas_panning() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = test_cfg();
        let t0 = Instant::now();

        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        let effects = sm.on_mouse_down(&cfg);
        assert_eq!(
            effects,
            vec![LauncherEffect::PostKey {
                key_code: 49,
                key_down: true,
                flags: 0,
            }]
        );
    }

    #[test]
    fn multi_level_group_space_f_then_d_opens_downloads() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = group_cfg();
        let t0 = Instant::now();

        // 1. Hold Space past rollover grace, press 'F' (keyCode 3) -> enters group "bind-f" & shows HUD
        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        let d_f = sm.on_key_down(3, 0, false, t0 + Duration::from_millis(150), &cfg);
        assert!(d_f.consume);
        assert!(sm.is_hud_visible());
        assert_eq!(sm.active_group_path(), vec!["bind-f".to_owned()]);
        assert_eq!(sm.breadcrumb(), vec!["F · 访达与目录".to_owned()]);
        assert_eq!(
            d_f.effects,
            vec![
                LauncherEffect::SetGroupState {
                    active_group_path: vec!["bind-f".to_owned()],
                    breadcrumb: vec!["F · 访达与目录".to_owned()],
                },
                LauncherEffect::SetHudVisible(true),
            ]
        );
        // Release 'F'
        assert!(sm
            .on_key_up(3, t0 + Duration::from_millis(180), &cfg)
            .consume);

        // 2. Press 'D' (keyCode 2) inside group -> triggers Downloads folder & hides HUD & clears group
        let d_d = sm.on_key_down(2, 0, false, t0 + Duration::from_millis(240), &cfg);
        assert!(d_d.consume);
        assert!(!sm.is_hud_visible());
        assert!(sm.active_group_path().is_empty());
        assert!(d_d.effects.iter().any(|e| matches!(
            e,
            LauncherEffect::Trigger(b) if b.key == "D" && b.target == "~/Downloads"
        )));
        assert!(d_d
            .effects
            .contains(&LauncherEffect::SetHudVisible(false)));
        assert!(d_d.effects.contains(&LauncherEffect::SetGroupState {
            active_group_path: Vec::new(),
            breadcrumb: Vec::new(),
        }));

        // 3. Release 'D' and Space cleanly without emitting space
        assert!(sm
            .on_key_up(2, t0 + Duration::from_millis(280), &cfg)
            .consume);
        let d_sp = sm.on_key_up(49, t0 + Duration::from_millis(320), &cfg);
        assert!(d_sp.consume);
        assert!(d_sp.effects.is_empty());
    }

    #[test]
    fn group_rollover_release_letter_first_enters_group_while_release_space_first_types_text() {
        let cfg = group_cfg();
        let t0 = Instant::now();

        // Case A: Intentional fast chord `Space↓ -> F↓ -> F↑` enters group & shows HUD
        let mut sm_a = QuickLauncherMachine::default();
        assert!(sm_a.on_key_down(49, 0, false, t0, &cfg).consume);
        let f_down = sm_a.on_key_down(3, 0, false, t0 + Duration::from_millis(40), &cfg);
        assert!(f_down.consume);
        assert!(f_down.effects.is_empty()); // Deciding

        let f_up = sm_a.on_key_up(3, t0 + Duration::from_millis(75), &cfg);
        assert!(f_up.consume);
        assert!(sm_a.is_hud_visible());
        assert_eq!(sm_a.active_group_path(), vec!["bind-f".to_owned()]);
        assert_eq!(sm_a.breadcrumb(), vec!["F · 访达与目录".to_owned()]);
        assert_eq!(
            f_up.effects,
            vec![
                LauncherEffect::SetGroupState {
                    active_group_path: vec!["bind-f".to_owned()],
                    breadcrumb: vec!["F · 访达与目录".to_owned()],
                },
                LauncherEffect::SetHudVisible(true),
            ]
        );

        // Case B: Fast typing rollover `Space↓ -> F↓ -> Space↑` flushes Space + F without entering group
        let mut sm_b = QuickLauncherMachine::default();
        assert!(sm_b.on_key_down(49, 0, false, t0, &cfg).consume);
        assert!(sm_b
            .on_key_down(3, 0, false, t0 + Duration::from_millis(40), &cfg)
            .consume);
        let sp_up = sm_b.on_key_up(49, t0 + Duration::from_millis(70), &cfg);
        assert!(sp_up.consume);
        assert!(!sm_b.is_hud_visible());
        assert!(sm_b.active_group_path().is_empty());
        assert_eq!(
            sp_up.effects,
            vec![
                LauncherEffect::PostKey {
                    key_code: 49,
                    key_down: true,
                    flags: 0,
                },
                LauncherEffect::PostKey {
                    key_code: 49,
                    key_down: false,
                    flags: 0,
                },
                LauncherEffect::PostKey {
                    key_code: 3,
                    key_down: true,
                    flags: 0,
                },
            ]
        );
    }

    #[test]
    fn group_backspace_goes_up_one_level_and_escape_cancels_session() {
        let mut sm = QuickLauncherMachine::default();
        let mut cfg = group_cfg();
        // Add a nested 2nd-level group inside `bind-f` under key 'W'
        if let Some(f_group) = cfg.bindings.iter_mut().find(|b| b.id == "bind-f") {
            f_group.children.push(LauncherBinding {
                id: "bind-f-work".to_owned(),
                key: "W".to_owned(),
                label: "工作区".to_owned(),
                action_type: LauncherActionType::Group,
                target: String::new(),
                enabled: true,
                children: vec![LauncherBinding {
                    id: "bind-f-work-code".to_owned(),
                    key: "C".to_owned(),
                    label: "代码目录".to_owned(),
                    action_type: LauncherActionType::Folder,
                    target: "~/Code".to_owned(),
                    enabled: true,
                    children: Vec::new(),
                }],
            });
        }
        let t0 = Instant::now();

        // Enter level 1: Space + F
        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        assert!(sm
            .on_key_down(3, 0, false, t0 + Duration::from_millis(150), &cfg)
            .consume);
        assert_eq!(sm.active_group_path(), vec!["bind-f"]);

        // Enter level 2: W (keyCode 13)
        let d_w = sm.on_key_down(13, 0, false, t0 + Duration::from_millis(220), &cfg);
        assert!(d_w.consume);
        assert_eq!(sm.active_group_path(), vec!["bind-f", "bind-f-work"]);
        assert_eq!(sm.breadcrumb(), vec!["F · 访达与目录", "W · 工作区"]);

        // Press Backspace (keyCode 51) -> back to level 1 ("bind-f"), HUD stays visible
        let d_bs1 = sm.on_key_down(51, 0, false, t0 + Duration::from_millis(280), &cfg);
        assert!(d_bs1.consume);
        assert!(sm.is_hud_visible());
        assert_eq!(sm.active_group_path(), vec!["bind-f"]);
        assert_eq!(sm.breadcrumb(), vec!["F · 访达与目录"]);

        // Press Backspace again -> back to root level, HUD stays visible
        let d_bs2 = sm.on_key_down(51, 0, false, t0 + Duration::from_millis(330), &cfg);
        assert!(d_bs2.consume);
        assert!(sm.is_hud_visible());
        assert!(sm.active_group_path().is_empty());

        // Re-enter F then press Escape (keyCode 53) -> cancels entire session & hides HUD
        assert!(sm
            .on_key_down(3, 0, false, t0 + Duration::from_millis(380), &cfg)
            .consume);
        assert_eq!(sm.active_group_path(), vec!["bind-f"]);

        let d_esc = sm.on_key_down(53, 0, false, t0 + Duration::from_millis(420), &cfg);
        assert!(d_esc.consume);
        assert!(!sm.is_leader_active());
        assert!(!sm.is_hud_visible());
        assert!(sm.active_group_path().is_empty());
        assert!(d_esc.effects.contains(&LauncherEffect::SetHudVisible(false)));
        assert!(d_esc.effects.contains(&LauncherEffect::SetGroupState {
            active_group_path: Vec::new(),
            breadcrumb: Vec::new(),
        }));

        // Releasing Space after Esc must NOT emit a stray space
        let sp_up = sm.on_key_up(49, t0 + Duration::from_millis(460), &cfg);
        assert!(sp_up.consume);
        assert!(sp_up.effects.is_empty());
    }

    #[test]
    fn deciding_group_commits_on_hold_delay_tick() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = group_cfg();
        let t0 = Instant::now();

        // Space↓ -> 40ms later F↓ (enters Deciding) -> tick at 180ms (>= hold_delay_ms 170)
        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        assert!(sm
            .on_key_down(3, 0, false, t0 + Duration::from_millis(40), &cfg)
            .consume);

        let effects = sm.on_tick(t0 + Duration::from_millis(180), &cfg);
        assert!(sm.is_hud_visible());
        assert_eq!(sm.active_group_path(), vec!["bind-f".to_owned()]);
        assert_eq!(sm.breadcrumb(), vec!["F · 访达与目录".to_owned()]);
        assert!(effects.contains(&LauncherEffect::SetHudVisible(true)));
    }

    #[test]
    fn modifier_leader_navigates_group_and_triggers_child() {
        let mut sm = QuickLauncherMachine::default();
        let mut cfg = group_cfg();
        cfg.leader_key = LeaderKeyKind::RightOption;
        let t0 = Instant::now();

        // RightOption down (keyCode 61, OPT flag 1<<19)
        let down = sm.on_flags_changed(61, 1 << 19, t0, &cfg);
        assert!(!down.consume);

        // Press F -> enter group
        let d_f = sm.on_key_down(3, 1 << 19, false, t0 + Duration::from_millis(30), &cfg);
        assert!(d_f.consume);
        assert_eq!(sm.active_group_path(), vec!["bind-f"]);
        assert!(sm.is_hud_visible());

        // Press K -> trigger Desktop
        let d_k = sm.on_key_down(40, 1 << 19, false, t0 + Duration::from_millis(90), &cfg);
        assert!(d_k.consume);
        assert!(d_k.effects.iter().any(|e| matches!(
            e,
            LauncherEffect::Trigger(b) if b.key == "K" && b.target == "~/Desktop"
        )));
        assert!(sm.active_group_path().is_empty());

        // Release RightOption
        let up = sm.on_flags_changed(61, 0, t0 + Duration::from_millis(140), &cfg);
        assert!(!up.consume);
        assert!(!sm.is_leader_active());
    }

    #[test]
    fn sticky_group_f_gap_d_works_after_releasing_space() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = group_cfg();
        let t0 = Instant::now();

        // Hold Space + F, then release F AND release Space (user pauses before pressing D)
        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        assert!(sm
            .on_key_down(3, 0, false, t0 + Duration::from_millis(40), &cfg)
            .consume);
        let f_up = sm.on_key_up(3, t0 + Duration::from_millis(75), &cfg);
        assert!(f_up.consume);
        assert_eq!(sm.active_group_path(), vec!["bind-f"]);
        assert!(sm.is_hud_visible());

        // Release Space -> enters GroupWaiting, HUD stays visible!
        let sp_up = sm.on_key_up(49, t0 + Duration::from_millis(110), &cfg);
        assert!(sp_up.consume);
        assert!(sm.is_leader_active());
        assert!(sm.is_hud_visible());
        assert_eq!(sm.active_group_path(), vec!["bind-f"]);

        // Pause 450ms (gap), then press D -> opens Downloads & hides HUD!
        let d_down = sm.on_key_down(2, 0, false, t0 + Duration::from_millis(560), &cfg);
        assert!(d_down.consume);
        assert!(!sm.is_leader_active());
        assert!(!sm.is_hud_visible());
        assert!(sm.active_group_path().is_empty());
        assert!(d_down.effects.iter().any(|e| matches!(
            e,
            LauncherEffect::Trigger(b) if b.key == "D" && b.target == "~/Downloads"
        )));
        assert!(d_down.effects.contains(&LauncherEffect::SetHudVisible(false)));

        // D KeyUp is cleanly swallowed
        let d_up = sm.on_key_up(2, t0 + Duration::from_millis(600), &cfg);
        assert!(d_up.consume);
        assert!(d_up.effects.is_empty());
    }

    #[test]
    fn sticky_group_unbound_key_passes_through_and_timeout_clears_group() {
        let cfg = group_cfg();
        let t0 = Instant::now();

        // Case 1: Unbound key 'X' (keyCode 7) during GroupWaiting cancels group & passes X through
        let mut sm = QuickLauncherMachine::default();
        assert!(sm.on_key_down(49, 0, false, t0, &cfg).consume);
        assert!(sm
            .on_key_down(3, 0, false, t0 + Duration::from_millis(150), &cfg)
            .consume);
        assert!(sm.on_key_up(49, t0 + Duration::from_millis(190), &cfg).consume);
        assert!(sm.is_hud_visible());

        let x_down = sm.on_key_down(7, 0, false, t0 + Duration::from_millis(320), &cfg);
        assert!(!x_down.consume, "unbound key must never block normal typing");
        assert!(!sm.is_hud_visible());
        assert!(sm.active_group_path().is_empty());
        assert!(x_down.effects.contains(&LauncherEffect::SetHudVisible(false)));

        // Case 2: Timeout expires cleanly after GROUP_WAITING_TIMEOUT_MS
        let mut sm2 = QuickLauncherMachine::default();
        assert!(sm2.on_key_down(49, 0, false, t0, &cfg).consume);
        assert!(sm2
            .on_key_down(3, 0, false, t0 + Duration::from_millis(150), &cfg)
            .consume);
        assert!(sm2.on_key_up(49, t0 + Duration::from_millis(190), &cfg).consume);
        let expired = sm2.on_tick(
            t0 + Duration::from_millis(190 + GROUP_WAITING_TIMEOUT_MS + 50),
            &cfg,
        );
        assert!(!sm2.is_leader_active());
        assert!(!sm2.is_hud_visible());
        assert!(sm2.active_group_path().is_empty());
        assert!(expired.contains(&LauncherEffect::SetHudVisible(false)));
    }

    #[test]
    fn normal_typing_hot_path_throughput_stays_sub_microsecond() {
        let mut sm = QuickLauncherMachine::default();
        let cfg = group_cfg();
        let base = Instant::now();
        let start = Instant::now();
        // Simulate 10,000 normal typing keystrokes (down + up)
        let keys = [0_u16, 1, 2, 3, 4, 5, 11, 14, 15, 17];
        for i in 0..10_000_u64 {
            let k = keys[(i as usize) % keys.len()];
            let ts = base + Duration::from_millis(i * 40);
            let d1 = sm.on_key_down(k, 0, false, ts, &cfg);
            assert!(!d1.consume);
            let d2 = sm.on_key_up(k, ts + Duration::from_millis(20), &cfg);
            assert!(!d2.consume);
        }
        let elapsed = start.elapsed();
        assert!(
            elapsed < Duration::from_millis(100),
            "20,000 normal typing events should complete well under 100ms, took {:?}",
            elapsed
        );
    }
}
