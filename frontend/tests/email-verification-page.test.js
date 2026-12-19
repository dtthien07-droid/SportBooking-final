'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const frontendRoot = path.join(__dirname, '..');

test('registration UI suggests corrected domains and verification page is safe', () => {
  const appSource = fs.readFileSync(
    path.join(frontendRoot, 'shared', 'app.js'),
    'utf8'
  );
  const verifyPage = fs.readFileSync(
    path.join(frontendRoot, 'xac-minh-email.html'),
    'utf8'
  );
  assert.match(appSource, /damerauLevenshtein/);
  assert.match(appSource, /gmail\.com/);
  assert.match(appSource, /Bạn có phải muốn nhập/);
  assert.match(appSource, /EMAIL_NOT_VERIFIED/);
  assert.match(verifyPage, /name="referrer" content="no-referrer"/);
  assert.doesNotMatch(verifyPage, /<script[^>]+src=/i);
  assert.match(verifyPage, /verify-email/);
  assert.match(verifyPage, /resend-verification/);
});
