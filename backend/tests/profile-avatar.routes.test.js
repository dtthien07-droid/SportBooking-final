'use strict';

const assert = require('node:assert/strict');
const express = require('express');
const test = require('node:test');
const createProfileRouter = require('../src/auth/routes/profile.routes');

async function listen(app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    })
  };
}

function createApp(calls) {
  const app = express();
  app.use('/api/v1/users', createProfileRouter({
    profileService: {
      async uploadAvatar(userId, input) {
        calls.push({ operation: 'upload', userId, input });
        return { id: userId, avatarUrl: '/uploads/avatars/avatar-test.png' };
      },
      async deleteAvatar(userId) {
        calls.push({ operation: 'delete', userId });
        return { id: userId, avatarUrl: null };
      }
    },
    requireAuth(request, response, next) {
      const userId = request.get('x-user-id');
      if (!userId) return response.status(401).json({ error: 'Unauthenticated' });
      request.auth = { user: { id: userId } };
      return next();
    }
  }));
  app.use((request, response) => response.status(404).json({ error: 'Not found' }));
  return app;
}

test('avatar routes are authenticated and always operate on the signed-in user', async () => {
  const calls = [];
  const server = await listen(createApp(calls));
  try {
    const url = `${server.baseUrl}/api/v1/users/me/avatar`;
    const anonymous = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    });
    assert.equal(anonymous.status, 401);

    const body = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const uploaded = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'image/png', 'x-user-id': '7' },
      body
    });
    assert.equal(uploaded.status, 200);
    assert.deepEqual(calls[0], {
      operation: 'upload',
      userId: '7',
      input: { contentType: 'image/png', bytes: body }
    });

    const wrongTarget = await fetch(`${server.baseUrl}/api/v1/users/8/avatar`, {
      method: 'POST',
      headers: { 'content-type': 'image/png', 'x-user-id': '7' },
      body
    });
    assert.equal(wrongTarget.status, 404);

    const deleted = await fetch(url, {
      method: 'DELETE',
      headers: { 'x-user-id': '7' }
    });
    assert.equal(deleted.status, 200);
    assert.deepEqual(calls[1], { operation: 'delete', userId: '7' });
  } finally {
    await server.close();
  }
});
