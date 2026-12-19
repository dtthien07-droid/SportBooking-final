'use strict';

const crypto = require('node:crypto');
const express = require('express');
const compression = require('compression');
const path = require('node:path');
const passwordHelper = require('./auth/password.helper');
const { createAuthService } = require('./auth/auth.service');
const { createProfileService } = require('./auth/profile.service');
const createFacilitiesRepository = require('./facilities/facilities.repository');
const { createFacilitiesService } = require('./facilities/facilities.service');
const createFacilitiesRouter = require('./facilities/facilities.routes');
const createSessionRouter = require('./auth/routes/auth.routes');
const createProfileRouter = require('./auth/routes/profile.routes');
const createRequireAuth = require('./auth/middleware/require-auth');
const createBookingRepository = require('./bookings/bookings.repository');
const { createBookingsService } = require('./bookings/bookings.service');
const createBookingsRouter = require('./bookings/bookings.routes');
const { createMatchmakingRepository } = require('./matchmaking/matchmaking.repository');
const { createMatchmakingService } = require('./matchmaking/matchmaking.service');
const createMatchmakingRouter = require('./matchmaking/matchmaking.routes');
const { createMatchRequestSchema } = require('./matchmaking/match-request-schema');
const createAdminRepository = require('./admin/admin.repository');
const { createAdminService } = require('./admin/admin.service');
const { createAdminFacilitiesService } = require('./admin/facilities.service');
const { createAdminSlotsService } = require('./admin/slots.service');
const { createFacilityImageStorage } = require('./admin/facility-image-storage');
const { createFacilityGeocoder } = require('./admin/facility-geocoder');
const createAdminRouter = require('./admin/admin.routes');
const { writeAudit } = require('./admin/admin-audit');
const createRequireAdmin = require('./auth/middleware/require-admin');
const { createNotificationsRepository } = require('./notifications/notifications.repository');
const { createNotificationsService } = require('./notifications/notifications.service');
const createNotificationsRouter = require('./notifications/notifications.routes');
const { createReviewsRepository } = require('./reviews/reviews.repository');
const { createReviewsService } = require('./reviews/reviews.service');
const { createReviewsRouter } = require('./reviews/reviews.routes');
const {
  notifyIncidentCancellation,
  notifyPendingIncidentCancellation
} = require('./notifications/notification-events');
const { getCookieName, getSecureCookieSetting } = require('./auth/session.cookie');
const { createSessionService } = require('./auth/session.service');
const createSessionRepository = require('./auth/repositories/session.repository');
const createUserRepository = require('./auth/repositories/user.repository');
const createPasswordResetRepository = require('./auth/password-reset.repository');
const { createPasswordResetService } = require('./auth/password-reset.service');
const { createGmailMailer } = require('./auth/gmail.mailer');
const createEmailVerificationRepository = require('./auth/email-verification.repository');
const { createEmailVerificationService } = require('./auth/email-verification.service');
const { createEmailDomainValidator } = require('./auth/email-domain.validator');
const healthRouter = require('./routes/health.routes');
const { logDatabaseError } = require('./config/database-error-logger');
const STATIC_CACHEABLE_EXTENSIONS = new Set([
  '.css', '.ico', '.jpeg', '.jpg', '.js', '.png', '.svg', '.webp', '.woff', '.woff2'
]);

function sendError(response, status, code, message, details = {}) {
  response.status(status).json({ error: { code, message, details } });
}

function databaseErrorContext(request) {
  const pathParts = request.path.split('/').filter(Boolean);
  const moduleName = pathParts[0] === 'api' && pathParts[1] === 'v1'
    ? pathParts[2] || 'api'
    : 'http';
  const routePath = typeof request.route?.path === 'string'
    ? request.route.path
    : 'unmatched';
  const routeModule = routePath.split('/').filter(Boolean)[0];

  return {
    module: moduleName === 'admin' && routeModule
      ? `admin/${routeModule}`
      : moduleName,
    operation: `${request.method} ${routePath}`
  };
}

