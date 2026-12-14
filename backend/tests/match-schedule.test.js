'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  readMatchScheduleConfig,
  readExpirySweepInterval,
  calculateMatchSchedule,
  calculateStoredDecisionWindow
} = require('../src/matchmaking/match-schedule');

test('match schedule enforces 180-minute lead and 120-minute hard stop', () => {
  const config = readMatchScheduleConfig({});
  const now = Date.parse('2026-12-12T10:00:00+07:00');

  const eightDays = calculateMatchSchedule(now + 8 * 24 * 60 * 60_000, now, config);
  assert.equal(eightDays.canStart, true);
  assert.equal(eightDays.cycleOneMs, 72 * 60 * 60_000);

  const threeHours = calculateMatchSchedule(now + 3 * 60 * 60_000, now, config);
  assert.equal(threeHours.canStart, true);

  const twoHours59 = calculateMatchSchedule(now + (2 * 60 + 59) * 60_000, now, config);
  assert.equal(twoHours59.canStart, false);
});

test('40-minute lead is blocked while 3 hours is allowed', () => {
  const config = readMatchScheduleConfig({});
  const now = Date.parse('2026-12-12T10:00:00+07:00');
  assert.equal(calculateMatchSchedule(now + 40 * 60_000, now, config).canStart, false);
  assert.equal(calculateMatchSchedule(now + 3 * 60 * 60_000, now, config).canStart, true);
});

test('override makes first cycle, decision and second cycle bounded by hard stop', () => {
  const config = readMatchScheduleConfig({ MATCH_CYCLE_OVERRIDE_MINUTES: '5' });
  const now = Date.parse('2026-12-12T10:00:00+07:00');
  const schedule = calculateMatchSchedule(now + 8 * 60 * 60_000, now, config);
  assert.equal(schedule.cycleOneMs, 5 * 60_000);
  assert.equal(schedule.decisionMs, 5 * 60_000);
  assert.ok(schedule.cycleTwoMs <= 6 * 60 * 60_000);
});

test('no relaxation is offered if fewer than 10 minutes remain before hard stop', () => {
  const config = readMatchScheduleConfig({ MATCH_CYCLE_OVERRIDE_MINUTES: '240' });
  const now = Date.parse('2026-12-12T10:00:00+07:00');
  const schedule = calculateMatchSchedule(now + 3 * 60 * 60_000, now, config);
  assert.equal(schedule.canRelax, false);
  assert.equal(schedule.decisionEndMs, null);
});

test('decision window is 10 percent of searchable time, clamped to 30 minutes and 6 hours', () => {
  const config = readMatchScheduleConfig({});
  const start = Date.parse('2026-12-12T10:00:00+07:00');
  const examples = [
    { searchable: 8 * 24 * 60, expected: 6 * 60 },
    { searchable: 24 * 60, expected: 144 },
    { searchable: 3 * 60, expected: 30 },
    { searchable: 179, expected: 30 },
    { searchable: 40, expected: 30 }
  ];
  for (const { searchable, expected } of examples) {
    const cycleStart = start;
    const cycleEnd = cycleStart + 10 * 60_000;
    const slotStart = cycleStart + searchable * 60_000
      + config.closeBeforeMinutes * 60_000;
    const decision = calculateStoredDecisionWindow({
      slotStartMs: slotStart,
      cycleStartedMs: cycleStart,
      cycleEndMs: cycleEnd,
      nowMs: cycleEnd,
      config
    });
    assert.equal(decision.canRelax, true);
    assert.equal(decision.decisionEndMs - cycleEnd, expected * 60_000);
  }
});

test('decision window uses remaining time down to 10 minutes, then expires', () => {
  const config = readMatchScheduleConfig({});
  const cycleStart = Date.parse('2026-12-12T10:00:00+07:00');
  for (const [remainingMinutes, expectedMinutes] of [[40, 30], [24, 24]]) {
    const cycleEnd = cycleStart + 10 * 60_000;
    const slotStart = cycleEnd
      + (remainingMinutes + config.closeBeforeMinutes) * 60_000;
    const decision = calculateStoredDecisionWindow({
      slotStartMs: slotStart,
      cycleStartedMs: cycleStart,
      cycleEndMs: cycleEnd,
      nowMs: cycleEnd,
      config
    });
    assert.equal(decision.canRelax, true);
    assert.equal(decision.decisionEndMs - cycleEnd, expectedMinutes * 60_000);
  }

  const cycleEnd = cycleStart + 10 * 60_000;
  const slotStart = cycleEnd + (9 + config.closeBeforeMinutes) * 60_000;
  const decision = calculateStoredDecisionWindow({
    slotStartMs: slotStart,
    cycleStartedMs: cycleStart,
    cycleEndMs: cycleEnd,
    nowMs: cycleEnd,
    config
  });
  assert.equal(decision.canRelax, false);
  assert.equal(decision.decisionEndMs, null);
});

test('decision minimum is configurable and cycle override still overrides it', () => {
  const config = readMatchScheduleConfig({
    MATCH_MIN_DECISION_MINUTES: '20',
    MATCH_CYCLE_OVERRIDE_MINUTES: '5'
  });
  assert.equal(config.minDecisionMinutes, 20);
  const now = Date.parse('2026-12-12T10:00:00+07:00');
  const schedule = calculateMatchSchedule(now + 8 * 60 * 60_000, now, config);
  assert.equal(schedule.decisionMs, 5 * 60_000);
});

test('expiry sweep defaults to 15 seconds and cannot exceed 20 seconds', () => {
  assert.equal(readExpirySweepInterval({}), 15_000);
  assert.equal(readExpirySweepInterval({ MATCH_EXPIRY_SWEEP_INTERVAL_MS: '20000' }), 20_000);
  assert.throws(
    () => readExpirySweepInterval({ MATCH_EXPIRY_SWEEP_INTERVAL_MS: '20001' }),
    /between 1000 and 20000/
  );
});
