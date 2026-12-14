'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const createMatchmakingRouter = require('../src/matchmaking/matchmaking.routes');

test('matchmaking API returns migration guidance when match_requests is missing', async () => {
  const missingTable = new Error(
    "Table 'sportbooking_dev.match_requests' doesn't exist"
  );
  missingTable.code = 'ER_NO_SUCH_TABLE';
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createMatchmakingRouter({
    matchmakingService: {
      async listRequests() {
        throw missingTable;
      }
    },
    requireAuth(request, response, next) {
      request.auth = { user: { id: '7' } };
      next();
    }
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/match-requests`
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: {
        code: 'MATCH_SCHEMA_NOT_READY',
        message: 'Cơ sở dữ liệu chưa cập nhật, hãy chạy migration cho Module 11',
        details: {}
      }
    });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('matchmaking API returns migration guidance when canonical columns are missing', async () => {
  const badField = new Error("Unknown column 'mr.cycle_ends_at' in 'field list'");
  badField.code = 'ER_BAD_FIELD_ERROR';
  badField.errno = 1054;
  badField.sqlMessage = "Unknown column 'mr.cycle_ends_at' in 'field list'";
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createMatchmakingRouter({
    matchmakingService: {
      async getRequest() {
        throw badField;
      }
    },
    requireAuth(request, response, next) {
      request.auth = { user: { id: '7' } };
      next();
    }
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/match-requests/8`
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: {
        code: 'MATCH_SCHEMA_NOT_READY',
        message: 'Cơ sở dữ liệu chưa cập nhật, hãy chạy migration cho Module 11',
        details: {}
      }
    });

  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('match result endpoint returns migration guidance instead of falling through to the id route', async () => {
  const missingTable = new Error(
    "Table 'sportbooking_test.match_requests' doesn't exist"
  );
  missingTable.code = 'ER_NO_SUCH_TABLE';
  const app = express();
  app.use('/api/v1', createMatchmakingRouter({
    matchmakingService: {
      async getMatchResult() {
        throw missingTable;
      },
      async getRequest() {
        throw new Error('The generic request route must not handle /result.');
      }
    },
    requireAuth(request, response, next) {
      request.auth = { user: { id: '7' } };
      next();
    }
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/match-requests/8/result`
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: {
        code: 'MATCH_SCHEMA_NOT_READY',
        message: 'Cơ sở dữ liệu chưa cập nhật, hãy chạy migration cho Module 11',
        details: {}
      }
    });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('unexpected SQL errors keep a distinct code and are logged with request id', async () => {
  const unexpected = new Error("Unknown column 'unexpected_field' in 'field list'");
  unexpected.code = 'ER_BAD_FIELD_ERROR';
  unexpected.sqlMessage = unexpected.message;
  const errors = [];
  const app = express();
  app.use((request, response, next) => {
    request.requestId = 'request-test-17';
    next();
  });
  app.use('/api/v1', createMatchmakingRouter({
    matchmakingService: {
      async listRequests() {
        throw unexpected;
      }
    },
    requireAuth(request, response, next) {
      request.auth = { user: { id: '7' } };
      next();
    },
    logger: {
      error(message) {
        errors.push(JSON.parse(message));
      }
    }
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/match-requests`
    );
    assert.equal(response.status, 500);
    assert.deepEqual((await response.json()).error, {
      code: 'MATCH_DATABASE_ERROR',
      message: 'Không thể hoàn tất yêu cầu tìm đối do lỗi cơ sở dữ liệu. Vui lòng thử lại.',
      details: {}
    });
    assert.equal(errors[0].code, 'ER_BAD_FIELD_ERROR');
    assert.equal(errors[0].sqlMessage, unexpected.sqlMessage);
    assert.equal(errors[0].requestId, 'request-test-17');
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
