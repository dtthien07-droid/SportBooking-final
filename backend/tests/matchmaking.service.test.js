'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createMatchmakingService,
  matchesCriteria,
  getMatchRequestStatusReason
} = require('../src/matchmaking/matchmaking.service');

const CURRENT_TIME = new Date('2027-01-01T00:00:00.000Z');
const SLOT_RANGE = {
  firstStartLocal: '2027-01-01 12:00:00',
  lastEndLocal: '2027-01-01 13:00:00'
};

function createConcurrentRepository({ bookingConflict = false, sportType = 'BADMINTON' } = {}) {
  const state = {
    request: {
      id: '8',
      booking_id: '70',
      owner_user_id: '1',
      status: 'SEARCHING',
      search_mode: 'CRITERIA',
      gender_criterion: 'FEMALE',
      skill_criterion: 'INTERMEDIATE',
      format: 'DOUBLES',
      contribution_amount: '1500',
      relaxed: false,
      cycle_no: 1,
      cycle_expires_at: new Date('2027-01-01T00:10:00.000Z')
    },
    notifications: [],
    events: [],
    matchCodes: []
  };
  const profiles = new Map([
    ['1', { id: '1', full_name: 'Player 1', role: 'USER', gender: 'MALE', skill_level: 'ADVANCED' }],
    ['2', { id: '2', full_name: 'Player 2', role: 'USER', gender: 'FEMALE', skill_level: 'INTERMEDIATE' }],
    ['3', { id: '3', full_name: 'Player 3', role: 'USER', gender: 'FEMALE', skill_level: 'INTERMEDIATE' }],
    ['4', { id: '4', full_name: 'Player 4', role: 'USER', gender: 'MALE', skill_level: 'INTERMEDIATE' }],
    ['5', { id: '5', full_name: 'Player 5', role: 'USER', gender: 'MALE', skill_level: 'BEGINNER' }]
  ]);
  let transactionQueue = Promise.resolve();

  return {
    state,
    async withTransaction(callback) {
      const previous = transactionQueue;
      let release;
      transactionQueue = new Promise((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        return await callback({});
      } finally {
        release();
      }
    },
    async findMatchRequestHeader() {
      return { id: state.request.id, booking_id: state.request.booking_id };
    },
    async lockBooking() {
      return {
        id: '70',
        booking_code: 'SPB-20270101-000001',
        user_id: '1',
        status: 'CONFIRMED',
        payment_status: 'PAID'
      };
    },
    async lockUser(_connection, userId) {
      return profiles.get(String(userId)) || null;
    },
    async lockMatchRequest() {
      return { ...state.request };
    },
    async getBookingSlots() {
      return [{
        service_date: '2027-01-01',
        starts_at: '09:00:00',
        ends_at: '10:00:00',
        court_id: '5',
        sport_type: sportType
      }];
    },
    localSlotRange() {
      return SLOT_RANGE;
    },
    async hasBookingConflict() {
      return bookingConflict;
    },
    async hasMatchedRequestConflict() {
      return false;
    },
    async setRequestMatched(_connection, { participantId, matchCode }) {
      if (state.request.status !== 'SEARCHING') return false;
      state.request.status = 'MATCHED';
      state.request.matched_user_id = String(participantId);
      state.request.match_code = matchCode;
      state.matchCodes.push(matchCode);
      return true;
    },
    async findEventByKey(_connection, eventKey) {
      return state.events.some((event) => event.event_key === eventKey) || null;
    },
    async insertEvent(_connection, event) {
      state.events.push(event);
    },
    async insertNotification(_connection, notification) {
      state.notifications.push(notification);
    },
    async getRequestDetails(_connection, requestId) {
      return { ...state.request, id: String(requestId), slots: [] };
    },
    async getParticipantProfile(_connection, userId) {
      return { id: String(userId), full_name: `Player ${userId}` };
    }
  };
}

test('match status mapping covers expired and both cancellation sources', () => {
  assert.equal(getMatchRequestStatusReason({
    status: 'EXPIRED',
    effective_status: 'EXPIRED',
    booking_status: 'COMPLETED'
  }, true),
  'Thời gian tìm đối đã kết thúc. Booking sân vẫn được giữ nguyên.');
  assert.equal(getMatchRequestStatusReason({
    status: 'CANCELLED',
    effective_status: 'CANCELLED',
    booking_status: 'CONFIRMED',
    cancellation_source: 'CANCELLED'
  }, true),
  'Bạn đã hủy yêu cầu tìm đối. Đặt sân của bạn vẫn giữ nguyên.');
  assert.equal(getMatchRequestStatusReason({
    status: 'CANCELLED',
    effective_status: 'CANCELLED',
    booking_status: 'CANCELLED',
    cancellation_source: 'BOOKING_CANCELLED'
  }, true),
  'Yêu cầu tìm đối đã bị hủy vì đơn đặt sân không còn hiệu lực.');
});

test('CRITERIA rejects missing or mismatched profile values while RANDOM ignores them', () => {
  const request = {
    search_mode: 'CRITERIA',
    gender_criterion: 'FEMALE',
    skill_criterion: 'INTERMEDIATE'
  };

  assert.equal(matchesCriteria(request, { gender: 'FEMALE', skill_level: 'INTERMEDIATE' }), true);
  assert.equal(matchesCriteria(request, { gender: null, skill_level: 'INTERMEDIATE' }), false);
  assert.equal(matchesCriteria(request, { gender: 'MALE', skill_level: 'INTERMEDIATE' }), false);
  assert.equal(matchesCriteria({ search_mode: 'RANDOM' }, { gender: null, skill_level: null }), true);
});

test('two simultaneous join attempts produce one match code and one notification set', async () => {
  const repository = createConcurrentRepository();
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME,
    generateCode: () => 'SPB-MATCH-AB12'
  });
  const input = { participant_kind: 'TEAM_REP', format: 'DOUBLES' };
  const results = await Promise.allSettled([
    service.joinRequest('8', '2', input, 'request-a'),
    service.joinRequest('8', '3', input, 'request-b')
  ]);

  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const conflict = results.find((result) => result.status === 'rejected');
  assert.equal(conflict.reason.status, 409);
  assert.equal(repository.state.request.status, 'MATCHED');
  assert.equal(repository.state.matchCodes.length, 1);
  assert.equal(repository.state.matchCodes[0], 'SPB-MATCH-AB12');
  assert.deepEqual(repository.state.events.map((event) => event.eventType), [
    'JOIN_REQUESTED',
    'MATCHED'
  ]);
  assert.equal(repository.state.notifications.length, 3);
});

