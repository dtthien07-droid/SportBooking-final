'use strict';

const express = require('express');
const { logDatabaseError } = require('../config/database-error-logger');
const { missingMatchRequestColumnFromError } = require('./match-request-schema');

const MATCH_SCHEMA_MESSAGE = 'Cơ sở dữ liệu chưa cập nhật, hãy chạy migration cho Module 11';

function logMatchSchemaError(error, request, logger) {
  const operation = `${request.method} ${request.route?.path || request.path}`;
  if (logDatabaseError(error, {
    module: 'matchmaking',
    operation,
    requestId: request.requestId,
    logger
  })) return;

  logger.error(JSON.stringify({
    timestamp: new Date().toISOString(),
    code: error.code || 'MATCH_SCHEMA_NOT_READY',
    missingColumns: error.missingColumns || [],
    module: 'matchmaking',
    operation,
    requestId: request.requestId || null
  }));
}

function sendMissingMatchTable(response, error, request, logger) {
  logMatchSchemaError(error, request, logger);
  response.status(503).json({
    error: {
      code: 'MATCH_SCHEMA_NOT_READY',
      message: MATCH_SCHEMA_MESSAGE,
      details: {}
    }
  });
}

function isMissingMatchTable(error) {
  if (error?.code === 'MATCH_SCHEMA_NOT_READY') return true;
  if (error?.code === 'ER_NO_SUCH_TABLE') {
    return /match_requests|match_request_events/i.test(String(error.message));
  }
  return Boolean(missingMatchRequestColumnFromError(error));
}

function handleMatchApiError(error, request, response, logger) {
  if (isMissingMatchTable(error)) {
    sendMissingMatchTable(response, error, request, logger);
    return;
  }
  if (logDatabaseError(error, {
    module: 'matchmaking',
    operation: `${request.method} ${request.route?.path || request.path}`,
    requestId: request.requestId,
    logger
  })) {
    response.status(500).json({
      error: {
        code: 'MATCH_DATABASE_ERROR',
        message: 'Không thể hoàn tất yêu cầu tìm đối do lỗi cơ sở dữ liệu. Vui lòng thử lại.',
        details: {}
      }
    });
    return;
  }
  throw error;
}

function createMatchmakingRouter({ matchmakingService, requireAuth, logger = console }) {
  const router = express.Router();

  router.get('/match-config', (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(matchmakingService.getPublicConfig());
  });

  router.get('/match-requests', requireAuth, async (request, response) => {
    try {
      const result = await matchmakingService.listRequests(
        request.auth.user.id,
        request.query
      );
      response.set('Cache-Control', 'no-store');
      response.json(result);
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  router.get('/match-requests/mine', requireAuth, async (request, response) => {
    try {
      response.set('Cache-Control', 'no-store');
      response.json(await matchmakingService.getMyMatches(
        request.auth.user.id,
        request.query
      ));
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  router.get('/match-requests/owned', requireAuth, async (request, response) => {
    try {
      response.set('Cache-Control', 'no-store');
      response.json(await matchmakingService.getOwnedRequests(
        request.auth.user.id,
        request.query
      ));
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  router.get('/match-requests/:id/result', requireAuth, async (request, response) => {
    try {
      const result = await matchmakingService.getMatchResult(
        request.params.id,
        request.auth.user.id
      );
      response.set('Cache-Control', 'no-store');
      response.json(result);
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  router.get('/match-requests/:id', requireAuth, async (request, response) => {
    try {
      const result = await matchmakingService.getRequest(
        request.params.id,
        request.auth.user.id
      );
      response.set('Cache-Control', 'no-store');
      response.json(result);
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  router.post('/bookings/:id/match-requests', requireAuth, async (request, response) => {
    try {
      const result = await matchmakingService.openForBooking(
        request.auth.user.id,
        request.params.id,
        request.requestId
      );
      response.status(result.created ? 201 : 200).json(result);
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  router.post('/match-requests/:id/join', requireAuth, async (request, response) => {
    try {
      const result = await matchmakingService.joinRequest(
        request.params.id,
        request.auth.user.id,
        request.body,
        request.requestId
      );
      response.json(result);
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  router.patch('/match-requests/:id/auto-relax', requireAuth, async (request, response) => {
    try {
      const result = await matchmakingService.setAutoRelax(
        request.params.id,
        request.auth.user.id,
        request.body,
        request.requestId
      );
      response.set('Cache-Control', 'no-store');
      response.json(result);
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  router.post('/match-requests/:id/relax', requireAuth, async (request, response) => {
    try {
      const result = await matchmakingService.relaxRequest(
        request.params.id,
        request.auth.user.id,
        request.requestId
      );
      response.json(result);
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  router.post('/match-requests/:id/cancel', requireAuth, async (request, response) => {
    try {
      const result = await matchmakingService.cancelRequest(
        request.params.id,
        request.auth.user.id,
        request.requestId
      );
      response.json(result);
    } catch (error) {
      handleMatchApiError(error, request, response, logger);
    }
  });

  return router;
}

module.exports = createMatchmakingRouter;
