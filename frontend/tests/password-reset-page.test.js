'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const frontendRoot = path.join(__dirname, '..');

test('login exposes forgot password and reset pages use safe referrer policy', () => {
  const login = fs.readFileSync(path.join(frontendRoot, 'dang-nhap.html'), 'utf8');
  const forgot = fs.readFileSync(path.join(frontendRoot, 'quen-mat-khau.html'), 'utf8');
  const reset = fs.readFileSync(path.join(frontendRoot, 'dat-lai-mat-khau.html'), 'utf8');
  assert.match(login, /href="\/quen-mat-khau\.html"/);
  assert.match(forgot, /\/api\/v1\/auth\/forgot-password/);
  assert.match(reset, /name="referrer" content="no-referrer"/);
  assert.doesNotMatch(reset, /<script[^>]+src=/i);
  assert.match(reset, /Liên kết không hợp lệ hoặc đã hết hạn/);
  assert.match(reset, /password\.length < 8/);
});