test('join rejects a nonmatching profile and an existing booking conflict', async () => {
  const criteriaRepository = createConcurrentRepository();
  const criteriaService = createMatchmakingService(criteriaRepository, {
    enabled: true,
    now: () => CURRENT_TIME
  });

  await assert.rejects(
    criteriaService.joinRequest('8', '4', {
      participant_kind: 'TEAM_REP',
      format: 'DOUBLES'
    }, 'request-profile-mismatch'),
    { status: 400, code: 'MATCH_CRITERIA_MISMATCH' }
  );

  const conflictRepository = createConcurrentRepository({ bookingConflict: true });
  const conflictService = createMatchmakingService(conflictRepository, {
    enabled: true,
    now: () => CURRENT_TIME
  });
  await assert.rejects(
    conflictService.joinRequest('8', '2', {
      participant_kind: 'TEAM_REP',
      format: 'DOUBLES'
    }, 'request-booking-conflict'),
    { status: 409, code: 'MATCH_BOOKING_CONFLICT' }
  );
  assert.equal(conflictRepository.state.request.status, 'SEARCHING');
  assert.equal(conflictRepository.state.notifications.length, 0);
});

test('football requires a team representative and badminton role follows the format', async () => {
  const repository = createConcurrentRepository({ sportType: 'FOOTBALL_MINI' });
  const lockUser = repository.lockUser;
  repository.lockUser = async (connection, userId) => ({
    ...await lockUser(connection, userId),
    gender: 'MALE',
    skill_level: 'GOOD'
  });
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME,
    generateCode: () => 'SPB-MATCH-FOOT'
  });

  await assert.rejects(
    service.joinRequest('8', '2', {
      participant_kind: 'INDIVIDUAL',
      team_skill: 'INTERMEDIATE',
      team_gender: 'FEMALE',
      format: 'DOUBLES'
    }),
    { status: 400, code: 'MATCH_TEAM_REP_REQUIRED' }
  );
  assert.equal(repository.state.request.status, 'SEARCHING');

  await assert.rejects(
    service.joinRequest('8', '2', {
      participant_kind: 'TEAM_REP',
      team_gender: 'FEMALE',
      format: 'DOUBLES'
    }),
    { status: 400, code: 'MATCH_TEAM_SKILL_REQUIRED' }
  );
  await assert.rejects(
    service.joinRequest('8', '2', {
      participant_kind: 'TEAM_REP',
      team_skill: 'INTERMEDIATE',
      format: 'DOUBLES'
    }),
    { status: 400, code: 'MATCH_TEAM_GENDER_REQUIRED' }
  );
  await assert.rejects(
    service.joinRequest('8', '2', {
      participant_kind: 'TEAM_REP',
      team_skill: 'ADVANCED',
      team_gender: 'FEMALE',
      format: 'DOUBLES'
    }),
    { status: 400, code: 'INVALID_TEAM_SKILL' }
  );
  await assert.rejects(
    service.joinRequest('8', '2', {
      participant_kind: 'TEAM_REP',
      team_skill: 'INTERMEDIATE',
      team_gender: 'MALE',
      format: 'DOUBLES'
    }),
    { status: 400, code: 'MATCH_TEAM_CRITERIA_MISMATCH' }
  );
  await assert.rejects(
    service.joinRequest('8', '2', {
      participant_kind: 'TEAM_REP',
      team_skill: 'INTERMEDIATE',
      team_gender: 'OTHER',
      format: 'DOUBLES'
    }),
    { status: 400, code: 'INVALID_TEAM_GENDER' }
  );

  const result = await service.joinRequest('8', '2', {
    participant_kind: 'TEAM_REP',
    team_skill: 'INTERMEDIATE',
    team_gender: 'FEMALE',
    format: 'SINGLES'
  });
  assert.equal(result.match_request.status, 'MATCHED');
});

test('join rejects a participant role that conflicts with the match format', async () => {
  for (const [sportType, format, participantKind] of [
    ['BADMINTON', 'SINGLES', 'TEAM_REP'],
    ['PICKLEBALL', 'DOUBLES', 'INDIVIDUAL']
  ]) {
    const repository = createConcurrentRepository({ sportType });
    repository.state.request.format = format;
    const service = createMatchmakingService(repository, {
      enabled: true,
      now: () => CURRENT_TIME
    });

    await assert.rejects(
      service.joinRequest('8', '2', {
        participant_kind: participantKind,
        format
      }),
      { status: 400, code: 'MATCH_PARTICIPANT_KIND_MISMATCH' }
    );
    assert.equal(repository.state.request.status, 'SEARCHING');
  }
});

test('join accepts the participant role matching singles or doubles', async () => {
  for (const [sportType, format, participantKind] of [
    ['BADMINTON', 'SINGLES', 'INDIVIDUAL'],
    ['PICKLEBALL', 'DOUBLES', 'TEAM_REP']
  ]) {
    const repository = createConcurrentRepository({ sportType });
    repository.state.request.format = format;
    const service = createMatchmakingService(repository, {
      enabled: true,
      now: () => CURRENT_TIME,
      generateCode: () => 'SPB-MATCH-ROLE'
    });

    const result = await service.joinRequest('8', '2', {
      participant_kind: participantKind,
      format
    });

    assert.equal(result.match_request.status, 'MATCHED');
  }
});

