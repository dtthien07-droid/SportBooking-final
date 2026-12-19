'use strict';

const express = require('express');
const { cookieOptions } = require('../session.cookie');
const { SESSION_DURATION_MS } = require('../session.service');

function createAuthRouter({
  authService,
  sessionService,
  sessionRepository,
  passwordResetService,
  requireAuth,
  cookieName,
  matchmakingEnabled = false
}) {
  const router = express.Router();

  router.get('/email-config', (request, response) => {
    const emailConfig = require('../../config/email-domains.json');
    response.set('Cache-Control', 'public, max-age=300');
    response.json({
      commonProviders: emailConfig.commonProviders,
      commonTlds: emailConfig.commonTlds,
      typoTlds: emailConfig.typoTlds,
      allowedDomains: emailConfig.allowedDomains,
      softSuggestionProviders: emailConfig.softSuggestionProviders
    });
  });

  router.post('/register', async (request, response) => {
    const user = await authService.register(request.body);
    response.status(201).json({ user });
  });

  router.post('/login', async (request, response) => {
    const user = await authService.login(request.body);
    const { token } = await sessionService.startSession(user.id);
    const options = cookieOptions({ secure: response.locals.sessionCookieSecure });
    response.cookie(cookieName, token, { ...options, maxAge: SESSION_DURATION_MS });
    response.status(200).json({ user });
  });

  router.post('/logout', requireAuth, async (request, response) => {
    await sessionRepository.revokeByTokenHash(request.auth.tokenHash);
    response.clearCookie(cookieName, cookieOptions({
      secure: response.locals.sessionCookieSecure
    }));
    response.status(204).end();
  });

  router.get('/me', requireAuth, (request, response) => {
    response.json({
      user: request.auth.user,
      features: { matchmakingEnabled }
    });
  });

  router.post('/forgot-password', async (request, response) => {
    const forwardedFor = request.headers['x-forwarded-for'];
    const ip = typeof forwardedFor === 'string'
      ? forwardedFor.split(',')[0].trim()
      : request.ip;
    const result = await passwordResetService.requestReset({
      email: request.body?.email,
      ip
    });
    response.status(result.code === 'INVALID_EMAIL' ? 400 : 200).json(result);
  });

  router.post('/reset-password', async (request, response) => {
    const result = await passwordResetService.resetPassword({
      token: request.body?.token,
      password: request.body?.password,
      passwordConfirmation: request.body?.passwordConfirmation
    });
    response.status(result.ok ? 200 : 400).json(result.ok
      ? { message: 'Đặt lại mật khẩu thành công.' }
      : { code: result.code, message: result.message });
  });

  return router;
}

module.exports = createAuthRouter;
