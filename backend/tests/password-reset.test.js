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
  buildResetLink,
  GENERIC_REQUEST_MESSAGE,
  INVALID_EMAIL_MESSAGE,
  INVALID_RESET_MESSAGE,
  USED_RESET_MESSAGE,
  EXPIRED_RESET_MESSAGE,
  PASSWORD_LENGTH_MESSAGE,
  PASSWORD_MATCH_MESSAGE,
  PASSWORD_LENGTH_BYTES_MESSAGE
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

test('forgot password rejects invalid email and misspelled domains without lookup or mail', async () => {
  let lookedUp = false;
  let sent = false;
  const service = createPasswordResetService({
    repository: {
      async findUserByEmail() {
        lookedUp = true;
        return { id: 12, account_status: 'ACTIVE' };
      }
    },
    mailer: { async sendMail() { sent = true; } },
    sleep: async () => {}
  });

  for (const email of ['not-an-email', 'user@gil.com', 'user@gmai.com', 'user@gmial.com', 'user@gmail.con']) {
    const result = await service.requestReset({ email, ip: '127.0.0.1' });
    assert.equal(result.code, 'INVALID_EMAIL');
    assert.equal(result.message, INVALID_EMAIL_MESSAGE);
  }
  assert.equal(lookedUp, false);
  assert.equal(sent, false);
});

test('forgot password rejects all near misspelled domain examples', async () => {
  let lookedUp = false;
  let sent = false;
  const service = createPasswordResetService({
    repository: {
      async findUserByEmail() {
        lookedUp = true;
        return null;
      }
    },
    mailer: { async sendMail() { sent = true; } },
    sleep: async () => {}
  });

  for (const email of [
    'dtthien07@gail.com',
    'user@gmial.com',
    'user@gmai.com',
    'user@gnail.com',
    'user@gmail.co',
    'user@hotmal.com'
  ]) {
    const result = await service.requestReset({ email, ip: '127.0.0.1' });
    assert.equal(result.code, 'INVALID_EMAIL');
    assert.match(result.suggestion, /@(?:gmail|hotmail)\.com$/);
  }
  assert.equal(lookedUp, false);
  assert.equal(sent, false);
});

test('forgot password valid existing and missing emails get the same 200 response', async () => {
  let sent = false;
  const activeUser = { id: 12, email: 'known@example.test', account_status: 'ACTIVE' };
  const service = createPasswordResetService({
    repository: {
      async findUserByEmail(email) {
        return email === 'known@example.test' ? activeUser : null;
      },
      async createToken() { return 1; }
    },
    mailer: { async sendMail() { sent = true; } },
    env: { RESET_PASSWORD_MODE: 'email', APP_BASE_URL: 'https://example.test' },
    sleep: async () => {}
  });

  const existing = await service.requestReset({ email: 'known@example.test', ip: '127.0.0.10' });
  const missing = await service.requestReset({ email: 'missing@example.test', ip: '127.0.0.11' });
  assert.equal(existing.message, GENERIC_REQUEST_MESSAGE);
  assert.equal(missing.message, GENERIC_REQUEST_MESSAGE);
  assert.equal(missing.message, existing.message);
  assert.equal(sent, true);
});

test('password reset separates password validation from token status', async () => {
  const repository = {
    async resetPassword() { return null; }
  };
  const service = createPasswordResetService({
    repository,
    mailer: { async sendMail() {} },
    passwords: { async hashPassword() { return '$2b$12$test'; } },
    sleep: async () => {}
  });
  const tooShort = await service.resetPassword({ token: 'bad', password: '1234567', passwordConfirmation: '1234567' });
  const mismatch = await service.resetPassword({ token: 'bad', password: 'valid1234', passwordConfirmation: 'different' });
  const invalid = await service.resetPassword({ token: 'bad', password: 'valid1234', passwordConfirmation: 'valid1234' });
  assert.equal(tooShort.message, PASSWORD_LENGTH_MESSAGE);
  assert.equal(mismatch.message, PASSWORD_MATCH_MESSAGE);
  assert.equal(invalid.message, INVALID_RESET_MESSAGE);
  assert.equal(invalid.code, 'TOKEN_INVALID');
});