test('legacy requests without a format retain existing join behavior', async () => {
  const repository = createConcurrentRepository();
  repository.state.request.format = null;
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME,
    generateCode: () => 'SPB-MATCH-OLD1'
  });

  const result = await service.joinRequest('8', '2', {
    participant_kind: 'INDIVIDUAL'
  });

  assert.equal(result.match_request.status, 'MATCHED');
});

test('football team criteria ignore ANY gender and relaxed criteria', async () => {
  const anyRepository = createConcurrentRepository({ sportType: 'FOOTBALL_MINI' });
  anyRepository.state.request.gender_criterion = 'ANY';
  const anyService = createMatchmakingService(anyRepository, {
    enabled: true,
    now: () => CURRENT_TIME
  });
  const anyResult = await anyService.joinRequest('8', '2', {
    participant_kind: 'TEAM_REP',
    team_skill: 'INTERMEDIATE',
    team_gender: 'MALE',
    format: 'DOUBLES'
  });
  assert.equal(anyResult.match_request.status, 'MATCHED');

  const relaxedRepository = createConcurrentRepository({ sportType: 'FOOTBALL_MINI' });
  relaxedRepository.state.request.relaxed = true;
  const relaxedService = createMatchmakingService(relaxedRepository, {
    enabled: true,
    now: () => CURRENT_TIME
  });
  const relaxedResult = await relaxedService.joinRequest('8', '2', {
    participant_kind: 'TEAM_REP',
    team_skill: 'GOOD',
    team_gender: 'MALE',
    format: 'DOUBLES'
  });
  assert.equal(relaxedResult.match_request.status, 'MATCHED');
});

test('relaxed requests ignore gender and skill but continue to enforce format', async () => {
  const repository = createConcurrentRepository();
  repository.state.request.relaxed = true;
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME,
    generateCode: () => 'SPB-MATCH-RELX'
  });

  await assert.rejects(
    service.joinRequest('8', '5', {
      participant_kind: 'TEAM_REP',
      format: 'SINGLES'
    }, 'request-relaxed-wrong-format'),
    { status: 400, code: 'MATCH_FORMAT_MISMATCH' }
  );
  const result = await service.joinRequest('8', '5', {
    participant_kind: 'TEAM_REP',
    format: 'DOUBLES'
  }, 'request-relaxed-correct-format');

  assert.equal(result.match_request.status, 'MATCHED');
  assert.equal(repository.state.request.relaxed, true);
});

test('disabled matchmaking rejects reads and writes', async () => {
  const service = createMatchmakingService({
    async withTransaction() {
      throw new Error('Must not start a transaction.');
    }
  });
  await assert.rejects(
    service.listRequests('2'),
    { status: 403, code: 'MATCHMAKING_DISABLED' }
  );
});

test('matchmaking list forwards combined filters to the repository', async () => {
  let received;
  const service = createMatchmakingService({
    async getUserProfile() {
      return { id: '2', full_name: 'Player 2', gender: 'FEMALE', skill_level: 'INTERMEDIATE' };
    },
    async withTransaction(callback) {
      return callback({});
    },
    async getDueRequestIds() { return []; },
    async getActiveRequests(_connection, filters) {
      received = filters;
      return { rows: [], total: 0 };
    }
  }, { enabled: true });

  const result = await service.listRequests('2', {
    court_id: '5',
    date: '2027-01-01',
    sport: 'BADMINTON',
    area: 'Cau Giay',
    mode: 'CRITERIA',
    skill: 'INTERMEDIATE',
    start_time: '18:30',
    page: '2',
    page_size: '20'
  });

  assert.deepEqual(result.match_requests, []);
  assert.deepEqual(result.pagination, { page: 2, page_size: 20, total: 0, total_pages: 0 });
  assert.equal(typeof result.server_time, 'string');
  assert.equal(result.checkSchema, undefined);
  assert.equal(typeof service.checkSchema, 'function');
  assert.equal(received.courtId, '5');
  assert.equal(received.serviceDate, '2027-01-01');
  assert.equal(received.sport, 'BADMINTON');
  assert.equal(received.area, 'Cau Giay');
  assert.equal(received.mode, 'CRITERIA');
  assert.equal(received.skill, 'INTERMEDIATE');
  assert.equal(received.startTime, '18:30');
  assert.equal(received.page, 2);
  assert.equal(received.pageSize, 20);
});

test('active request detail is public but removes owner, booking and message identifiers', async () => {
  const service = createMatchmakingService({
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestHeader() { return null; },
    async getRequestDetails() {
      return {
        id: 8,
        booking_id: 42,
        booking_code: 'SPB-PRIVATE',
        owner_user_id: 1,
        matched_user_id: null,
        status: 'SEARCHING',
        effective_status: 'SEARCHING',
        can_join: 1,
        booking_status: 'CONFIRMED',
        payment_status: 'PAID',
        search_mode: 'CRITERIA',
        gender_criterion: 'ANY',
        skill_criterion: 'INTERMEDIATE',
        format: 'SINGLES',
        message: 'Private message',
        contribution_amount: '150000',
        slots: [{
          time_slot_id: '99',
          facility_id: '4',
          facility_name: 'Court',
          court_id: '7',
          court_name: 'Court 1',
          sport_type: 'BADMINTON',
          service_date: '2026-12-20',
          starts_at: '09:00:00',
          ends_at: '10:00:00'
        }]
      };
    },
    async getParticipantProfile() {
      return { id: '2', gender: 'FEMALE', skill_level: 'INTERMEDIATE' };
    }
  }, { enabled: true });

  const result = await service.getRequest('8', '2');
  assert.equal(result.match_request.can_join, true);
  assert.equal(result.match_request.is_owner, false);
  assert.equal(result.match_request.booking_id, undefined);
  assert.equal(result.match_request.booking_code, undefined);
  assert.equal(result.match_request.owner_user_id, undefined);
  assert.equal(result.match_request.message, undefined);
  assert.equal(result.match_request.slots[0].time_slot_id, undefined);
  assert.equal(result.match_request.slots[0].facility_name, 'Court');
  assert.equal(result.match_request.profile_match.skill_missing, false);
  assert.equal(Object.hasOwn(result.match_request, 'phone'), false);
  assert.equal(Object.hasOwn(result.match_request, 'email'), false);
});

