'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {
  mergeVenueNames,
  shouldShowNavigation,
  shouldShowPendingBanner,
  subscribePendingBookingChanged
} = require('../shared/header-state.js');

const frontendRoot = path.join(__dirname, '..');
const headerSource = fs.readFileSync(path.join(frontendRoot, 'shared', 'header.js'), 'utf8');
const bookingPageSource = fs.readFileSync(
  path.join(frontendRoot, 'booking', 'booking-page.js'),
  'utf8'
);

function findHtmlFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return findHtmlFiles(entryPath);
    return entry.isFile() && entry.name.endsWith('.html') ? [entryPath] : [];
  });
}

test('every page using the shared header loads the pending banner configuration', () => {
  const pages = findHtmlFiles(frontendRoot);
  const headerPages = pages.filter((file) => (
    /\/shared\/header\.js/.test(fs.readFileSync(file, 'utf8'))
  ));
  assert.ok(headerPages.length > 0);
  for (const file of headerPages) {
    const html = fs.readFileSync(file, 'utf8');
    assert.match(html, /\/shared\/header-state\.js/);
    const relativePath = `/${path.relative(frontendRoot, file).split(path.sep).join('/')}`;
    assert.equal(
      shouldShowPendingBanner(relativePath, true),
        ![
          '/thanh-toan.html', '/dang-nhap.html', '/dang-ky.html', '/quan-tri.html',
          '/quan-tri-tong-quan.html', '/quan-tri-nguoi-dung.html',
          '/quan-tri-san.html', '/quan-tri-khung-gio-gia.html'
        ].includes(relativePath),
      `${relativePath} must follow the shared header visibility rule`
    );
  }
});

test('pending banner visibility is limited only by the hidden paths and authentication', () => {
  for (const pathName of [
    '/trangchu-user.html',
    '/tim-san.html',
    '/chi-tiet-san.html',
    '/dat-san.html',
    '/dat-san-thanh-cong.html',
    '/ve-dien-tu.html',
    '/lich-su-dat-san.html',
    '/chi-tiet-don-dat-san.html',
    '/thong-bao.html',
    '/profile/profile.html'
  ]) {
    assert.equal(shouldShowPendingBanner(pathName, true), true, pathName);
  }
  assert.equal(shouldShowPendingBanner('/thanh-toan.html', true), false);
  assert.equal(shouldShowPendingBanner('/dang-nhap.html', true), false);
  assert.equal(shouldShowPendingBanner('/dang-ky.html', true), false);
  assert.equal(shouldShowPendingBanner('/quan-tri.html', true), false);
  assert.equal(shouldShowPendingBanner('/tim-san.html', false), false);
});

test('venue names collapse whitespace and avoid duplicate facility/court labels', () => {
  assert.equal(mergeVenueNames('  Sân Cầu lông  ', 'sân   cầu LÔNG'), 'Sân Cầu lông');
  assert.equal(mergeVenueNames(' Cơ sở A ', ' Sân 1 '), 'Cơ sở A — Sân 1');
  assert.equal(mergeVenueNames('', ' Sân 1 '), 'Sân 1');
});

test('only ADMIN hides shared navigation while user navigation remains enabled', () => {
  assert.equal(shouldShowNavigation('ADMIN'), false);
  assert.equal(shouldShowNavigation('USER'), true);
});

test('shared header includes the waiting-room link and its active route', () => {
  assert.match(headerSource, /Tìm đối - Ghép kèo/);
  assert.match(headerSource, /matchmaking\.href = '\/phong-cho\.html'/);
  assert.match(headerSource, /window\.location\.pathname === '\/phong-cho\.html'/);
});

test('shared header does not include the sports news menu item', () => {
  assert.doesNotMatch(headerSource, /Tin tức thể thao/);
  const pages = findHtmlFiles(frontendRoot);
  for (const file of pages) {
    const html = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(html, /Tin tức thể thao|tin-tuc-the-thao\.html/);
  }
});

test('pending-booking-changed refreshes both the hold banner and notification count', () => {
  const target = new EventTarget();
  let pendingRefreshes = 0;
  let notificationRefreshes = 0;
  const unsubscribe = subscribePendingBookingChanged(
    target,
    () => { pendingRefreshes += 1; },
    () => { notificationRefreshes += 1; }
  );
  target.dispatchEvent(new Event('pending-booking-changed'));
  assert.equal(pendingRefreshes, 1);
  assert.equal(notificationRefreshes, 1);
  unsubscribe();
  target.dispatchEvent(new Event('pending-booking-changed'));
  assert.equal(pendingRefreshes, 1);
  assert.equal(notificationRefreshes, 1);
});

test('match-config retries once and recovers after the first failure', async () => {
  const matchmakingApi = require('../matchmaking/matchmaking-api.js');
  const context = vm.createContext({
    window: { SportBookingMatchmakingApi: matchmakingApi },
    document: { querySelector() { return null; } },
    console
  });
  vm.runInContext(headerSource, context, { filename: 'header.js' });

  let attempts = 0;
  const config = await context.window.SportBookingHeaderConfig.fetchMatchConfig(async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('temporary network failure');
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          min_lead_minutes: 180,
          close_before_minutes: 120,
          min_decision_minutes: 30
        };
      }
    };
  });

  assert.equal(attempts, 2);
  assert.equal(config.min_lead_minutes, 180);
  assert.equal(config.close_before_minutes, 120);
  assert.equal(config.min_decision_minutes, 30);
  assert.match(headerSource, /minDecisionMinutes:\s*Number\.isFinite\(Number\(matchConfig\.min_decision_minutes\)\)/);
});

test('booking page waits for header config before rendering match availability', () => {
  assert.match(
    bookingPageSource,
    /async function loadSelection\(\) \{\s*await window\.SportBookingHeaderReady/
  );
  assert.match(
    bookingPageSource,
    /formatMatchLeadMinutes\(leadMinutes\)/
  );
});
