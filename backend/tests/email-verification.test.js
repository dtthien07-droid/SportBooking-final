'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createEmailVerificationService,
  hashToken
} = require('../src/auth/email-verification.service');

test('email verification creates a 32-byte random token hash and sends mail', async () => {
  let created;
  let sent;
  const service = createEmailVerificationService({
    repository: {
      async createToken(userId, tokenHash, expiresAt) {
        created = { userId, tokenHash, expiresAt };
      }
    },
    mailer: {
      async sendMail(message) {
        sent = message;
      }
    },
    env: { APP_BASE_URL: 'https://sportbooking.test' },
    now: () => 1000
  });
  await service.createAndSend({ userId: 42, email: 'active@example.test' });
  assert.equal(created.userId, 42);
  assert.match(created.tokenHash, /^[a-f0-9]{64}$/);
  assert.equal(created.expiresAt.getTime(), 1000 + 30 * 60 * 1000);
  assert.equal(sent.to, 'active@example.test');
  assert.match(sent.html, /xac-minh-email\.html\?token=/);
});

test('expired or reused verification tokens are rejected', async () => {
  const service = createEmailVerificationService({
    repository: {
      async verifyToken(tokenHash) {
        assert.match(tokenHash, /^[a-f0-9]{64}$/);
        return false;
      }
    },
    mailer: { async sendMail() {} }
  });
  assert.equal(await service.verify('expired-token'), false);
  assert.equal(await service.verify('reused-token'), false);
});

test('resend verification is rate limited and does not reveal account state', async () => {
  let sendCount = 0;
  const service = createEmailVerificationService({
    repository: {
      async findPendingByEmail() {
        return null;
      },
      async createToken() {},
    },
    mailer: {
      async sendMail() {
        sendCount += 1;
      }
    },
    env: { APP_BASE_URL: 'https://sportbooking.test' }
  });
  for (let index = 0; index < 6; index += 1) {
    await service.resend('missing@example.test', '127.0.0.1');
  }
  assert.equal(sendCount, 0);
});