test('football detail and list let teams open the join form without reading personal criteria', async () => {
  const footballRequest = {
    id: '8',
    sport_type: 'FOOTBALL_MINI',
    booking_id: '42',
    booking_code: 'SPB-PRIVATE',
    owner_user_id: '1',
    matched_user_id: null,
    status: 'SEARCHING',
    effective_status: 'SEARCHING',
    can_join: 1,
    booking_status: 'CONFIRMED',
    payment_status: 'PAID',
    search_mode: 'CRITERIA',
    gender_criterion: 'FEMALE',
    skill_criterion: 'GOOD',
    format: null,
    contribution_amount: '150000',
    message: null,
    slots: [{
      facility_name: 'Sân bóng',
      court_name: 'Sân 1',
      sport_type: 'FOOTBALL_MINI',
      service_date: '2027-01-01',
      starts_at: '12:00:00',
      ends_at: '13:00:00'
    }]
  };
  const repository = {
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestHeader() { return null; },
    async getRequestDetails() { return footballRequest; },
    async getParticipantProfile() {
      assert.fail('Football criteria must not read the participant profile.');
    },
    async getDueRequestIds() { return []; },
    async getActiveRequests() {
      return {
        rows: [{
          ...footballRequest,
          is_owner: 0,
          contribution_amount: '150000'
        }],
        total: 1
      };
    }
  };
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME
  });

  const detail = await service.getRequest('8', '2');
  assert.equal(detail.match_request.can_join, true);
  assert.equal(detail.match_request.profile_match, null);
  assert.equal(detail.match_request.profile_missing, false);

  const list = await service.listRequests('2', { sport: 'FOOTBALL_MINI' });
  assert.equal(list.match_requests[0].can_join, true);
  assert.equal(list.match_requests[0].profile_missing, false);
  assert.equal(list.match_requests[0].join_block_reason, null);
});

test('public match detail distinguishes an unset skill level from a mismatch', async () => {
  async function getSkillResult(skillLevel) {
    const service = createMatchmakingService({
      async withTransaction(callback) { return callback({}); },
      async findMatchRequestHeader() { return null; },
      async getRequestDetails() {
        return {
          id: '8',
          owner_user_id: '1',
          status: 'SEARCHING',
          effective_status: 'SEARCHING',
          can_join: 1,
          booking_status: 'CONFIRMED',
          payment_status: 'PAID',
          search_mode: 'CRITERIA',
          gender_criterion: 'ANY',
          skill_criterion: 'INTERMEDIATE',
          slots: [{
            sport_type: 'BADMINTON',
            service_date: '2026-12-20',
            starts_at: '09:00:00',
            ends_at: '10:00:00'
          }]
        };
      },
      async getParticipantProfile() {
        return { id: '2', gender: 'FEMALE', skill_level: skillLevel };
      }
    }, { enabled: true });

    return service.getRequest('8', '2');
  }

  const missing = await getSkillResult(null);
  assert.equal(missing.match_request.profile_match.skill, false);
  assert.equal(missing.match_request.profile_match.skill_missing, true);

  const mismatch = await getSkillResult('GOOD');
  assert.equal(mismatch.match_request.profile_match.skill, false);
  assert.equal(mismatch.match_request.profile_match.skill_missing, false);
});

test('match result exposes the correct partner contact only to the two participants', async () => {
  const repository = createConcurrentRepository();
  repository.state.request.status = 'MATCHED';
  repository.state.request.matched_user_id = '2';
  repository.state.request.match_code = 'SPB-MATCH-AB12';
  repository.state.request.message = 'See you at the court.';
  repository.getParticipantProfile = async (_connection, userId) => ({
    id: String(userId),
    full_name: `Player ${userId}`,
  });
  repository.getParticipantContactProfile = async (userId) => ({
    id: String(userId),
    phone: userId === '1' ? '0901111111' : '0902222222',
    email: userId === '1' ? 'owner@example.com' : 'joined@example.com'
  });
  repository.getRequestDetails = async (_connection, requestId) => ({
    ...repository.state.request,
    id: String(requestId),
    slots: [{ sport_type: 'FOOTBALL_MINI' }]
  });
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME
  });

  const owner = await service.getMatchResult('8', '1');
  const joined = await service.getMatchResult('8', '2');
  assert.equal(owner.match_request.opponent.full_name, 'Player 2');
  assert.equal(joined.match_request.opponent.full_name, 'Player 1');
  assert.equal(owner.match_request.opponent.phone, '0902222222');
  assert.equal(owner.match_request.opponent.email, 'joined@example.com');
  assert.equal(joined.match_request.opponent.phone, '0901111111');
  assert.equal(joined.match_request.opponent.email, 'owner@example.com');
  for (const result of [owner, joined]) {
    assert.equal(result.match_request.match_code, 'SPB-MATCH-AB12');
    assert.equal(result.match_request.message, 'See you at the court.');
    assert.equal(result.match_request.slots[0].sport_type, 'FOOTBALL_MINI');
    assert.equal(result.match_request.owner_user_id, undefined);
    assert.equal(result.match_request.booking_id, undefined);
  }
  await assert.rejects(service.getMatchResult('8', '3'), {
    status: 404,
    code: 'MATCH_REQUEST_NOT_FOUND'
  });
});

