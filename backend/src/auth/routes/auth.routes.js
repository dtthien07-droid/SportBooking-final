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
  matchmakingEnabled = false,
  userRepository,
  emailDomainValidator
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
    response.status(result.code === 'INVALID_EMAIL' ? 400 : 200).json(result);
  });

  router.post('/change-pending-email', async (request, response) => {
    const email = typeof request.body?.email === 'string'
      ? request.body.email.trim().toLowerCase()
      : '';
    const previousEmail = typeof request.body?.previousEmail === 'string'
      ? request.body.previousEmail.trim().toLowerCase()
      : '';
    if (!emailDomainValidator || !userRepository) {
      return response.status(400).json({ code: 'INVALID_EMAIL', message: 'Email không hợp lệ.' });
    }
    const { validateEmailAddress, maskEmail } = require('../email-domain.validator');
    const validated = await validateEmailAddress(email, {
      confirmEmailDomain: request.body?.confirmEmailDomain === true,
      emailDomainValidator
    });
    if (!validated.ok) {
      return response.status(400).json({
        code: 'INVALID_EMAIL',
        message: validated.message,
        suggestion: validated.suggestion
      });
    }
    const pending = await userRepository.findByEmail(previousEmail);
    if (!pending || pending.account_status !== 'PENDING_VERIFICATION') {
      return response.status(200).json({ message: 'Nếu email cũ thuộc tài khoản chờ xác minh, email mới đã được gửi xác minh.', emailMasked: undefined });
    }
    const existing = await userRepository.findByEmail(email);
    if (existing && existing.id !== pending.id) {
      return response.status(409).json({ code: 'ACCOUNT_CONFLICT', message: 'Email đã được sử dụng.' });
    }
    const affected = await userRepository.updatePendingEmail(pending.id, email);
    if (!affected) {
      return response.status(409).json({ code: 'EMAIL_NOT_PENDING', message: 'Tài khoản không còn chờ xác minh.' });
    }
    await emailVerificationService.createAndSend({ userId: pending.id, email });
    return response.status(200).json({
      message: 'Email xác minh mới đã được gửi.',
      emailMasked: maskEmail(email)
    });
  });

  return router;
}

module.exports = createAuthRouter;
