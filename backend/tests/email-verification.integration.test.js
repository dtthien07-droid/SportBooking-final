'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

if (process.env.APP_ENV !== 'test' || process.env.DB_NAME !== 'sportbooking_test') {
  throw new Error('Email verification integration tests require sportbooking_test.');
}

const { closePool, getPool } = require('../src/config/database');
const createEmailVerificationRepository = require('../src/auth/email-verification.repository');
const { hashToken } = require('../src/auth/email-verification.service');
const { hashPassword } = require('../src/auth/password.helper');

test('email verification moves pending user to active once', async () => {
  const pool = getPool();
  const repository = createEmailVerificationRepository(pool);
  const email = `verify-${crypto.randomUUID()}@example.test`;
  const phone = `+84${crypto.randomInt(100000000, 900000000)}`;
  let userId;
  try {
    const passwordHash = await hashPassword('Verify123');
    const [insert] = await pool.execute(
      `INSERT INTO users
         (full_name, email, password_hash, phone, role, account_status,
          terms_accepted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'USER', 'PENDING_VERIFICATION',
               UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      ['Verify Test', email, passwordHash, phone]
    );
    userId = insert.insertId;
    const rawToken = crypto.randomBytes(32).toString('base64url');
    await repository.createToken(userId, hashToken(rawToken), new Date(Date.now() + 30 * 60 * 1000));
    assert.equal(await repository.verifyToken(hashToken(rawToken)), true);
    assert.equal(await repository.verifyToken(hashToken(rawToken)), false);
    const [rows] = await pool.execute(
      'SELECT account_status FROM users WHERE id = ?',
      [userId]
    );
    assert.equal(rows[0].account_status, 'ACTIVE');

    const expiredToken = crypto.randomBytes(32).toString('base64url');
    await repository.createToken(userId, hashToken(expiredToken), new Date(Date.now() - 1000));
    assert.equal(await repository.verifyToken(hashToken(expiredToken)), false);
  } finally {
    if (userId) await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
    await closePool();
  }
});
