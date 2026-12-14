'use strict';

const DEFAULTS = Object.freeze({
  minLeadMinutes: 180,
  closeBeforeMinutes: 120,
  minDecisionMinutes: 30,
  cycleOverrideMinutes: null
});

function readPositiveInteger(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function readMatchScheduleConfig(env = {}) {
  const overrideValue = env.MATCH_CYCLE_OVERRIDE_MINUTES;
  const override = overrideValue === undefined || overrideValue === null || overrideValue === ''
    ? null
    : readPositiveInteger(overrideValue, null);
  return {
    minLeadMinutes: readPositiveInteger(env.MATCH_MIN_LEAD_MINUTES, DEFAULTS.minLeadMinutes),
    closeBeforeMinutes: readPositiveInteger(env.MATCH_CLOSE_BEFORE_MINUTES, DEFAULTS.closeBeforeMinutes),
    minDecisionMinutes: readPositiveInteger(
      env.MATCH_MIN_DECISION_MINUTES,
      DEFAULTS.minDecisionMinutes
    ),
    cycleOverrideMinutes: override
  };
}

function readExpirySweepInterval(env = {}) {
  const raw = env.MATCH_EXPIRY_SWEEP_INTERVAL_MS;
  if (raw === undefined || raw === null || raw === '') return 15_000;
  const interval = Number(raw);
  if (!Number.isInteger(interval) || interval < 1_000 || interval > 20_000) {
    throw new RangeError('MATCH_EXPIRY_SWEEP_INTERVAL_MS must be between 1000 and 20000.');
  }
  return interval;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function calculateMatchSchedule(slotStartMs, nowMs, config) {
  if (!Number.isFinite(slotStartMs) || !Number.isFinite(nowMs)) {
    throw new TypeError('Match schedule requires valid timestamps.');
  }
  const hardStopMs = slotStartMs - config.closeBeforeMinutes * 60_000;
  const searchableMs = hardStopMs - nowMs;
  const leadRemainingMs = slotStartMs - nowMs;
  const canStart = leadRemainingMs >= config.minLeadMinutes * 60_000
    && searchableMs > 0;
  if (!canStart) {
    return {
      canStart: false,
      hardStopMs,
      searchableMs,
      cycleOneMs: 0,
      decisionMs: 0,
      cycleTwoMs: 0
    };
  }

  const override = config.cycleOverrideMinutes;
  const cycleOneMs = override === null
    ? clamp(searchableMs * 0.40, 10 * 60_000, 72 * 60 * 60_000)
    : override * 60_000;
  const minDecisionMs = (config.minDecisionMinutes ?? DEFAULTS.minDecisionMinutes) * 60_000;
  const requestedDecisionMs = override === null
    ? clamp(
      searchableMs * 0.10,
      minDecisionMs,
      6 * 60 * 60_000
    )
    : override * 60_000;

  const cycleOneEndMs = Math.min(nowMs + cycleOneMs, hardStopMs);
  const remainingBeforeHardStop = hardStopMs - cycleOneEndMs;
  const canRelax = remainingBeforeHardStop >= 10 * 60_000;
  const decisionMs = canRelax
    ? Math.min(requestedDecisionMs, remainingBeforeHardStop)
    : 0;
  const decisionEndMs = canRelax
    ? cycleOneEndMs + decisionMs
    : null;

  return {
    canStart,
    canRelax,
    hardStopMs,
    searchableMs,
    cycleOneMs: cycleOneEndMs - nowMs,
    decisionMs: decisionEndMs === null ? 0 : decisionEndMs - cycleOneEndMs,
    cycleTwoMs: hardStopMs - nowMs,
    cycleOneEndMs,
    decisionEndMs
  };
}

function calculateStoredDecisionWindow({ slotStartMs, cycleStartedMs, cycleEndMs, nowMs, config }) {
  const hardStopMs = slotStartMs - config.closeBeforeMinutes * 60_000;
  const searchableMs = hardStopMs - cycleStartedMs;
  if (hardStopMs - cycleEndMs < 10 * 60_000) {
    return { canRelax: false, decisionEndMs: null, hardStopMs };
  }
  const override = config.cycleOverrideMinutes;
  const minDecisionMs = (config.minDecisionMinutes ?? DEFAULTS.minDecisionMinutes) * 60_000;
  const requestedDecisionMs = override === null
    ? clamp(
      searchableMs * 0.10,
      minDecisionMs,
      6 * 60 * 60_000
    )
    : override * 60_000;
  const remainingMs = hardStopMs - cycleEndMs;
  const decisionEndMs = cycleEndMs + Math.min(requestedDecisionMs, remainingMs);
  return {
    canRelax: decisionEndMs > nowMs,
    decisionEndMs,
    hardStopMs
  };
}

module.exports = {
  DEFAULTS,
  readMatchScheduleConfig,
  readExpirySweepInterval,
  calculateMatchSchedule,
  calculateStoredDecisionWindow
};
