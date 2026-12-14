'use strict';

(function exposeMatchmakingFormat(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingMatchmakingFormat = api;
}(typeof window === 'undefined' ? null : window, () => {
  const LEVEL_LABELS = Object.freeze({
    BEGINNER: 'Mới chơi',
    INTERMEDIATE: 'Trung bình',
    GOOD: 'Khá',
    ADVANCED: 'Khá'
  });
  const GENDER_LABELS = Object.freeze({
    MALE: 'Nam',
    FEMALE: 'Nữ',
    OTHER: 'Bất kỳ',
    ANY: 'Bất kỳ'
  });
  const FORMAT_LABELS = Object.freeze({
    SINGLES: 'Đơn',
    DOUBLES: 'Đôi'
  });
  const MODE_LABELS = Object.freeze({
    RANDOM: 'Ngẫu nhiên',
    CRITERIA: 'Theo tiêu chí'
  });
  const STATUS_LABELS = Object.freeze({
    SEARCHING: 'Đang tìm đối',
    WAITING_RELAX: 'Cần quyết định nới lỏng',
    MATCHED: 'Đã có đối',
    EXPIRED: 'Hết hạn',
    CANCELLED: 'Đã hủy'
  });
  const HISTORY_STATUS_LABELS = Object.freeze({
    SEARCHING: 'Đang tìm đối',
    WAITING_RELAX: 'Chờ quyết định nới lỏng',
    MATCHED: 'Đã ghép',
    EXPIRED: 'Hết hạn',
    CANCELLED: 'Đã hủy'
  });
  const SPORT_LABELS = Object.freeze({
    BADMINTON: 'Cầu lông',
    FOOTBALL_MINI: 'Bóng đá mini',
    PICKLEBALL: 'Pickleball'
  });

  function levelLabel(value) {
    return LEVEL_LABELS[String(value || '').toUpperCase()] || 'Chưa xác định';
  }

  function genderLabel(value) {
    return GENDER_LABELS[String(value || '').toUpperCase()] || 'Chưa xác định';
  }

  function formatLabel(value) {
    return FORMAT_LABELS[String(value || '').toUpperCase()] || 'Chưa xác định';
  }

  function modeLabel(value) {
    return MODE_LABELS[String(value || '').toUpperCase()] || 'Chưa xác định';
  }

  function statusLabel(value) {
    return STATUS_LABELS[String(value || '').toUpperCase()] || 'Chưa xác định';
  }

  function historyStatusLabel(value) {
    return HISTORY_STATUS_LABELS[String(value || '').toUpperCase()] || 'Chưa xác định';
  }

  function sportLabel(value) {
    return SPORT_LABELS[String(value || '').toUpperCase()] || 'Môn thể thao';
  }

  function formatDateVi(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Chưa có ngày';
    const timestamp = Date.parse(`${value}T00:00:00+07:00`);
    if (!Number.isFinite(timestamp)) return 'Chưa có ngày';
    const formatted = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(timestamp);
    return formatted.replace(/^Chủ Nhật(?=,)/, 'Chủ nhật');
  }

  function normalizeTime(value) {
    const match = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(String(value || ''));
    return match ? `${match[1]}:${match[2]}` : '';
  }

  function formatTimeRange(start, end) {
    const startText = normalizeTime(start);
    const endText = normalizeTime(end);
    if (!startText || !endText) return 'Chưa có giờ';
    return `${startText} – ${endText}`;
  }

  function formatRemaining(milliseconds) {
    const value = Number(milliseconds);
    if (!Number.isFinite(value) || value < 60_000) return 'dưới 1 phút';
    const minutes = Math.ceil(value / 60_000);
    if (minutes < 60) return minutes === 1 ? '1 phút' : `${minutes} phút`;
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return remainder ? `${hours} giờ ${remainder} phút` : `${hours} giờ`;
  }

  function formatCountdownClock(milliseconds) {
    const value = Number(milliseconds);
    if (!Number.isFinite(value) || value <= 0) return '00:00:00';
    const totalSeconds = Math.floor(value / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const remainingSeconds = totalSeconds % 60;
    return [hours, minutes, remainingSeconds]
      .map((part) => String(part).padStart(2, '0'))
      .join(':');
  }

  function courtDisplayName(facilityName, courtName) {
    const facility = String(facilityName || '').trim().replace(/\s+/g, ' ');
    const court = String(courtName || '').trim().replace(/\s+/g, ' ');
    if (!court || court.toLocaleLowerCase('vi') === 'sân mặc định') return '';
    if (!facility || court.toLocaleLowerCase('vi') === facility.toLocaleLowerCase('vi')) return '';
    return court;
  }

  function shortName(value) {
    const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'Người chơi';
    return parts.length === 1
      ? parts[0]
      : `${parts.at(-1)} ${parts[0][0].toLocaleUpperCase('vi')}.`;
  }

  return {
    courtDisplayName,
    formatCountdownClock,
    formatDateVi,
    formatLabel,
    formatRemaining,
    formatTimeRange,
    genderLabel,
    historyStatusLabel,
    levelLabel,
    modeLabel,
    shortName,
    sportLabel,
    statusLabel
  };
}));
