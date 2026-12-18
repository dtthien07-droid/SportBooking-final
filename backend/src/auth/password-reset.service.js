'use strict';

const crypto = require('node:crypto');
const passwordHelper = require('./password.helper');

const GENERIC_REQUEST_MESSAGE = 'Nếu email tồn tại, chúng tôi đã gửi hướng dẫn';
const INVALID_RESET_MESSAGE = 'Liên kết không hợp lệ hoặc đã hết hạn';

function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createRateLimiter() {
  const buckets = new Map();
  function allow(key) {
    const now = Date.now();
    const cutoff = now - 60 * 60 * 1000;
    const timestamps = (buckets.get(key) || []).filter((time) => time > cutoff);
    if (timestamps.length >= 5) {
      buckets.set(key, timestamps);
      return false;
    }
    timestamps.push(now);
    buckets.set(key, timestamps);
    return true;
  }
  return { allow };
}

function escapeText(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function createPasswordResetService({
  repository,
  mailer,
  env = process.env,
  logger = console,
  now = () => Date.now(),
  passwords = passwordHelper,
  sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))
}) {
  const limiter = createRateLimiter();

  async function requestReset({ email, ip }) {
    const started = now();
    const normalizedEmail = normalizeEmail(email);
    const emailAllowed = normalizedEmail
      ? limiter.allow(`email:${normalizedEmail}`)
      : true;
    const ipAllowed = ip ? limiter.allow(`ip:${String(ip)}`) : true;
    if (!emailAllowed || !ipAllowed) {
      logger.warn('[Password Reset] blocked-by-rate-limit');
      await sleep(Math.max(0, 300 - (now() - started)));
      return { message: GENERIC_REQUEST_MESSAGE };
    }

    if (normalizedEmail) {
      let user;
      try {
        user = await repository.findUserByEmail(normalizedEmail);
      } catch (error) {
        logger.error('[Password Reset] user lookup failed');
        await sleep(Math.max(0, 300 - (now() - started)));
        return { message: GENERIC_REQUEST_MESSAGE };
      }
      if (!user) {
        logger.info('[Password Reset] branch=no-user');
      } else if (user.account_status !== 'ACTIVE') {
        logger.warn(`[Password Reset] branch=invalid-account-status status=${user.account_status}`);
      } else {
        const rawToken = crypto.randomBytes(32).toString('base64url');
        const tokenHash = hashToken(rawToken);
        const expiresAt = new Date(now() + 30 * 60 * 1000);
        try {
          await repository.createToken(user.id, tokenHash, expiresAt);
        } catch (error) {
          logger.error('[Password Reset] branch=create-token-error');
          await sleep(Math.max(0, 300 - (now() - started)));
          return { message: GENERIC_REQUEST_MESSAGE };
        }
        const appBaseUrl = String(env.APP_BASE_URL || '').replace(/\/+$/, '');
        const link = `${appBaseUrl}/dat-lai-mat-khau.html?token=${encodeURIComponent(rawToken)}`;

        if (String(env.RESET_PASSWORD_MODE || '').toLowerCase() === 'demo') {
          if (env.NODE_ENV === 'production'
              && String(env.ALLOW_RESET_PASSWORD_DEMO_IN_PRODUCTION || '').toLowerCase() !== 'true') {
            logger.error('[Password Reset] Demo mode is blocked in production.');
          } else {
            logger.info('[Password Reset] branch=demo-link-generated');
          }
        } else {
          try {
            await mailer.sendMail({
              to: normalizedEmail,
              subject: 'Đặt lại mật khẩu SportBooking',
              text: `Bạn đã yêu cầu đặt lại mật khẩu. Mở liên kết sau trong 30 phút: ${link}`,
              html: `<p>Bạn đã yêu cầu đặt lại mật khẩu.</p><p><a href="${escapeText(link)}">Đặt lại mật khẩu</a></p><p>Liên kết hết hạn sau 30 phút.</p>`
            });
            logger.info('[Password Reset] branch=mail-send-success');
          } catch (error) {
            logger.error(`[Password Reset] branch=send-mail-error code=${error.message}`);
          }
        }
      }
    } else {
      logger.info('[Password Reset] branch=no-user');
    }
    await sleep(Math.max(0, 300 - (now() - started)));
    return { message: GENERIC_REQUEST_MESSAGE };
  }

  async function resetPassword({ token, password, passwordConfirmation }) {
    if (typeof password !== 'string'
        || password.length < 8
        || password !== passwordConfirmation
        || Buffer.byteLength(password, 'utf8') > 72) {
      return { ok: false, message: INVALID_RESET_MESSAGE };
    }
    if (typeof token !== 'string' || token.length === 0) {
      return { ok: false, message: INVALID_RESET_MESSAGE };
    }
    const tokenHash = hashToken(token);
    let passwordHash;
    try {
      passwordHash = await passwords.hashPassword(password);
    } catch (error) {
      return { ok: false, message: INVALID_RESET_MESSAGE };
    }
    const userId = await repository.resetPassword(tokenHash, passwordHash);
    if (!userId) return { ok: false, message: INVALID_RESET_MESSAGE };

    const user = typeof repository.findUserById === 'function'
      ? await repository.findUserById(userId)
      : null;
    if (user && user.email) {
      try {
        await mailer.sendMail({
          to: user.email,
          subject: 'Mật khẩu SportBooking đã được đổi',
          text: 'Mật khẩu của bạn vừa được đổi thành công.',
          html: '<p>Mật khẩu của bạn vừa được đổi thành công.</p>'
        });
      } catch (error) {
        logger.error(`[Password Reset] Confirmation mail failed: ${error.message}`);
      }
    }
    return { ok: true };
  }

  return { requestReset, resetPassword };
}

module.exports = {
  GENERIC_REQUEST_MESSAGE,
  INVALID_RESET_MESSAGE,
  createPasswordResetService,
  createRateLimiter,
  hashToken,
  normalizeEmail
};
