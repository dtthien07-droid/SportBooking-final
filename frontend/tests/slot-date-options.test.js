'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'chi-tiet-san.js'),
  'utf8'
);

test('slot date picker preloads and displays availability for all fourteen dates', () => {
  assert.match(source, /Array\.from\(\{ length: 14 \}/);
  assert.match(source, /function preloadDateOptions\(court\)/);
  assert.match(source, /dateKeys\.forEach\(\(date\) => \{\s*const requestKey = `\$\{court\.id\}:\$\{date\}`;\s*loadDateSlots\(court, date\)/);
  assert.match(source, /preloadDateOptions\(court\);\s*renderDateOptions\(\);/);
  assert.match(source, /Đang tải số khung/);
  assert.match(source, /Lỗi tải, thử lại/);
  assert.doesNotMatch(source, /loading \? 'Đang tải' : 'Chọn ngày'/);
});
