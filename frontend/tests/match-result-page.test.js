'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const pageSource = fs.readFileSync(
  path.join(__dirname, '..', 'matchmaking', 'match-result-page.js'),
  'utf8'
);

class FakeElement {
  constructor() {
    this.hidden = false;
    this.textContent = '';
    this.listeners = new Map();
  }

  addEventListener(type, handler) {
    this.listeners.set(type, handler);
  }
}

function createPageHarness({ getMatchResult, requestId = '12' }) {
  const elements = new Map();
  const getElementById = (id) => {
    if (!elements.has(id)) elements.set(id, new FakeElement());
    return elements.get(id);
  };
  const window = {
    location: { search: `?request_id=${requestId}` },
    SportBookingMatchmakingApi: {
      endpointContract: [{ name: 'getMatchResult', path: '/api/v1/match-requests/:requestId/result' }],
      getMatchResult,
      getUserFacingErrorMessage: () => 'Không tải được thông tin tìm đối',
      logFailure() {}
    },
    SportBookingMatchmakingFormat: {
      shortName: (name) => name || 'Chưa có tên',
      levelLabel: (level) => ({
        INTERMEDIATE: 'Trung cấp'
      }[level] || 'Chưa cập nhật'),
      genderLabel: (gender) => ({ FEMALE: 'Nữ', MALE: 'Nam' }[gender] || ''),
      formatLabel: (format) => ({ SINGLES: 'Đơn', DOUBLES: 'Đôi' }[format] || ''),
      formatDateVi: (date) => date,
      formatTimeRange: (start, end) => `${start} – ${end}`
    },
    SportBookingAvatar: { renderAvatar() {} }
  };
  const document = { getElementById };
  const context = vm.createContext({
    window,
    document,
    URLSearchParams,
    Intl,
    BigInt,
    Error,
    String,
    RegExp,
    console
  });
  vm.runInContext(pageSource, context, { filename: 'match-result-page.js' });
  return { elements };
}

function matchedResult(opponentName = 'Đối thủ A', sportType = 'BADMINTON', venue = {}) {
  return {
    match_request: {
      effective_status: 'MATCHED',
      opponent: {
        full_name: opponentName,
        skill_level: 'INTERMEDIATE',
        gender: 'FEMALE',
        phone: '0912345678',
        email: 'doi-thu@example.com'
      },
      message: 'Hẹn gặp tại sân.',
      slots: [{
        facility_name: venue.facility_name || 'Âu Lạc',
        court_name: venue.court_name || 'Sân 2',
        sport_type: sportType,
        service_date: '2026-12-13',
        starts_at: '20:00:00',
        ends_at: '21:00:00'
      }],
      format: sportType === 'FOOTBALL_MINI' ? 'SINGLES' : 'DOUBLES',
      match_code: 'SPB-MATCH-AB12',
      contribution_amount: '150000'
    }
  };
}

test('result page shows explicit non-matched states instead of an empty result frame', async () => {
  const states = [
    ['SEARCHING', 'Trận này chưa có người ghép.'],
    ['WAITING_RELAX', 'Trận này chưa có người ghép.'],
    ['EXPIRED', 'Trận này đã hết hạn.'],
    ['CANCELLED', 'Trận này đã hủy.']
  ];

  for (const [status, message] of states) {
    const page = createPageHarness({
      async getMatchResult() {
        return { match_request: { status, effective_status: status } };
      }
    });

    await new Promise(setImmediate);
    assert.equal(page.elements.get('matchResultState').textContent, message);
    assert.equal(page.elements.get('matchResultState').hidden, false);
    assert.equal(page.elements.get('matchResultContent').hidden, true);
    assert.equal(page.elements.get('matchHistoryLink').hidden, false);
  }
});

test('football result labels opponent skill as team skill', async () => {
  const page = createPageHarness({
    async getMatchResult() {
      return matchedResult('Đại diện đội B', 'FOOTBALL_MINI');
    }
  });
  await new Promise(setImmediate);
  assert.equal(page.elements.get('matchOpponentSkill').textContent, 'Trình độ đội: Trung cấp');
  assert.equal(page.elements.get('matchFormat').hidden, true);
});

test('result page renders sanitized opponent and match details for either participant response', async () => {
  for (const [opponentName, sportType] of [
    ['Đối thủ A', 'BADMINTON'],
    ['Đối thủ B', 'PICKLEBALL']
  ]) {
    const page = createPageHarness({
      async getMatchResult() {
        return matchedResult(opponentName, sportType);
      }
    });

    await new Promise(setImmediate);
    assert.equal(page.elements.get('matchOpponentName').textContent, opponentName);
    assert.equal(page.elements.get('matchOpponentSkill').textContent, 'Trình độ: Trung cấp');
    assert.equal(page.elements.get('matchVenue').textContent, 'Âu Lạc · Sân 2');
    assert.equal(page.elements.get('matchFormat').textContent, 'Thể thức: Đôi');
    assert.equal(page.elements.get('matchFormat').hidden, false);
    assert.equal(page.elements.get('matchCode').textContent, 'SPB-MATCH-AB12');
    assert.equal(page.elements.get('matchMessage').textContent, 'Hẹn gặp tại sân.');
    assert.equal(page.elements.get('matchOpponentPhone').textContent, '0912345678');
    assert.equal(page.elements.get('matchOpponentPhone').href, 'tel:0912345678');
    assert.equal(page.elements.get('matchOpponentEmail').textContent, 'doi-thu@example.com');
    assert.equal(page.elements.get('matchOpponentEmail').href, 'mailto:doi-thu%40example.com');
    assert.equal(page.elements.get('matchResultContent').hidden, false);
    assert.equal(page.elements.get('matchResultError').hidden, true);
  }
});

test('result venue displays a matching facility and court name only once', async () => {
  const page = createPageHarness({
    async getMatchResult() {
      return matchedResult('Đối thủ A', 'BADMINTON', {
        facility_name: '  Âu Lạc  ',
        court_name: 'âu lạc'
      });
    }
  });
  await new Promise(setImmediate);
  assert.equal(page.elements.get('matchVenue').textContent, 'Âu Lạc');
});

test('result page retry reloads data after a request error', async () => {
  let calls = 0;
  const page = createPageHarness({
    async getMatchResult() {
      calls += 1;
      if (calls === 1) throw new Error('network');
      return matchedResult();
    }
  });
  await new Promise(setImmediate);
  assert.equal(page.elements.get('matchResultError').hidden, false);
  assert.equal(page.elements.get('matchResultRetry').hidden, false);
  await page.elements.get('matchResultRetry').listeners.get('click')();
  assert.equal(calls, 2);
  assert.equal(page.elements.get('matchResultContent').hidden, false);
});
