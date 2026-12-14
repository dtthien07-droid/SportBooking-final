'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  getBookingMatchViewModel,
  getHomeViewModel,
  getOwnedActionModel
} = require('../matchmaking/matchmaking-view-model.js');

test('home view model exposes loading, error and data states', () => {
  assert.equal(getHomeViewModel({ loading: true }).state, 'loading');
  assert.equal(getHomeViewModel({ error: true }).state, 'error');
  const data = getHomeViewModel({ requests: [{ id: '1' }] });
  assert.equal(data.state, 'data');
  assert.equal(data.showArrows, true);
});

test('home view model distinguishes owned-only and global empty states', () => {
  const owned = getHomeViewModel({ ownedRequests: [{ id: '1' }] });
  assert.equal(owned.state, 'owned-empty');
  assert.equal(owned.showOwned, true);
  assert.equal(owned.showArrows, false);
  assert.equal(getHomeViewModel({}).state, 'empty');
  assert.equal(getHomeViewModel({ hasActiveFilters: true }).state, 'filtered-empty');
});

test('home view model limits owned requests to the first five', () => {
  const ownedRequests = Array.from({ length: 7 }, (_, index) => ({ id: String(index) }));
  const model = getHomeViewModel({ ownedRequests });
  assert.equal(model.owned.length, 5);
  assert.deepEqual(model.owned.map((request) => request.id), ['0', '1', '2', '3', '4']);
});

test('home view model keeps independent owned and others errors separate', () => {
  const ownedOnlyError = getHomeViewModel({
    requests: [{ id: '1' }],
    ownedError: true
  });
  assert.equal(ownedOnlyError.showOwnedError, true);
  assert.equal(ownedOnlyError.showRequestsError, false);
  assert.equal(ownedOnlyError.requestsState, 'data');

  const othersOnlyError = getHomeViewModel({
    ownedRequests: [{ id: '2' }],
    requestsError: true
  });
  assert.equal(othersOnlyError.showOwnedError, false);
  assert.equal(othersOnlyError.showRequestsError, true);
  assert.equal(othersOnlyError.ownedState, 'data');
});

test('owned action model follows SEARCHING, WAITING_RELAX and MATCHED', () => {
  assert.deepEqual(getOwnedActionModel('SEARCHING'), {
    primaryLabel: 'Xem đơn',
    secondaryLabel: 'Hủy tìm đối',
    showCancel: true,
    showJoin: false
  });
  assert.deepEqual(getOwnedActionModel('WAITING_RELAX'), {
    primaryLabel: 'Xem đơn',
    secondaryLabel: 'Hủy tìm đối',
    showCancel: true,
    showJoin: false
  });
  assert.deepEqual(getOwnedActionModel('MATCHED'), {
    primaryLabel: 'Xem đơn',
    secondaryLabel: null,
    showCancel: false,
    showJoin: false
  });
});

test('booking match view model distinguishes lead-time, schema, load-error and request states', () => {
  const eligibleBooking = {
    status: 'CONFIRMED',
    payment: { status: 'PAID' },
    match_preference: { mode: 'RANDOM' }
  };
  assert.equal(getBookingMatchViewModel({
    ...eligibleBooking,
    match_request: { creation_error: 'MATCH_LEAD_TIME_TOO_SHORT', min_lead_minutes: 180 }
  }).state, 'lead-time');
  assert.equal(getBookingMatchViewModel({
    ...eligibleBooking,
    match_request: { creation_error: 'MATCH_SCHEMA_NOT_READY', min_lead_minutes: 180 }
  }).state, 'schema-error');
  assert.equal(getBookingMatchViewModel({
    ...eligibleBooking,
    match_request: { creation_error: 'MATCH_REQUEST_LOAD_FAILED', min_lead_minutes: 180 }
  }).state, 'error');
  assert.equal(getBookingMatchViewModel(eligibleBooking).state, 'ready-to-open');
  assert.equal(getBookingMatchViewModel({
    ...eligibleBooking,
    match_request: { status: 'SEARCHING' }
  }).state, 'SEARCHING');
  assert.equal(getBookingMatchViewModel({
    ...eligibleBooking,
    status: 'EXPIRED'
  }).reason, 'Thời gian giữ chỗ đã hết hạn.');
  assert.equal(getBookingMatchViewModel({
    ...eligibleBooking,
    payment: { status: 'PENDING' }
  }).reason, 'Chỉ có thể tìm đối sau khi thanh toán thành công.');
});

test('match status view model separates expired and cancel sources and random criteria', () => {
  const base = { status: 'CONFIRMED', payment: { status: 'PAID' } };
  const expired = getBookingMatchViewModel({
    ...base,
    match_request: { status: 'EXPIRED', search_mode: 'RANDOM', relaxed: 1 }
  });
  assert.equal(expired.state, 'EXPIRED');
  assert.equal(expired.criteriaLabel, 'Ngẫu nhiên');

  const ownerCancelled = getBookingMatchViewModel({
    ...base,
    match_request: { status: 'CANCELLED', cancellation_source: 'CANCELLED' }
  });
  assert.equal(ownerCancelled.cancellationState, 'owner');
  assert.equal(ownerCancelled.cancellationReason,
    'Bạn đã hủy yêu cầu tìm đối. Đặt sân của bạn vẫn giữ nguyên.');

  const bookingCancelled = getBookingMatchViewModel({
    ...base,
    status: 'CANCELLED',
    match_request: { status: 'CANCELLED', cancellation_source: 'BOOKING_CANCELLED' }
  });
  assert.equal(bookingCancelled.cancellationState, 'booking');
  assert.equal(bookingCancelled.cancellationReason,
    'Yêu cầu tìm đối đã bị hủy vì đơn đặt sân không còn hiệu lực.');
});
