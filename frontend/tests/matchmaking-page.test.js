'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const pageSource = fs.readFileSync(
  path.join(__dirname, '..', 'matchmaking', 'matchmaking-page.js'),
  'utf8'
);
const MatchFormat = require('../matchmaking/matchmaking-format.js');
const MatchViewModel = require('../matchmaking/matchmaking-view-model.js');
const joinConfirmationSource = fs.readFileSync(
  path.join(__dirname, '..', 'matchmaking', 'join-confirmation.js'),
  'utf8'
);
const pageHtml = fs.readFileSync(
  path.join(__dirname, '..', 'phong-cho.html'),
  'utf8'
);
const matchmakingCss = fs.readFileSync(
  path.join(__dirname, '..', 'matchmaking', 'matchmaking.css'),
  'utf8'
);
const legacyPageHtml = fs.readFileSync(
  path.join(__dirname, '..', 'tim-doi-choi.html'),
  'utf8'
);
const loginHtml = fs.readFileSync(
  path.join(__dirname, '..', 'dang-nhap.html'),
  'utf8'
);
const sharedHeaderSource = fs.readFileSync(
  path.join(__dirname, '..', 'shared', 'header.js'),
  'utf8'
);

class FakeNode {
  constructor() {
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.className = '';
    this.type = '';
    this.href = '';
    this.dataset = {};
    this.children = [];
    this.listeners = new Map();
    this.focused = false;
  }

