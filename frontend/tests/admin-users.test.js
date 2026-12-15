'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const frontendRoot = path.resolve(__dirname, '..');
const usersPage = fs.readFileSync(path.join(frontendRoot, 'admin', 'users-page.js'), 'utf8');
const registerPage = fs.readFileSync(path.join(frontendRoot, 'auth', 'register.html'), 'utf8');
const app = fs.readFileSync(path.join(frontendRoot, 'shared', 'app.js'), 'utf8');
const profileView = fs.readFileSync(path.join(frontendRoot, 'profile', 'profile-view.js'), 'utf8');
const profileHtml = fs.readFileSync(path.join(frontendRoot, 'profile', 'profile.html'), 'utf8');

test('admin user rows separate member code, phone, email, and translated profile values', () => {
  assert.match(usersPage, /Mã #/);
  assert.match(usersPage, /Chưa cập nhật/);
  assert.match(usersPage, /gender_label/);
  assert.match(usersPage, /skill_level_label/);
  assert.match(usersPage, /SportBookingAvatar\.renderAvatar\(avatar, fullName, user\.avatar_url\)/);
  assert.doesNotMatch(usersPage, /user\.id\}\$\{user\.phone \? ` · \$\{user\.phone\}/);
});

test('registration keeps gender and skill optional and profile uses the same translated values', () => {
  for (const field of ['gender', 'skill_level']) {
    const inputs = [...registerPage.matchAll(new RegExp(`<input[^>]*name="${field}"[^>]*>`, 'g'))];
    assert.ok(inputs.length > 0, `register form must contain ${field}`);
    assert.equal(inputs.some((match) => /\bchecked\b/.test(match[0])), false);
  }
  assert.match(registerPage, /Để trống.*Chưa cập nhật/i);
  assert.doesNotMatch(app, /if \(!values\.gender\)/);
  assert.doesNotMatch(app, /if \(!values\.skill_level\)/);
  assert.match(profileView, /genderLabel/);
  assert.match(profileView, /skillLevelLabel/);
});

test('profile avatar supports preview, safe selection, progress, upload, deletion, and refresh', () => {
  for (const selector of [
    'data-avatar-input',
    'accept="image/*"',
    'data-avatar-select',
    'data-avatar-save',
    'data-avatar-delete',
    'data-avatar-dropzone',
    'data-avatar-progress'
  ]) {
    assert.ok(profileHtml.includes(selector), `Missing avatar control ${selector}`);
  }
  assert.match(profileView, /avatar\.validateImageFile\(file\)/);
  assert.match(profileView, /request\.upload\.addEventListener\('progress'/);
  assert.match(profileView, /\/api\/v1\/users\/me\/avatar/);
  assert.match(profileView, /sportbooking:profile-updated/);
  assert.match(profileView, /dataTransfer\?\.files\?\.\[0\]/);
});
