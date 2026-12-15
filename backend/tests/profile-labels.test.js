'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { formatGender, formatSkillLevel } = require('../src/auth/profile-labels');

test('profile labels translate every stored enum and preserve unknown or empty values', () => {
  assert.deepEqual(
    ['MALE', 'FEMALE', 'OTHER', null, 'UNKNOWN'].map(formatGender),
    ['Nam', 'Nữ', 'Khác', 'Chưa cập nhật', 'Chưa cập nhật']
  );
  assert.deepEqual(
    ['BEGINNER', 'INTERMEDIATE', 'GOOD', null, 'UNKNOWN'].map(formatSkillLevel),
    ['Mới chơi', 'Trung bình', 'Khá', 'Chưa cập nhật', 'Chưa cập nhật']
  );
});
