'use strict';

const passwordHelper = require('./password.helper');
const { formatGender, formatSkillLevel } = require('./profile-labels');
const {
  createEmailDomainValidator,
  validateEmailAddress
} = require('./email-domain.validator');

const TERMS_TEXT = 'Tôi đồng ý sử dụng SportBooking đúng mục đích đặt sân, cung cấp thông tin chính xác, và tuân thủ nội quy, chính sách hủy của từng cơ sở.';
const MAX_PASSWORD_BYTES = 72;
const GENDERS = new Set(['MALE', 'FEMALE', 'OTHER']);
const SKILL_LEVELS = new Set(['BEGINNER', 'INTERMEDIATE', 'GOOD']);
const FAVORITE_SPORTS = new Set(['badminton', 'soccer', 'pickleball']);

function createAuthError(status, code, message, details = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.details = details;
  return error;
}

function badRequest(message, details = {}) {
  return createAuthError(400, 'VALIDATION_ERROR', message, details);
}

function normalizeEmail(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }

  return email;
}

function normalizePhone(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const phone = value.trim().replace(/[\s().-]/g, '');
  if (!/^\+?\d{8,15}$/.test(phone)) {
    return null;
  }

  return phone;
}

function toEpochMilliseconds(value) {
  if (value instanceof Date) {
    const time = value.getTime();
    if (!Number.isFinite(time)) {
      throw new Error('The stored login lock timestamp is invalid.');
    }
    return time;
  }

  const time = Date.parse(value);
  if (!Number.isFinite(time)) {
    throw new Error('The stored login lock timestamp is invalid.');
  }
  return time;
}

function toPublicUser(user) {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    phone: user.phone,
    gender: user.gender,
    genderLabel: formatGender(user.gender),
    skillLevel: user.skill_level,
    skillLevelLabel: formatSkillLevel(user.skill_level),
    favoriteSport: user.favorite_sport || null,
    avatarUrl: user.avatar_url || null,
    role: user.role
  };
}

function isDuplicateEntry(error) {
  return error && error.code === 'ER_DUP_ENTRY';
}

