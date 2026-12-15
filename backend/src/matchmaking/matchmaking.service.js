'use strict';

const crypto = require('node:crypto');
const { databaseErrorMetadata, logDatabaseError } = require('../config/database-error-logger');
const { missingMatchRequestColumnFromError } = require('./match-request-schema');
const { readMatchScheduleConfig, calculateMatchSchedule, calculateStoredDecisionWindow } = require('./match-schedule');

const MAX_LIST_SIZE = 50;
const MAX_HISTORY_PAGE_SIZE = 50;
const MATCH_REQUEST_STATUSES = new Set([
  'SEARCHING',
  'WAITING_RELAX',
  'MATCHED',
  'EXPIRED',
  'CANCELLED'
]);

function createMatchmakingError(status, code, message, details = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.details = details;
  return error;
}

function isMissingMatchRequestsTable(error) {
  if (error?.code === 'MATCH_SCHEMA_NOT_READY') return true;
  if (error?.code === 'ER_NO_SUCH_TABLE') {
    return /match_requests|match_request_events/i.test(String(error.message));
  }
  const missingColumn = missingMatchRequestColumnFromError(error);
  if (missingColumn) {
    error.missingColumns = [missingColumn];
    return true;
  }
  return false;
}

function missingMatchRequestsTableError() {
  return createMatchmakingError(
    503,
    'MATCH_SCHEMA_NOT_READY',
    'Cơ sở dữ liệu chưa cập nhật, hãy chạy migration cho Module 11'
  );
}

function getMatchRequestStatusReason(request, isOwner) {
  const status = request.effective_status || request.status;
  if (status === 'WAITING_RELAX') {
    return isOwner
      ? 'Chu kỳ đầu đã kết thúc; bạn có thể nới lỏng tiêu chí.'
      : 'Chu kỳ đầu đã kết thúc; chủ yêu cầu có thể chọn nới lỏng tiêu chí.';
  }
  if (status === 'EXPIRED') {
    return 'Thời gian tìm đối đã kết thúc. Booking sân vẫn được giữ nguyên.';
  }
  if (status === 'CANCELLED') {
    const causedByBooking = request.cancellation_source === 'BOOKING_CANCELLED'
      || (!request.cancellation_source
        && request.booking_status
        && ['CANCELLED', 'EXPIRED'].includes(request.booking_status));
    if (causedByBooking) {
      return 'Yêu cầu tìm đối đã bị hủy vì đơn đặt sân không còn hiệu lực.';
    }
    return 'Bạn đã hủy yêu cầu tìm đối. Đặt sân của bạn vẫn giữ nguyên.';
  }
  if (status !== request.status) return 'Trạng thái yêu cầu đã thay đổi.';
  return null;
}

function getTeamCriteriaMismatchReason(request, team) {
  if (request.search_mode !== 'CRITERIA' || Boolean(Number(request.relaxed))) return null;
  if (request.gender_criterion && request.gender_criterion !== 'ANY'
      && team.gender !== request.gender_criterion) {
    return `Đội của bạn chưa khớp tiêu chí đội ${request.gender_criterion === 'MALE' ? 'nam' : 'nữ'} của chủ trận.`;
  }
  if (request.skill_criterion && team.skill !== request.skill_criterion) {
    const required = {
      BEGINNER: 'Mới chơi',
      INTERMEDIATE: 'Trung bình',
      GOOD: 'Khá'
    }[request.skill_criterion];
    return `Trình độ đội chưa khớp tiêu chí ${required} của chủ trận.`;
  }
  return null;
}

function normalizeId(value, fieldName) {
  const text = typeof value === 'number' && Number.isSafeInteger(value)
    ? String(value)
    : value;
  if (typeof text !== 'string' || !/^[1-9]\d*$/.test(text)
      || BigInt(text) > 18446744073709551615n) {
    if (fieldName === 'match_request_id') {
      throw createMatchmakingError(
        400,
        'INVALID_MATCH_REQUEST_ID',
        'Yêu cầu tìm đối không hợp lệ.'
      );
    }
    throw createMatchmakingError(400, 'INVALID_INPUT', `${fieldName} không hợp lệ.`);
  }
  return text;
}

function parsePreference(value) {
  let preference = value;
  if (typeof preference === 'string') {
    try {
      preference = JSON.parse(preference);
    } catch (error) {
      throw createMatchmakingError(
        500,
        'INVALID_STORED_MATCH_PREFERENCE',
        'Tùy chọn tìm đối đã lưu không hợp lệ.'
      );
    }
  }
  if (!preference || typeof preference !== 'object' || Array.isArray(preference)
      || !['RANDOM', 'CRITERIA'].includes(preference.mode)) {
    throw createMatchmakingError(
      400,
      'INVALID_MATCH_PREFERENCE',
      'Tùy chọn tìm đối không hợp lệ.'
    );
  }
  const gender = preference.gender ?? null;
  const skill = preference.skill ?? null;
  const format = preference.format ?? null;
  const message = preference.message ?? null;
  const autoRelax = preference.auto_relax === undefined ? false : preference.auto_relax;
  if (gender !== null && !['ANY', 'MALE', 'FEMALE'].includes(gender)) {
    throw createMatchmakingError(400, 'INVALID_MATCH_PREFERENCE', 'Tiêu chí giới tính không hợp lệ.');
  }
  if (skill !== null && !['BEGINNER', 'INTERMEDIATE', 'GOOD'].includes(skill)) {
    throw createMatchmakingError(400, 'INVALID_MATCH_PREFERENCE', 'Tiêu chí trình độ không hợp lệ.');
  }
  if (format !== null && !['SINGLES', 'DOUBLES'].includes(format)) {
    throw createMatchmakingError(400, 'INVALID_MATCH_PREFERENCE', 'Thể thức không hợp lệ.');
  }
  if (message !== null && (typeof message !== 'string' || message.length > 1000)) {
    throw createMatchmakingError(400, 'INVALID_MATCH_PREFERENCE', 'Lời nhắn tìm đối không hợp lệ.');
  }
  if (typeof autoRelax !== 'boolean'
      || (autoRelax && preference.mode !== 'CRITERIA')) {
    throw createMatchmakingError(
      400,
      'INVALID_MATCH_PREFERENCE',
      'Tự động nới lỏng chỉ áp dụng cho tìm đối theo tiêu chí.'
    );
  }
  if (preference.mode === 'RANDOM' && (gender !== null || skill !== null)) {
    throw createMatchmakingError(
      400,
      'INVALID_MATCH_PREFERENCE',
      'Tìm ngẫu nhiên không nhận tiêu chí giới tính hoặc trình độ.'
    );
  }
  return { mode: preference.mode, gender, skill, format, message, autoRelax };
}

function parseLocalDateTime(value) {
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(String(value || ''));
  if (!match) return NaN;
  const timestamp = Date.parse(`${match[1]}T${match[2]}+07:00`);
  return Number.isFinite(timestamp) ? timestamp : NaN;
}

function formatUtcDateTime(value) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

function parseOptionalFilterId(value, fieldName) {
  if (value === undefined || value === null || value === '') return null;
  return normalizeId(value, fieldName);
}

function parseServiceDate(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'date phải có định dạng YYYY-MM-DD.');
  }
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'date không hợp lệ.');
  }
  return value;
}

function parseSportFilter(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!['FOOTBALL_MINI', 'BADMINTON', 'PICKLEBALL'].includes(String(value))) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'sport không hợp lệ.');
  }
  return String(value);
}

function parseTextFilter(value, fieldName, maxLength = 100) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > maxLength) {
    throw createMatchmakingError(400, 'INVALID_FILTER', `${fieldName} không hợp lệ.`);
  }
  return value.trim();
}

function parseSearchModeFilter(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!['RANDOM', 'CRITERIA'].includes(String(value))) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'mode không hợp lệ.');
  }
  return String(value);
}

function parseSkillFilter(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!['BEGINNER', 'INTERMEDIATE', 'GOOD'].includes(String(value))) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'skill không hợp lệ.');
  }
  return String(value);
}

function parseStartTimeFilter(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'start_time phải có định dạng HH:mm.');
  }
  return value;
}

function parsePositivePage(value) {
  if (value === undefined || value === null || value === '') return 1;
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'page phải là số nguyên dương.');
  }
  return Number(value);
}

function parseHistoryOptions(query = {}) {
  if (query.history === undefined) return null;
  if (query.history !== '1') {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'history không hợp lệ.');
  }
  const page = parsePositivePage(query.page);
  const pageSize = query.page_size === undefined ? 10 : Number(query.page_size);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_HISTORY_PAGE_SIZE) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'page_size phải từ 1 đến 50.');
  }
  if (page > Math.floor(Number.MAX_SAFE_INTEGER / pageSize)) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'page vượt quá giới hạn.');
  }
  const status = query.status === undefined || query.status === ''
    ? null
    : String(query.status);
  if (status && !MATCH_REQUEST_STATUSES.has(status)) {
    throw createMatchmakingError(400, 'INVALID_FILTER', 'status không hợp lệ.');
  }
  return { page, pageSize, status };
}

function parseJoinInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some((key) => ![
        'participant_kind',
        'format',
        'team_skill',
        'team_gender'
      ].includes(key))) {
    throw createMatchmakingError(400, 'INVALID_JOIN_INPUT', 'Dữ liệu xin ghép không hợp lệ.');
  }
  if (!['INDIVIDUAL', 'TEAM_REP'].includes(body.participant_kind)) {
    throw createMatchmakingError(
      400,
      'INVALID_PARTICIPANT_KIND',
      'participant_kind phải là INDIVIDUAL hoặc TEAM_REP.'
    );
  }
  if (body.format !== undefined && body.format !== null
      && !['SINGLES', 'DOUBLES'].includes(body.format)) {
    throw createMatchmakingError(400, 'INVALID_FORMAT', 'format không hợp lệ.');
  }
  return {
    participantKind: body.participant_kind,
    format: body.format ?? null,
    teamSkill: body.team_skill ?? null,
    teamGender: body.team_gender ?? null
  };
}

function parseAutoRelaxInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).length !== 1 || typeof body.auto_relax !== 'boolean') {
    throw createMatchmakingError(
      400,
      'INVALID_AUTO_RELAX_INPUT',
      'Dữ liệu tự động nới lỏng không hợp lệ.'
    );
  }
  return body.auto_relax;
}

function matchesCriteria(request, profile) {
  return !getCriteriaMismatchReason(request, profile);
}

function getCriteriaMismatchReason(request, profile) {
  if (request.search_mode === 'RANDOM') return null;
  if (Boolean(Number(request.relaxed))) return null;
  if (request.gender_criterion && request.gender_criterion !== 'ANY') {
    if (!profile.gender) return 'Cập nhật giới tính trong hồ sơ để xin ghép.';
    if (profile.gender !== request.gender_criterion) {
      const required = { MALE: 'Nam', FEMALE: 'Nữ' }[request.gender_criterion];
      const actual = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' }[profile.gender];
      return `Trận này yêu cầu giới tính ${required}, hồ sơ của bạn là ${actual}.`;
    }
  }
  if (request.skill_criterion) {
    if (!profile.skill_level) return 'Cập nhật trình độ trong hồ sơ để xin ghép.';
    if (profile.skill_level !== request.skill_criterion) {
      const required = {
        BEGINNER: 'Mới chơi',
        INTERMEDIATE: 'Trung bình',
        GOOD: 'Khá'
      }[request.skill_criterion];
      const actual = {
        BEGINNER: 'Mới chơi',
        INTERMEDIATE: 'Trung bình',
        GOOD: 'Khá'
      }[profile.skill_level];
      return `Trận này yêu cầu trình độ ${required}, hồ sơ của bạn là ${actual}.`;
    }
  }
  return null;
}

function generateMatchCode() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let suffix = '';
  for (let index = 0; index < 4; index += 1) {
    suffix += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `SPB-MATCH-${suffix}`;
}

function isMatchCodeConflict(error) {
  return error?.code === 'ER_DUP_ENTRY'
    && /uq_match_requests_match_code|match_requests\.match_code/i.test(String(error.message));
}