test('closed request detail remains available to a participant and is hidden from others', async () => {
  const request = {
    id: '8',
    owner_user_id: '1',
    matched_user_id: null,
    status: 'EXPIRED',
    effective_status: 'EXPIRED',
    booking_status: 'CONFIRMED',
    payment_status: 'PAID',
    slots: []
  };
  const service = createMatchmakingService({
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestHeader() { return null; },
    async getRequestDetails() { return request; }
  }, { enabled: true });

  await assert.rejects(service.getRequest('8', '2'), {
    status: 404,
    code: 'MATCH_REQUEST_NOT_FOUND'
  });
  const ownerResult = await service.getRequest('8', '1');
  assert.equal(ownerResult.match_request.effective_status, 'EXPIRED');
  assert.equal(ownerResult.match_request.is_owner, true);
  assert.equal(ownerResult.match_request.status_reason,
    'Thời gian tìm đối đã kết thúc. Booking sân vẫn được giữ nguyên.');
});

test('booking match state exposes effective status and why a request stopped', async () => {
  const service = createMatchmakingService({
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestHeader() { return null; },
    async findMatchRequestByBookingId() {
      return { id: '8', owner_user_id: '1' };
    },
    async getRequestDetailsById() {
      return {
        id: '8',
        status: 'SEARCHING',
        effective_status: 'CANCELLED',
        booking_status: 'CANCELLED',
        payment_status: 'PAID',
        cancellation_source: 'BOOKING_CANCELLED'
      };
    }
  }, { enabled: true });

  const result = await service.getForBooking('42', '1');
  assert.equal(result.effective_status, 'CANCELLED');
  assert.equal(result.status_reason,
    'Yêu cầu tìm đối đã bị hủy vì đơn đặt sân không còn hiệu lực.');
});

test('booking match detail exposes lead-time only below the configured first-slot threshold', async () => {
  const now = new Date('2026-12-12T04:32:00.000Z');
  for (const [firstStartLocal, expectedError] of [
    ['2026-12-12 14:32:00', null],
    ['2026-12-12 14:31:00', 'MATCH_LEAD_TIME_TOO_SHORT']
  ]) {
    const service = createMatchmakingService({
      async withTransaction(callback) { return callback({}); },
      async findMatchRequestByBookingId() { return null; },
      async findRequestCreationEvent() { return null; },
      async getBookingContext() {
        return {
          status: 'CONFIRMED',
          payment_status: 'PAID',
          match_preference: { mode: 'RANDOM' },
          slot_range: { firstStartLocal }
        };
      }
    }, {
      enabled: true,
      now: () => now,
      env: { MATCH_MIN_LEAD_MINUTES: '180' }
    });

    const result = await service.getForBooking('70', '1');
    assert.equal(result?.creation_error || null, expectedError);
  }
});

test('booking detail isolates and logs unexpected matchmaking database errors', async () => {
  const logs = [];
  const service = createMatchmakingService({
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestByBookingId() {
      const error = new Error('Lock wait timeout exceeded');
      error.code = 'ER_LOCK_WAIT_TIMEOUT';
      error.errno = 1205;
      error.sqlMessage = 'Lock wait timeout exceeded';
      throw error;
    }
  }, {
    enabled: true,
    logger: { error: (message) => logs.push(JSON.parse(message)) }
  });

  assert.deepEqual(await service.getForBooking('70', '1', 'req-123'), {
    creation_error: 'MATCH_DATABASE_ERROR',
    creation_message: 'Không tải được thông tin tìm đối do lỗi cơ sở dữ liệu. Vui lòng thử lại.',
    min_lead_minutes: 180
  });
  assert.equal(logs[0].requestId, 'req-123');
  assert.equal(logs[0].code, 'ER_LOCK_WAIT_TIMEOUT');
  assert.equal(logs[0].sqlMessage, 'Lock wait timeout exceeded');
});

test('booking detail isolates non-database matchmaking failures with an explicit load error', async () => {
  const logs = [];
  const service = createMatchmakingService({
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestByBookingId() {
      throw new TypeError('Unexpected matcher failure.');
    }
  }, {
    enabled: true,
    logger: { error: (message) => logs.push(JSON.parse(message)) }
  });

  const result = await service.getForBooking('70', '1', 'req-456');
  assert.equal(result.creation_error, 'MATCH_REQUEST_LOAD_FAILED');
  assert.equal(logs[0].message, 'Unexpected matcher failure.');
  assert.equal(logs[0].requestId, 'req-456');
});

test('matchmaking list rejects malformed time and pagination filters', async () => {
  const service = createMatchmakingService({
    async withTransaction() {
      throw new Error('Invalid filters must be rejected before querying.');
    }
  }, { enabled: true });

  await assert.rejects(
    service.listRequests('2', { start_time: '25:30' }),
    { status: 400, code: 'INVALID_FILTER' }
  );
  await assert.rejects(
    service.listRequests('2', { page: '0' }),
    { status: 400, code: 'INVALID_FILTER' }
  );
});

test('opening a request requires booking ownership and paid confirmation', async () => {
  const booking = {
    id: '70',
    user_id: '1',
    status: 'CONFIRMED',
    payment_status: 'PENDING',
    match_preference: { mode: 'RANDOM' }
  };
  const repository = {
    async withTransaction(callback) { return callback({}); },
    async getBookingContext() { return booking; },
    async findMatchRequestByBooking() { return null; }
  };
  const service = createMatchmakingService(repository, { enabled: true });

  await assert.rejects(
    service.openForBooking('2', '70', 'request-not-owner'),
    { status: 404, code: 'BOOKING_NOT_FOUND' }
  );
  await assert.rejects(
    service.openForBooking('1', '70', 'request-unpaid'),
    { status: 409, code: 'BOOKING_NOT_READY' }
  );
});

