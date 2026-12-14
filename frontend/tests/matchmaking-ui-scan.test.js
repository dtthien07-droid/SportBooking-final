'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const files = [
  'trangchu-user.js',
  'matchmaking/matchmaking-page.js',
  'matchmaking/matchmaking-card.js',
  'matchmaking/join-confirmation.js',
  'matchmaking/match-result-page.js',
  'booking/booking-complete-page.js',
  'booking/booking-detail-page.js',
  'booking/booking-history-page.js'
].map((file) => path.join(root, file));

test('Module 11 UI does not expose raw enums or malformed Vietnamese date/time text', () => {
  const source = files.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(source, /Trung binh/);
  assert.doesNotMatch(source, /textContent\s*=[^\n]*(BEGINNER|INTERMEDIATE|ADVANCED|SINGLES|DOUBLES|RANDOM|CRITERIA|SEARCHING|WAITING_RELAX|MATCHED|MALE|FEMALE)/);
  assert.doesNotMatch(source, /Còn\s+\d+\s+phút/);
  assert.doesNotMatch(source, /textContent\s*=[^\n]*\b\d{4}-\d{2}-\d{2}\b/);
});

test('shared card uses equal-width action columns and no API innerHTML', () => {
  const card = fs.readFileSync(path.join(root, 'matchmaking', 'matchmaking-card.js'), 'utf8');
  assert.match(card, /matchmaking-card__actions/);
  assert.match(card, /matchmaking-card__action/);
  assert.match(card, /matchmaking-card__eligibility/);
  assert.match(card, /onDetail/);
  assert.doesNotMatch(card, /innerHTML|insertAdjacentHTML/);
  const styles = fs.readFileSync(path.join(root, 'matchmaking', 'matchmaking.css'), 'utf8');
  assert.match(styles, /grid-template-columns:\s*1fr 1fr/);
  assert.match(styles, /gap:\s*12px/);
  assert.match(styles, /height:\s*44px/);
});

test('waiting room uses the shared footer frame and a wrapping filter grid', () => {
  const room = fs.readFileSync(path.join(root, 'phong-cho.html'), 'utf8');
  const reference = fs.readFileSync(path.join(root, 'tim-san.html'), 'utf8');
  const page = fs.readFileSync(path.join(root, 'matchmaking', 'matchmaking-page.js'), 'utf8');
  assert.match(room, /data-shared-footer/);
  assert.match(room, /<script src="\/shared\/footer\.js"><\/script>/);
  assert.match(room, /max-w-\[1440px\]/);
  assert.match(room, /px-margin/);
  assert.match(room, /grid-cols-1[\s\S]*lg:grid-cols-\[repeat\(6,minmax\(0,1fr\)\)_auto\]/);
  assert.match(room, /flex h-full flex-col justify-end/);
  assert.match(room, /h-\[42px\]/);
  assert.ok(room.indexOf('matchOwnedSection') < room.indexOf('matchListMessage'));
  assert.doesNotMatch(page, /error\.message/);
  assert.doesNotMatch(room, /overflow-x-auto/);
  assert.match(reference, /data-shared-footer/);
});

test('history matchmaking label uses one consistent prefix', () => {
  const history = fs.readFileSync(
    path.join(root, 'booking', 'booking-history-page.js'),
    'utf8'
  );
  assert.match(history, /Tìm đối: \$\{matchLabel\}/);
  assert.doesNotMatch(history, /Tìm đối: \$\{MatchFormat\.statusLabel/);
});