  addEventListener(type, handler) {
    this.listeners.set(type, handler);
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  setAttribute(name, value) {
    this[name] = value;
  }

  focus() {
    this.focused = true;
  }

  replaceChildren(...nodes) {
    this.children = [...nodes];
  }
}

function createHarness({
  matchmakingEnabled = true,
  listRequests,
  joinRequest,
  getRequest,
  getMyMatches,
  getOwnedRequests,
  search = ''
}) {
  const selectors = new Map([
    ['[data-matchmaking-controls]', new FakeNode()],
    ['[data-matchmaking-coming-soon]', new FakeNode()]
  ]);
  const ids = new Map(
    [
      'matchDateFilter', 'matchSportFilter', 'matchSkillFilterLabel', 'matchSkillFilterAll',
      'matchAreaFilter', 'matchStartTimeFilter',
      'matchModeFilter', 'matchSkillFilter', 'matchClearFilters', 'matchRefresh',
      'matchPreviousPage', 'matchNextPage', 'matchPagination', 'matchPaginationInfo',
      'matchRetry', 'matchListMessage', 'matchJoinResult', 'matchLoading', 'matchError',
      'matchErrorMessage', 'matchEmpty', 'matchRequestsList', 'matchListView',
      'matchOwnedError', 'matchOwnedErrorMessage', 'matchOwnedRetry',
      'matchOwnedSection', 'matchOwnedList', 'matchOwnedEmpty',
      'matchRequestDetail', 'matchDetailLoading', 'matchDetailError',
      'matchDetailErrorMessage', 'matchDetailRetry', 'matchDetailContent',
      'matchDetailJoin', 'matchDetailJoinButton', 'matchDetailParticipantKind',
      'matchDetailResult', 'matchDetailStatus', 'matchDetailVenue',
      'matchDetailAddress', 'matchDetailSport', 'matchDetailSchedule',
      'matchDetailMode', 'matchDetailCriteria', 'matchDetailContribution',
      'matchDetailReason', 'matchDetailProfileMatch', 'matchRoomTab',
      'matchHistoryTab', 'matchRoomPanel', 'matchHistoryPanel',
      'ownedHistoryList', 'ownedHistoryLoading', 'ownedHistoryError',
      'ownedHistoryErrorMessage', 'ownedHistoryEmpty', 'ownedHistoryPagination',
      'ownedHistoryPaginationInfo', 'ownedHistoryPrevious', 'ownedHistoryNext',
      'ownedHistoryRetry', 'joinedHistoryList', 'joinedHistoryLoading',
      'joinedHistoryError', 'joinedHistoryErrorMessage', 'joinedHistoryEmpty',
      'joinedHistoryPagination', 'joinedHistoryPaginationInfo',
      'joinedHistoryPrevious', 'joinedHistoryNext', 'joinedHistoryRetry'
    ]
      .map((id) => [id, new FakeNode()])
  );
  const historyFilterButtons = {
    owned: ['', 'SEARCHING', 'MATCHED', 'EXPIRED', 'CANCELLED'].map((status) => {
      const button = new FakeNode();
      button.dataset.historyStatus = status;
      return button;
    }),
    joined: ['', 'MATCHED', 'EXPIRED', 'CANCELLED'].map((status) => {
      const button = new FakeNode();
      button.dataset.historyStatus = status;
      return button;
    })
  };
  const intervals = [];
  const windowListeners = new Map();
  let openedRequestId = null;
  let openedRequestOptions = null;
  const window = {
    SportBookingConfig: { matchmakingEnabled },
    SportBookingAvatar: {
      createAvatar() {
        return new FakeNode();
      }
    },
    SportBookingMatchmakingFormat: MatchFormat,
    SportBookingMatchmakingViewModel: MatchViewModel,
    location: { search, pathname: '/phong-cho.html' },
    history: { replaceState(_state, _title, url) {
      window.location.search = url.includes('?') ? `?${url.split('?')[1]}` : '';
    } },
    SportBookingMatchmakingApi: {
      endpointContract: [
        { name: 'getOwnedRequests', path: '/api/v1/match-requests/owned' },
        { name: 'getMyMatches', path: '/api/v1/match-requests/mine' },
        { name: 'listRequests', path: '/api/v1/match-requests' }
      ],
      getUserFacingErrorMessage(error) {
        if (error?.code === 'INVALID_MATCH_REQUEST_ID') {
          return 'Yêu cầu tìm đối không hợp lệ.';
        }
        if (error?.code === 'MATCH_SCHEMA_NOT_READY') {
          return 'Hệ thống tìm đối đang được cập nhật, vui lòng thử lại sau';
        }
        return 'Không tải được thông tin tìm đối. Vui lòng thử lại.';
      },
      logFailure() {},
      listRequests,
      joinRequest,
      getRequest,
      async getMyMatches(options) {
        if (getMyMatches) return getMyMatches(options);
        return { match_requests: [], pagination: { page: 1, total: 0, total_pages: 0 } };
      },
      async getOwnedRequests(options) {
        if (getOwnedRequests) return getOwnedRequests(options);
        return { match_requests: [], server_time: '2026-12-12T10:00:00Z' };
      },
      async cancelRequest() {
        return {};
      }
    },
    SportBookingMatchmakingCard: {
      createCard(request, options = {}) {
        const card = new FakeNode();
        card.append(new FakeNode());
        card.children[0].textContent = request.service_date || '';
        const venue = new FakeNode();
        venue.textContent = `${request.facility_name || 'Cơ sở'} · ${request.court_name || 'Sân'}`;
        card.append(venue);
        card.append(new FakeNode());
        const actions = new FakeNode();
        if (request.is_owner) {
          const owner = new FakeNode();
          owner.textContent = 'Yêu cầu của bạn';
          actions.append(owner);
        } else if (request.can_join === true) {
          const detail = new FakeNode();
          detail.textContent = 'Xem chi tiết';
          detail.addEventListener('click', () => options.onDetail?.(request.id));
          actions.append(detail);
          const join = new FakeNode();
          join.textContent = 'Xin ghép';
          join.disabled = false;
          join.addEventListener('click', () => options.onJoin?.(request.id));
          actions.append(join);
        } else {
          const disabled = new FakeNode();
          disabled.textContent = 'Chưa đủ điều kiện';
          disabled.disabled = true;
          actions.append(disabled);
        }
        card.append(actions);
        return card;
      }
    },
    SportBookingJoinConfirmation: {
      open(id, options) {
        openedRequestId = String(id);
        openedRequestOptions = options;
      }
    },
    addEventListener(type, handler) { windowListeners.set(type, handler); },
    setInterval(callback, delay) {
      intervals.push({ callback, delay });
      return intervals.length;
    },
    clearInterval() {}
  };
  const document = {
    hidden: false,
    querySelector(selector) { return selectors.get(selector); },
    querySelectorAll(selector) {
      if (selector === '[data-history-filters="owned"] button') return historyFilterButtons.owned;
      if (selector === '[data-history-filters="joined"] button') return historyFilterButtons.joined;
      return [];
    },
    getElementById(id) { return ids.get(id); },
    createElement() { return new FakeNode(); }
  };
  vm.runInNewContext(pageSource, {
    window,
    document,
    Date,
    Intl,
    BigInt,
    Number,
    String,
    URLSearchParams
  });
  return {
    document,
    ids,
    intervals,
    selectors,
    windowListeners,
    getOpenedRequestId: () => openedRequestId,
    getOpenedRequestOptions: () => openedRequestOptions,
    historyFilterButtons,
    getSearch: () => window.location.search
  };
}

test('matchmaking page loads shared icons before the authenticated header', () => {
  const iconsScript = pageHtml.indexOf('<script src="/shared/icons.js"></script>');
  const headerScript = pageHtml.indexOf('<script src="/shared/header.js"></script>');

  assert.notEqual(iconsScript, -1);
  assert.notEqual(headerScript, -1);
  assert.ok(iconsScript < headerScript);
});

test('shared join confirmation uses real API fields and textContent only', () => {
  assert.doesNotMatch(joinConfirmationSource, /\.innerHTML\s*=|insertAdjacentHTML/);
  assert.match(joinConfirmationSource, /SportBookingMatchmakingApi\.getRequest/);
  assert.match(joinConfirmationSource, /SportBookingMatchmakingApi\.joinRequest/);
  assert.match(joinConfirmationSource, /Xác nhận xin ghép đối/);
  assert.match(joinConfirmationSource, /mode === 'detail'/);
  assert.match(joinConfirmationSource, /Xin ghép/);
  assert.match(joinConfirmationSource, /Số tiền thanh toán online: 0 đ \(Miễn phí\)/);
  assert.match(joinConfirmationSource, /Cập nhật hồ sơ/);
  assert.match(joinConfirmationSource, /Chủ trận đã nới lỏng tiêu chí/);
  assert.match(joinConfirmationSource, /football \? 'Trình độ đội' : 'Trình độ'/);
  assert.match(joinConfirmationSource, /elements\.participantRole\.textContent = football/);
  assert.match(joinConfirmationSource, /Bạn tham gia cá nhân \(1 đấu 1\)/);
  assert.match(joinConfirmationSource, /Bạn đại diện cho cặp của mình \(2 người\)/);
  assert.match(joinConfirmationSource, /Bạn đại diện đội/);
  assert.match(joinConfirmationSource, /participant_kind: football \|\| currentRequest\.format === 'DOUBLES'/);
  assert.doesNotMatch(joinConfirmationSource, /Tham gia với vai trò|participantKind/);
  assert.match(joinConfirmationSource, /formatServiceDate\(slot\.service_date\)/);
  assert.match(joinConfirmationSource, /profile_match\.skill_missing \? 'Chưa cập nhật'/);
  assert.match(joinConfirmationSource, /team_skill: teamSkill\.value/);
  assert.match(joinConfirmationSource, /team_gender: teamGender\.value/);
  assert.match(joinConfirmationSource, /Đội nam\/nữ/);
  assert.match(joinConfirmationSource, /Đội đối thủ/);
  assert.match(joinConfirmationSource, /elements\.profile\.hidden = football/);
  assert.match(joinConfirmationSource, /!football && currentRequest\.format/);
  assert.match(joinConfirmationSource, /z-\[1100\]/);
  assert.match(joinConfirmationSource, /max-h-\[calc\(100dvh-2rem\)\]/);
  assert.match(joinConfirmationSource, /facilityName === courtName/);
  assert.match(joinConfirmationSource, /!football && request\.format/);
});

test('waiting-room skill filter label changes only for football', async () => {
  const page = createHarness({
    async listRequests() {
      return { match_requests: [], pagination: { page: 1, page_size: 12, total: 0, total_pages: 0 } };
    }
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.ids.get('matchSkillFilterLabel').textContent, 'Trình độ');
  assert.equal(page.ids.get('matchSkillFilterAll').textContent, 'Tất cả trình độ');

  const sportFilter = page.ids.get('matchSportFilter');
  sportFilter.value = 'FOOTBALL_MINI';
  sportFilter.listeners.get('change')();
  assert.equal(page.ids.get('matchSkillFilterLabel').textContent, 'Trình độ đội');
  assert.equal(page.ids.get('matchSkillFilterAll').textContent, 'Tất cả trình độ đội');

  sportFilter.value = 'BADMINTON';
  sportFilter.listeners.get('change')();
  assert.equal(page.ids.get('matchSkillFilterLabel').textContent, 'Trình độ');
});

test('shared header renders the waiting-room navigation item', () => {
  assert.match(sharedHeaderSource, /Tìm đối - Ghép kèo/);
  assert.match(sharedHeaderSource, /\/phong-cho\.html/);
  assert.match(pageHtml, /Phòng chờ tìm đối/);
  assert.match(pageHtml, /matchPreviousPage/);
  assert.match(legacyPageHtml, /http-equiv="refresh" content="0;url=\/phong-cho\.html"/);
  assert.match(loginHtml, /Bật ghép ngẫu nhiên hoặc theo tiêu chí ngay khi đặt sân/);
});

test('active matchmaking page lists requests and polls every five seconds', async () => {
  const requests = [];
  const page = createHarness({
    async listRequests(filters) {
      requests.push(filters);
      return {
        match_requests: [{
          id: '8',
          status: 'SEARCHING',
          can_join: true,
          is_owner: false,
          facility_name: 'Cơ sở mẫu',
          court_name: 'Sân 1',
          sport_type: 'BADMINTON',
          service_date: '2027-01-01',
          starts_at: '09:00:00',
          ends_at: '10:00:00',
          search_mode: 'RANDOM',
          format: 'DOUBLES',
          contribution_amount: '1500'
        }],
        pagination: { page: 1, page_size: 12, total: 1, total_pages: 1 }
      };
    },
    async joinRequest() {}
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(page.selectors.get('[data-matchmaking-controls]').hidden, false);
  assert.equal(page.selectors.get('[data-matchmaking-coming-soon]').hidden, true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].page_size, 12);
  assert.equal(requests[0].page, 1);
  assert.equal(page.ids.get('matchRequestsList').children.length, 1);
  assert.equal(page.ids.get('matchRequestsList').children[0].children[1].textContent, 'Cơ sở mẫu · Sân 1');
  assert.equal(page.intervals[0].delay, 5000);
});

test('empty waiting rooms show empty state without presenting it as an error', async () => {
  const page = createHarness({
    async listRequests() {
      return {
        match_requests: [],
        pagination: { page: 1, page_size: 12, total: 0, total_pages: 0 }
      };
    },
    async joinRequest() {}
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(page.ids.get('matchEmpty').hidden, false);
  assert.equal(page.ids.get('matchError').hidden, true);
  assert.equal(page.ids.get('matchPagination').hidden, true);
});

test('join action opens the shared confirmation panel', async () => {
  const page = createHarness({
    async listRequests() {
      return {
        match_requests: [{
          id: '8',
          status: 'SEARCHING',
          can_join: true,
          is_owner: false,
          facility_name: 'Cơ sở mẫu',
          court_name: 'Sân 1',
          service_date: '2027-01-01',
          starts_at: '09:00:00',
          ends_at: '10:00:00',
          search_mode: 'CRITERIA',
          format: 'SINGLES',
          contribution_amount: '1500'
        }],
        pagination: { page: 1, page_size: 12, total: 1, total_pages: 1 }
      };
    },
    async joinRequest() {}
  });
  await new Promise((resolve) => setImmediate(resolve));
  const card = page.ids.get('matchRequestsList').children[0];
  const joinButton = card.children[card.children.length - 1].children.at(-1);
  await joinButton.listeners.get('click')();

  assert.equal(page.getOpenedRequestId(), '8');
});

test('available room card keeps the shared confirmation action', async () => {
  const page = createHarness({
    async listRequests() {
      return {
        match_requests: [{
          id: '8',
          status: 'SEARCHING',
          can_join: true,
          is_owner: false,
          facility_name: 'Cơ sở mẫu',
          court_name: 'Sân 1',
          service_date: '2027-01-01',
          starts_at: '09:00:00',
          ends_at: '10:00:00',
          search_mode: 'RANDOM',
          contribution_amount: '1500'
        }],
        pagination: { page: 1, page_size: 12, total: 1, total_pages: 1 }
      };
    },
    async joinRequest() {}
  });
  await new Promise((resolve) => setImmediate(resolve));
  const card = page.ids.get('matchRequestsList').children[0];
  const joinButton = card.children[card.children.length - 1].children.at(-1);
  await joinButton.listeners.get('click')();
  assert.equal(page.getOpenedRequestId(), '8');
});

test('active request owner sees details but no join action', async () => {
  const page = createHarness({
    async listRequests() {
      return {
        match_requests: [{
          id: '8',
          status: 'SEARCHING',
          can_join: false,
          is_owner: true,
          facility_name: 'Cơ sở chủ đơn',
          court_name: 'Sân 1'
        }],
        pagination: { page: 1, page_size: 12, total: 1, total_pages: 1 }
      };
    },
    async joinRequest() {
      assert.fail('The owner must not receive a join button.');
    }
  });
  await new Promise((resolve) => setImmediate(resolve));
  const actions = page.ids.get('matchRequestsList').children[0].children.at(-1);
  assert.equal(actions.children[0].textContent, 'Yêu cầu của bạn');
  assert.equal(actions.children.some((node) => node.textContent === 'Xin ghép'), false);
});

test('request_id no longer replaces the waiting room list with an error frame', async () => {
  const page = createHarness({
    search: '?request_id=8',
    async listRequests() {
      return {
        match_requests: [{
          id: '8',
          status: 'SEARCHING',
          can_join: true,
          is_owner: false,
          facility_name: 'Cơ sở thật',
          court_name: 'Sân 1'
        }],
        pagination: { page: 1, page_size: 12, total: 1, total_pages: 1 }
      };
    },
    async joinRequest() {}
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(page.ids.get('matchRequestsList').children.length, 1);
  assert.equal(page.ids.get('matchRequestsList').children[0].children[1].textContent,
    'Cơ sở thật · Sân 1');
});

test('waiting room maps API errors to one friendly Vietnamese message', async () => {
  const page = createHarness({
    async listRequests() {
      const error = new Error('match_request_id không hợp lệ.');
      error.code = 'INVALID_MATCH_REQUEST_ID';
      throw error;
    }
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(page.ids.get('matchError').hidden, false);
  assert.equal(page.ids.get('matchErrorMessage').textContent,
    'Yêu cầu tìm đối không hợp lệ.');
  assert.equal(page.ids.get('matchListMessage').textContent, '');
  assert.equal(page.ids.get('matchDateFilter').hidden, false);
});

test('waiting room schema errors show one notice per block and retry both reads', async () => {
  let listCalls = 0;
  let ownedCalls = 0;
  const page = createHarness({
    async listRequests() {
      listCalls += 1;
      const error = new Error('schema not ready');
      error.code = 'MATCH_SCHEMA_NOT_READY';
      throw error;
    },
    getOwnedRequests() {
      ownedCalls += 1;
      const error = new Error('schema not ready');
      error.code = 'MATCH_SCHEMA_NOT_READY';
      throw error;
    }
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(page.ids.get('matchErrorMessage').textContent,
    'Hệ thống tìm đối đang được cập nhật, vui lòng thử lại sau');
  assert.equal(page.ids.get('matchListMessage').textContent, '');
  assert.equal(page.ids.get('matchOwnedErrorMessage').textContent,
    'Hệ thống tìm đối đang được cập nhật, vui lòng thử lại sau');
  assert.equal(page.ids.get('matchDateFilter').hidden, false);
  assert.equal(listCalls, 1);
  assert.equal(ownedCalls, 1);

  await page.ids.get('matchRetry').listeners.get('click')();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(listCalls, 2);
  assert.equal(ownedCalls, 2);
});

test('waiting room sorts requests by nearest date and time', async () => {
  const page = createHarness({
    async listRequests() {
      return {
        match_requests: [
          {
            id: 'later',
            status: 'SEARCHING',
            can_join: true,
            is_owner: false,
            facility_name: 'Sau',
            court_name: 'Sân 1',
            service_date: '2027-01-02',
            starts_at: '08:00:00'
          },
          {
            id: 'earlier',
            status: 'SEARCHING',
            can_join: true,
            is_owner: false,
            facility_name: 'Trước',
            court_name: 'Sân 1',
            service_date: '2027-01-01',
            starts_at: '09:00:00'
          }
        ],
        pagination: { page: 1, page_size: 12, total: 2, total_pages: 1 }
      };
    }
  });
  await new Promise((resolve) => setImmediate(resolve));

  const cards = page.ids.get('matchRequestsList').children;
  assert.equal(cards[0].children[0].textContent, '2027-01-01');
  assert.equal(cards[1].children[0].textContent, '2027-01-02');
});

test('detail action opens the shared panel in detail mode', async () => {
  const page = createHarness({
    async listRequests() {
      return {
        match_requests: [{
          id: '8',
          status: 'SEARCHING',
          can_join: true,
          is_owner: false,
          facility_name: 'Cơ sở mẫu',
          court_name: 'Sân 1'
        }],
        pagination: { page: 1, page_size: 12, total: 1, total_pages: 1 }
      };
    }
  });
  await new Promise((resolve) => setImmediate(resolve));
  const actions = page.ids.get('matchRequestsList').children[0].children.at(-1);
  await actions.children[0].listeners.get('click')();

  assert.equal(page.getOpenedRequestId(), '8');
  assert.equal(page.getOpenedRequestOptions().mode, 'detail');
});

test('waiting room includes a matched owned request without a join action', async () => {
  const page = createHarness({
    async listRequests() {
      return {
        match_requests: [],
        pagination: { page: 1, page_size: 12, total: 0, total_pages: 0 }
      };
    },
    async getOwnedRequests() {
      return {
        match_requests: [{
          id: '8',
          status: 'MATCHED',
          is_owner: true,
          can_join: false,
          facility_name: 'Cơ sở chủ đơn',
          court_name: 'Sân 1'
        }],
        server_time: '2026-12-12T10:00:00Z'
      };
    }
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(page.ids.get('matchOwnedSection').hidden, false);
  assert.equal(page.ids.get('matchOwnedList').children.length, 1);
  assert.equal(page.ids.get('matchEmpty').hidden, true);
  const actions = page.ids.get('matchOwnedList').children[0].children.at(-1);
  assert.equal(actions.children.some((node) => node.textContent === 'Xin ghép'), false);
});

test('history tab follows the URL and renders owned and joined request groups', async () => {
  const ownedCalls = [];
  const joinedCalls = [];
  const page = createHarness({
    search: '?tab=lich-su',
    async listRequests() {
      assert.fail('The room list must not load while the history tab is active.');
    },
    async getOwnedRequests(options) {
      ownedCalls.push(options);
      return {
        match_requests: [{
          id: '18',
          booking_id: '70',
          status: 'MATCHED',
          search_mode: 'CRITERIA',
          sport_type: 'BADMINTON',
          format: 'DOUBLES',
          match_code: 'SPB-MATCH-18',
          partner_name: 'Nguyễn Văn Bình',
          facility_name: 'Cơ sở Cầu Giấy',
          court_name: 'Sân 1',
          service_date: '2027-01-01',
          starts_at: '09:00:00',
          ends_at: '10:00:00'
        }],
        pagination: { page: 1, total: 1, total_pages: 1 }
      };
    },
    async getMyMatches(options) {
      joinedCalls.push(options);
      return {
        match_requests: [],
        pagination: { page: 1, total: 0, total_pages: 0 }
      };
    }
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(page.ids.get('matchRoomTab')['aria-selected'], 'false');
  assert.equal(page.ids.get('matchHistoryTab')['aria-selected'], 'true');
  assert.equal(page.ids.get('matchRoomPanel').hidden, true);
  assert.equal(page.ids.get('matchHistoryPanel').hidden, false);
  assert.equal(page.ids.get('ownedHistoryList').children.length, 1);
  assert.equal(page.ids.get('ownedHistoryList').children[0].dataset.historyGroup, 'owned');
  assert.equal(page.ids.get('joinedHistoryEmpty').textContent, 'Bạn chưa xin ghép trận nào.');
  assert.deepEqual(JSON.parse(JSON.stringify(ownedCalls[0])), {
    status: '', page: 1, page_size: 10
  });
  assert.deepEqual(JSON.parse(JSON.stringify(joinedCalls[0])), {
    status: '', page: 1, page_size: 10
  });

  const historyTextParts = [];
  function collectHistoryText(node) {
    historyTextParts.push(node.textContent);
    node.children.forEach(collectHistoryText);
  }
  collectHistoryText(page.ids.get('ownedHistoryList').children[0]);
  const historyText = historyTextParts.join(' ');
  assert.match(historyText, /Đã ghép/);
  assert.match(historyText, /Cầu lông/);
  assert.match(historyText, /SPB-MATCH-18/);
  assert.match(historyText, /Đối tác: Bình N\./);
  assert.doesNotMatch(historyText, /@|SĐT|email/i);
  assert.match(pageHtml, /data-history-group="owned"/);
  assert.match(pageHtml, /data-history-group="joined"/);
  assert.match(matchmakingCss, /\[data-history-group="owned"\]\s*\{[^}]*--history-group-accent:\s*#0f766e/s);
  assert.match(matchmakingCss, /\[data-history-group="joined"\]\s*\{[^}]*--history-group-accent:\s*#6d28d9/s);
  assert.match(matchmakingCss, /matchmaking-history-card\[data-history-group="owned"\][\s\S]*?border-left:\s*4px solid var\(--history-group-accent\)/);
  assert.match(matchmakingCss, /data-history-group\] \.matchmaking-history-filters button\[aria-pressed="true"\][\s\S]*?background:\s*var\(--history-group-soft\)/);
});

test('history groups retain independent errors and filter/pagination controls', async () => {
  const ownedCalls = [];
  const page = createHarness({
    search: '?tab=lich-su',
    async listRequests() {
      return { match_requests: [], pagination: { page: 1, total: 0, total_pages: 0 } };
    },
    async getOwnedRequests(options) {
      ownedCalls.push(options);
      throw new Error('owned history unavailable');
    },
    async getMyMatches() {
      return { match_requests: [], pagination: { page: 1, total: 0, total_pages: 0 } };
    }
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.ids.get('ownedHistoryError').hidden, false);
  assert.equal(page.ids.get('ownedHistoryErrorMessage').textContent,
    'Không tải được thông tin tìm đối. Vui lòng thử lại.');
  assert.equal(page.ids.get('joinedHistoryError').hidden, true);
  assert.equal(page.ids.get('joinedHistoryEmpty').hidden, false);

  const searching = page.historyFilterButtons.owned.find(
    (button) => button.dataset.historyStatus === 'SEARCHING'
  );
  await searching.listeners.get('click')();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(JSON.parse(JSON.stringify(ownedCalls.at(-1))), {
    status: 'SEARCHING',
    page: 1,
    page_size: 10
  });
  assert.match(page.getSearch(), /tab=lich-su/);
  assert.match(page.getSearch(), /owned_status=SEARCHING/);
});

test('history tab supports keyboard navigation and writes its state to the URL', async () => {
  const page = createHarness({
    async listRequests() {
      return { match_requests: [], pagination: { page: 1, total: 0, total_pages: 0 } };
    }
  });
  const event = { key: 'ArrowRight', preventDefault() { this.prevented = true; } };
  page.ids.get('matchRoomTab').listeners.get('keydown')(event);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(event.prevented, true);
  assert.equal(page.ids.get('matchHistoryTab')['aria-selected'], 'true');
  assert.match(page.getSearch(), /tab=lich-su/);
});
