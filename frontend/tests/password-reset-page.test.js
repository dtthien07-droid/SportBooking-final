'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const frontendRoot = path.join(__dirname, '..');

test('login exposes forgot password and reset pages use safe referrer policy', () => {
  const login = fs.readFileSync(path.join(frontendRoot, 'dang-nhap.html'), 'utf8');
  const forgot = fs.readFileSync(path.join(frontendRoot, 'quen-mat-khau.html'), 'utf8');
  const sharedApp = fs.readFileSync(path.join(frontendRoot, 'shared', 'app.js'), 'utf8');
  const reset = fs.readFileSync(path.join(frontendRoot, 'dat-lai-mat-khau.html'), 'utf8');
  assert.match(login, /href="\/quen-mat-khau\.html"/);
  assert.match(forgot, /\/api\/v1\/auth\/forgot-password/);
  assert.match(forgot, /Email không hợp lệ/);
  assert.match(sharedApp, /damerauLevenshtein/);
  assert.match(sharedApp, /gmail\.com/);
  assert.match(forgot, /Nếu email này đã đăng ký trên hệ thống/);
  assert.match(forgot, /notice\.dataset\.kind = 'error'/);
  assert.match(reset, /name="referrer" content="no-referrer"/);
  assert.doesNotMatch(reset, /<script[^>]+src=/i);
  assert.match(reset, /password\.length < 8/);
  assert.match(reset, /Mật khẩu phải có ít nhất 8 ký tự/);
  assert.match(reset, /Mật khẩu nhập lại không khớp/);
});