test('opening a request uses the first local slot and allows 8 hours and exactly 180 minutes', async () => {
  const now = new Date('2026-12-12T04:32:00.000Z');
  for (const [firstStartLocal, expectedAllowed] of [
    ['2026-12-12 19:32:00', true],
    ['2026-12-12 14:32:00', true],
    ['2026-12-12 14:31:00', false]
  ]) {
    let inserted = false;
    const request = {
      id: '8',
      booking_id: '70',
      owner_user_id: '1',
      status: 'SEARCHING',
      search_mode: 'RANDOM',
      cycle_expires_at: '2026-12-12 13:00:00'
    };
    const repository = {
      async withTransaction(callback) { return callback({}); },
      async getBookingContext() {
        return {
          id: '70',
          booking_code: 'SPB-20261212-000001',
          user_id: '1',
          status: 'CONFIRMED',
          payment_status: 'PAID',
          match_preference: { mode: 'RANDOM', format: 'SINGLES' },
          slots: [{
            court_id: '5',
            service_date: firstStartLocal.slice(0, 10),
            price_at_booking: '1000'
          }],
          slot_range: { firstStartLocal, lastEndLocal: firstStartLocal },
          snapshot_total: '1000'
        };
      },
      async findMatchRequestByBooking() {
        return inserted ? request : null;
      },
      async findEventByKey() { return null; },
      async createMatchRequest() {
        inserted = true;
        return '8';
      },
      async insertEvent() {},
      async insertNotification() {}
    };
    const service = createMatchmakingService(repository, {
      enabled: true,
      now: () => now,
      env: { MATCH_MIN_LEAD_MINUTES: '180' }
    });

    if (expectedAllowed) {
      const result = await service.openForBooking('1', '70', 'lead-boundary');
      assert.equal(result.match_request.status, 'SEARCHING');
      assert.ok(result.server_time);
    } else {
      await assert.rejects(
        service.openForBooking('1', '70', 'lead-boundary'),
        { status: 410, code: 'MATCH_LEAD_TIME_TOO_SHORT' }
      );
      assert.equal(inserted, false);
    }
  }
});

test('owned requests are scoped to the authenticated user and normalized', async () => {
  let receivedUserId;
  const repository = {
    async withTransaction(callback) { return callback({}); },
    async getOwnedRequests(_connection, userId) {
      receivedUserId = userId;
      return [{
        id: 8,
        booking_id: 70,
        facility_id: 3,
        court_id: 4,
        contribution_amount: 50000,
        status: 'SEARCHING'
      }];
    },
    async getDueRequestIdsForUser() { return []; }
  };
  const service = createMatchmakingService(repository, { enabled: true });
  const result = await service.getOwnedRequests('2');

  assert.equal(receivedUserId, '2');
  assert.equal(result.match_requests[0].id, '8');
  assert.equal(result.match_requests[0].booking_id, '70');
  assert.equal(result.match_requests[0].is_owner, true);
  assert.equal(result.match_requests[0].can_join, false);
});

test('owned history is paginated, status-filtered and scoped to the authenticated user', async () => {
  let received;
  const repository = {
    async withTransaction(callback) { return callback({}); },
    async getOwnedRequestHistory(_connection, userId, options) {
      received = { userId, options };
      return {
        rows: [{
          id: 8,
          booking_id: 70,
          facility_id: 3,
          court_id: 4,
          contribution_amount: 50000,
          status: 'CANCELLED'
        }],
        total: 11
      };
    },
    async getDueRequestIdsForUser() { return []; }
  };
  const service = createMatchmakingService(repository, { enabled: true });
  const result = await service.getOwnedRequests('owner-2', {
    history: '1',
    status: 'CANCELLED',
    page: '2',
    page_size: '5'
  });

  assert.equal(received.userId, 'owner-2');
  assert.deepEqual(received.options, { page: 2, pageSize: 5, status: 'CANCELLED' });
  assert.equal(result.match_requests[0].id, '8');
  assert.equal(result.match_requests[0].is_owner, true);
  assert.deepEqual(result.pagination, {
    page: 2,
    page_size: 5,
    total: 11,
    total_pages: 3
  });
});

test('matched history is paginated and scoped to the authenticated user', async () => {
  let received;
  const repository = {
    async withTransaction(callback) { return callback({}); },
    async getMyMatchHistory(_connection, userId, options) {
      received = { userId, options };
      return { rows: [], total: 0 };
    },
    async getDueRequestIdsForUser() { return []; }
  };
  const service = createMatchmakingService(repository, { enabled: true });
  const result = await service.getMyMatches('player-7', {
    history: '1',
    status: 'MATCHED',
    page: '1',
    page_size: '10'
  });

  assert.equal(received.userId, 'player-7');
  assert.deepEqual(received.options, { page: 1, pageSize: 10, status: 'MATCHED' });
  assert.deepEqual(result.pagination, {
    page: 1,
    page_size: 10,
    total: 0,
    total_pages: 0
  });
});

test('history rejects unsupported status filters', async () => {
  const service = createMatchmakingService({
    async withTransaction(callback) { return callback({}); }
  }, { enabled: true });
  await assert.rejects(
    service.getOwnedRequests('owner-2', { history: '1', status: 'PENDING' }),
    { status: 400, code: 'INVALID_FILTER' }
  );
});

test('request creation uses snapshot slot prices and rounds a half-VND contribution upward', async () => {
  let insertedRequest;
  const events = [];
  const notifications = [];
  const booking = {
    id: '70',
    booking_code: 'SPB-20270101-000001',
    user_id: '1',
    status: 'CONFIRMED',
    payment_status: 'PAID',
    match_preference: {
      mode: 'CRITERIA',
      gender: 'ANY',
      skill: 'INTERMEDIATE',
      format: 'DOUBLES',
      message: 'Tìm bạn chơi'
    },
    slots: [
      { court_id: '5', service_date: '2027-01-01', price_at_booking: '2001' },
      { court_id: '5', service_date: '2027-01-01', price_at_booking: '1000' }
    ],
    slot_range: SLOT_RANGE,
    snapshot_total: '3001'
  };
  const repository = {
    async withTransaction(callback) { return callback({}); },
    async getBookingContext() { return booking; },
    async findMatchRequestByBooking() { return insertedRequest || null; },
    async findEventByKey(_connection, eventKey) {
      return events.find((event) => event.event_key === eventKey) || null;
    },
    async createMatchRequest(_connection, request) {
      insertedRequest = { ...request, id: '8', status: 'SEARCHING' };
      return '8';
    },
    async insertEvent(_connection, event) { events.push(event); },
    async insertNotification(_connection, notification) { notifications.push(notification); }
  };
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME
  });

  const result = await service.createFromBookingInTransaction({}, '70', {
    actorUserId: '1',
    requestId: 'request-create'
  });

  assert.equal(result.status, 'SEARCHING');
  assert.equal(insertedRequest.contributionAmount, '1501');
  assert.equal(insertedRequest.format, 'DOUBLES');
  assert.equal(events[0].eventType, 'REQUEST_CREATED');
  assert.equal(notifications.length, 1);
});