function createApp({
  pool,
  env = process.env,
  logger = console,
  emailDomainValidator
} = {}) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A MySQL-compatible pool is required.');
  }

  const userRepository = createUserRepository(pool);
  const sessionRepository = createSessionRepository(pool);
  const matchmakingEnabled = String(env.MATCHMAKING_ENABLED || '').trim().toLowerCase() === 'true';
  const matchRequestSchema = createMatchRequestSchema(pool);
  const matchmakingRepository = createMatchmakingRepository(pool, { matchRequestSchema });
  const facilitiesRepository = createFacilitiesRepository(pool, { matchRequestSchema });
  const matchmakingService = createMatchmakingService(matchmakingRepository, {
    enabled: matchmakingEnabled,
    logger,
    env
  });
  const testEmailDomainValidator = async () => true;
  const sharedEmailDomainValidator = emailDomainValidator
    || ((env.APP_ENV || process.env.APP_ENV) === 'test'
      ? testEmailDomainValidator
      : createEmailDomainValidator({ timeoutMs: 3000 }));
  const authService = createAuthService({
    userRepository,
    emailDomainValidator: sharedEmailDomainValidator,
    accountStatus: (env.APP_ENV || process.env.APP_ENV) === 'test'
      ? 'ACTIVE'
      : 'PENDING_VERIFICATION'
  });
  const imageStorage = createFacilityImageStorage({ env });
  const profileService = createProfileService({
    userRepository,
    passwords: passwordHelper,
    imageStorage
  });
  const facilitiesService = createFacilitiesService(facilitiesRepository, {
    matchmakingService
  });
  const bookingsRepository = createBookingRepository(pool);
  const bookingsService = createBookingsService(bookingsRepository, {
    matchmakingEnabled,
    matchmakingService,
    env
  });
  const adminRepository = createAdminRepository(pool);
  const adminFacilitiesService = createAdminFacilitiesService(pool);
  const adminSlotsService = createAdminSlotsService(pool);
  const facilityGeocoder = createFacilityGeocoder();
  const adminService = createAdminService({
    adminRepository,
    bookingsRepository,
    notifyIncidentCancellation,
    notifyPendingIncidentCancellation,
    writeAudit,
    matchmakingService
  });
  const notificationsRepository = createNotificationsRepository(pool);
  const notificationsService = createNotificationsService(notificationsRepository);
  const reviewsRepository = createReviewsRepository(pool);
  const reviewsService = createReviewsService(reviewsRepository, {
    writeAudit,
    imageStorage
  });
  const sessionService = createSessionService({ sessionRepository });
  const passwordResetRepository = createPasswordResetRepository(pool);
  const gmailMailer = createGmailMailer({ env, logger });
  const emailVerificationRepository = createEmailVerificationRepository(pool);
  const emailVerificationService = createEmailVerificationService({
    repository: emailVerificationRepository,
    mailer: gmailMailer,
    env,
    logger,
    emailDomainValidator: sharedEmailDomainValidator
  });
  const passwordResetService = createPasswordResetService({
    repository: passwordResetRepository,
    mailer: gmailMailer,
    env,
    logger,
    emailDomainValidator: sharedEmailDomainValidator
  });
  const cookieName = getCookieName(env);
  const secureCookie = getSecureCookieSetting(env);
  const requireAuth = createRequireAuth({ sessionRepository, cookieName, secureCookie });
  const requireAdmin = createRequireAdmin();
  const app = express();

  app.disable('x-powered-by');
  app.use((request, response, next) => {
    request.requestId = crypto.randomUUID();
    response.set('X-Request-Id', request.requestId);
    next();
  });
  app.use(express.json({ limit: '16kb' }));
  app.use((request, response, next) => {
    response.locals.sessionCookieSecure = secureCookie || request.secure === true;
    next();
  });
  app.use(healthRouter);
  app.use('/api/v1/auth', createSessionRouter({
    authService,
    sessionService,
    sessionRepository,
    requireAuth,
    passwordResetService,
    emailVerificationService,
    userRepository,
    emailDomainValidator: sharedEmailDomainValidator,
    cookieName,
    matchmakingEnabled
  }));
  app.use('/api/v1/users', createProfileRouter({ profileService, requireAuth }));
  app.use('/api/v1/notifications', createNotificationsRouter({ notificationsService, requireAuth }));
  app.use('/api/v1', createMatchmakingRouter({ matchmakingService, requireAuth, logger }));
  app.use('/api/v1/bookings', createBookingsRouter({ bookingsService, requireAuth }));
  app.use('/api/v1', createReviewsRouter({
    reviewsService,
    requireAuth,
    requireAdmin
  }));
  app.use('/api/v1/admin', createAdminRouter({
    adminService,
    adminFacilitiesService,
    adminSlotsService,
    facilityImageStorage: imageStorage,
    facilityGeocoder,
    requireAuth,
    requireAdmin,
    logger
  }));
  app.use('/api/v1', createFacilitiesRouter({ facilitiesService, requireAuth }));
  app.get('/', (request, response) => {
    response.redirect(302, '/dang-nhap.html');
  });
  const frontendRoot = path.resolve(__dirname, '../../frontend');
  app.use('/uploads', express.static(path.resolve(__dirname, '../../infra/uploads'), {
    fallthrough: false,
    dotfiles: 'deny',
    index: false,
    maxAge: env.APP_ENV === 'production' ? '1y' : 0,
    immutable: env.APP_ENV === 'production'
  }));
  app.use(compression({
    threshold: 1024,
    filter(request, response) {
      const requestPath = request.path.toLowerCase();
      if (requestPath.startsWith('/admin/')
          || requestPath.startsWith('/admin-')
          || requestPath.startsWith('/quan-tri')) return false;
      return compression.filter(request, response);
    }
  }));
  app.use(express.static(frontendRoot, {
    index: false,
    setHeaders(response, filePath) {
      const relativePath = path.relative(frontendRoot, filePath);
      const topLevel = relativePath.split(path.sep)[0].toLowerCase();
      const fileName = path.basename(filePath).toLowerCase();
      if (topLevel === 'admin' || fileName.startsWith('admin-')
          || fileName.startsWith('quan-tri-')) return;
      if (STATIC_CACHEABLE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
        response.setHeader('Cache-Control', 'public, max-age=300');
      }
    }
  }));

  app.use((request, response) => {
    sendError(
      response,
      404,
      request.path.startsWith('/api/') ? 'ROUTE_NOT_FOUND' : 'NOT_FOUND',
      'Không tìm thấy đường dẫn yêu cầu.'
    );
  });

  app.use((error, request, response, next) => {
    if (response.headersSent) {
      return next(error);
    }
    if (error.type === 'entity.parse.failed') {
      return sendError(response, 400, 'INVALID_JSON', 'Request body must be valid JSON.');
    }
    if (error.type === 'entity.too.large') {
      const imageUpload = [
        '/api/v1/admin/facility-images/upload',
        '/api/v1/users/me/avatar'
      ].includes(request.path)
        || /^\/api\/v1\/reviews\/\d+\/images$/.test(request.path);
      return sendError(
        response,
        413,
        imageUpload ? 'IMAGE_TOO_LARGE' : 'PAYLOAD_TOO_LARGE',
        imageUpload ? 'Mỗi ảnh không được vượt quá 5 MB.' : 'Request body is too large.'
      );
    }
    if (Number.isInteger(error.status)
        && error.status >= 400 && error.status < 600
        && (error.status < 500 || error.expose === true)) {
      return sendError(
        response,
        error.status,
        error.code || 'REQUEST_ERROR',
        error.message || 'The request could not be completed.',
        error.details || {}
      );
    }
    const loggedDatabaseError = logDatabaseError(error, {
      ...databaseErrorContext(request),
      requestId: request.requestId,
      logger
    });
    if (!loggedDatabaseError && (env.APP_ENV === 'development' || env.APP_ENV === 'test')) {
      logger.error(error.stack || error);
    }
    return sendError(
      response,
      500,
      'INTERNAL_ERROR',
      'Không thể hoàn tất yêu cầu do lỗi hệ thống. Vui lòng thử lại.'
    );
  });

  app.locals.bookingsService = bookingsService;
  app.locals.userRepository = userRepository;
  app.locals.matchmakingService = matchmakingService;
  app.locals.matchmakingEnabled = matchmakingEnabled;
  if (env.APP_ENV === 'development') {
    logger.info(
      `[matchmaking] startup ${new Date().toISOString()} routes: `
      + 'GET /api/v1/match-config; '
      + 'GET /api/v1/match-requests; '
      + 'GET /api/v1/match-requests/mine; '
      + 'GET /api/v1/match-requests/owned; '
      + 'GET /api/v1/match-requests/:id; '
      + 'POST /api/v1/bookings/:id/match-requests; '
      + 'POST /api/v1/match-requests/:id/join; '
      + 'PATCH /api/v1/match-requests/:id/auto-relax; '
      + 'POST /api/v1/match-requests/:id/relax; '
      + 'POST /api/v1/match-requests/:id/cancel'
    );
  }
  return app;
}

module.exports = { createApp };
