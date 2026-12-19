'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const frontendRoot = path.resolve(__dirname, '..');
const dashboardPage = fs.readFileSync(path.join(frontendRoot, 'admin', 'dashboard-page.js'), 'utf8');
const dashboardState = fs.readFileSync(path.join(frontendRoot, 'admin', 'dashboard-state.js'), 'utf8');
const bookingsPage = fs.readFileSync(path.join(frontendRoot, 'admin', 'admin-page.js'), 'utf8');
const adminShell = fs.readFileSync(path.join(frontendRoot, 'admin', 'admin-shell.js'), 'utf8');
const adminStyles = fs.readFileSync(path.join(frontendRoot, 'admin', 'admin.css'), 'utf8');
const dashboardHtml = fs.readFileSync(path.join(frontendRoot, 'quan-tri-tong-quan.html'), 'utf8');

test('admin pages load Tailwind before applying the mockup theme configuration', () => {
  for (const file of [
    'quan-tri-tong-quan.html',
    'quan-tri-nguoi-dung.html',
    'quan-tri-san.html',
    'quan-tri-khung-gio-gia.html'
  ]) {
    const html = fs.readFileSync(path.join(frontendRoot, file), 'utf8');
    assert.ok(
      html.indexOf('https://cdn.tailwindcss.com') < html.indexOf('id="tailwind-config"'),
      `${file} must load Tailwind before its theme configuration`
    );
  }
});