test('payment confirmation below the 30-minute lead time does not create a request', async () => {
  const events = [];
  const notifications = [];
  let created = false;
  const repository = {
    async withTransaction(callback) { return callback({}); },
    async getBookingContext() {
      return {
        id: '70',
        booking_code: 'SPB-20270101-000001',
        user_id: '1',
        status: 'CONFIRMED',
        payment_status: 'PAID',
        match_preference: { mode: 'RANDOM' },
        slots: [{ court_id: '5', service_date: '2027-01-01', price_at_booking: '1000' }],
        slot_range: { firstStartLocal: '2027-01-01 07:29:00', lastEndLocal: '2027-01-01 08:29:00' },
        snapshot_total: '1000'
      };
    },
    async findMatchRequestByBooking() { return null; },
    async findEventByKey(_connection, eventKey) {
      return events.find((event) => event.event_key === eventKey) || null;
    },
    async createMatchRequest() {
      created = true;
      return '8';
    },
    async insertEvent(_connection, event) { events.push(event); },
    async insertNotification(_connection, notification) { notifications.push(notification); }
  };
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME
  });

  const result = await service.createFromBookingInTransaction({}, '70', {
    actorUserId: '1',
    requestId: 'request-short-lead'
  });

  assert.deepEqual(result, { not_created: true, reason: 'MATCH_LEAD_TIME_TOO_SHORT' });
  assert.equal(created, false);
  assert.equal(events[0].errorCode, 'MATCH_LEAD_TIME_TOO_SHORT');
  assert.equal(notifications.length, 1);
});

test('relax starts only the second cycle and preserves the published criteria scope', async () => {
  const request = {
    id: '8',
    booking_id: '70',
    owner_user_id: '1',
    status: 'WAITING_RELAX',
    search_mode: 'CRITERIA',
    gender_criterion: 'FEMALE',
    skill_criterion: 'INTERMEDIATE',
    format: 'DOUBLES',
    relaxation_count: 0,
    cycle_no: 1,
    relax_decision_expires_at: new Date('2027-01-01T00:10:00.000Z')
  };
  const events = [];
  const notifications = [];
  let relaxedValues;
  const repository = {
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestHeader() { return { id: '8', booking_id: '70' }; },
    async lockBooking() {
      return { id: '70', booking_code: 'SPB-20270101-000001', user_id: '1', status: 'CONFIRMED' };
    },
    async lockMatchRequest() { return { ...request }; },
    async getBookingSlots() { return [{ service_date: '2027-01-01', starts_at: '12:00:00', ends_at: '13:00:00' }]; },
    localSlotRange() { return SLOT_RANGE; },
    async setRequestRelaxed(_connection, values) {
      relaxedValues = values;
      request.status = 'SEARCHING';
      request.cycle_no = 2;
      request.relaxation_count = 1;
      request.gender_criterion = null;
      request.skill_criterion = null;
      return true;
    },
    async findEventByKey(_connection, eventKey) {
      return events.find((event) => event.event_key === eventKey) || null;
    },
    async insertEvent(_connection, event) { events.push(event); },
    async insertNotification(_connection, notification) { notifications.push(notification); },
    async getRequestDetails() { return { ...request }; }
  };
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME
  });

  const result = await service.relaxRequest('8', '1', 'request-relax');

  assert.equal(result.match_request.status, 'SEARCHING');
  assert.equal(result.match_request.cycle_no, 2);
  assert.equal(result.match_request.relaxation_count, 1);
  assert.equal(result.match_request.gender_criterion, null);
  assert.equal(result.match_request.skill_criterion, null);
  assert.equal(result.match_request.format, 'DOUBLES');
  assert.equal(relaxedValues.requestId, '8');
  assert.equal(relaxedValues.cycleExpiresAt, '2027-01-01 03:00:00.000');
  assert.equal(events[0].eventType, 'RELAXED');
  assert.equal(notifications.length, 1);
});

test('cancelling an already matched request notifies both players without touching booking or payment', async () => {
  const request = {
    id: '8',
    booking_id: '70',
    owner_user_id: '1',
    matched_user_id: '2',
    status: 'MATCHED'
  };
  const events = [];
  const notifications = [];
  const repository = {
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestHeader() { return { id: '8', booking_id: '70' }; },
    async lockBooking() {
      return {
        id: '70',
        booking_code: 'SPB-20270101-000001',
        user_id: '1',
        status: 'CONFIRMED',
        payment_status: 'PAID'
      };
    },
    async lockMatchRequest() { return { ...request }; },
    async setRequestStatus(_connection, { fromStatus, toStatus }) {
      assert.equal(fromStatus, 'MATCHED');
      assert.equal(toStatus, 'CANCELLED');
      request.status = 'CANCELLED';
      return true;
    },
    async findEventByKey(_connection, eventKey) {
      return events.find((event) => event.event_key === eventKey) || null;
    },
    async insertEvent(_connection, event) { events.push(event); },
    async insertNotification(_connection, notification) { notifications.push(notification); }
  };
  const service = createMatchmakingService(repository, { enabled: true });

  const result = await service.cancelRequest('8', '1', 'request-cancel');

  assert.deepEqual(result, { match_request_id: '8', status: 'CANCELLED' });
  assert.equal(request.status, 'CANCELLED');
  assert.deepEqual(notifications.map((notification) => notification.userId), ['1', '2']);
  assert.equal(events.length, 1);
});

