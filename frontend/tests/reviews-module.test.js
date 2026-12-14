'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const frontend = path.resolve(__dirname, '..');

test('detail page has real review states and no initial-rating text', () => {
  const html = fs.readFileSync(path.join(frontend, 'chi-tiet-san.html'), 'utf8');
  const script = fs.readFileSync(path.join(frontend, 'chi-tiet-san.js'), 'utf8');
  assert.match(html, /reviewScoreCard/);
  assert.match(html, /reviewEmptyState/);
  assert.match(html, /reviewErrorState/);
  assert.match(html, /reviewPagination/);
  assert.doesNotMatch(html, /Điểm tham khảo theo dữ liệu sân/);
  assert.doesNotMatch(script, /court\.rating|initial_rating/);
  assert.match(script, /reviewsApi\.getSummary\(courtId\)/);
  assert.match(script, /reviewsApi\.listPublic\(courtId, page, limit\)/);
  assert.match(script, /SportBookingFormat\.formatFacilityRating\(rating\)/);
  assert.doesNotMatch(html, /id="gameModeContainer"|id="gameMode"/);
  assert.doesNotMatch(html, /<span>Chia sẻ<\/span>|<span>Lưu lại<\/span>/);
  assert.match(html, /flex flex-wrap items-center gap-x-3 gap-y-2 border-b pb-2/);
  assert.match(html, /id="btnExternalMaps" class="ml-auto shrink-0/);
  assert.match(script, /Promise\.allSettled/);
  assert.match(script, /reviewErrorMessage/);
  assert.match(html, /Chưa có đánh giá/);
});

test('history page exposes review form and real create/update actions', () => {
  const html = fs.readFileSync(path.join(frontend, 'lich-su-dat-san.html'), 'utf8');
  const script = fs.readFileSync(path.join(frontend, 'booking', 'booking-history-page.js'), 'utf8');
  assert.match(html, /id="review-modal"/);
  assert.match(html, /id="review-rating"/);
  assert.match(html, /maxlength="1000"/);
  assert.match(html, /id="review-name-public"/);
  assert.match(html, /id="review-name-anonymous"/);
  assert.match(script, /SportBookingReviewsApi\.create/);
  assert.match(script, /SportBookingReviewsApi\.update/);
  assert.match(script, /Chỉnh sửa đánh giá|Đánh giá/);
  assert.match(script, /const bookingId = String\(booking\.booking_id\);[\s\S]*?soonAction\.dataset\.bookingId = bookingId;[\s\S]*?getOwn\(bookingId\)/);
});

test('admin reviews are a sibling view with review stats and view-only fields', () => {
  const html = fs.readFileSync(path.join(frontend, 'quan-tri-san.html'), 'utf8');
  const facilitiesScript = fs.readFileSync(path.join(frontend, 'admin', 'facilities-page.js'), 'utf8');
  const bookingsHtml = fs.readFileSync(path.join(frontend, 'quan-tri.html'), 'utf8');
  const bookingsScript = fs.readFileSync(path.join(frontend, 'admin', 'admin-page.js'), 'utf8');
  assert.match(html, /<main data-admin-view="facilities"[\s\S]*?<\/main>\s*<section data-admin-view="reviews" hidden/);
  assert.match(html, /Cơ sở \/ Sân/);
  assert.match(html, /id="reviewFacilityCourtFilter"/);
  assert.doesNotMatch(html, /id="reviewFacilityFilter"|id="reviewCourtFilter"/);
  assert.match(html, /Đang tải danh sách sân\.\.\./);
  assert.match(html, /id="reviewRatingFilter"/);
  assert.match(html, /id="reviewStatsTotal"/);
  assert.match(html, /id="reviewStatsAverage"/);
  assert.match(html, /id="reviewStatsStatus"/);
  assert.match(html, /Ngày đánh giá/);
  assert.match(html, /Tên hiển thị/);
  assert.match(facilitiesScript, /setAdminView/);
  assert.match(facilitiesScript, /history\.pushState/);
  assert.match(facilitiesScript, /reviewsApi\.listAdmin/);
  assert.match(facilitiesScript, /new Option\('Tất cả cơ sở', ''\)/);
  assert.match(facilitiesScript, /const courtsById = new Map\(\)/);
  assert.match(facilitiesScript, /new Option\(label, court\.id\)/);
  assert.match(facilitiesScript, /loadReviewFacilities\(\);\s+loadReviews\(\);/);
  assert.doesNotMatch(facilitiesScript, /document\.createElement\('optgroup'\)|Toàn bộ cơ sở/);
  assert.doesNotMatch(facilitiesScript, /facility:\$\{facility\.id\}|court:\$\{court\.id\}/);
  assert.match(facilitiesScript, /window\.addEventListener\('admin-data-changed',[\s\S]*?if \(adminView === 'reviews'\) loadReviewFacilities\(\)/);
  assert.match(facilitiesScript, /function getReviewLocationFilters/);
  assert.match(facilitiesScript, /return \{ court_id: value \}/);
  assert.match(facilitiesScript, /reviewPage = 1;\s+loadReviews\(\);/);
  assert.match(facilitiesScript, /renderReviewStats\(data\.reviews, Number\(data\.pagination\.total\)\)/);
  assert.match(facilitiesScript, /SportBookingFormat\.formatFacilityRating\(average\)/);
  assert.match(facilitiesScript, /SportBookingFormat\.formatFacilityRating\(review\.rating\)/);
  assert.match(facilitiesScript, /renderReviewRowsMessage\(message\)/);
  assert.match(facilitiesScript, /review\.is_anonymous \? 'Người chơi ẩn danh'/);
  assert.match(facilitiesScript, /reviewsApi\.hide/);
  assert.doesNotMatch(facilitiesScript, /reviewsApi\.update/);
  assert.doesNotMatch(bookingsHtml, /reviewManagement|reviewAdminRows/);
  assert.doesNotMatch(bookingsScript, /loadReviews|SportBookingReviewsApi/);
});
