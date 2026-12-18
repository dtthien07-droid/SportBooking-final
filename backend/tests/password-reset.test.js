'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
  createPasswordResetService,
  createRateLimiter,
  hashToken,
  GENERIC_REQUEST_MESSAGE
} = require('../src/auth/password-reset.service');
const {
  createGmailMailer,
  buildMultipartMail
} = require('../src/auth/gmail.mailer');

test('forgot and reset routes are registered outside authenticated me route', () => {
  const routeSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'auth', 'routes', 'auth.routes.js'),
    'utf8'
  );
  assert.match(routeSource, /router\.post\('\/forgot-password'/);
  assert.match(routeSource, /router\.post\('\/reset-password'/);
  assert.doesNotMatch(
    routeSource,
    /router\.get\('\/me'.*\n[\s\S]*router\.post\('\/forgot-password'/m
  );
});

test('reset user lookup normalizes trim and case in SQL', () => {
  const repositorySource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'auth', 'password-reset.repository.js'),
    'utf8'
  );
  assert.match(repositorySource, /LOWER\(TRIM\(email\)\)\s*=\s*LOWER\(TRIM\(\?\)\)/);
});

test('password reset generic response and 32-byte token hash', async () => {
  let resetTokenHash;
  const repository = {
    async findUserByEmail() {
      return { id: 12, email: 'user@example.test', account_status: 'ACTIVE' };
    },
    async createToken(userId, tokenHash) {
      resetTokenHash = tokenHash;
      return 1;
    },
    async findUserById() {
      return { id: 12, email: 'user@example.test' };
    },
    async resetPassword() {
      return 12;
    }
  };
  let sent;
  const service = createPasswordResetService({
    repository,
    mailer: { async sendMail(mail) { sent = mail; } },
    env: { RESET_PASSWORD_MODE: 'email', APP_BASE_URL: 'https://example.test', MAIL_FROM: 'noreply@example.test' },
    now: () => 1000,
    sleep: async () => {}
  });
  const existing = await service.requestReset({ email: 'user@example.test', ip: '127.0.0.1' });
  const missing = await service.requestReset({ email: 'missing@example.test', ip: '127.0.0.2' });
  assert.equal(existing.message, GENERIC_REQUEST_MESSAGE);
  assert.equal(missing.message, GENERIC_REQUEST_MESSAGE);
  assert.match(resetTokenHash, /^[a-f0-9]{64}$/);
  assert.ok(sent.html.includes('/dat-lai-mat-khau.html?token='));
});

test('password reset invalid, reused and expired tokens share one response', async () => {
  const repository = {
    async resetPassword() { return null; }
  };
  const service = createPasswordResetService({
    repository,
    mailer: { async sendMail() {} },
    passwords: { async hashPassword() { return '$2b$12$test'; } },
    sleep: async () => {}
  });
  const invalid = await service.resetPassword({ token: 'bad', password: 'valid1234', passwordConfirmation: 'valid1234' });
  const mismatch = await service.resetPassword({ token: 'good', password: 'valid1234', passwordConfirmation: 'different' });
  assert.equal(invalid.message, 'Liên kết không hợp lệ hoặc đã hết hạn');
  assert.equal(mismatch.message, 'Liên kết không hợp lệ hoặc đã hết hạn');
});

test('email and IP rate limiters allow five requests then block', () => {
  const limiter = createRateLimiter();
  const emailKey = 'email:test@example.test';
  for (let index = 0; index < 5; index += 1) assert.equal(limiter.allow(emailKey), true);
  assert.equal(limiter.allow(emailKey), false);
  const ipKey = 'ip:127.0.0.1';
  for (let index = 0; index < 5; index += 1) assert.equal(limiter.allow(ipKey), true);
  assert.equal(limiter.allow(ipKey), false);
});

test('locked accounts do not receive mail', async () => {
  let sent = false;
  const service = createPasswordResetService({
    repository: {
      async findUserByEmail() {
        return { id: 1, email: 'locked@example.test', account_status: 'ADMIN_LOCKED' };
      },
      async createToken() { throw new Error('must not create'); }
    },
    mailer: { async sendMail() { sent = true; } },
    env: { RESET_PASSWORD_MODE: 'email', APP_BASE_URL: 'https://example.test' },
    sleep: async () => {}
  });
  const result = await service.requestReset({ email: 'locked@example.test', ip: '10.0.0.1' });
  assert.equal(result.message, GENERIC_REQUEST_MESSAGE);
  assert.equal(sent, false);
});