function createAuthService({
  userRepository,
  passwords = passwordHelper,
  now = () => Date.now(),
  emailDomainValidator = createEmailDomainValidator(),
  accountStatus = 'PENDING_VERIFICATION'
}) {
  if (!userRepository
      || typeof userRepository.findByEmail !== 'function'
      || typeof userRepository.findByPhone !== 'function'
      || typeof userRepository.createUser !== 'function'
      || typeof userRepository.recordFailedLogin !== 'function'
      || typeof userRepository.resetFailedLogins !== 'function') {
    throw new TypeError('A compatible user repository is required.');
  }

  if (!passwords
      || typeof passwords.hashPassword !== 'function'
      || typeof passwords.comparePassword !== 'function') {
    throw new TypeError('A compatible password helper is required.');
  }
  if (typeof emailDomainValidator !== 'function') {
    throw new TypeError('An email domain validator is required.');
  }

  async function register(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw badRequest('Registration data is required.');
    }

    const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : '';
    const email = normalizeEmail(input.email);
    const phone = normalizePhone(input.phone);
    const password = input.password;
    const gender = input.gender === undefined ? null : input.gender;
    const rawSkillLevel = input.skill_level === undefined
      ? input.skillLevel
      : input.skill_level;
    const skillLevel = rawSkillLevel === 'ADVANCED' ? 'GOOD' : (rawSkillLevel || null);
    const rawFavoriteSport = input.favorite_sport === undefined
      ? input.favoriteSport
      : input.favorite_sport;
    const favoriteSport = rawFavoriteSport || null;

    if (!fullName || fullName.length > 120) {
      throw badRequest('Full name is required and must be at most 120 characters.');
    }
    if (!email) {
      throw badRequest('A valid email is required.');
    }
    const emailDomainConfirmed = input.confirmEmailDomain === true
      || input.emailDomainConfirmed === true
      || input.confirmedEmailDomain === true;
    const emailValidation = await validateEmailAddress(email, {
      confirmEmailDomain: emailDomainConfirmed,
      emailDomainValidator
    });
    if (!emailValidation.ok) {
      throw createAuthError(
        400,
        'INVALID_EMAIL',
        emailValidation.message,
        { suggestion: emailValidation.suggestion }
      );
    }
    if (!phone) {
      throw badRequest('A valid phone number is required.');
    }
    if (gender !== null && !GENDERS.has(gender)) {
      throw badRequest('Gender is invalid.');
    }
    if (skillLevel !== null && !SKILL_LEVELS.has(skillLevel)) {
      throw badRequest('Skill level is invalid.');
    }
    if (favoriteSport !== null && !FAVORITE_SPORTS.has(favoriteSport)) {
      throw badRequest('Favorite sport is invalid.');
    }
    if (typeof password !== 'string'
        || password.length < 8
        || Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
      throw badRequest('Password must be at least 8 characters and at most 72 UTF-8 bytes.');
    }
    if (input.termsAccepted !== true) {
      throw badRequest('Registration terms must be accepted.');
    }
    const existingUser = await userRepository.findByEmail(email);
    if (existingUser && existingUser.account_status === 'ACTIVE') {
      throw createAuthError(409, 'ACCOUNT_CONFLICT', 'Email or phone number is already registered.');
    }
    if (existingUser && existingUser.account_status === 'PENDING_VERIFICATION') {
      const createdAt = existingUser.created_at instanceof Date
        ? existingUser.created_at.getTime()
        : Date.parse(existingUser.created_at);
      if (!Number.isFinite(createdAt) || now() - createdAt < 24 * 60 * 60 * 1000) {
        throw createAuthError(409, 'ACCOUNT_CONFLICT', 'Email or phone number is already registered.');
      }
    }
    if (await userRepository.findByPhone(phone)) {
      throw createAuthError(409, 'ACCOUNT_CONFLICT', 'Email or phone number is already registered.');
    }

    const passwordHash = await passwords.hashPassword(password);
    let id;
    try {
      if (existingUser?.account_status === 'PENDING_VERIFICATION'
          && typeof userRepository.updatePendingUser === 'function') {
        await userRepository.updatePendingUser(existingUser.id, {
          fullName,
          email,
          passwordHash,
          phone,
          gender,
          skillLevel,
          favoriteSport,
          termsAcceptedAt: new Date(now())
        });
        id = existingUser.id;
      } else {
        id = await userRepository.createUser({
          fullName,
          email,
          passwordHash,
          phone,
          gender,
          skillLevel,
          favoriteSport,
          accountStatus,
          termsAcceptedAt: new Date(now())
        });
      }
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw createAuthError(409, 'ACCOUNT_CONFLICT', 'Email or phone number is already registered.');
      }
      throw error;
    }

    return {
      id,
      fullName,
      email,
      phone,
      gender,
      skillLevel,
      favoriteSport,
      role: 'USER'
    };
  }

  async function login(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw badRequest('Login data is required.');
    }

    const email = normalizeEmail(input.email);
    if (!email || typeof input.password !== 'string' || input.password.length === 0) {
      throw badRequest('A valid email and password are required.');
    }

    const user = await userRepository.findByEmail(email);
    if (!user) {
      throw createAuthError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    if (user.account_status === 'ADMIN_LOCKED') {
      throw createAuthError(
        403,
        'ACCOUNT_LOCKED',
        'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.'
      );
    }
    if (user.account_status === 'PENDING_VERIFICATION') {
      throw createAuthError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Tài khoản chưa được xác minh email. Vui lòng kiểm tra hộp thư.'
      );
    }

    if (user.login_locked_until !== null && user.login_locked_until !== undefined) {
      const lockedUntil = toEpochMilliseconds(user.login_locked_until);
      if (lockedUntil > now()) {
        throw createAuthError(423, 'LOGIN_TEMPORARILY_LOCKED', 'Login is temporarily locked.');
      }
      await userRepository.resetFailedLogins(email);
    }

    const passwordMatches = await passwords.comparePassword(input.password, user.password_hash);
    if (!passwordMatches) {
      await userRepository.recordFailedLogin(email);
      throw createAuthError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }

    await userRepository.resetFailedLogins(email);
    return toPublicUser(user);
  }

  return { login, register };
}

module.exports = {
  TERMS_TEXT,
  createAuthService
};
