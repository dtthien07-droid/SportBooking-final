'use strict';

const crypto = require('node:crypto');
const { validateEmailAddress } = require('./email-domain.validator');

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createEmailVerificationService({
  repository,
  mailer,
  env = process.env,
  logger = console,
  now = () => Date.now(),
  emailDomainValidator
}) {
  const resendBuckets = new Map();

  function resendAllowed(key) {
    const cutoff = now() - 60 * 60 * 1000;
    const timestamps = (resendBuckets.get(key) || []).filter((time) => time > cutoff);
    if (timestamps.length >= 5) {
      resendBuckets.set(key, timestamps);
      return false;
    }
    timestamps.push(now());
    resendBuckets.set(key, timestamps);
    return true;
  }

  async function createAndSend({ userId, email }) {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now() + 30 * 60 * 1000);
    await repository.createToken(userId, tokenHash, expiresAt);
    const appBaseUrl = String(env.APP_BASE_URL || '').replace(/\/+$/, '');
    const link = `${appBaseUrl}/xac-minh-email.html?token=${encodeURIComponent(rawToken)}`;
    await mailer.sendMail({
      to: email,
      subject: 'Xác minh email SportBooking',
      text: `Xác minh địa chỉ email của bạn trong 30 phút: ${link}`,
      html: `<p>Chào bạn,</p><p><a href="${link.replace(/&/g, '&amp;')}">Xác minh email SportBooking</a></p><p>Liên kết hết hạn sau 30 phút.</p>`
    });
  }

  async function verify(token) {
    if (typeof token !== 'string' || token.length === 0) return false;
    return repository.verifyToken(hashToken(token));
  }

  async function resend(email, ip) {
    const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (emailDomainValidator) {
      const validated = await validateEmailAddress(normalized, { emailDomainValidator });
      if (!validated.ok) {
        return {
          ok: false,
          code: 'INVALID_EMAIL',
          message: validated.message,
          suggestion: validated.suggestion
        };
      }
    }
    if (!normalized || !resendAllowed(`email:${normalized}`) || (ip && !resendAllowed(`ip:${ip}`))) {
      return { message: 'Nếu tài khoản tồn tại và đang chờ xác minh, chúng tôi đã gửi lại email xác minh.' };
    }
    const user = await repository.findPendingByEmail(normalized);
    if (!user || user.account_status !== 'PENDING_VERIFICATION') {
      return { message: 'Nếu tài khoản tồn tại và đang chờ xác minh, chúng tôi đã gửi lại email xác minh.' };
    }
    try {
      await createAndSend({ userId: user.id, email: user.email });
    } catch (error) {
      logger.error(`[Email Verification] resend send failed: ${error.message}`);
    }
    return { message: 'Nếu tài khoản tồn tại và đang chờ xác minh, chúng tôi đã gửi lại email xác minh.' };
  }

  return { createAndSend, verify, resend };
}

module.exports = { createEmailVerificationService, hashToken };
