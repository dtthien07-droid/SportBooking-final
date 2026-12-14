'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const frontendRoot = path.join(__dirname, '..');
const source = (relativePath) => fs.readFileSync(
  path.join(frontendRoot, relativePath),
  'utf8'
);

test('Module 11 API URLs are centralized and all screens use the shared client', () => {
  const apiSource = source('matchmaking/matchmaking-api.js');
  const pages = [
    'shared/header.js',
    'matchmaking/match-result-page.js',
    'matchmaking/matchmaking-page.js',
    'matchmaking/join-confirmation.js',
    'booking/booking-detail-page.js',
    'booking/booking-history-page.js',
    'booking/booking-page.js',
    'booking/booking-complete-page.js',
    'notifications/notifications-page.js',
    'trangchu-user.js'
  ];

  assert.match(apiSource, /endpointContract/);
  assert.match(apiSource, /getMatchConfig/);
  for (const page of pages) {
    assert.doesNotMatch(source(page), /\/api\/v1\/match(?:-config|-requests)/, page);
  }
  assert.doesNotMatch(source('matchmaking/match-result-page.js'), /\bfetch\s*\(/);
});

test('matchmaking API errors map to safe type-specific messages', () => {
  const api = require('../matchmaking/matchmaking-api.js');
  assert.equal(typeof api.getUserFacingErrorMessage, 'function');
  for (const error of [
    { code: 'ROUTE_NOT_FOUND', status: 404, message: 'raw route error' },
    { code: 'NOT_FOUND', status: 404, message: 'raw resource error' },
    { code: 'INTERNAL_ERROR', status: 500, message: 'sensitive backend details' },
    new Error('network failure')
  ]) {
    assert.equal(
      api.getUserFacingErrorMessage(error),
      'Không tải được thông tin tìm đối'
    );
  }
  assert.equal(
    api.getUserFacingErrorMessage({ code: 'MATCH_SCHEMA_NOT_READY', status: 503 }),
    'Hệ thống tìm đối đang được cập nhật, vui lòng thử lại sau'
  );
  assert.equal(
    api.getUserFacingErrorMessage({
      code: 'MATCH_LEAD_TIME_TOO_SHORT',
      details: { min_lead_minutes: 180 }
    }),
    'Chỉ bật tìm đối khi còn ít nhất 3 giờ trước giờ đá'
  );
});

test('API failures log only endpoint path, status and code', async () => {
  const logged = [];
  const apiWindow = {
    location: {
      origin: 'http://localhost:3000',
      pathname: '/phong-cho.html',
      search: '',
      hash: '',
      assign() {}
    },
    fetch: async () => ({
      ok: false,
      status: 404,
      async json() {
        return {
          error: {
            code: 'ROUTE_NOT_FOUND',
            message: 'private server response'
          }
        };
      }
    }),
    console: {
      error(...args) {
        logged.push(args);
      }
    }
  };
  const context = vm.createContext({
    window: apiWindow,
    URL,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    console
  });
  vm.runInContext(source('matchmaking/matchmaking-api.js'), context);
  let apiError;
  try {
    await apiWindow.SportBookingMatchmakingApi.getMatchConfig();
  } catch (error) {
    apiError = error;
  }
  assert.ok(apiError);
  assert.equal(apiError.message, 'Matchmaking request failed.');
  assert.equal(logged.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(logged[0][1])), {
    path: '/api/v1/match-config',
    status: 404,
    code: 'ROUTE_NOT_FOUND'
  });
  assert.doesNotMatch(JSON.stringify(logged[0]), /private server response/);
});

test('history group view model distinguishes loading, error, empty and data states', () => {
  const viewModel = require('../matchmaking/matchmaking-view-model.js');
  assert.equal(typeof viewModel.getHistoryGroupViewModel, 'function');
  assert.equal(viewModel.getHistoryGroupViewModel({ loading: true }).state, 'loading');
  assert.equal(viewModel.getHistoryGroupViewModel({ error: true }).state, 'error');
  assert.equal(viewModel.getHistoryGroupViewModel({ requests: [] }).state, 'empty');
  assert.equal(
    viewModel.getHistoryGroupViewModel({ requests: [{ id: '1' }] }).state,
    'data'
  );
});

