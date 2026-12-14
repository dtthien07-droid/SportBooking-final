'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const Format = require('../matchmaking/matchmaking-format.js');

test('matchmaking labels map only known enums to Vietnamese text', () => {
  assert.equal(Format.levelLabel('BEGINNER'), 'Mới chơi');
  assert.equal(Format.levelLabel('INTERMEDIATE'), 'Trung bình');
  assert.equal(Format.levelLabel('GOOD'), 'Khá');
  assert.equal(Format.levelLabel('ADVANCED'), 'Khá');
  assert.equal(Format.levelLabel('UNKNOWN'), 'Chưa xác định');
  assert.equal(Format.levelLabel(null), 'Chưa xác định');
  assert.equal(Format.genderLabel('MALE'), 'Nam');
  assert.equal(Format.genderLabel('FEMALE'), 'Nữ');
  assert.equal(Format.genderLabel('ANY'), 'Bất kỳ');
  assert.equal(Format.formatLabel('SINGLES'), 'Đơn');
  assert.equal(Format.formatLabel('DOUBLES'), 'Đôi');
  assert.equal(Format.modeLabel('RANDOM'), 'Ngẫu nhiên');
  assert.equal(Format.modeLabel('CRITERIA'), 'Theo tiêu chí');
  assert.equal(Format.statusLabel('WAITING_RELAX'), 'Cần quyết định nới lỏng');
  assert.equal(Format.statusLabel('MATCHED'), 'Đã có đối');
});

test('matchmaking date, time and remaining formatters cover edge cases', () => {
  assert.equal(Format.formatDateVi('2026-12-13'), 'Chủ nhật, 13/12/2026');
  assert.equal(Format.formatDateVi('2026-99-99'), 'Chưa có ngày');
  assert.equal(Format.formatTimeRange('12:00:00', '13:00:00'), '12:00 – 13:00');
  assert.equal(Format.formatTimeRange(null, '13:00'), 'Chưa có giờ');
  assert.equal(Format.formatRemaining(340 * 60_000), '5 giờ 40 phút');
  assert.equal(Format.formatRemaining(45 * 60_000), '45 phút');
  assert.equal(Format.formatRemaining(30_000), 'dưới 1 phút');
  assert.equal(Format.formatCountdownClock(5 * 3600_000 + 40 * 60_000 + 12_000), '05:40:12');
  assert.equal(Format.formatCountdownClock(2 * 86_400_000 + 3 * 3600_000 + 10 * 60_000 + 32_000),
    '51:10:32');
});

test('court display name hides duplicate and default court names', () => {
  assert.equal(Format.courtDisplayName('Bmai sport cầu giấy', 'Bmai sport cầu giấy'), '');
  assert.equal(Format.courtDisplayName('Cơ sở A', 'Sân mặc định'), '');
  assert.equal(Format.courtDisplayName('Cơ sở A', 'Sân 1'), 'Sân 1');
});

test('short name keeps a compact Vietnamese display name', () => {
  assert.equal(Format.shortName('Nguyễn Văn A'), 'A N.');
  assert.equal(Format.shortName('Trúc Lam'), 'Lam T.');
  assert.equal(Format.shortName(null), 'Người chơi');
});
