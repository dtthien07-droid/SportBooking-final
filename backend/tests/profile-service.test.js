'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createProfileService } = require('../src/auth/profile.service');

function makeProfileService(user, imageStorage = {}) {
  const state = {
    user: {
      id: 7,
      full_name: 'Hồ sơ mới',
      email: 'user@example.test',
      phone: '+84901234567',
      gender: 'OTHER',
      skill_level: 'GOOD',
      favorite_sport: 'pickleball',
      avatar_url: null,
      role: 'USER',
      ...user
    },
    updates: [],
    avatarUpdates: []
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
    },
    async updateAvatarUrl(id, url) {
      state.avatarUpdates.push({ id, url });
      state.user.avatar_url = url;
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
  return {
    service: createProfileService({ userRepository, passwords, imageStorage }),
    state
  };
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
  assert.equal(updated.genderLabel, 'Nữ');
  assert.equal(updated.skillLevelLabel, 'Trung bình');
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
  assert.equal(profile.genderLabel, 'Chưa cập nhật');
  assert.equal(profile.skillLevelLabel, 'Chưa cập nhật');
});

test('avatar upload saves the new URL and removes the previous stored image', async () => {
  const calls = [];
  const harness = makeProfileService({ avatar_url: '/uploads/avatars/avatar-old.png' }, {
    async upload(input) {
      calls.push({ operation: 'upload', input });
      return { url: '/uploads/avatars/avatar-new.png' };
    },
    async deleteByUrl(url) {
      calls.push({ operation: 'delete', url });
      return true;
    }
  });
  const bytes = Buffer.from('png-signature');

  const user = await harness.service.uploadAvatar(7, {
    contentType: 'image/png',
    bytes
  });

  assert.deepEqual(calls, [
    {
      operation: 'upload',
      input: { contentType: 'image/png', bytes, category: 'avatars' }
    },
    { operation: 'delete', url: '/uploads/avatars/avatar-old.png' }
  ]);
  assert.deepEqual(harness.state.avatarUpdates, [
    { id: 7, url: '/uploads/avatars/avatar-new.png' }
  ]);
  assert.equal(user.avatarUrl, '/uploads/avatars/avatar-new.png');
});

test('avatar deletion clears the profile URL and deletes its stored image', async () => {
  const deleted = [];
  const harness = makeProfileService({ avatar_url: '/uploads/avatars/avatar-old.png' }, {
    async deleteByUrl(url) {
      deleted.push(url);
      return true;
    }
  });

  const user = await harness.service.deleteAvatar(7);

  assert.deepEqual(harness.state.avatarUpdates, [{ id: 7, url: null }]);
  assert.deepEqual(deleted, ['/uploads/avatars/avatar-old.png']);
  assert.equal(user.avatarUrl, null);
});
