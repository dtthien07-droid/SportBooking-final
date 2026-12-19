'use strict';

const crypto = require('node:crypto');
const passwordHelper = require('./password.helper');
const {
  suggestEmailDomain,
  validateEmailAddress
} = require('./email-domain.validator');

const GENERIC_REQUEST_MESSAGE = 'Nếu email này đã đăng ký trên hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu. Vui lòng kiểm tra hộp thư đến và cả mục thư rác (Spam). Chỉ email đã đăng ký trên SportBooking mới nhận được thư.';
const INVALID_EMAIL_MESSAGE = 'Email không hợp lệ.';
const INVALID_RESET_MESSAGE = 'Liên kết không hợp lệ hoặc đã hết hạn';
const USED_RESET_MESSAGE = 'Liên kết đặt lại mật khẩu đã được sử dụng';
const EXPIRED_RESET_MESSAGE = 'Liên kết đặt lại mật khẩu đã hết hạn';
const PASSWORD_LENGTH_MESSAGE = 'Mật khẩu phải có ít nhất 8 ký tự';
const PASSWORD_MATCH_MESSAGE = 'Mật khẩu nhập lại không khớp';
const PASSWORD_LENGTH_BYTES_MESSAGE = 'Mật khẩu vượt quá độ dài cho phép';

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

function buildResetLink(appBaseUrl, rawToken) {
  const normalizedBaseUrl = String(appBaseUrl || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(normalizedBaseUrl)) return null;
  try {
    const url = new URL(normalizedBaseUrl);
    if (url.username || url.password || url.search || url.hash) return null;
  } catch (_) {
    return null;
  }
  return `${normalizedBaseUrl}/dat-lai-mat-khau.html?token=${encodeURIComponent(rawToken)}`;
}

function createPasswordResetService({
  repository,
  mailer,
  env = process.env,
  logger = console,
  now = () => Date.now(),
  passwords = passwordHelper,
  sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  emailDomainValidator
}) {
  const limiter = createRateLimiter();

  async function requestReset({ email, ip }) {
    const started = now();
    const normalizedEmail = normalizeEmail(email);
    const rawEmail = typeof email === 'string' ? email : '';
    const suggestion = suggestEmailDomain(rawEmail);
    if (!normalizedEmail || suggestion) {
      return {
        ok: false,
        code: 'INVALID_EMAIL',
        message: INVALID_EMAIL_MESSAGE,
        suggestion
      };
    }
    if (emailDomainValidator) {
      const validated = await validateEmailAddress(normalizedEmail, { emailDomainValidator });
      if (!validated.ok) {
        return {
          ok: false,
          code: 'INVALID_EMAIL',
          message: validated.message,
          suggestion: validated.suggestion
        };
      }
    }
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
      } else if (!['ACTIVE', 'PENDING_VERIFICATION'].includes(user.account_status)) {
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
        const link = buildResetLink(env.APP_BASE_URL, rawToken);
        if (!link) {
          logger.error('[Password Reset] APP_BASE_URL is missing or invalid; reset mail not sent.');
        } else {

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
                text: `Bạn đã yêu cầu đặt lại mật khẩu. Mở liên kết sau trong 30 phút.`,
                html: `<p>Bạn đã yêu cầu đặt lại mật khẩu.</p><p><a href="${escapeText(link)}">Đặt lại mật khẩu</a></p><p>Liên kết hết hạn sau 30 phút.</p>`
              });
              logger.info('[Password Reset] branch=mail-send-success');
            } catch (error) {
              logger.error('[Password Reset] branch=send-mail-error');
            }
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
    if (typeof password !== 'string' || password.length < 8) {
      return { ok: false, code: 'PASSWORD_LENGTH', message: PASSWORD_LENGTH_MESSAGE };
    }
    if (password !== passwordConfirmation) {
      return { ok: false, code: 'PASSWORD_MATCH', message: PASSWORD_MATCH_MESSAGE };
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
      return { ok: false, code: 'PASSWORD_LENGTH_BYTES', message: PASSWORD_LENGTH_BYTES_MESSAGE };
    }
    if (typeof token !== 'string' || token.length === 0) {
      return { ok: false, code: 'TOKEN_INVALID', message: INVALID_RESET_MESSAGE };
    }
    const tokenHash = hashToken(token);
    let passwordHash;
    try {
      passwordHash = await passwords.hashPassword(password);
    } catch (error) {
      return { ok: false, code: 'PASSWORD_INVALID', message: PASSWORD_LENGTH_BYTES_MESSAGE };
    }
    const resetResult = await repository.resetPassword(tokenHash, passwordHash);
    const status = typeof resetResult === 'object' && resetResult
      ? resetResult.status
      : resetResult
        ? 'VALID'
        : 'INVALID';
    const userId = typeof resetResult === 'object' && resetResult
      ? resetResult.userId
      : resetResult;
    if (status === 'USED') {
      return { ok: false, code: 'TOKEN_USED', message: USED_RESET_MESSAGE };
    }
    if (status === 'EXPIRED') {
      return { ok: false, code: 'TOKEN_EXPIRED', message: EXPIRED_RESET_MESSAGE };
    }
    if (status !== 'VALID' || !userId) {
      return { ok: false, code: 'TOKEN_INVALID', message: INVALID_RESET_MESSAGE };
    }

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
  INVALID_EMAIL_MESSAGE,
  INVALID_RESET_MESSAGE,
  USED_RESET_MESSAGE,
  EXPIRED_RESET_MESSAGE,
  PASSWORD_LENGTH_MESSAGE,
  PASSWORD_MATCH_MESSAGE,
  PASSWORD_LENGTH_BYTES_MESSAGE,
  createPasswordResetService,
  createRateLimiter,
  hashToken,
  buildResetLink,
  normalizeEmail
};