test('history loads groups independently and renders sport and safe status labels', () => {
  const pageSource = source('matchmaking/matchmaking-page.js');
  assert.match(pageSource, /Promise\.allSettled/);
  assert.match(pageSource, /getHistoryGroupViewModel/);
  assert.match(pageSource, /Format\.sportLabel/);
  assert.match(pageSource, /Format\.historyStatusLabel/);
  assert.doesNotMatch(pageSource, /innerHTML\s*=|insertAdjacentHTML/);
  assert.match(pageSource, /aria-pressed/);
});

test('match result page uses the participant result API and explicit status states', () => {
  const pageSource = source('matchmaking/match-result-page.js');
  const html = source('ghep-doi-thanh-cong.html');
  assert.match(pageSource, /SportBookingMatchmakingApi\.getMatchResult/);
  assert.match(pageSource, /showUnmatchedState/);
  assert.match(pageSource, /getUserFacingErrorMessage/);
  assert.match(pageSource, /retry/);
  assert.doesNotMatch(pageSource, /error\.message|data\?\.error\?\.message/);
  assert.match(html, /matchResultRetry/);
  assert.match(html, /matchResultState/);
});

test('football booking criteria uses team level descriptions and continuous numbering', () => {
  const html = source('dat-san.html');
  const bookingPage = source('booking/booking-page.js');

  assert.match(html, /data-match-criterion="skill"/);
  assert.match(html, /data-match-skill-description="BEGINNER"/);
  assert.match(html, /data-match-skill-description="INTERMEDIATE"/);
  assert.match(html, /data-match-skill-description="GOOD"/);
  assert.match(bookingPage, /football\s*\?\s*'Trình độ đội'/);
  assert.match(bookingPage, /criterion\.hidden\) return/);
});

test('match format is selected in matchmaking options for badminton and pickleball only', () => {
  const html = source('dat-san.html');
  const bookingPage = source('booking/booking-page.js');
  const matchingOptionsIndex = html.indexOf('<div id="matchingOptions"');
  const formatIndex = html.indexOf('id="matchFormatCriterion"');
  const criteriaIndex = html.indexOf('<div class="flex flex-col gap-4" id="criteriaOptions">');

  assert.ok(matchingOptionsIndex >= 0 && matchingOptionsIndex < formatIndex);
  assert.ok(formatIndex < criteriaIndex);
  assert.equal((html.match(/name="match_format"/g) || []).length, 2);
  assert.match(html.slice(matchingOptionsIndex, formatIndex), /id="modeRandom"/);
  assert.doesNotMatch(source('chi-tiet-san.html'), /gameModeContainer|id="gameMode"/);
  assert.doesNotMatch(bookingPage, /append\(\{[^}]*format:\s*query\.get/);
  assert.match(bookingPage, /formatCriterion\.hidden = !\['BADMINTON', 'PICKLEBALL'\]\.includes\(sport\)/);
  assert.match(bookingPage, /preference\.format = document\.querySelector\('input\[name="match_format"\]:checked'\)/);
  assert.match(bookingPage, /if \(\['BADMINTON', 'PICKLEBALL'\]\.includes\(String\(state\.court\?\.sport_type\)\.toUpperCase\(\)\)\)/);
  assert.match(source('matchmaking/matchmaking-card.js'), /request\.format && !football/);
  assert.match(source('matchmaking/join-confirmation.js'), /!football && request\.format/);
  assert.match(source('matchmaking/match-result-page.js'), /format\.hidden = !supportsFormat \|\| !request\.format/);
  assert.match(source('booking/booking-complete-page.js'), /matchRequest\.format && !football/);
});
