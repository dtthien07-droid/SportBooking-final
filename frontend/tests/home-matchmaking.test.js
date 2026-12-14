'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const frontend = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(frontend, 'trangchu-user.js'), 'utf8');
const html = fs.readFileSync(path.join(frontend, 'trangchu-user.html'), 'utf8');
const MatchmakingApi = require('../matchmaking/matchmaking-api.js');
const { getHomeViewModel } = require('../matchmaking/matchmaking-view-model.js');

class FakeNode {
  constructor() {
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.className = '';
    this.children = [];
    this.listeners = new Map();
    this.dataset = {};
  }

  addEventListener(type, handler) {
    this.listeners.set(type, handler);
  }

  setAttribute(name, value) {
    this[name] = value;
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  replaceChildren(...nodes) {
    this.children = [...nodes];
  }
}

function createHomeHarness(matchRequests, {
  ownedRequests = [],
  ownedError = false
} = {}) {
  const ids = new Map();
  const intervals = [];
  const windowListeners = new Map();
  let listReads = 0;
  let ownedReads = 0;
  let openedRequestId = null;
  let openedRequestOptions = null;
  const window = {
    location: { origin: 'http://127.0.0.1:3000' },
    SportBookingConfig: { matchmakingEnabled: true },
    SportBookingFacilities: {
      async list() {
        return { facilities: [], pagination: { total: 0, total_pages: 0 } };
      }
    },
    SportBookingMatchmakingApi: {
      async listRequests() {
        listReads += 1;
        return typeof matchRequests === 'function'
          ? matchRequests()
          : { match_requests: matchRequests };
      },
      getUserFacingErrorMessage: MatchmakingApi.getUserFacingErrorMessage,
      async joinRequest() {
        return { match_request: { match_code: 'SPB-MATCH-AB12' } };
      },
      async getOwnedRequests() {
        ownedReads += 1;
        if (ownedError) {
          const error = new Error('schema not ready');
          error.code = 'MATCH_SCHEMA_NOT_READY';
          throw error;
        }
        return {
          match_requests: ownedRequests,
          server_time: '2026-12-12T10:00:00Z'
        };
      },
      async cancelRequest() {
        return {};
      }
    },
    SportBookingMatchmakingViewModel: { getHomeViewModel },
    SportBookingMatchmakingCard: {
      createCard(request, options = {}) {
        const card = new FakeNode();
        card.append(
          new FakeNode(),
          new FakeNode(),
          new FakeNode(),
          new FakeNode()
        );
        card.children[0].textContent = options.owned
          ? 'Đơn của bạn'
          : request.facility_name || '';
        card.children[1].textContent =
          request.skill_criterion === 'INTERMEDIATE' ? 'Trung bình' : '';
        const ownerParts = String(request.owner_name || '').trim().split(/\s+/);
        const shortOwner = ownerParts.length > 1
          ? `${ownerParts.at(-1)} ${ownerParts[0][0].toUpperCase()}.`
          : ownerParts[0] || '';
        card.children[2].textContent = `Người tạo: ${shortOwner}`;
        card.children[3].textContent = request.contribution_amount === '60000'
          ? '60.000 đ'
          : `${request.contribution_amount || ''} đ`;
        const actions = new FakeNode();
        const detail = new FakeNode();
        detail.textContent = 'Xem chi tiết';
        actions.append(detail);
        if (!options.owned && request.can_join === true) {
          const join = new FakeNode();
          join.textContent = 'Xin ghép';
          join.disabled = false;
          join.addEventListener('click', () => {
            window.SportBookingJoinConfirmation.open(request.id);
          });
          actions.append(join);
        }
        card.append(actions);
        return card;
      }
    },
    SportBookingIcons: { createIcon() { return new FakeNode(); } },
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
    getElementById(id) {
      if (!ids.has(id)) ids.set(id, new FakeNode());
      return ids.get(id);
    },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    createElement() { return new FakeNode(); }
  };
  vm.runInNewContext(script, {
    window,
    document,
    URL,
    URLSearchParams,
    Date,
    Intl,
    BigInt,
    Number,
    String
  });
  return {
    ids,
    intervals,
    windowListeners,
    getOpenedRequestId: () => openedRequestId,
    getOpenedRequestOptions: () => openedRequestOptions,
    getListReads: () => listReads,
    getOwnedReads: () => ownedReads
  };
}

test('homepage displays eligible real requests with details and backend-authorized join controls', async () => {
  const page = createHomeHarness([
    {
      id: '19',
      status: 'SEARCHING',
      can_join: true,
      is_owner: false,
      facility_name: 'Cơ sở thật B',
      court_name: 'Sân 2',
      sport_type: 'PICKLEBALL',
      service_date: '2026-12-21',
      starts_at: '10:00:00',
      ends_at: '11:00:00',
      search_mode: 'RANDOM',
      format: 'DOUBLES',
      owner_name: 'Trần Thị B',
      contribution_amount: '75000',
      cycle_expires_at: '2026-12-21T18:00:00Z'
    }
  ], {
    ownedRequests: [{
      id: '18',
      status: 'SEARCHING',
      is_owner: true,
      facility_name: 'Cơ sở thật A',
      court_name: 'Sân 1',
      sport_type: 'BADMINTON',
      service_date: '2026-12-20',
      starts_at: '09:00:00',
      ends_at: '10:00:00',
      search_mode: 'CRITERIA',
      skill_criterion: 'INTERMEDIATE',
      format: 'SINGLES',
      owner_name: 'Nguyễn Văn A',
      contribution_amount: '60000',
      cycle_expires_at: '2026-12-20T18:00:00Z'
    }]
  });
  await new Promise((resolve) => setImmediate(resolve));

  const cards = page.ids.get('matchmakingList').children;
  assert.equal(cards.length, 1);
  assert.match(cards[0].children.map((node) => node.textContent).join(' '), /Cơ sở thật B/);

  const ownedCards = page.ids.get('matchmakingOwnedList').children;
  assert.equal(ownedCards.length, 1);
  assert.match(ownedCards[0].children.map((node) => node.textContent).join(' '), /Đơn của bạn/);
  const ownerActions = ownedCards[0].children.at(-1);
  assert.equal(ownerActions.children[0].textContent, 'Xem chi tiết');
  assert.equal(ownerActions.children.some((node) => node.textContent === 'Xin ghép'), false);

  const otherActions = cards[0].children.at(-1);
  assert.equal(otherActions.children[0].textContent, 'Xem chi tiết');
  const joinButton = otherActions.children.find((node) => node.textContent === 'Xin ghép');
  assert.ok(joinButton);
  assert.equal(joinButton.disabled, false);
  await joinButton.listeners.get('click')();
  assert.equal(page.getOpenedRequestId(), '19');
  assert.equal(page.ids.get('matchmakingGroupDivider').hidden, false);
  assert.equal(page.ids.get('matchmakingOthersTitle').hidden, false);
  assert.equal(page.ids.get('matchmakingOwnedHeadingText').hidden, false);
  assert.equal(page.ids.get('matchmakingTitle').textContent, '');
  assert.equal(page.intervals[0].delay, 5000);
});

test('homepage hides the group divider when there is only one group', async () => {
  const page = createHomeHarness([{
    id: '19',
    status: 'SEARCHING',
    can_join: true,
    is_owner: false,
    facility_name: 'Cơ sở người khác',
    owner_name: 'Trần Thị B'
  }]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.ids.get('matchmakingGroupDivider').hidden, true);
  assert.equal(page.ids.get('matchmakingOthersTitle').hidden, true);
  assert.equal(page.ids.get('matchmakingOwnedHeadingText').hidden, true);
});

test('homepage hides group labels when only owned matches are available', async () => {
  const page = createHomeHarness([], {
    ownedRequests: [{
      id: '18',
      status: 'SEARCHING',
      is_owner: true,
      facility_name: 'Cơ sở của tôi'
    }]
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(page.ids.get('matchmakingGroupDivider').hidden, true);
  assert.equal(page.ids.get('matchmakingOthersTitle').hidden, true);
  assert.equal(page.ids.get('matchmakingOwnedHeadingText').hidden, true);
});

test('homepage matchmaking label and loading state use Vietnamese text', () => {
  assert.match(html, /TRẬN ĐANG CHỜ ĐỐI/);
  assert.doesNotMatch(html, /LIVE MATCHMAKING/);
  assert.match(html, /Đang tải trận đấu/);
  assert.match(html, /id="matchmakingOwnedSection" hidden/);
  assert.ok(html.indexOf('id="matchmakingList"') < html.indexOf('id="matchmakingOwnedSection"'));
  assert.match(html, /id="matchmakingGroupDivider" class="home-matchmaking-group-divider" hidden/);
  assert.match(html, /<span>Trận của bạn<\/span>/);
  assert.match(html, /id="matchmakingTitle"[^>]*>Ghép đối cộng đồng<\/h2>/);
  assert.doesNotMatch(html, /id="matchmakingOwnedSection" class="hidden"/);
  assert.match(html, /id="matchmakingError"[^>]*\shidden/);
  assert.doesNotMatch(html, /id="matchmakingError" class="hidden/);
});

test('homepage clears stale cards and shows a retry state when the matchmaking API fails', async () => {
  const page = createHomeHarness(() => {
    throw new Error('API không khả dụng.');
  });
  page.ids.get('matchmakingList').replaceChildren(new FakeNode());
  page.ids.get('matchmakingList').hidden = false;
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(page.ids.get('matchmakingError').hidden, false);
  assert.equal(page.ids.get('matchmakingErrorMessage').textContent,
    'Không tải được thông tin tìm đối');
  assert.equal(page.ids.get('matchmakingList').children.length, 0);
  assert.equal(page.ids.get('matchmakingLoading').hidden, true);
});

test('homepage keeps owned and others areas independent when one API fails', async () => {
  const ownedErrorPage = createHomeHarness([
    {
      id: '31',
      status: 'SEARCHING',
      can_join: true,
      is_owner: false,
      facility_name: 'Cơ sở người khác',
      court_name: 'Sân 1',
      owner_name: 'Nguyễn Văn A',
      contribution_amount: '50000'
    }
  ], { ownedError: true });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(ownedErrorPage.ids.get('matchmakingOwnedError').hidden, false);
  assert.equal(ownedErrorPage.ids.get('matchmakingOwnedErrorMessage').textContent,
    'Hệ thống tìm đối đang được cập nhật, vui lòng thử lại sau');
  assert.equal(ownedErrorPage.ids.get('matchmakingError').hidden, true);
  assert.equal(ownedErrorPage.ids.get('matchmakingList').children.length, 1);
  const ownedRetry = ownedErrorPage.ids.get('matchmakingOwnedRetry');
  await ownedRetry.listeners.get('click')();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(ownedErrorPage.getOwnedReads(), 2);
  assert.equal(ownedErrorPage.getListReads(), 2);

  const listErrorPage = createHomeHarness(() => {
    throw new Error('Danh sách lỗi.');
  }, {
    ownedRequests: [{
      id: '32',
      status: 'SEARCHING',
      booking_id: '32',
      facility_name: 'Cơ sở của tôi',
      court_name: 'Sân 2',
      service_date: '2026-12-13',
      starts_at: '06:00:00',
      ends_at: '07:00:00',
      cycle_expires_at: '2026-12-13T00:00:00Z'
    }]
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(listErrorPage.ids.get('matchmakingError').hidden, false);
  assert.equal(listErrorPage.ids.get('matchmakingOwnedError').hidden, true);
  assert.equal(listErrorPage.ids.get('matchmakingOwnedList').children.length, 1);
});
