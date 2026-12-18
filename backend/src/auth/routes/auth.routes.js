'use strict';

const express = require('express');
const { cookieOptions } = require('../session.cookie');
const { SESSION_DURATION_MS } = require('../session.service');

function createAuthRouter({
  authService,
  sessionService,
  sessionRepository,
  passwordResetService,
  emailVerificationService,
  requireAuth,
  cookieName,
  matchmakingEnabled = false
}) {
  const router = express.Router();

  router.post('/register', async (request, response) => {
    const user = await authService.register(request.body);
    try {
      await emailVerificationService.createAndSend({
        userId: user.id,
        email: user.email
      });
    } catch (error) {
      console.error(`[Email Verification] initial send failed: ${error.code || error.message}`);
    }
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
    response.status(200).json(result);
  });

  router.post('/reset-password', async (request, response) => {
    const result = await passwordResetService.resetPassword({
      token: request.body?.token,
      password: request.body?.password,
      passwordConfirmation: request.body?.passwordConfirmation
    });
    response.status(result.ok ? 200 : 400).json(result.ok
      ? { message: 'Đặt lại mật khẩu thành công.' }
      : { message: result.message });
  });

  router.get('/verify-email', async (request, response) => {
    const verified = await emailVerificationService.verify(request.query?.token);
    response.status(verified ? 200 : 400).json(
      verified
        ? { message: 'Email đã được xác minh thành công.' }
        : { message: 'Liên kết xác minh không hợp lệ hoặc đã hết hạn.' }
    );
  });

  router.post('/resend-verification', async (request, response) => {
    const forwardedFor = request.headers['x-forwarded-for'];
    const ip = typeof forwardedFor === 'string'
      ? forwardedFor.split(',')[0].trim()
      : request.ip;
    const result = await emailVerificationService.resend(request.body?.email, ip);
    response.status(200).json(result);
  });

  return router;
}

module.exports = createAuthRouter;