test('dashboard uses the shared admin guard and API-backed mockup regions', () => {
  assert.match(dashboardPage, /shell\.authorizeAdmin\(/);
  assert.match(dashboardPage, /timeoutMs: 10000/);
  assert.match(dashboardPage, /api\.getDashboard\(elements\.range\.value, \{/);
  assert.match(dashboardPage, /renderChart\(result\.series, elements\.range\.value\)/);
  assert.match(dashboardPage, /renderTopCourts\(result\.top_courts/);
  assert.doesNotMatch(dashboardPage, /elements\.recentBookings\.replaceChildren/);
  assert.match(dashboardHtml, /id="mockupBookingRows"/);
  assert.match(dashboardHtml, /id="dashboardExport"[^>]*aria-label="Xuất báo cáo Excel"/);
  assert.doesNotMatch(dashboardHtml, /Theo dữ liệu API|data-admin-revenue-total/);
});

test('dashboard chart omits fill rate while the capacity card keeps it', () => {
  const chartStart = dashboardHtml.indexOf('<!-- Card 1 (Width');
  const chartEnd = dashboardHtml.indexOf('<!-- Card 2', chartStart);
  const chartCard = dashboardHtml.slice(chartStart, chartEnd);

  assert.ok(chartStart >= 0 && chartEnd > chartStart);
  assert.match(chartCard, /Đơn &amp; doanh thu theo ngày tạo đơn/);
  assert.doesNotMatch(chartCard, /fill_rate_percent|Tỷ lệ lấp đầy/);
  assert.match(dashboardHtml, /data-admin-fill-ring-label/);
  assert.match(dashboardHtml, /data-admin-fill-label[^>]*>0% lấp đầy/);
  assert.match(dashboardPage, /if \(fillText\) fillText\.textContent = `\$\{dashboardState\.formatPercent\(fillRate\)\} lấp đầy`/);
});

test('dashboard omits unsupported admin alerts and fills the remaining row', () => {
  const rowStart = dashboardHtml.indexOf('<!-- ROW 2:');
  const rowEnd = dashboardHtml.indexOf('<!-- ROW 3:', rowStart);
  const row = dashboardHtml.slice(rowStart, rowEnd);

  assert.ok(rowStart >= 0 && rowEnd > rowStart);
  assert.doesNotMatch(row, /Thông báo quản trị|Yêu cầu xử lý|Cảnh báo sân bãi|chưa được hỗ trợ|Sắp có/);
  assert.match(row, /class="grid grid-cols-1 gap-5"/);
  assert.match(row, /Top sân theo lượt đặt trong kỳ/);
  assert.doesNotMatch(adminStyles, /\.admin-main--mockup \.admin-mockup-soon/);
});

test('dashboard period tabs and Excel export share an aligned responsive action row', () => {
  const actionsStart = dashboardHtml.indexOf('class="dashboard-period-actions"');
  const actionsEnd = dashboardHtml.indexOf('<!-- ROW 1:', actionsStart);
  const actions = dashboardHtml.slice(actionsStart, actionsEnd);
  const tabsIndex = actions.indexOf('data-admin-range="today"');
  const exportIndex = actions.indexOf('id="dashboardExport"');
  const styles = fs.readFileSync(path.join(frontendRoot, 'admin', 'admin.css'), 'utf8');

  assert.ok(actionsStart >= 0 && actionsEnd > actionsStart);
  assert.ok(tabsIndex >= 0 && exportIndex > tabsIndex);
  assert.match(styles, /\.dashboard-period-actions\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap;[^}]*align-items:\s*center;/);
  assert.match(styles, /\.dashboard-period-tabs\s*\{[^}]*box-sizing:\s*border-box;[^}]*height:\s*40px;/);
  assert.match(styles, /\.dashboard-period-actions\s+\.admin-export-btn\s*\{[^}]*height:\s*40px;/);
  assert.match(dashboardPage, /api\.exportDashboard\(elements\.range\.value, \{/);
});

test('dashboard separates current and period matchmaking metrics', () => {
  assert.match(dashboardHtml, /TÌM ĐỐI &amp; GHÉP KÈO/);
  assert.match(dashboardHtml, /Hiện tại/);
  assert.match(dashboardHtml, /Trong kỳ đang chọn/);
  assert.match(dashboardHtml, /data-admin-kpi="match_requests_searching"/);
  assert.match(dashboardHtml, /data-admin-kpi="match_requests_waiting_relax"/);
  assert.match(dashboardHtml, /data-admin-kpi="match_requests_new"/);
  assert.match(dashboardHtml, /data-admin-kpi="match_requests_matched"/);
  assert.match(dashboardHtml, /data-admin-kpi="match_requests_expired"/);
  assert.match(dashboardHtml, /data-admin-kpi="match_requests_cancelled"/);
  assert.match(dashboardHtml, /data-admin-kpi="match_success_rate"/);
  assert.match(dashboardHtml, /data-admin-kpi="match_overdue_unprocessed"/);
  assert.match(dashboardHtml, /id="matchOverdueHealth"[^>]*hidden/);
  assert.match(dashboardHtml, /min-h-\[5rem\]/);
  assert.doesNotMatch(dashboardHtml, /Bình thường là 0/);
  assert.match(dashboardPage, /getMatchOverdueViewModel\(overdueCount\)/);
  assert.match(dashboardPage, /elements\.matchOverdueHealth\.hidden = overdueView\.hidden/);
  assert.match(dashboardState,
    /Có \$\{count\} yêu cầu tìm đối quá hạn chưa được hệ thống xử lý\. Hãy kiểm tra tác vụ nền\./);
  assert.doesNotMatch(dashboardPage, /bg-red-50|text-red-800|text-red-700/);
  assert.doesNotMatch(dashboardHtml, /match_requests_total|match_processing_errors/);
  assert.doesNotMatch(dashboardHtml, /Quản lý ghép đối chưa nằm trong phạm vi hiện tại/);
  assert.match(dashboardPage, /matchFormat\.courtDisplayName/);
  assert.match(dashboardPage, /match_success_rate/);
});

test('dashboard shows all six display statuses in order and explains court metrics', () => {
  const statuses = Array.from(
    dashboardHtml.matchAll(/data-admin-booking-status="([^"]+)"/g),
    (match) => match[1]
  );
  assert.deepEqual(statuses, [
    'PENDING',
    'UPCOMING',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
    'EXPIRED'
  ]);
  assert.doesNotMatch(dashboardHtml, /data-admin-booking-status="CONFIRMED"/);
  assert.match(dashboardHtml, /Sân có đơn đang hiệu lực trong kỳ/);
  assert.match(
    dashboardHtml,
    /% = khung đang sử dụng \/ tổng khung của sân hoạt động có ngày chơi trong kỳ; đơn hủy và hết hạn không tính\./
  );
  assert.match(dashboardHtml, /data-admin-fill-label[^>]*title=/);
  assert.doesNotMatch(dashboardHtml, /data-admin-fill-count|Khung đã đặt \/ tổng khung/);
  assert.match(dashboardHtml, /Top sân theo lượt đặt trong kỳ/);
});

test('dashboard labels date bases, shares fill rate, and hides slot details', () => {
  assert.match(dashboardHtml, /Đơn, doanh thu và biểu đồ: theo ngày tạo đơn; công suất: theo ngày chơi\./);
  assert.match(dashboardHtml, /Đơn &amp; doanh thu theo ngày tạo đơn/);
  assert.match(dashboardHtml, /đơn trong kỳ · theo ngày tạo đơn/);
  assert.match(dashboardHtml, /Doanh thu trong kỳ/);
  assert.match(dashboardHtml, /theo ngày tạo đơn/);
  assert.doesNotMatch(dashboardHtml, /Tỷ lệ lấp đầy theo ngày chơi trong kỳ/);
  assert.doesNotMatch(dashboardHtml, /data-admin-fill-count|Khung đã đặt \/ tổng khung/);
  assert.doesNotMatch(dashboardPage, /fillCount\.textContent/);
  assert.match(dashboardPage, /const fillRate = Number\(metrics\.fill_rate_percent\)/);
  assert.match(dashboardPage,
    /key === 'fill_rate_percent' \|\| key === 'match_success_rate'[\s\S]*?dashboardState\.formatPercent\(value\)/);
  assert.match(dashboardPage, /fillText\.textContent = `\$\{dashboardState\.formatPercent\(fillRate\)\} lấp đầy`/);
});

test('dashboard Excel errors show a retry action', () => {
  assert.match(dashboardPage, /function exportDashboardReport\(\)/);
  assert.match(dashboardPage, /onError\(error\)/);
  assert.match(dashboardPage, /'Thử lại'/);
  assert.match(dashboardPage, /retry\.addEventListener\('click', exportDashboardReport\)/);
});

test('dashboard loads period-filtered booking pages and uses backend pagination', () => {
  assert.match(dashboardHtml, /data-admin-booking-pagination/);
  assert.doesNotMatch(dashboardHtml, /data-admin-booking-page="unused"|>12<\/button>/);
  assert.match(dashboardPage, /api\.getBookings\(\{[\s\S]*?page: bookingPage,[\s\S]*?range: elements\.range\.value,[\s\S]*?status: bookingStatusFilter/);
  assert.match(dashboardPage, /bookingTotalPages = Math\.max\(0, Number\(result\.pagination\.total_pages\)/);
  assert.match(dashboardPage, /loadBookings\(true\)/);
  assert.match(dashboardPage, /link\.href = `\/quan-tri\.html\?range=/);
  assert.match(dashboardHtml, /Đơn, doanh thu và biểu đồ: theo ngày tạo đơn; công suất: theo ngày chơi\./);
  assert.match(bookingsPage, /range: selectedPeriod/);
  assert.match(bookingsPage, /params\.set\('range', selectedPeriod\)/);
  assert.doesNotMatch(dashboardPage, /\.innerHTML\b/);
});

test('dashboard API failures render an explicit retry action', () => {
  assert.match(bookingsPage, /if \(isPolling\) throw error;/);
  assert.match(dashboardPage, /if \(isPolling\) throw error;/);
  assert.match(bookingsPage, /admin-button admin-button--quiet', 'Thử lại'/);
  assert.match(dashboardPage, /admin-button admin-button--quiet', 'Thử lại'/);
  assert.match(dashboardPage, /if \(!container\) continue/);
  assert.doesNotMatch(adminShell, /Mất kết nối/);
});
