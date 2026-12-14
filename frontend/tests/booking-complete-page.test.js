'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const TicketData = require('../booking/ticket-data.js');
const BackNav = require('../shared/back-nav.js');
const SportBookingFormat = require('../shared/format.js');
const MatchmakingFormat = require('../matchmaking/matchmaking-format.js');

const frontendRoot = path.resolve(__dirname, '..');
const pageSource = fs.readFileSync(
  path.join(frontendRoot, 'booking', 'booking-complete-page.js'),
  'utf8'
);
const pageHtml = fs.readFileSync(path.join(frontendRoot, 'dat-san-thanh-cong.html'), 'utf8');

test('booking completion matchmaking action follows the shared feature flag controls', () => {
  assert.match(
    pageHtml,
    /<a data-matchmaking-controls hidden[\s\S]*?href="\/phong-cho\.html">[\s\S]*?Xem phòng chờ/
  );
  assert.doesNotMatch(pageHtml, /Tìm đối\s*[—-]?\s*Sắp có/i);
});

test('Live Radar has a continuous 360-degree sweep animation that remains active with reduced motion', () => {
  assert.match(pageHtml, /@keyframes sb-radar-sweep\s*\{\s*to\s*\{\s*transform:\s*rotate\(360deg\)/);
  assert.match(pageHtml, /animation:\s*sb-radar-sweep\s+3s\s+linear\s+infinite/);
  assert.match(pageHtml, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation-duration:\s*12s/);
  assert.doesNotMatch(pageHtml, /#radarSweep\s*\{[^}]*animation:\s*none/s);
});

const booking = {
  booking_id: '42',
  booking_code: 'SPB-20261120-ABCDE2',
  status: 'CONFIRMED',
  display_status_code: 'UPCOMING',
  total_amount: '300000',
  amount_due_at_venue: '150000',
  payment: { paid_amount: '150000' },
  slots: [{
    facility_id: '8',
    facility_name: 'Cơ sở thật',
    court_name: 'Sân số 1',
    sport_type: 'BADMINTON',
    service_date: '2026-11-20',
    starts_at: '17:00:00',
    ends_at: '18:00:00'
  }]
};

class FakeElement {
  constructor(id = '') {
    this.id = id;
    this.hidden = false;
    this.textContent = '';
    this.innerHTML = '';
    this.href = '';
    this.attributes = {};
    this.listeners = new Map();
  }

  addEventListener(type, handler) {
    this.listeners.set(type, handler);
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }
}

function createPageHarness(bookingResult = booking, options = {}) {
  const elements = new Map();
  const main = new FakeElement('main');
  main.hidden = true;
  for (const match of pageHtml.matchAll(/\bid="([^"]+)"/g)) {
    elements.set(match[1], new FakeElement(match[1]));
  }
  elements.get('ticketLoading').hidden = false;
  elements.get('ticketError').hidden = true;
  elements.get('bookingQrPanel').hidden = true;
  elements.get('ticketQrLink').hidden = true;
  elements.get('openTicket').hidden = true;
  const qrPayloads = [];
  const redirects = [];
  let bookingReads = 0;
  const location = {
    search: '?booking_id=42',
    pathname: '/dat-san-thanh-cong.html',
    hash: '',
    origin: 'https://sportbooking.test',
    assign(url) { redirects.push(url); }
  };
  const window = {
    location,
    setInterval() { return 1; },
    clearInterval() {},
    confirm() { return true; },
    SportBookingApi: {
      async getBooking() {
        bookingReads += 1;
        return bookingResult;
      },
      async getCurrentUser() { return { user: { fullName: 'Người đặt thật', email: 'user@example.test' } }; },
      async getFacility() { return { facility: { name: 'Cơ sở thật', address: 'Địa chỉ thật' } }; }
    },
    SportBookingMatchmakingApi: {
      async cancelRequest() { return { match_request: { status: 'CANCELLED' } }; }
    },
    SportBookingTicketData: TicketData,
    SportBookingBackNav: BackNav,
    SportBookingFormat,
    SportBookingMatchmakingFormat: MatchmakingFormat,
    SportBookingConfig: options.config || { minLeadMinutes: 180 },
    SportBookingHeaderReady: options.headerReady || Promise.resolve({}),
    SportBookingQRCode: {
      toSvg(payload) {
        qrPayloads.push(payload);
        return '<svg aria-label="local qr"></svg>';
      }
    }
  };
  const TestDate = options.fixedNow
    ? class extends Date {
      static now() {
        return Date.parse(options.fixedNow);
      }
    }
    : Date;
  const document = {
    getElementById(id) { return elements.get(id) || null; },
    querySelector(selector) { return selector === 'main' ? main : null; }
  };
  vm.runInContext(pageSource, vm.createContext({
    window,
    document,
    URL,
    URLSearchParams,
    Promise,
    Intl,
    BigInt,
    Date: TestDate,
    Error,
    encodeURIComponent
  }), { filename: 'booking-complete-page.js' });

  async function waitForPage() {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (!main.hidden || redirects.length) return;
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.fail('Booking completion page remained in loading state.');
  }

  return {
    elements,
    main,
    qrPayloads,
    redirects,
    waitForPage,
    get bookingReads() { return bookingReads; }
  };
}

test('confirmed completion displays one shared text QR and places actions in order', async () => {
  const page = createPageHarness();
  await page.waitForPage();

  assert.equal(page.qrPayloads.length, 1);
  assert.equal(page.qrPayloads[0], TicketData.buildQrPayload(booking));
  assert.equal(page.qrPayloads[0], [
    'SPORTBOOKING',
    'Mã đơn: SPB-20261120-ABCDE2',
    'Cơ sở: Cơ sở thật',
    'Ngày: 20/11/2026',
    'Giờ: 17:00-18:00'
  ].join('\n'));
  assert.equal(page.elements.get('bookingQrPanel').hidden, false);
  assert.equal(page.elements.get('ticketQrLink').href, page.elements.get('openTicket').href);
  assert.match(page.elements.get('openTicket').href, /^\/ve-dien-tu\.html\?booking_id=42&from=/);
  assert.equal(page.elements.get('bookingDetailLink').href,
    '/chi-tiet-don-dat-san.html?booking_id=42&from=%2Fdat-san-thanh-cong.html%3Fbooking_id%3D42');
  assert.deepEqual(page.redirects, []);
});

test('non-CONFIRMED completion does not draw a QR', async () => {
  const page = createPageHarness({ ...booking, status: 'COMPLETED' });
  await page.waitForPage();
  assert.deepEqual(page.qrPayloads, []);
  assert.equal(page.elements.get('bookingQrPanel').hidden, true);
});

test('completion page renders the searching radar from real booking match data', async () => {
  const page = createPageHarness({
    ...booking,
    match_request: {
      id: '8',
      status: 'SEARCHING',
      search_mode: 'CRITERIA',
      gender_criterion: 'MALE',
      skill_criterion: 'INTERMEDIATE',
      format: 'SINGLES',
      cycle_expires_at: '2099-11-15 08:10:00'
    }
  });
  await page.waitForPage();

  assert.equal(page.elements.get('matchmakingRadar').hidden, false);
  assert.equal(page.elements.get('radarStatus').textContent, 'ĐANG QUÉT TÌM KIẾM');
  assert.match(page.elements.get('radarCriteria').textContent,
    /Theo tiêu chí.*Nam.*Trung bình.*Đơn/);
  assert.equal(page.elements.get('radarCancel').hidden, false);
});

test('completion page renders matched data and stops the search countdown', async () => {
  const page = createPageHarness({
    ...booking,
    match_request: {
      id: '8',
      status: 'MATCHED',
      search_mode: 'RANDOM',
      format: 'SINGLES',
      match_code: 'SPB-MATCH-AB12',
      opponent: { full_name: 'Người chơi ghép kèo' }
    }
  });
  await page.waitForPage();

  assert.equal(page.elements.get('radarStatus').textContent,
    'ĐÃ TÌM THẤY ĐỐI THỦ');
  assert.equal(page.elements.get('radarOpponent').textContent, 'Người chơi ghép kèo');
  assert.equal(page.elements.get('radarCode').textContent, 'SPB-MATCH-AB12');
  assert.equal(page.elements.get('radarCodeRow').hidden, false);
  assert.equal(page.elements.get('radarCountdown').hidden, true);
  assert.equal(page.elements.get('radarCancel').hidden, true);
});

test('completion radar uses the effective backend state and shows its reason', async () => {
  const page = createPageHarness({
    ...booking,
    match_request: {
      id: '8',
      status: 'SEARCHING',
      effective_status: 'EXPIRED',
      status_reason: 'Thời gian tìm đối đã kết thúc.',
      search_mode: 'RANDOM',
      format: 'SINGLES'
    }
  });
  await page.waitForPage();

  assert.equal(page.elements.get('radarStatus').textContent, 'ĐÃ HẾT THỜI GIAN TÌM ĐỐI');
  assert.equal(page.elements.get('radarReason').textContent, 'Thời gian tìm đối đã kết thúc.');
  assert.equal(page.elements.get('radarSweep').hidden, true);
});

test('completion waits for header config and shows the 3-hour reason with invite', async () => {
  let resolveHeader;
  const headerReady = new Promise((resolve) => { resolveHeader = resolve; });
  const page = createPageHarness({
    ...booking,
    match_preference: { mode: 'RANDOM' },
    slots: [{
      ...booking.slots[0],
      service_date: '2026-12-12',
      starts_at: '18:00:00',
      ends_at: '19:00:00'
    }]
  }, {
    headerReady,
    fixedNow: '2026-12-12T16:18:49+07:00'
  });

  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.bookingReads, 0);
  resolveHeader({});
  await page.waitForPage();

  assert.equal(page.bookingReads, 1);
  assert.equal(page.elements.get('radarInvite').hidden, false);
  assert.equal(page.elements.get('radarOpen').disabled, true);
  assert.equal(
    page.elements.get('radarReason').textContent,
    'Chỉ bật tìm đối khi còn ít nhất 3 giờ trước giờ đá.'
  );
});

test('completion enables match open immediately when the lead is at least 3 hours', async () => {
  const page = createPageHarness({
    ...booking,
    match_preference: { mode: 'RANDOM' },
    slots: [{
      ...booking.slots[0],
      service_date: '2026-12-12',
      starts_at: '20:00:00',
      ends_at: '21:00:00'
    }]
  }, {
    fixedNow: '2026-12-12T16:18:49+07:00'
  });
  await page.waitForPage();

  assert.equal(page.elements.get('radarOpen').disabled, false);
  assert.equal(page.elements.get('radarInvite').hidden, false);
  assert.equal(
    page.elements.get('radarReason').textContent,
    'Bạn có thể mở yêu cầu tìm đối.'
  );
});
