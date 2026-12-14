'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createProfileService } = require('../src/auth/profile.service');

function makeProfileService(user) {
  const state = {
    user: {
      id: 7,
      full_name: 'Hồ sơ mới',
      email: 'user@example.test',
      phone: '+84901234567',
      gender: 'OTHER',
      skill_level: 'GOOD',
      favorite_sport: 'pickleball',
      role: 'USER',
      ...user
    },
    updates: []
  };
  const userRepository = {
    async findById() {
      return state.user;
    },
    async updateProfile(id, updates) {
      state.updates.push({ id, updates });
      for (const [key, value] of Object.entries(updates)) {
        const column = {
          fullName: 'full_name',
          phone: 'phone',
          gender: 'gender',
          skillLevel: 'skill_level',
          favoriteSport: 'favorite_sport'
        }[key];
        state.user[column] = value;
      }
      return 1;
    },
    async updatePassword() {
      return 1;
    }
  };
  const passwords = {
    async hashPassword(value) {
      return value;
    },
    async comparePassword() {
      return true;
    }
  };
  return { service: createProfileService({ userRepository, passwords }), state };
}

test('profile API service returns, validates, and persists the favorite sport field', async () => {
  const harness = makeProfileService();
  const updated = await harness.service.updateProfile(7, {
    favoriteSport: 'badminton',
    gender: 'FEMALE',
    skillLevel: 'INTERMEDIATE'
  });

  assert.deepEqual(harness.state.updates[0], {
    id: 7,
    updates: {
      favoriteSport: 'badminton',
      gender: 'FEMALE',
      skillLevel: 'INTERMEDIATE'
    }
  });
  assert.equal(updated.favoriteSport, 'badminton');
  assert.equal(updated.gender, 'FEMALE');
  assert.equal(updated.skillLevel, 'INTERMEDIATE');
});

test('profile service preserves empty legacy profile fields without defaulting them', async () => {
  const harness = makeProfileService({
    gender: null,
    skill_level: null,
    favorite_sport: null
  });

  const profile = await harness.service.getProfile(7);
  assert.equal(profile.gender, null);
  assert.equal(profile.skillLevel, null);
  assert.equal(profile.favoriteSport, null);
});