function createMatchmakingService(repository, {
  enabled = false,
  now = () => new Date(),
  generateCode = generateMatchCode,
  logger = console,
  env = process.env
} = {}) {
  if (!repository || typeof repository.withTransaction !== 'function') {
    throw new TypeError('Cần repository matchmaking tương thích.');
  }
  if (typeof now !== 'function' || typeof generateCode !== 'function') {
    throw new TypeError('Cần đồng hồ và bộ tạo mã ghép tương thích.');
  }
  const scheduleConfig = readMatchScheduleConfig(env);

  async function getMatchRequestSchemaStatus() {
    if (typeof repository.getMatchRequestSchemaStatus !== 'function') {
      return {
        tableExists: true,
        missingRequiredColumns: [],
        missingOptionalColumns: [],
        missingColumns: []
      };
    }
    return repository.getMatchRequestSchemaStatus();
  }

  async function ensureWriteSchemaReady() {
    const schema = await getMatchRequestSchemaStatus();
    if (!schema.tableExists
        || schema.missingRequiredColumns.length > 0
        || schema.missingOptionalColumns.length > 0) {
      const error = missingMatchRequestsTableError();
      error.missingColumns = schema.tableExists
        ? schema.missingColumns
        : ['match_requests', ...schema.missingColumns];
      throw error;
    }
  }

  async function ensureReadSchemaReady() {
    if (typeof repository.assertMatchRequestSchemaReady === 'function') {
      await repository.assertMatchRequestSchemaReady();
    }
  }

  function ensureEnabled() {
    if (!enabled) {
      throw createMatchmakingError(
        403,
        'MATCHMAKING_DISABLED',
        'Tính năng tìm đối hiện chưa được bật.'
      );
    }
  }

  async function recordEvent(connection, {
    bookingId,
    requestId,
    actorUserId = null,
    eventType,
    eventKey,
    fromStatus = null,
    toStatus = null,
    errorCode = null,
    requestIdForLog = null
  }) {
    if (await repository.findEventByKey(connection, eventKey)) return false;
    await repository.insertEvent(connection, {
      bookingId,
      requestId,
      actorUserId,
      eventType,
      eventKey,
      fromStatus,
      toStatus,
      errorCode,
      requestIdForLog
    });
    return true;
  }

  async function recordSystemError({
    bookingId = null,
    matchRequestId = null,
    actorUserId = null,
    requestId
  }) {
    if (!requestId) return;
    try {
      await repository.withTransaction(async (connection) => {
        let header = null;
        if (matchRequestId) {
          header = await repository.findMatchRequestHeader(connection, matchRequestId);
        }
        const resolvedBookingId = bookingId || header?.booking_id;
        if (!resolvedBookingId) return;
        const booking = await repository.lockBooking(connection, resolvedBookingId);
        if (!booking) return;
        const matchRequest = matchRequestId
          ? await repository.lockMatchRequest(connection, matchRequestId)
          : await repository.findMatchRequestByBooking(connection, resolvedBookingId);
        const eventKey = `match-error:${resolvedBookingId}:${requestId}`;
        const created = await recordEvent(connection, {
          bookingId: resolvedBookingId,
          requestId: matchRequest?.id || null,
          actorUserId,
          eventType: 'PROCESSING_ERROR',
          eventKey,
          fromStatus: matchRequest?.status || null,
          toStatus: matchRequest?.status || null,
          errorCode: 'MATCH_PROCESSING_FAILED',
          requestIdForLog: requestId
        });
        if (!created) return;
        const recipients = new Set([
          matchRequest?.owner_user_id,
          actorUserId
        ].filter((value) => value !== null && value !== undefined).map(String));
        for (const recipientId of recipients) {
          await repository.insertNotification(connection, {
            userId: recipientId,
            title: 'Tìm đối đang gặp lỗi',
            body: 'Hệ thống chưa thể xử lý yêu cầu tìm đối. Vui lòng thử lại sau.',
            requestId: matchRequest?.id || null
          });
        }
      });
    } catch (loggingError) {
      logger.error('[Matchmaking] Could not persist processing error.', {
        requestId,
        bookingId,
        matchRequestId,
        errorCode: loggingError?.code || 'ERROR_LOGGING_FAILED'
      });
    }
  }

  async function withErrorEvent(context, operation) {
    try {
      return await operation();
    } catch (error) {
      if (!Number.isInteger(error.status) || error.status >= 500) {
        await recordSystemError(context);
      }
      throw error;
    }
  }

  async function createFromBookingInTransactionImpl(connection, bookingId, {
    actorUserId = null,
    requestId = null
  } = {}) {
    const booking = await repository.getBookingContext(connection, bookingId);
    if (!booking) {
      throw createMatchmakingError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy booking.');
    }
    if (booking.status !== 'CONFIRMED' || booking.payment_status !== 'PAID') {
      throw createMatchmakingError(
        409,
        'BOOKING_NOT_READY',
        'Booking cần được xác nhận và thanh toán thành công trước khi tìm đối.'
      );
    }
    const preference = parsePreference(booking.match_preference);
    const existing = await repository.findMatchRequestByBooking(connection, bookingId);
    if (existing) return existing;
    if (!booking.slot_range) {
      throw createMatchmakingError(409, 'BOOKING_SLOTS_MISSING', 'Booking không có khung giờ hợp lệ.');
    }

    const currentTime = now().getTime();
    const firstStart = parseLocalDateTime(booking.slot_range.firstStartLocal);
    if (!Number.isFinite(firstStart)) {
      throw createMatchmakingError(500, 'INVALID_BOOKING_TIME', 'Thời gian booking không hợp lệ.');
    }
    const eventKey = `match-booking:${bookingId}:request-not-created:lead-time`;
    const schedule = calculateMatchSchedule(firstStart, currentTime, scheduleConfig);
    if (!schedule.canStart) {
      const created = await recordEvent(connection, {
        bookingId,
        requestId: null,
        actorUserId: actorUserId || booking.user_id,
        eventType: 'REQUEST_NOT_CREATED',
        eventKey,
        errorCode: 'MATCH_LEAD_TIME_TOO_SHORT',
        requestIdForLog: requestId
      });
      if (created) {
        await repository.insertNotification(connection, {
          userId: booking.user_id,
          title: 'Không thể mở yêu cầu tìm đối',
          body: `Booking đã được xác nhận, nhưng chỉ có thể mở tìm đối khi còn ít nhất ${scheduleConfig.minLeadMinutes} phút trước giờ đá.`,
          requestId: null
        });
      }
      return { not_created: true, reason: 'MATCH_LEAD_TIME_TOO_SHORT' };
    }

    if (booking.slots.some((slot) => (
      Number(slot.court_id) !== Number(booking.slots[0].court_id)
        || slot.service_date !== booking.slots[0].service_date
    ))) {
      throw createMatchmakingError(
        409,
        'BOOKING_SLOT_SCOPE_INVALID',
        'Các khung giờ của booking không cùng sân và ngày.'
      );
    }
    const cycleExpiresAt = schedule.cycleOneEndMs;
    if (cycleExpiresAt <= currentTime) {
      throw createMatchmakingError(410, 'MATCH_DEADLINE_PASSED', 'Không còn thời gian tìm đối.');
    }
    const contributionAmount = ((BigInt(booking.snapshot_total) + 1n) / 2n).toString();
    await ensureWriteSchemaReady();
    const requestIdInDb = await repository.createMatchRequest(connection, {
      bookingId,
      ownerUserId: booking.user_id,
      searchMode: preference.mode,
      genderCriterion: preference.mode === 'CRITERIA' ? preference.gender : null,
      skillCriterion: preference.mode === 'CRITERIA' ? preference.skill : null,
      format: preference.format,
      message: preference.message,
      autoRelax: preference.autoRelax,
      contributionAmount,
      cycleStartedAt: formatUtcDateTime(currentTime),
      cycleExpiresAt: formatUtcDateTime(cycleExpiresAt)
    });
    await recordEvent(connection, {
      bookingId,
      requestId: requestIdInDb,
      actorUserId: actorUserId || booking.user_id,
      eventType: 'REQUEST_CREATED',
      eventKey: `match-request:${requestIdInDb}:created`,
      toStatus: 'SEARCHING',
      requestIdForLog: requestId
    });
    await repository.insertNotification(connection, {
      userId: booking.user_id,
      title: 'Đã mở yêu cầu tìm đối',
      body: `Yêu cầu tìm đối cho ${booking.booking_code} đang hoạt động.`,
      requestId: requestIdInDb
    });
    return repository.findMatchRequestByBooking(connection, bookingId);
  }

  async function createFromBookingInTransaction(connection, bookingId, options) {
    try {
      return await createFromBookingInTransactionImpl(connection, bookingId, options);
    } catch (error) {
      if (!isMissingMatchRequestsTable(error)) throw error;
      return { not_created: true, reason: 'MATCH_SCHEMA_NOT_READY' };
    }
  }

  async function advanceDueRequestInTransaction(connection, matchRequestId, requestId = null) {
    const header = await repository.findMatchRequestHeader(connection, matchRequestId);
    if (!header) return false;
    const booking = await repository.lockBooking(connection, header.booking_id);
    if (!booking) return false;
    const matchRequest = await repository.lockMatchRequest(connection, matchRequestId);
    if (!matchRequest) return false;
    const currentTime = now().getTime();

    async function expire(fromStatus, body) {
      const changed = await repository.setRequestStatus(connection, {
        requestId: matchRequestId,
        fromStatus,
        toStatus: 'EXPIRED'
      });
      if (!changed) return false;
      const recorded = await recordEvent(connection, {
        bookingId: booking.id,
        requestId: matchRequestId,
        eventType: 'EXPIRED',
        eventKey: `match-request:${matchRequestId}:expired`,
        fromStatus,
        toStatus: 'EXPIRED',
        requestIdForLog: requestId
      });
      if (recorded) {
        await repository.insertNotification(connection, {
          userId: matchRequest.owner_user_id,
          title: 'Yêu cầu tìm đối đã hết hạn',
          body,
          requestId: matchRequestId
        });
      }
      return true;
    }

    if (matchRequest.search_mode === 'RANDOM'
        && matchRequest.status === 'WAITING_RELAX') {
      return expire(
        'WAITING_RELAX',
        `Yêu cầu ghép ngẫu nhiên cho ${booking.booking_code} không được nới lỏng. Booking vẫn được giữ nguyên.`
      );
    }

    if (matchRequest.status === 'SEARCHING'
        && Number(matchRequest.cycle_no) === 1
        && new Date(matchRequest.cycle_expires_at).getTime() <= currentTime) {
      if (matchRequest.search_mode === 'RANDOM') {
        return expire(
          'SEARCHING',
          `Yêu cầu ghép ngẫu nhiên cho ${booking.booking_code} đã hết thời gian. Booking vẫn được giữ nguyên.`
        );
      }
      const slots = await repository.getBookingSlots(connection, booking.id);
      const range = repository.localSlotRange(slots);
      const slotStart = range ? parseLocalDateTime(range.firstStartLocal) : NaN;
      const cycleStartedMs = new Date(matchRequest.cycle_started_at).getTime();
      const cycleEndMs = new Date(matchRequest.cycle_expires_at).getTime();
      const decision = Number.isFinite(slotStart) && Number.isFinite(cycleStartedMs)
        ? calculateStoredDecisionWindow({
          slotStartMs: slotStart,
          cycleStartedMs,
          cycleEndMs,
          nowMs: currentTime,
          config: scheduleConfig
        })
        : { canRelax: false, decisionEndMs: null, hardStopMs: NaN };

      if (!decision.canRelax || decision.decisionEndMs <= currentTime) {
        return expire(
          'SEARCHING',
          `Không còn thời gian mở chu kỳ tìm đối thứ hai cho ${booking.booking_code}. Booking vẫn được giữ nguyên.`
        );
      }

      if (Boolean(Number(matchRequest.auto_relax))) {
        if (decision.hardStopMs <= currentTime) {
          return expire(
            'SEARCHING',
            `Không còn thời gian mở chu kỳ tìm đối thứ hai cho ${booking.booking_code}. Booking vẫn được giữ nguyên.`
          );
        }
        const changed = await repository.setRequestAutoRelaxed(connection, {
          requestId: matchRequestId,
          cycleStartedAt: formatUtcDateTime(currentTime),
          cycleExpiresAt: formatUtcDateTime(decision.hardStopMs)
        });
        if (!changed) return false;
        const recorded = await recordEvent(connection, {
          bookingId: booking.id,
          requestId: matchRequestId,
          eventType: 'AUTO_RELAXED',
          eventKey: `match-request:${matchRequestId}:auto-relaxed`,
          fromStatus: 'SEARCHING',
          toStatus: 'SEARCHING',
          requestIdForLog: requestId
        });
        if (recorded) {
          await repository.insertNotification(connection, {
            userId: matchRequest.owner_user_id,
            title: 'Đã tự động nới lỏng tiêu chí',
            body: `Hệ thống đã tự nới lỏng tiêu chí cho ${booking.booking_code}. Chu kỳ tìm đối thứ hai đã bắt đầu; sân, giờ và thể thức được giữ nguyên.`,
            requestId: matchRequestId
          });
        }
        return true;
      }

      const changed = await repository.setRequestWaitingRelax(connection, {
        requestId: matchRequestId,
        decisionExpiresAt: formatUtcDateTime(decision.decisionEndMs)
      });
      if (!changed) return false;
      const recorded = await recordEvent(connection, {
        bookingId: booking.id,
        requestId: matchRequestId,
        eventType: 'WAITING_RELAX',
        eventKey: `match-request:${matchRequestId}:waiting-relax`,
        fromStatus: 'SEARCHING',
        toStatus: 'WAITING_RELAX',
        requestIdForLog: requestId
      });
      if (recorded) {
        await repository.insertNotification(connection, {
          userId: matchRequest.owner_user_id,
          title: 'Có thể nới lỏng tiêu chí tìm đối',
          body: `Chu kỳ đầu cho ${booking.booking_code} đã kết thúc. Bạn có thời gian đến ${formatUtcDateTime(decision.decisionEndMs)} để nới lỏng giới tính và trình độ.`,
          requestId: matchRequestId
        });
      }
      return true;
    }

    if (matchRequest.status === 'SEARCHING'
        && Number(matchRequest.cycle_no) === 2
        && new Date(matchRequest.cycle_expires_at).getTime() <= currentTime) {
      return expire(
        'SEARCHING',
        `Yêu cầu ghép cho ${booking.booking_code} đã hết thời gian. Booking vẫn được giữ nguyên.`
      );
    }
    if (matchRequest.status === 'WAITING_RELAX'
        && matchRequest.relax_decision_expires_at
        && new Date(matchRequest.relax_decision_expires_at).getTime() <= currentTime) {
      return expire(
        'WAITING_RELAX',
        `Yêu cầu ghép cho ${booking.booking_code} đã hết cửa sổ nới lỏng.`
      );
    }
    return false;
  }

  async function advanceDueRequestsInTransaction(connection, getIds, requestId = null) {
    let transitioned = 0;
    while (true) {
      const ids = await getIds(connection, 500);
      let batchTransitioned = 0;
      for (const id of ids) {
        if (await advanceDueRequestInTransaction(connection, id, requestId)) {
          transitioned += 1;
          batchTransitioned += 1;
        }
      }
      if (ids.length < 500 || batchTransitioned === 0) return transitioned;
    }
  }

  async function openForBooking(userId, rawBookingId, requestId) {
    ensureEnabled();
    const bookingId = normalizeId(rawBookingId, 'booking_id');
    return withErrorEvent({ bookingId, actorUserId: userId, requestId }, async () => {
      const result = await repository.withTransaction(async (connection) => {
        const booking = await repository.getBookingContext(connection, bookingId);
        if (!booking || String(booking.user_id) !== String(userId)) {
          throw createMatchmakingError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy booking.');
        }
        let existing = await repository.findMatchRequestByBooking(connection, bookingId);
        if (existing) {
          await advanceDueRequestInTransaction(connection, existing.id, requestId);
          existing = await repository.findMatchRequestByBooking(connection, bookingId);
          if (['CANCELLED', 'EXPIRED'].includes(existing.status)) {
            throw createMatchmakingError(409, 'MATCH_REQUEST_CLOSED', 'Yêu cầu tìm đối đã kết thúc.');
          }
          return { request: existing, created: false };
        }
        if (!booking.match_preference) {
          throw createMatchmakingError(
            409,
            'MATCH_PREFERENCE_REQUIRED',
            'Booking không có tùy chọn tìm đối đã lưu.'
          );
        }
        const created = await createFromBookingInTransaction(connection, bookingId, {
          actorUserId: userId,
          requestId
        });
        if (created?.reason === 'MATCH_SCHEMA_NOT_READY') {
          const schema = await getMatchRequestSchemaStatus();
          const error = missingMatchRequestsTableError();
          error.missingColumns = schema.tableExists
            ? schema.missingColumns
            : ['match_requests', ...schema.missingColumns];
          throw error;
        }
        if (created?.not_created) return { notCreated: true };
        return { request: created, created: true };
      });
      if (result.notCreated) {
        throw createMatchmakingError(
          410,
          'MATCH_LEAD_TIME_TOO_SHORT',
          `Booking đã được xác nhận nhưng còn dưới ${scheduleConfig.minLeadMinutes} phút nên không thể mở yêu cầu tìm đối.`,
          { min_lead_minutes: scheduleConfig.minLeadMinutes }
        );
      }
      return {
        server_time: new Date(now()).toISOString(),
        match_request: result.request,
        created: result.created
      };
    });
  }

  async function getMyMatches(userId, query = {}) {
    ensureEnabled();
    await ensureReadSchemaReady();
    const historyOptions = parseHistoryOptions(query);
    const result = await repository.withTransaction(async (connection) => {
      await advanceDueRequestsInTransaction(connection, (transaction, limit) => (
        repository.getDueRequestIdsForUser(
          transaction,
          userId,
          'matched_user_id',
          limit
        )
      ));
      return historyOptions
        ? repository.getMyMatchHistory(connection, userId, historyOptions)
        : repository.getMyMatches(connection, userId);
    });
    const requests = historyOptions ? result.rows : result;
    const matchRequests = requests.map((request) => ({
      ...request,
      id: String(request.id),
      booking_id: String(request.booking_id),
      facility_id: String(request.facility_id),
      court_id: String(request.court_id),
      contribution_amount: String(request.contribution_amount)
    }));
    return {
      server_time: new Date(now()).toISOString(),
      match_requests: matchRequests,
      ...(historyOptions ? {
        pagination: {
          page: historyOptions.page,
          page_size: historyOptions.pageSize,
          total: result.total,
          total_pages: Math.ceil(result.total / historyOptions.pageSize)
        }
      } : {})
    };
  }

  async function getOwnedRequests(userId, query = {}) {
    ensureEnabled();
    await ensureReadSchemaReady();
    const historyOptions = parseHistoryOptions(query);
    const result = await repository.withTransaction(async (connection) => {
      await advanceDueRequestsInTransaction(connection, (transaction, limit) => (
        repository.getDueRequestIdsForUser(
          transaction,
          userId,
          'owner_user_id',
          limit
        )
      ));
      return historyOptions
        ? repository.getOwnedRequestHistory(connection, userId, historyOptions)
        : repository.getOwnedRequests(connection, userId);
    });
    const requests = historyOptions ? result.rows : result;
    return {
      server_time: new Date(now()).toISOString(),
      match_requests: requests.map((request) => ({
        ...request,
        id: String(request.id),
        booking_id: String(request.booking_id),
        facility_id: String(request.facility_id),
        court_id: String(request.court_id),
        contribution_amount: String(request.contribution_amount),
        is_owner: true,
        can_join: false
      })),
      ...(historyOptions ? {
        pagination: {
          page: historyOptions.page,
          page_size: historyOptions.pageSize,
          total: result.total,
          total_pages: Math.ceil(result.total / historyOptions.pageSize)
        }
      } : {})
    };
  }

  async function getRequest(rawRequestId, userId) {
    ensureEnabled();
    await ensureReadSchemaReady();
    const requestId = normalizeId(rawRequestId, 'match_request_id');
    const result = await repository.withTransaction(async (connection) => {
      await advanceDueRequestInTransaction(connection, requestId);
      const request = await repository.getRequestDetails(connection, requestId);
      if (!request) {
        throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
      }
      const isParticipant = String(request.owner_user_id) === String(userId)
        || String(request.matched_user_id) === String(userId);
      const isPubliclyActive = ['SEARCHING', 'WAITING_RELAX'].includes(request.status)
        && request.booking_status === 'CONFIRMED'
        && request.payment_status === 'PAID';
      if (!isParticipant && !isPubliclyActive) {
        throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
      }
      if (!isParticipant) {
        const football = request.slots?.[0]?.sport_type === 'FOOTBALL_MINI';
        const profile = football
          ? null
          : await repository.getParticipantProfile(connection, userId);
        const profileMatches = football || matchesCriteria(request, profile || {});
        const criteriaMismatchReason = football
          ? null
          : getCriteriaMismatchReason(request, profile || {});
        const profileMissing = !football && request.search_mode === 'CRITERIA'
          && !Boolean(Number(request.relaxed))
          && (
            (request.gender_criterion && request.gender_criterion !== 'ANY'
              && !profile?.gender)
            || (request.skill_criterion && !profile?.skill_level)
          );
        const firstSlot = request.slots[0];
        const firstStart = firstSlot
          ? parseLocalDateTime(`${firstSlot.service_date} ${firstSlot.starts_at}`)
          : NaN;
        const hardStop = firstStart - scheduleConfig.closeBeforeMinutes * 60_000;
        const canJoin = Boolean(Number(request.can_join))
          && profileMatches
          && Number.isFinite(hardStop)
          && now().getTime() < hardStop;
        const joinBlockReason = !canJoin
          ? (criteriaMismatchReason
            ? criteriaMismatchReason
            : 'Yêu cầu không còn đủ điều kiện để xin ghép.')
          : null;
        const {
          booking_id,
          owner_user_id,
          matched_user_id,
          message,
          booking_code,
          ...publicRequest
        } = request;
        return {
          ...publicRequest,
          id: String(request.id),
          is_owner: false,
          effective_status: request.effective_status || request.status,
          status_reason: getMatchRequestStatusReason(request, false),
          can_join: canJoin,
          join_block_reason: joinBlockReason,
          profile_match: football ? null : {
            gender: request.search_mode === 'RANDOM' || Boolean(Number(request.relaxed))
              ? true
              : !request.gender_criterion
                || request.gender_criterion === 'ANY'
                || profile?.gender === request.gender_criterion,
            skill: request.search_mode === 'RANDOM' || Boolean(Number(request.relaxed))
              ? true
              : !request.skill_criterion
                || profile?.skill_level === request.skill_criterion,
            skill_missing: !profile?.skill_level
          },
          profile_missing: profileMissing,
          slots: request.slots.map((slot) => ({
            facility_name: slot.facility_name,
            facility_address: slot.facility_address,
            facility_district: slot.facility_district,
            court_name: slot.court_name,
            sport_type: slot.sport_type,
            service_date: slot.service_date,
            starts_at: slot.starts_at,
            ends_at: slot.ends_at
          }))
        };
      }
      let opponent = null;
      if (request.status === 'MATCHED') {
        const opponentId = String(request.owner_user_id) === String(userId)
          ? request.matched_user_id
          : request.owner_user_id;
        opponent = await repository.getParticipantProfile(connection, opponentId);
      }
      return {
        ...request,
        is_owner: String(request.owner_user_id) === String(userId),
        effective_status: request.effective_status || request.status,
        status_reason: getMatchRequestStatusReason(request, true),
        can_join: false,
        opponent
      };
    });
    return { server_time: new Date(now()).toISOString(), match_request: result };
  }

  async function getMatchResult(rawRequestId, userId) {
    const result = await getRequest(rawRequestId, userId);
    const request = result.match_request;
    const isParticipant = request.is_owner
      || String(request.matched_user_id || '') === String(userId);
    if (!isParticipant) {
      throw createMatchmakingError(
        404,
        'MATCH_REQUEST_NOT_FOUND',
        'Không tìm thấy kết quả ghép đối.'
      );
    }
    let opponentContact = null;
    if (request.status === 'MATCHED' && request.effective_status === 'MATCHED') {
      const opponentId = String(request.owner_user_id) === String(userId)
        ? request.matched_user_id
        : request.owner_user_id;
      opponentContact = await repository.getParticipantContactProfile(opponentId);
    }

    return {
      server_time: result.server_time,
      match_request: {
        id: String(request.id),
        status: request.status,
        effective_status: request.effective_status,
        status_reason: request.status_reason,
        match_code: request.match_code || null,
        contribution_amount: request.contribution_amount == null
          ? null
          : String(request.contribution_amount),
        format: request.format || null,
        message: request.message || null,
        opponent: request.status === 'MATCHED'
          && request.effective_status === 'MATCHED'
          && request.opponent
          ? {
            full_name: request.opponent.full_name || null,
            skill_level: request.opponent.skill_level || null,
            gender: request.opponent.gender || null,
            avatar_url: request.opponent.avatar_url || null,
            phone: typeof opponentContact?.phone === 'string' && opponentContact.phone.trim()
              ? opponentContact.phone.trim()
              : null,
            email: typeof opponentContact?.email === 'string' && opponentContact.email.trim()
              ? opponentContact.email.trim()
              : null
          }
          : null,
        slots: (request.slots || []).map((slot) => ({
          facility_name: slot.facility_name || null,
          court_name: slot.court_name || null,
          sport_type: slot.sport_type || null,
          service_date: slot.service_date,
          starts_at: slot.starts_at,
          ends_at: slot.ends_at
        }))
      }
    };
  }

  async function setAutoRelax(rawRequestId, userId, body, requestId) {
    ensureEnabled();
    await ensureWriteSchemaReady();
    const matchRequestId = normalizeId(rawRequestId, 'match_request_id');
    const enabledValue = parseAutoRelaxInput(body);
    return withErrorEvent({
      matchRequestId,
      actorUserId: userId,
      requestId
    }, async () => {
      const request = await repository.withTransaction(async (connection) => {
        const header = await repository.findMatchRequestHeader(connection, matchRequestId);
        if (!header) {
          throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
        }
        const booking = await repository.lockBooking(connection, header.booking_id);
        if (!booking || String(booking.user_id) !== String(userId)) {
          throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
        }
        await advanceDueRequestInTransaction(connection, matchRequestId, requestId);
        const matchRequest = await repository.lockMatchRequest(connection, matchRequestId);
        if (!matchRequest || matchRequest.status !== 'SEARCHING'
            || Number(matchRequest.cycle_no) !== 1) {
          throw createMatchmakingError(
            409,
            'MATCH_AUTO_RELAX_NOT_ALLOWED',
            'Chỉ có thể thay đổi tự động nới lỏng trong chu kỳ đầu.'
          );
        }
        if (matchRequest.search_mode !== 'CRITERIA') {
          throw createMatchmakingError(
            409,
            'MATCH_AUTO_RELAX_NOT_ALLOWED',
            'Tự động nới lỏng chỉ áp dụng cho tìm đối theo tiêu chí.'
          );
        }
        const preference = parsePreference(booking.match_preference);
        if (preference.mode !== 'CRITERIA') {
          throw createMatchmakingError(
            409,
            'MATCH_PREFERENCE_MISMATCH',
            'Tùy chọn tìm đối của booking không còn khớp yêu cầu.'
          );
        }
        if (Boolean(Number(matchRequest.auto_relax)) !== enabledValue) {
          const changed = await repository.setAutoRelax(connection, {
            bookingId: booking.id,
            requestId: matchRequestId,
            enabled: enabledValue,
            matchPreference: {
              mode: preference.mode,
              gender: preference.gender,
              skill: preference.skill,
              format: preference.format,
              message: preference.message,
              auto_relax: enabledValue
            }
          });
          if (!changed) {
            throw createMatchmakingError(
              409,
              'MATCH_AUTO_RELAX_CONFLICT',
              'Yêu cầu đã thay đổi, vui lòng tải lại.'
            );
          }
        }
        return repository.getRequestDetails(connection, matchRequestId);
      });
      return { match_request: request };
    });
  }

  async function withDueTransitionsForCourtDate(courtId, serviceDate, read) {
    if (typeof read !== 'function') {
      throw new TypeError('A time-slot read callback is required.');
    }
    if (!enabled) return read(null);
    try {
      return await repository.withTransaction(async (connection) => {
        await advanceDueRequestsInTransaction(connection, (transaction, limit) => (
          repository.getDueRequestIdsForCourtDate(
            transaction,
            courtId,
            serviceDate,
            limit
          )
        ));
        return read(connection);
      });
    } catch (error) {
      if (!isMissingMatchRequestsTable(error)) throw error;
      return read(null);
    }
  }

  async function getForBooking(rawBookingId, userId, requestId = null) {
    if (!enabled) return null;
    const bookingId = normalizeId(rawBookingId, 'booking_id');
    try {
      return await repository.withTransaction(async (connection) => {
        let matchRequest = await repository.findMatchRequestByBookingId(
          bookingId,
          connection
        );
        if (!matchRequest) {
          const creationEvent = await repository.findRequestCreationEvent(
            bookingId,
            connection
          );
          if (creationEvent) {
            return {
              creation_error: creationEvent.error_code,
              min_lead_minutes: scheduleConfig.minLeadMinutes
            };
          }
          if (typeof repository.getBookingContext !== 'function') return null;
          const booking = await repository.getBookingContext(connection, bookingId);
          if (booking?.status === 'CONFIRMED'
              && booking.payment_status === 'PAID'
              && booking.match_preference) {
            const firstStart = parseLocalDateTime(booking.slot_range?.firstStartLocal);
            if (Number.isFinite(firstStart)
                && !calculateMatchSchedule(firstStart, now().getTime(), scheduleConfig).canStart) {
              return {
                creation_error: 'MATCH_LEAD_TIME_TOO_SHORT',
                min_lead_minutes: scheduleConfig.minLeadMinutes
              };
            }
          }
          return null;
        }
        if (String(matchRequest.owner_user_id) !== String(userId)) {
          throw createMatchmakingError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy booking.');
        }
        await advanceDueRequestInTransaction(connection, matchRequest.id);
        matchRequest = await repository.findMatchRequestByBookingId(
          bookingId,
          connection
        );
        const details = await repository.getRequestDetailsById(
          matchRequest.id,
          connection
        );
        let opponent = null;
        if (details.status === 'MATCHED' && details.matched_user_id) {
          opponent = await repository.getParticipantProfileById(
            details.matched_user_id,
            connection
          );
        }
        return {
          ...details,
          server_time: new Date(now()).toISOString(),
          effective_status: details.effective_status || details.status,
          status_reason: getMatchRequestStatusReason(details, true),
          opponent
        };
      });
    } catch (error) {
      if (isMissingMatchRequestsTable(error)) {
        logger.error(JSON.stringify({
          timestamp: new Date().toISOString(),
          code: error.code,
          sqlMessage: error.sqlMessage || error.message,
          missingColumns: error.missingColumns
            || (error.code === 'ER_NO_SUCH_TABLE' ? ['match_requests'] : []),
          module: 'matchmaking',
          operation: 'GET /bookings/:id',
          requestId
        }));
        return {
          creation_error: 'MATCH_SCHEMA_NOT_READY',
          min_lead_minutes: scheduleConfig.minLeadMinutes
        };
      }
      if (databaseErrorMetadata(error)) {
        logDatabaseError(error, {
          module: 'matchmaking',
          operation: 'GET /bookings/:id',
          requestId,
          logger
        });
      } else {
        logger.error(JSON.stringify({
          timestamp: new Date().toISOString(),
          code: error?.code || 'MATCH_REQUEST_LOAD_FAILED',
          message: error?.message || String(error),
          stack: error?.stack || null,
          module: 'matchmaking',
          operation: 'GET /bookings/:id',
          requestId
        }));
      }
      return {
        creation_error: databaseErrorMetadata(error)
          ? 'MATCH_DATABASE_ERROR'
          : 'MATCH_REQUEST_LOAD_FAILED',
        creation_message: databaseErrorMetadata(error)
          ? 'Không tải được thông tin tìm đối do lỗi cơ sở dữ liệu. Vui lòng thử lại.'
          : 'Không tải được thông tin tìm đối',
        min_lead_minutes: scheduleConfig.minLeadMinutes
      };
    }
  }

  async function listRequests(userId, query = {}) {
    ensureEnabled();
    await ensureReadSchemaReady();
    const courtId = parseOptionalFilterId(query.court_id, 'court_id');
    const slotId = parseOptionalFilterId(query.slot_id, 'slot_id');
    const serviceDate = parseServiceDate(query.date);
    const sport = parseSportFilter(query.sport);
    const area = parseTextFilter(query.area, 'area');
    const mode = parseSearchModeFilter(query.mode);
    const skill = parseSkillFilter(query.skill);
    const startTime = parseStartTimeFilter(query.start_time);
    if (query.page_size !== undefined
        && (!/^\d+$/.test(String(query.page_size))
          || Number(query.page_size) < 1
          || Number(query.page_size) > MAX_LIST_SIZE)) {
      throw createMatchmakingError(400, 'INVALID_FILTER', 'page_size phải từ 1 đến 50.');
    }
    const pageSize = query.page_size === undefined ? MAX_LIST_SIZE : Number(query.page_size);
    const page = parsePositivePage(query.page);
    const maxPage = Math.floor(Number.MAX_SAFE_INTEGER / pageSize);
    if (page > maxPage) {
      throw createMatchmakingError(400, 'INVALID_FILTER', 'page vượt quá giới hạn.');
    }
    const profile = sport === 'FOOTBALL_MINI'
      ? null
      : await repository.getUserProfile(userId);
    const result = await repository.withTransaction(async (connection) => {
      await advanceDueRequestsInTransaction(
        connection,
        (transaction, limit) => repository.getDueRequestIds(transaction, limit)
      );
      const { rows, total } = await repository.getActiveRequests(connection, {
        userId,
        courtId,
        serviceDate,
        slotId,
        sport,
        area,
        mode,
        skill,
        startTime,
        page,
        pageSize
      });
      return { rows, total };
    });
    return {
      server_time: new Date(now()).toISOString(),
      match_requests: result.rows.map((request) => {
        const football = request.sport_type === 'FOOTBALL_MINI';
        const profileMatches = football || matchesCriteria(request, profile || {});
        const criteriaMismatchReason = football
          ? null
          : getCriteriaMismatchReason(request, profile || {});
        const profileMissing = !football && request.search_mode === 'CRITERIA'
          && !Boolean(Number(request.relaxed))
          && (
            (request.gender_criterion && request.gender_criterion !== 'ANY'
              && !profile?.gender)
            || (request.skill_criterion && !profile?.skill_level)
          );
        const canJoin = request.status === 'SEARCHING'
          && !Boolean(Number(request.is_owner))
          && profileMatches;
        return {
          ...request,
          id: String(request.id),
          contribution_amount: String(request.contribution_amount),
          is_owner: Boolean(Number(request.is_owner)),
          can_join: canJoin,
          profile_missing: profileMissing,
          join_block_reason: canJoin
            ? null
            : (criteriaMismatchReason
              ? criteriaMismatchReason
              : 'Yêu cầu không còn ở trạng thái có thể xin ghép.')
        };
      }),
      pagination: {
        page,
        page_size: pageSize,
        total: result.total,
        total_pages: Math.ceil(result.total / pageSize)
      }
    };
  }

  async function joinRequest(rawRequestId, userId, body, requestId) {
    ensureEnabled();
    const matchRequestId = normalizeId(rawRequestId, 'match_request_id');
    const input = parseJoinInput(body);
    return withErrorEvent({
      matchRequestId,
      actorUserId: userId,
      requestId
    }, async () => {
      try {
        return await repository.withTransaction(async (connection) => {
          await advanceDueRequestInTransaction(connection, matchRequestId, requestId);
          const header = await repository.findMatchRequestHeader(connection, matchRequestId);
          if (!header) {
            throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
          }
          const booking = await repository.lockBooking(connection, header.booking_id);
          if (!booking) {
            throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy booking của yêu cầu.');
          }
          if (String(booking.user_id) === String(userId)) {
            throw createMatchmakingError(403, 'MATCH_OWNER_CANNOT_JOIN', 'Chủ booking không thể xin ghép vào yêu cầu của mình.');
          }
          const participant = await repository.lockUser(connection, userId);
          if (!participant || participant.role !== 'USER'
              || (participant.account_status
                && participant.account_status !== 'ACTIVE')) {
            throw createMatchmakingError(403, 'MATCH_PARTICIPANT_INVALID', 'Tài khoản này không thể tham gia ghép đối.');
          }
          const matchRequest = await repository.lockMatchRequest(connection, matchRequestId);
          if (!matchRequest || String(matchRequest.booking_id) !== String(header.booking_id)) {
            throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
          }
          if (matchRequest.status === 'MATCHED') {
            throw createMatchmakingError(409, 'MATCH_ALREADY_JOINED', 'Yêu cầu đã có người ghép thành công.');
          }
          if (['CANCELLED', 'EXPIRED'].includes(matchRequest.status)) {
            throw createMatchmakingError(410, 'MATCH_REQUEST_CLOSED', 'Yêu cầu đã bị hủy hoặc hết hạn.');
          }
          if (matchRequest.status !== 'SEARCHING'
              || new Date(matchRequest.cycle_expires_at).getTime() <= now().getTime()) {
            throw createMatchmakingError(410, 'MATCH_REQUEST_EXPIRED', 'Chu kỳ tìm đối đã hết hạn.');
          }
          if (booking.status !== 'CONFIRMED' || booking.payment_status !== 'PAID') {
            throw createMatchmakingError(410, 'MATCH_BOOKING_CLOSED', 'Booking của yêu cầu không còn hiệu lực.');
          }
          const slots = await repository.getBookingSlots(connection, booking.id);
          const football = slots[0]?.sport_type === 'FOOTBALL_MINI';
          if (!football && matchRequest.format && input.format !== matchRequest.format) {
            throw createMatchmakingError(400, 'MATCH_FORMAT_MISMATCH', 'Thể thức tham gia không khớp yêu cầu.');
          }
          if (!football
              && matchRequest.format === 'SINGLES'
              && input.participantKind !== 'INDIVIDUAL') {
            throw createMatchmakingError(
              400,
              'MATCH_PARTICIPANT_KIND_MISMATCH',
              'Thể thức đơn chỉ chấp nhận người tham gia cá nhân.'
            );
          }
          if (!football
              && matchRequest.format === 'DOUBLES'
              && input.participantKind !== 'TEAM_REP') {
            throw createMatchmakingError(
              400,
              'MATCH_PARTICIPANT_KIND_MISMATCH',
              'Thể thức đôi chỉ chấp nhận người đại diện cho cặp.'
            );
          }
          if (football) {
            if (input.participantKind !== 'TEAM_REP') {
              throw createMatchmakingError(
                400,
                'MATCH_TEAM_REP_REQUIRED',
                'Trận bóng đá chỉ chấp nhận người đại diện đội.'
              );
            }
            if (!input.teamSkill) {
              throw createMatchmakingError(
                400,
                'MATCH_TEAM_SKILL_REQUIRED',
                'Vui lòng chọn trình độ đội.'
              );
            }
            if (!['BEGINNER', 'INTERMEDIATE', 'GOOD'].includes(input.teamSkill)) {
              throw createMatchmakingError(
                400,
                'INVALID_TEAM_SKILL',
                'Trình độ đội không hợp lệ.'
              );
            }
            if (!input.teamGender) {
              throw createMatchmakingError(
                400,
                'MATCH_TEAM_GENDER_REQUIRED',
                'Vui lòng chọn đội nam hoặc đội nữ.'
              );
            }
            if (!['MALE', 'FEMALE'].includes(input.teamGender)) {
              throw createMatchmakingError(
                400,
                'INVALID_TEAM_GENDER',
                'Đội chỉ có thể chọn Nam hoặc Nữ.'
              );
            }
            const teamMismatch = getTeamCriteriaMismatchReason(matchRequest, {
              skill: input.teamSkill,
              gender: input.teamGender
            });
            if (teamMismatch) {
              throw createMatchmakingError(
                400,
                'MATCH_TEAM_CRITERIA_MISMATCH',
                teamMismatch
              );
            }
          }
          if (!football && !Boolean(Number(matchRequest.relaxed))
              && matchRequest.search_mode === 'CRITERIA' && matchRequest.gender_criterion
              && matchRequest.gender_criterion !== 'ANY'
              && !participant.gender) {
            throw createMatchmakingError(
              409,
              'MATCH_PROFILE_INCOMPLETE',
              'Hãy cập nhật giới tính trong hồ sơ trước khi xin ghép.'
            );
          }
          if (!football && !Boolean(Number(matchRequest.relaxed))
              && matchRequest.search_mode === 'CRITERIA'
              && matchRequest.skill_criterion && !participant.skill_level) {
            throw createMatchmakingError(
              409,
              'MATCH_PROFILE_INCOMPLETE',
              'Hãy cập nhật trình độ trong hồ sơ trước khi xin ghép.'
            );
          }
          const criteriaMismatchReason = football
            ? null
            : getCriteriaMismatchReason(matchRequest, participant);
          if (criteriaMismatchReason) {
            throw createMatchmakingError(
              400,
              'MATCH_CRITERIA_MISMATCH',
              criteriaMismatchReason
            );
          }
          const range = repository.localSlotRange(slots);
          if (!range) {
            throw createMatchmakingError(409, 'BOOKING_SLOTS_MISSING', 'Booking không có khung giờ hợp lệ.');
          }
          const firstStart = parseLocalDateTime(range.firstStartLocal);
          const hardStop = firstStart - scheduleConfig.closeBeforeMinutes * 60_000;
          if (!Number.isFinite(firstStart) || now().getTime() >= hardStop) {
            throw createMatchmakingError(410, 'MATCH_REQUEST_CLOSED', 'Yêu cầu đã qua thời hạn ghép đối.');
          }
          if (await repository.hasBookingConflict(
            connection,
            userId,
            range.firstStartLocal,
            range.lastEndLocal
          )) {
            throw createMatchmakingError(409, 'MATCH_BOOKING_CONFLICT', 'Bạn đã có booking trùng thời gian.');
          }
          if (await repository.hasMatchedRequestConflict(
            connection,
            userId,
            range.firstStartLocal,
            range.lastEndLocal
          )) {
            throw createMatchmakingError(409, 'MATCH_REQUEST_CONFLICT', 'Bạn đã ghép vào yêu cầu khác trùng thời gian.');
          }

          let matchCode = null;
          let updated = false;
          for (let attempt = 0; attempt < 8; attempt += 1) {
            matchCode = generateCode();
            try {
              updated = await repository.setRequestMatched(connection, {
                requestId: matchRequestId,
                participantId: userId,
                participantKind: input.participantKind,
                matchCode
              });
              break;
            } catch (error) {
              if (!isMatchCodeConflict(error) || attempt === 7) throw error;
            }
          }
          if (!updated) {
            throw createMatchmakingError(409, 'MATCH_ALREADY_JOINED', 'Yêu cầu đã thay đổi trước khi ghép.');
          }

          await recordEvent(connection, {
            bookingId: booking.id,
            requestId: matchRequestId,
            actorUserId: userId,
            eventType: 'JOIN_REQUESTED',
            eventKey: `match-request:${matchRequestId}:join-requested`,
            fromStatus: 'SEARCHING',
            toStatus: 'SEARCHING',
            requestIdForLog: requestId
          });
          await repository.insertNotification(connection, {
            userId: matchRequest.owner_user_id,
            title: 'Có người xin ghép vào booking',
            body: `Một người chơi đã xin ghép vào booking ${booking.booking_code}.`,
            requestId: matchRequestId
          });
          await recordEvent(connection, {
            bookingId: booking.id,
            requestId: matchRequestId,
            actorUserId: userId,
            eventType: 'MATCHED',
            eventKey: `match-request:${matchRequestId}:matched`,
            fromStatus: 'SEARCHING',
            toStatus: 'MATCHED',
            requestIdForLog: requestId
          });
          await repository.insertNotification(connection, {
            userId: matchRequest.owner_user_id,
            title: 'Ghép đối thành công',
            body: `Booking ${booking.booking_code} đã ghép thành công với mã ${matchCode}.`,
            requestId: matchRequestId
          });
          await repository.insertNotification(connection, {
            userId,
            title: 'Ghép đối thành công',
            body: `Bạn đã ghép thành công với mã ${matchCode}. Mức đóng góp dự kiến: ${matchRequest.contribution_amount} VND.`,
            requestId: matchRequestId
          });
          const details = await repository.getRequestDetails(connection, matchRequestId);
          return {
            match_request: {
              ...details,
              id: String(details.id),
              booking_id: String(details.booking_id),
              contribution_amount: String(details.contribution_amount),
              opponent: {
                id: String(booking.user_id),
                full_name: (await repository.getParticipantProfile(connection, booking.user_id))?.full_name || null
              }
            }
          };
        });
      } catch (error) {
        if (error.code === 'ER_LOCK_DEADLOCK' || error.code === 'ER_LOCK_WAIT_TIMEOUT') {
          throw createMatchmakingError(
            409,
            'MATCH_CONFLICT',
            'Yêu cầu ghép đã xung đột với một thao tác đồng thời. Vui lòng tải lại.'
          );
        }
        throw error;
      }
    });
  }

  async function relaxRequest(rawRequestId, userId, requestId) {
    ensureEnabled();
    const matchRequestId = normalizeId(rawRequestId, 'match_request_id');
    let expired = false;
    const result = await withErrorEvent({
      matchRequestId,
      actorUserId: userId,
      requestId
    }, () => repository.withTransaction(async (connection) => {
      await advanceDueRequestInTransaction(connection, matchRequestId, requestId);
      const header = await repository.findMatchRequestHeader(connection, matchRequestId);
      if (!header) {
        throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
      }
      const booking = await repository.lockBooking(connection, header.booking_id);
      if (!booking || String(booking.user_id) !== String(userId)) {
        throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
      }
      const matchRequest = await repository.lockMatchRequest(connection, matchRequestId);
      if (!matchRequest) {
        throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
      }
      if (matchRequest.status !== 'WAITING_RELAX') {
        throw createMatchmakingError(409, 'MATCH_RELAX_NOT_ALLOWED', 'Yêu cầu chưa đến thời điểm nới lỏng.');
      }
      if (Number(matchRequest.relaxation_count) !== 0) {
        throw createMatchmakingError(409, 'MATCH_ALREADY_RELAXED', 'Yêu cầu chỉ được nới lỏng một lần.');
      }
      const slots = await repository.getBookingSlots(connection, booking.id);
      const range = repository.localSlotRange(slots);
      const slotStart = range ? parseLocalDateTime(range.firstStartLocal) : NaN;
      const currentTime = now().getTime();
      if (!matchRequest.relax_decision_expires_at
          || new Date(matchRequest.relax_decision_expires_at).getTime() <= currentTime) {
        const changed = await repository.setRequestStatus(connection, {
          requestId: matchRequestId,
          fromStatus: 'WAITING_RELAX',
          toStatus: 'EXPIRED'
        });
        if (changed) {
          await recordEvent(connection, {
            bookingId: booking.id,
            requestId: matchRequestId,
            actorUserId: userId,
            eventType: 'EXPIRED',
            eventKey: `match-request:${matchRequestId}:expired`,
            fromStatus: 'WAITING_RELAX',
            toStatus: 'EXPIRED',
            requestIdForLog: requestId
          });
          await repository.insertNotification(connection, {
            userId,
            title: 'Yêu cầu tìm đối đã hết hạn',
            body: `Cửa sổ nới lỏng cho ${booking.booking_code} đã kết thúc.`,
            requestId: matchRequestId
          });
        }
        expired = true;
        return null;
      }
      const schedule = Number.isFinite(slotStart)
        ? calculateMatchSchedule(slotStart, currentTime, scheduleConfig)
        : { canStart: false, hardStopMs: NaN };
      const cycleExpiresAt = schedule.hardStopMs;
      if (!Number.isFinite(cycleExpiresAt) || cycleExpiresAt <= currentTime) {
        const changed = await repository.setRequestStatus(connection, {
          requestId: matchRequestId,
          fromStatus: 'WAITING_RELAX',
          toStatus: 'EXPIRED'
        });
        if (changed) {
          await recordEvent(connection, {
            bookingId: booking.id,
            requestId: matchRequestId,
            actorUserId: userId,
            eventType: 'EXPIRED',
            eventKey: `match-request:${matchRequestId}:expired`,
            fromStatus: 'WAITING_RELAX',
            toStatus: 'EXPIRED',
            requestIdForLog: requestId
          });
          await repository.insertNotification(connection, {
            userId,
            title: 'Yêu cầu tìm đối đã hết hạn',
            body: `Yêu cầu ghép cho ${booking.booking_code} đã hết thời gian.`,
            requestId: matchRequestId
          });
        }
        expired = true;
        return null;
      }
      const changed = await repository.setRequestRelaxed(connection, {
        requestId: matchRequestId,
        cycleStartedAt: formatUtcDateTime(currentTime),
        cycleExpiresAt: formatUtcDateTime(cycleExpiresAt)
      });
      if (!changed) {
        throw createMatchmakingError(410, 'MATCH_RELAX_DEADLINE_PASSED', 'Thời hạn nới lỏng đã kết thúc.');
      }
      await recordEvent(connection, {
        bookingId: booking.id,
        requestId: matchRequestId,
        actorUserId: userId,
        eventType: 'RELAXED',
        eventKey: `match-request:${matchRequestId}:relaxed`,
        fromStatus: 'WAITING_RELAX',
        toStatus: 'SEARCHING',
        requestIdForLog: requestId
      });
      await repository.insertNotification(connection, {
        userId,
        title: 'Đã nới lỏng tiêu chí tìm đối',
        body: `Chu kỳ tìm đối thứ hai cho ${booking.booking_code} đã bắt đầu. Sân, giờ và thể thức được giữ nguyên.`,
        requestId: matchRequestId
      });
      return repository.getRequestDetails(connection, matchRequestId);
    }));
    if (expired) {
      throw createMatchmakingError(410, 'MATCH_RELAX_DEADLINE_PASSED', 'Không còn thời gian để bắt đầu chu kỳ tìm thứ hai.');
    }
    return { match_request: result };
  }

  async function cancelRequest(rawRequestId, userId, requestId) {
    ensureEnabled();
    const matchRequestId = normalizeId(rawRequestId, 'match_request_id');
    return withErrorEvent({
      matchRequestId,
      actorUserId: userId,
      requestId
    }, async () => {
      const result = await repository.withTransaction(async (connection) => {
        await advanceDueRequestInTransaction(connection, matchRequestId, requestId);
        const header = await repository.findMatchRequestHeader(connection, matchRequestId);
        if (!header) {
          throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
        }
        const booking = await repository.lockBooking(connection, header.booking_id);
        if (!booking || String(booking.user_id) !== String(userId)) {
          throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
        }
        const matchRequest = await repository.lockMatchRequest(connection, matchRequestId);
        if (!matchRequest) {
          throw createMatchmakingError(404, 'MATCH_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu ghép đối.');
        }
        if (!['SEARCHING', 'WAITING_RELAX', 'MATCHED'].includes(matchRequest.status)) {
          throw createMatchmakingError(409, 'MATCH_CANCEL_NOT_ALLOWED', 'Yêu cầu không còn ở trạng thái có thể hủy.');
        }
        const changed = await repository.setRequestStatus(connection, {
          requestId: matchRequestId,
          fromStatus: matchRequest.status,
          toStatus: 'CANCELLED'
        });
        if (!changed) {
          throw createMatchmakingError(409, 'MATCH_CANCEL_CONFLICT', 'Yêu cầu đã thay đổi, vui lòng tải lại.');
        }
        await recordEvent(connection, {
          bookingId: booking.id,
          requestId: matchRequestId,
          actorUserId: userId,
          eventType: 'CANCELLED',
          eventKey: `match-request:${matchRequestId}:cancelled`,
          fromStatus: matchRequest.status,
          toStatus: 'CANCELLED',
          requestIdForLog: requestId
        });
        await repository.insertNotification(connection, {
          userId,
          title: 'Đã dừng tìm đối',
          body: `Yêu cầu tìm đối cho ${booking.booking_code} đã được hủy. Booking và thanh toán không thay đổi.`,
          requestId: matchRequestId
        });
        if (matchRequest.status === 'MATCHED' && matchRequest.matched_user_id) {
          await repository.insertNotification(connection, {
            userId: matchRequest.matched_user_id,
            title: 'Yêu cầu ghép đối đã bị hủy',
            body: `Yêu cầu ghép cho ${booking.booking_code} đã bị chủ booking dừng. Booking và thanh toán không thay đổi.`,
            requestId: matchRequestId
          });
        }
        return { match_request_id: matchRequestId, status: 'CANCELLED' };
      });
      return result;
    });
  }

  async function cancelForBooking(connection, bookingId, actorUserId, requestId) {
    const matchRequest = await repository.findMatchRequestByBooking(connection, bookingId);
    if (!matchRequest || !['SEARCHING', 'WAITING_RELAX', 'MATCHED'].includes(matchRequest.status)) {
      return false;
    }
    const changed = await repository.setRequestStatus(connection, {
      requestId: matchRequest.id,
      fromStatus: matchRequest.status,
      toStatus: 'CANCELLED'
    });
    if (!changed) {
      throw createMatchmakingError(409, 'MATCH_CANCEL_CONFLICT', 'Yêu cầu ghép đã thay đổi khi hủy booking.');
    }
    await recordEvent(connection, {
      bookingId,
      requestId: matchRequest.id,
      actorUserId,
      eventType: 'BOOKING_CANCELLED',
      eventKey: `match-request:${matchRequest.id}:booking-cancelled`,
      fromStatus: matchRequest.status,
      toStatus: 'CANCELLED',
      requestIdForLog: requestId
    });
    await repository.insertNotification(connection, {
      userId: matchRequest.owner_user_id,
      title: 'Yêu cầu tìm đối đã dừng',
      body: 'Booking bị hủy nên yêu cầu tìm đối đã được đóng. Khoản thanh toán và hoàn tiền được xử lý riêng theo luồng booking.',
      requestId: matchRequest.id
    });
    if (matchRequest.status === 'MATCHED' && matchRequest.matched_user_id) {
      await repository.insertNotification(connection, {
        userId: matchRequest.matched_user_id,
        title: 'Booking đã ghép bị hủy',
        body: 'Booking đã bị chủ booking hủy. Hãy xem thông tin hoàn tiền/liên hệ chủ booking theo thỏa thuận.',
        requestId: matchRequest.id
      });
    }
    return true;
  }

  async function expireDueRequestsImpl(batchSize = 100, requestId = null) {
    ensureEnabled();
    const safeBatchSize = Number.isInteger(batchSize) && batchSize > 0
      ? Math.min(batchSize, 500)
      : 100;
    const dueIds = await repository.withTransaction((connection) => (
      repository.getDueRequestIds(connection, safeBatchSize)
    ));
    let transitioned = 0;
    for (const matchRequestId of dueIds) {
      const changed = await repository.withTransaction((connection) => (
        advanceDueRequestInTransaction(connection, matchRequestId, requestId)
      ));
      if (changed) transitioned += 1;
    }
    return { scanned: dueIds.length, transitioned };
  }

  async function expireDueRequests(batchSize = 100, requestId = null) {
    try {
      return await expireDueRequestsImpl(batchSize, requestId);
    } catch (error) {
      if (!isMissingMatchRequestsTable(error)) throw error;
      return { scanned: 0, transitioned: 0, schema_missing: true };
    }
  }

  async function getAdminSummary({ from, to } = {}) {
    return repository.withTransaction(async (connection) => {
      try {
        await advanceDueRequestsInTransaction(
          connection,
          (transaction, limit) => repository.getDueRequestIds(transaction, limit)
        );
      } catch (error) {
        if (!isMissingMatchRequestsTable(error)) throw error;
      }
      return repository.getAdminSummary({ from, to }, connection);
    });
  }

  async function listAdminEvents(query = {}) {
    const eventType = query.event_type === undefined || query.event_type === ''
      ? null
      : query.event_type;
    if (eventType !== null && (
      typeof eventType !== 'string'
        || !/^[A-Z_]{1,40}$/.test(eventType)
    )) {
      throw createMatchmakingError(400, 'INVALID_FILTER', 'event_type không hợp lệ.');
    }
    const bookingId = parseOptionalFilterId(query.booking_id, 'booking_id');
    const matchRequestId = parseOptionalFilterId(query.match_request_id, 'match_request_id');
    const page = query.page === undefined ? 1 : Number(query.page);
    const pageSize = query.page_size === undefined ? 20 : Number(query.page_size);
    if (!Number.isSafeInteger(page) || page < 1
        || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100
        || page > Math.floor(Number.MAX_SAFE_INTEGER / pageSize)) {
      throw createMatchmakingError(400, 'INVALID_FILTER', 'Tham số phân trang không hợp lệ.');
    }
    const result = await repository.listAdminEvents({
      eventType,
      bookingId,
      requestId: matchRequestId,
      page,
      pageSize
    });
    return {
      ...result,
      page,
      page_size: pageSize,
      total_pages: Math.ceil(result.total / pageSize)
    };
  }

  return {
    checkSchema: getMatchRequestSchemaStatus,
    getPublicConfig() {
      return {
        min_lead_minutes: scheduleConfig.minLeadMinutes,
        close_before_minutes: scheduleConfig.closeBeforeMinutes,
        min_decision_minutes: scheduleConfig.minDecisionMinutes
      };
    },
    cancelForBooking,
    createFromBookingInTransaction,
    expireDueRequests,
    getAdminSummary,
    getForBooking,
    getMyMatches,
    getOwnedRequests,
    getRequest,
    getMatchResult,
    joinRequest,
    listAdminEvents,
    listRequests,
    openForBooking,
    relaxRequest,
    setAutoRelax,
    cancelRequest,
    withDueTransitionsForCourtDate,
    recordProcessingError: recordSystemError
  };
}

module.exports = {
  createMatchmakingError,
  createMatchmakingService,
  matchesCriteria,
  getMatchRequestStatusReason
};