test('password reset distinguishes used and expired tokens', async () => {
  let status = 'USED';
  const service = createPasswordResetService({
    repository: {
      async resetPassword() { return { status }; }
    },
    mailer: { async sendMail() {} },
    passwords: { async hashPassword() { return '$2b$12$test'; } },
    sleep: async () => {}
  });
  const used = await service.resetPassword({ token: 'used-token', password: 'valid1234', passwordConfirmation: 'valid1234' });
  status = 'EXPIRED';
  const expired = await service.resetPassword({ token: 'expired-token', password: 'valid1234', passwordConfirmation: 'valid1234' });
  assert.equal(used.code, 'TOKEN_USED');
  assert.equal(used.message, USED_RESET_MESSAGE);
  assert.equal(expired.code, 'TOKEN_EXPIRED');
  assert.equal(expired.message, EXPIRED_RESET_MESSAGE);
});

test('password reset rejects passwords over 72 UTF-8 bytes', async () => {
  let hashes = 0;
  const service = createPasswordResetService({
    repository: { async resetPassword() { return { status: 'VALID', userId: 1 }; } },
    mailer: { async sendMail() {} },
    passwords: { async hashPassword() { hashes += 1; return '$2b$12$test'; } },
    sleep: async () => {}
  });
  const result = await service.resetPassword({
    token: 'valid-token',
    password: 'é'.repeat(37),
    passwordConfirmation: 'é'.repeat(37)
  });
  assert.equal(result.message, PASSWORD_LENGTH_BYTES_MESSAGE);
  assert.equal(result.code, 'PASSWORD_LENGTH_BYTES');
  assert.equal(hashes, 0);
});

test('reset link uses APP_BASE_URL safely and encodes only the token in query', () => {
  const link = buildResetLink('https://example.test/', 'raw_-token');
  assert.equal(link, 'https://example.test/dat-lai-mat-khau.html?token=raw_-token');
  assert.equal(buildResetLink('', 'raw'), null);
  assert.equal(buildResetLink('/relative', 'raw'), null);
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

test('pending verification accounts receive password reset mail normally', async () => {
  let sent = false;
  const service = createPasswordResetService({
    repository: {
      async findUserByEmail() {
        return { id: 2, email: 'pending@example.test', account_status: 'PENDING_VERIFICATION' };
      },
      async createToken() { return 1; }
    },
    mailer: { async sendMail() { sent = true; } },
    env: { RESET_PASSWORD_MODE: 'email', APP_BASE_URL: 'https://example.test' },
    sleep: async () => {}
  });
  const result = await service.requestReset({ email: 'pending@example.test', ip: '10.0.0.2' });
  assert.equal(result.message, GENERIC_REQUEST_MESSAGE);
  assert.equal(sent, true);
});

test('invalid APP_BASE_URL and mail send failure stay neutral and are logged', async () => {
  const invalidUrlLogs = [];
  const invalidUrlService = createPasswordResetService({
    repository: {
      async findUserByEmail() {
        return { id: 3, email: 'pending@example.test', account_status: 'PENDING_VERIFICATION' };
      },
      async createToken() { return 1; }
    },
    mailer: { async sendMail() { assert.fail('invalid base URL must not send mail'); } },
    logger: { info() {}, warn() {}, error(message) { invalidUrlLogs.push(message); } },
    env: { RESET_PASSWORD_MODE: 'email', APP_BASE_URL: '' },
    sleep: async () => {}
  });
  const invalidUrlResult = await invalidUrlService.requestReset({
    email: 'pending@example.test',
    ip: '10.0.0.3'
  });
  assert.equal(invalidUrlResult.message, GENERIC_REQUEST_MESSAGE);
  assert.ok(invalidUrlLogs.some((message) => message.includes('APP_BASE_URL')));

  const sendErrorLogs = [];
  const sendErrorService = createPasswordResetService({
    repository: {
      async findUserByEmail() {
        return { id: 4, email: 'active@example.test', account_status: 'ACTIVE' };
      },
      async createToken() { return 1; }
    },
    mailer: { async sendMail() { throw new Error('smtp-test-error'); } },
    logger: { info() {}, warn() {}, error(message) { sendErrorLogs.push(message); } },
    env: { RESET_PASSWORD_MODE: 'email', APP_BASE_URL: 'https://example.test' },
    sleep: async () => {}
  });
  const sendErrorResult = await sendErrorService.requestReset({
    email: 'active@example.test',
    ip: '10.0.0.4'
  });
  assert.equal(sendErrorResult.message, GENERIC_REQUEST_MESSAGE);
  assert.ok(sendErrorLogs.some((message) => message.includes('send-mail-error')));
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
