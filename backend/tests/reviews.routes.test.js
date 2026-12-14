'use strict';

const assert = require('node:assert/strict');
const express = require('express');
const test = require('node:test');
const createRequireAdmin = require('../src/auth/middleware/require-admin');
const { createReviewsRouter } = require('../src/reviews/reviews.routes');

test('admin review list requires authentication and the ADMIN role', async () => {
  let listCalls = 0;
  const app = express();
  app.use('/api/v1', createReviewsRouter({
    reviewsService: {
      async listAdmin() {
        listCalls += 1;
        return { reviews: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } };
      }
    },
    requireAuth(request, response, next) {
      const role = request.get('x-test-role');
      if (!role) return response.status(401).json({ error: { code: 'UNAUTHENTICATED' } });
      request.auth = { user: { id: '10', role } };
      return next();
    },
    requireAdmin: createRequireAdmin()
  }));
  app.use((error, request, response, next) => {
    response.status(error.status || 500).json({
      error: { code: error.code || 'INTERNAL_ERROR' }
    });
  });

  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const address = server.address();
    const url = `http://127.0.0.1:${address.port}/api/v1/admin/reviews`;
    const unauthenticated = await fetch(url);
    assert.equal(unauthenticated.status, 401);

    const user = await fetch(url, { headers: { 'x-test-role': 'USER' } });
    assert.equal(user.status, 403);
    assert.equal((await user.json()).error.code, 'ADMIN_REQUIRED');

    const admin = await fetch(url, { headers: { 'x-test-role': 'ADMIN' } });
    assert.equal(admin.status, 200);
    assert.equal(admin.headers.get('cache-control'), 'no-store');
    assert.equal(listCalls, 1);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
