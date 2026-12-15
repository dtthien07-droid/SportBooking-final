'use strict';

const GENDER_LABELS = new Map([
  ['MALE', 'Nam'],
  ['FEMALE', 'Nữ'],
  ['OTHER', 'Khác']
]);
const SKILL_LEVEL_LABELS = new Map([
  ['BEGINNER', 'Mới chơi'],
  ['INTERMEDIATE', 'Trung bình'],
  ['GOOD', 'Khá']
]);

function labelFrom(map, value) {
  return map.get(value) || 'Chưa cập nhật';
}

function formatGender(value) {
  return labelFrom(GENDER_LABELS, value);
}

function formatSkillLevel(value) {
  return labelFrom(SKILL_LEVEL_LABELS, value);
}

module.exports = { formatGender, formatSkillLevel };