test('expiry worker moves the first cycle to waiting once and deduplicates notifications', async () => {
  const request = {
    id: '8',
    booking_id: '70',
    owner_user_id: '1',
    status: 'SEARCHING',
    cycle_no: 1,
    cycle_started_at: new Date('2027-01-01T00:00:00.000Z'),
    cycle_expires_at: new Date('2026-12-31T23:59:00.000Z'),
    relax_decision_expires_at: null
  };
  const events = [];
  const notifications = [];
  const repository = {
    async getDueRequestIds() { return ['8']; },
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestHeader() { return { id: '8', booking_id: '70' }; },
    async lockBooking() {
      return { id: '70', booking_code: 'SPB-20270101-000001', user_id: '1' };
    },
    async lockMatchRequest() { return { ...request }; },
    async getBookingSlots() { return [{ service_date: '2027-01-01', starts_at: '12:00:00', ends_at: '13:00:00' }]; },
    localSlotRange() { return SLOT_RANGE; },
    async setRequestWaitingRelax(_connection, { decisionExpiresAt }) {
      request.status = 'WAITING_RELAX';
      request.relax_decision_expires_at = new Date(`${decisionExpiresAt.replace(' ', 'T')}Z`);
      return true;
    },
    async findEventByKey(_connection, eventKey) {
      return events.find((event) => event.event_key === eventKey) || null;
    },
    async insertEvent(_connection, event) { events.push(event); },
    async insertNotification(_connection, notification) { notifications.push(notification); }
  };
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME
  });

  test('missing matchmaking table does not crash the expiry job', async () => {
    const service = createMatchmakingService({
      async withTransaction(callback) { return callback({}); },
      async getDueRequestIds() {
        const error = new Error(
          "Table 'sportbooking_dev.match_requests' doesn't exist"
        );
        error.code = 'ER_NO_SUCH_TABLE';
        throw error;
      }
    }, { enabled: true });
    assert.deepEqual(await service.expireDueRequests(), {
      scanned: 0,
      transitioned: 0,
      schema_missing: true
    });
  });

  test('booking match detail degrades when matchmaking table is missing', async () => {
    const service = createMatchmakingService({
      async withTransaction(callback) { return callback({}); },
      async findMatchRequestByBookingId() {
        const error = new Error(
          "Table 'sportbooking_dev.match_requests' doesn't exist"
        );
        error.code = 'ER_NO_SUCH_TABLE';
        throw error;
      }
    }, { enabled: true });
    assert.deepEqual(await service.getForBooking('70', '1'), {
      creation_error: 'MATCH_SCHEMA_NOT_READY',
      min_lead_minutes: 180
    });
  });

  test('booking match detail degrades when canonical matchmaking columns are missing', async () => {
    const service = createMatchmakingService({
      async withTransaction(callback) { return callback({}); },
      async findMatchRequestByBookingId() {
        const error = new Error("Unknown column 'relaxed' in 'field list'");
        error.code = 'ER_BAD_FIELD_ERROR';
        error.errno = 1054;
        error.sqlMessage = "Unknown column 'relaxed' in 'field list'";
        throw error;
      }
    }, { enabled: true });
    assert.deepEqual(await service.getForBooking('70', '1'), {
      creation_error: 'MATCH_SCHEMA_NOT_READY',
      min_lead_minutes: 180
    });
  });

  const first = await service.expireDueRequests();
  const second = await service.expireDueRequests();

  assert.deepEqual(first, { scanned: 1, transitioned: 1 });
  assert.deepEqual(second, { scanned: 1, transitioned: 0 });
  assert.equal(request.status, 'WAITING_RELAX');
  assert.equal(events.length, 1);
  assert.equal(events[0].eventType, 'WAITING_RELAX');
  assert.equal(notifications.length, 1);
});

test('expiry worker automatically relaxes enabled requests exactly once', async () => {
  const request = {
    id: '18',
    booking_id: '71',
    owner_user_id: '1',
    status: 'SEARCHING',
    search_mode: 'CRITERIA',
    auto_relax: true,
    cycle_no: 1,
    cycle_started_at: new Date('2026-12-31T23:00:00.000Z'),
    cycle_expires_at: new Date('2026-12-31T23:59:00.000Z')
  };
  const events = [];
  const notifications = [];
  const repository = {
    async getDueRequestIds() { return ['18']; },
    async withTransaction(callback) { return callback({}); },
    async findMatchRequestHeader() { return { id: '18', booking_id: '71' }; },
    async lockBooking() {
      return { id: '71', booking_code: 'SPB-20270101-000002', user_id: '1' };
    },
    async lockMatchRequest() { return { ...request }; },
    async getBookingSlots() {
      return [{ service_date: '2027-01-01', starts_at: '12:00:00', ends_at: '13:00:00' }];
    },
    localSlotRange() { return SLOT_RANGE; },
    async setRequestAutoRelaxed(_connection, values) {
      request.status = 'SEARCHING';
      request.relaxed = true;
      request.gender_criterion = null;
      request.skill_criterion = null;
      request.cycle_no = 2;
      request.cycle_started_at = values.cycleStartedAt;
      request.cycle_expires_at = new Date(`${values.cycleExpiresAt.replace(' ', 'T')}Z`);
      return true;
    },
    async findEventByKey(_connection, eventKey) {
      return events.find((event) => event.event_key === eventKey) || null;
    },
    async insertEvent(_connection, event) { events.push(event); },
    async insertNotification(_connection, notification) { notifications.push(notification); }
  };
  const service = createMatchmakingService(repository, {
    enabled: true,
    now: () => CURRENT_TIME
  });

  assert.deepEqual(await service.expireDueRequests(), { scanned: 1, transitioned: 1 });
  assert.deepEqual(await service.expireDueRequests(), { scanned: 1, transitioned: 0 });
  assert.equal(request.relaxed, true);
  assert.equal(request.cycle_no, 2);
  assert.equal(events[0].eventType, 'AUTO_RELAXED');
  assert.match(notifications[0].body, /Hệ thống đã tự nới lỏng tiêu chí/);
  assert.equal(notifications.length, 1);
});
