'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { closePool, getPool } = require('../src/config/database');
const { hashPassword } = require('../src/auth/password.helper');
const { createApp } = require('../src/app');
const { createFacilityImageStorage } = require('../src/admin/facility-image-storage');

if (process.env.APP_ENV !== 'test'
    || process.env.DB_NAME !== 'sportbooking_test'
    || process.env.DB_HOST !== '127.0.0.1'
    || process.env.DB_PORT !== '3306'
    || process.env.DB_SSL !== 'false'
    || process.env.SLOT_GENERATOR_ENABLED !== 'false') {
  throw new Error('Avatar integration tests require the local sportbooking_test database.');
}

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);

function cookiePair(setCookie) {
  assert.ok(setCookie, 'Login must set a session cookie.');
  return setCookie.split(';', 1)[0];
}

test('avatar upload validates image bytes, persists the owner URL, replaces, and deletes files', {
  timeout: 60000
}, async () => {
  const pool = getPool();
  const password = crypto.randomBytes(24).toString('base64url');
  const email = `avatar-${crypto.randomUUID()}@example.test`;
  const trackedUrls = [];
  let userId = null;
  let server;
  const storage = createFacilityImageStorage({
    env: { APP_ENV: 'test', UPLOAD_STORAGE: 'local' }
  });

  try {
    const [result] = await pool.execute(
      `INSERT INTO users
         (full_name, email, password_hash, role, created_at, updated_at)
       VALUES (?, ?, ?, 'USER', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      ['Avatar Integration User', email, await hashPassword(password)]
    );
    userId = result.insertId;
    const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
    assert.equal(databaseRows[0].database_name, 'sportbooking_test');

    const app = createApp({
      pool,
      env: { ...process.env, APP_ENV: 'test', UPLOAD_STORAGE: 'local' },
      emailDomainValidator: async () => true
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const login = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    assert.equal(login.status, 200);
    const cookie = cookiePair(login.headers.get('set-cookie'));
    const avatarPath = `${baseUrl}/api/v1/users/me/avatar`;

    const unauthenticated = await fetch(avatarPath, {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: png
    });
    assert.equal(unauthenticated.status, 401);

    const invalidMime = await fetch(avatarPath, {
      method: 'POST',
      headers: { 'content-type': 'image/gif', cookie },
      body: png
    });
    assert.equal(invalidMime.status, 400);
    const invalidSignature = await fetch(avatarPath, {
      method: 'POST',
      headers: { 'content-type': 'image/png', cookie },
      body: Buffer.from('not an image')
    });
    assert.equal(invalidSignature.status, 400);
    const tooLarge = await fetch(avatarPath, {
      method: 'POST',
      headers: { 'content-type': 'image/png', cookie },
      body: Buffer.alloc(5 * 1024 * 1024 + 1)
    });
    assert.equal(tooLarge.status, 413);

    const firstUpload = await fetch(avatarPath, {
      method: 'POST',
      headers: { 'content-type': 'image/png', cookie },
      body: png
    });
    assert.equal(firstUpload.status, 200);
    const firstUser = (await firstUpload.json()).user;
    assert.match(firstUser.avatarUrl, /^\/uploads\/avatars\/avatar-[0-9a-f-]+\.png$/);
    trackedUrls.push(firstUser.avatarUrl);
    const [storedFirst] = await pool.execute(
      'SELECT avatar_url FROM users WHERE id = ?',
      [userId]
    );
    assert.equal(storedFirst[0].avatar_url, firstUser.avatarUrl);

    const secondUpload = await fetch(avatarPath, {
      method: 'POST',
      headers: { 'content-type': 'image/png', cookie },
      body: png
    });
    assert.equal(secondUpload.status, 200);
    const secondUser = (await secondUpload.json()).user;
    trackedUrls.push(secondUser.avatarUrl);
    assert.notEqual(secondUser.avatarUrl, firstUser.avatarUrl);
    await assert.rejects(
      fs.access(path.resolve(__dirname, '../../infra', firstUser.avatarUrl.slice(1))),
      { code: 'ENOENT' }
    );

    const currentUser = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { cookie, 'cache-control': 'no-store' }
    });
    assert.equal((await currentUser.json()).user.avatarUrl, secondUser.avatarUrl);

    const removed = await fetch(avatarPath, { method: 'DELETE', headers: { cookie } });
    assert.equal(removed.status, 200);
    assert.equal((await removed.json()).user.avatarUrl, null);
    await assert.rejects(
      fs.access(path.resolve(__dirname, '../../infra', secondUser.avatarUrl.slice(1))),
      { code: 'ENOENT' }
    );
  } finally {
    for (const url of trackedUrls) await storage.deleteByUrl(url);
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
    if (userId) await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
    await closePool();
  }
});