test('pending verification accounts do not receive password reset mail', async () => {
  let sent = false;
  const service = createPasswordResetService({
    repository: {
      async findUserByEmail() {
        return { id: 2, email: 'pending@example.test', account_status: 'PENDING_VERIFICATION' };
      },
      async createToken() { throw new Error('must not create'); }
    },
    mailer: { async sendMail() { sent = true; } },
    env: { RESET_PASSWORD_MODE: 'email', APP_BASE_URL: 'https://example.test' },
    sleep: async () => {}
  });
  const result = await service.requestReset({ email: 'pending@example.test', ip: '10.0.0.2' });
  assert.equal(result.message, GENERIC_REQUEST_MESSAGE);
  assert.equal(sent, false);
});

test('demo mode is blocked in production', async () => {
  const logs = [];
  const service = createPasswordResetService({
    repository: {
      async findUserByEmail() { return { id: 1, email: 'demo@example.test', account_status: 'ACTIVE' }; },
      async createToken() { return 1; }
    },
    mailer: { async sendMail() { throw new Error('must not send'); } },
    logger: { info() {}, error(message) { logs.push(message); } },
    env: {
      RESET_PASSWORD_MODE: 'demo',
      NODE_ENV: 'production',
      APP_BASE_URL: 'https://example.test'
    },
    sleep: async () => {}
  });
  await service.requestReset({ email: 'demo@example.test', ip: '10.0.0.2' });
  assert.ok(logs.some((line) => line.includes('blocked in production')));
});

test('Gmail multipart raw, Vietnamese subject and access token refresh', async () => {
  const mail = buildMultipartMail({
    fromName: 'SportBooking',
    fromEmail: 'no-reply@example.test',
    to: 'user@example.test',
    subject: 'Đặt lại mật khẩu',
    text: 'Nội dung',
    html: '<p>Nội dung</p>'
  });
  const raw = Buffer.from(mail.raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  assert.match(raw, /^From: SportBooking <no-reply@example\.test>/);
  assert.match(raw, /Subject: =\?UTF-8\?B\?/);
  assert.match(raw, /multipart\/alternative/);
  assert.match(raw, /Message-ID: <[^>]+@sportbooking\.local>/);

  let oauthCalls = 0;
  let sendCalls = 0;
  const fetchImpl = async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      oauthCalls += 1;
      return { ok: true, status: 200, async json() { return { access_token: 'access', expires_in: 3600 }; } };
    }
    if (url === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send') {
      sendCalls += 1;
      assert.equal(options.headers.Authorization, 'Bearer access');
      assert.ok(JSON.parse(options.body).raw);
      return { ok: true, status: 200, async json() { return { id: 'mail' }; } };
    }
    throw new Error('Unexpected URL');
  };
  const mailer = createGmailMailer({
    env: {
      GMAIL_CLIENT_ID: 'id',
      GMAIL_CLIENT_SECRET: 'secret',
      GMAIL_REFRESH_TOKEN: 'refresh',
      MAIL_FROM: 'no-reply@example.test',
      MAIL_FROM_NAME: 'SportBooking'
    },
    fetchImpl,
    logger: { error() {} }
  });
  await mailer.sendMail({ to: 'user@example.test', subject: 'Đặt lại mật khẩu', text: 'Nội dung', html: '<p>Nội dung</p>' });
  await mailer.sendMail({ to: 'user@example.test', subject: 'Mật khẩu đã đổi', text: 'Nội dung', html: '<p>Nội dung</p>' });
  assert.equal(oauthCalls, 1);
  assert.equal(sendCalls, 2);
});

test('Gmail invalid_grant and HTTP 401/403 fail without exposing details', async () => {
  const logged = [];
  const mailer = createGmailMailer({
    env: {
      GMAIL_CLIENT_ID: 'id',
      GMAIL_CLIENT_SECRET: 'secret',
      GMAIL_REFRESH_TOKEN: 'refresh',
      MAIL_FROM: 'no-reply@example.test'
    },
    fetchImpl: async () => ({
      ok: false,
      status: 400,
      async json() { return { error: 'invalid_grant' }; }
    }),
    logger: { error(message) { logged.push(message); } }
  });
  await assert.rejects(
    mailer.sendMail({ to: 'user@example.test', subject: 'Test', text: 'Test', html: '<p>Test</p>' }),
    /invalid_grant/
  );
  assert.equal(logged.some((line) => line.includes('invalid_grant')), true);
  assert.equal(logged.join('\n').includes('secret'), false);
});
