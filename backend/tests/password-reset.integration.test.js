'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

if (process.env.APP_ENV !== 'test' || process.env.DB_NAME !== 'sportbooking_test') {
  throw new Error('Password reset integration tests require sportbooking_test.');
}

const { closePool, getPool } = require('../src/config/database');
const createPasswordResetRepository = require('../src/auth/password-reset.repository');
const { hashToken } = require('../src/auth/password-reset.service');
const { hashPassword, comparePassword } = require('../src/auth/password.helper');

test('password reset tokens are hashed and reset invalidates old tokens and sessions', async () => {
  const pool = getPool();
  const repository = createPasswordResetRepository(pool);
  const email = `reset-${crypto.randomUUID()}@example.test`;
  const phone = `+84${crypto.randomInt(100000000, 900000000)}`;
  const originalHash = await hashPassword('Original123');
  let userId;

  try {
    const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
    assert.equal(databaseRows[0].database_name, 'sportbooking_test');
    const [insertUser] = await pool.execute(
      `INSERT INTO users
         (full_name, email, password_hash, phone, role, account_status,
          terms_accepted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'USER', 'ACTIVE', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      ['Reset Test', email, originalHash, phone]
    );
    userId = insertUser.insertId;

    const rawOld = crypto.randomBytes(32).toString('base64url');
    const rawNew = crypto.randomBytes(32).toString('base64url');
    await repository.createToken(userId, hashToken(rawOld), new Date(Date.now() + 30 * 60 * 1000));
    await repository.createToken(userId, hashToken(rawNew), new Date(Date.now() + 30 * 60 * 1000));
    const oldHash = await hashPassword('OldToken123');
    assert.deepEqual(await repository.resetPassword(hashToken(rawOld), oldHash), { status: 'USED' });

    const rawExpired = crypto.randomBytes(32).toString('base64url');
    await pool.execute(
      `INSERT INTO password_reset_tokens
         (user_id, token_hash, expires_at, used_at, created_at)
       VALUES (?, ?, DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 MINUTE), NULL, UTC_TIMESTAMP(3))`,
      [userId, hashToken(rawExpired)]
    );
    const expiredNewHash = await hashPassword('Expired123');
    assert.deepEqual(await repository.resetPassword(hashToken(rawExpired), expiredNewHash), { status: 'EXPIRED' });

    const [stored] = await pool.execute(
      `SELECT token_hash, used_at
       FROM password_reset_tokens
       WHERE user_id = ?`,
      [userId]
    );
    assert.equal(stored.length, 3);
    assert.equal(stored.some((row) => row.token_hash === hashToken(rawOld)), true);
    assert.equal(stored.some((row) => row.token_hash === hashToken(rawNew)), true);
    assert.equal(stored.every((row) => row.token_hash !== rawOld && row.token_hash !== rawNew), true);
    assert.equal(stored.find((row) => row.token_hash === hashToken(rawOld)).used_at !== null, true);

    const sessionHash = crypto.createHash('sha256').update('old-session').digest('hex');
    await pool.execute(
      `INSERT INTO user_sessions
         (user_id, token_hash, expires_at, revoked_at, created_at)
       VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 8 HOUR), NULL, UTC_TIMESTAMP(3))`,
      [userId, sessionHash]
    );

    const newHash = await hashPassword('Changed123');
    const resetResult = await repository.resetPassword(hashToken(rawNew), newHash);
    assert.equal(resetResult.status, 'VALID');
    assert.equal(resetResult.userId, userId);
    assert.deepEqual(await repository.resetPassword(hashToken(rawNew), newHash), { status: 'USED' });

    const [userRows] = await pool.execute(
      'SELECT password_hash FROM users WHERE id = ?',
      [userId]
    );
    assert.equal(await comparePassword('Changed123', userRows[0].password_hash), true);

    const [sessionRows] = await pool.execute(
      'SELECT revoked_at FROM user_sessions WHERE user_id = ?',
      [userId]
    );
    assert.equal(sessionRows[0].revoked_at !== null, true);
  } finally {
    if (userId) await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
    await closePool();
  }
});
