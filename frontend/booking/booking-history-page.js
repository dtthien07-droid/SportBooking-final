'use strict';

(() => {
  const state = window.SportBookingHistoryState;
  const MatchFormat = window.SportBookingMatchmakingFormat;
  const pageSize = 10;
  const filterStatuses = Object.freeze({
    all: '',
    upcoming: 'CONFIRMED',
    'payment-pending': 'PENDING',
    completed: 'COMPLETED',
    cancelled: 'CANCELLED',
    expired: 'EXPIRED',
    matches: ''
  });
  const statusFilters = Object.freeze({
    PENDING: 'payment-pending',
    CONFIRMED: 'upcoming',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
    EXPIRED: 'expired'
  });
  const allowedSports = new Set(['all', 'FOOTBALL_MINI', 'BADMINTON', 'PICKLEBALL']);
  const elements = {
    tabs: [...document.querySelectorAll('.status-tab')],
    loading: document.getElementById('history-loading'),
    error: document.getElementById('history-error'),
    errorMessage: document.getElementById('history-error-message'),
    retry: document.getElementById('history-retry'),
    matchError: document.getElementById('history-match-error'),
    matchErrorMessage: document.getElementById('history-match-error-message'),
    matchRetry: document.getElementById('history-match-retry'),
    empty: document.getElementById('history-empty'),
    emptyTitle: document.getElementById('history-empty-title'),
    emptyDescription: document.getElementById('history-empty-description'),
    list: document.getElementById('bookings-list'),
    template: document.getElementById('booking-card-template'),
    pagination: document.getElementById('history-pagination'),
    paginationInfo: document.getElementById('pagination-info'),
    currentPage: document.getElementById('current-page'),
    previous: document.getElementById('previous-page'),
    next: document.getElementById('next-page'),
    search: document.getElementById('search-input'),
    sport: document.getElementById('sport-filter'),
    upcomingCount: document.getElementById('stat-upcoming-count'),
    completedCount: document.getElementById('stat-completed-count'),
    totalSpent: document.getElementById('stat-total-spent'),
    cancelResult: document.getElementById('cancel-result-message'),
    reviewModal: document.getElementById('review-modal'),
    reviewModalClose: document.getElementById('review-modal-close'),
    reviewModalCourt: document.getElementById('review-modal-court'),
    reviewForm: document.getElementById('review-form'),
    reviewRating: document.getElementById('review-rating'),
    reviewComment: document.getElementById('review-comment'),
    reviewCommentCount: document.getElementById('review-comment-count'),
    reviewNamePublic: document.getElementById('review-name-public'),
    reviewNameAnonymous: document.getElementById('review-name-anonymous'),
    reviewImagesInput: document.getElementById('review-images-input'),
    reviewImagesDropzone: document.getElementById('review-images-dropzone'),
    reviewImagesPreview: document.getElementById('review-images-preview'),
    reviewImagesProgress: document.getElementById('review-images-progress'),
    reviewImagesStatus: document.getElementById('review-images-status'),
    reviewError: document.getElementById('review-error'),
    reviewSubmit: document.getElementById('review-submit'),
    counts: {
      all: document.getElementById('count-all'),
      upcoming: document.getElementById('count-upcoming'),
      'payment-pending': document.getElementById('count-payment-pending'),
      completed: document.getElementById('count-completed'),
      cancelled: document.getElementById('count-cancelled'),
      expired: document.getElementById('count-expired'),
      matches: document.getElementById('count-matches')
    }
  };
  const params = new URLSearchParams(window.location.search);
  const requestedSport = params.get('sport') || 'all';
  const current = {
    filter: statusFilters[params.get('status')] || 'all',
    page: Number.isSafeInteger(Number(params.get('page'))) && Number(params.get('page')) > 0
      ? Number(params.get('page'))
      : 1,
    q: params.get('q') || '',
    sport: allowedSports.has(requestedSport) ? requestedSport : 'all',
    totalPages: 0,
    countdowns: new Map(),
    facilities: new Map(),
    requestSequence: 0,
    loading: false,
    reviewBookingId: null,
    reviewExisting: null,
    reviewStatusVerified: false,
    reviewSubmitting: false,
    reviewPendingImages: []
  };
  const reviewStateByAction = new WeakMap();
  let summaryRefreshedAt = 0;
  let countdownTimer = null;
  let historyPollTimer = null;
  function configureReviewAction(button, review) {
    const hidden = review?.status === 'HIDDEN';
    button.textContent = hidden
      ? 'Đánh giá đã bị ẩn'
      : review ? 'Chỉnh sửa đánh giá' : 'Đánh giá';
    button.disabled = hidden;
    button.setAttribute('aria-disabled', String(hidden));
    button.title = hidden ? 'Đánh giá đã bị admin ẩn' : button.textContent;
    if (hidden) {
      reviewStateByAction.delete(button);
      delete button.dataset.reviewAction;
      button.classList.remove('cursor-pointer');
      button.classList.add('cursor-not-allowed');
      return;
    }
    reviewStateByAction.set(button, review || null);
    button.dataset.reviewAction = 'open';
    button.classList.remove('cursor-not-allowed');
    button.classList.add('cursor-pointer');
  }

  function configureReviewRetry(button, error) {
    reviewStateByAction.delete(button);
    button.textContent = 'Thử lại đánh giá';
    button.disabled = false;
    button.setAttribute('aria-disabled', 'false');
    button.title = error?.message
      ? `Không thể xác minh trạng thái đánh giá. Bấm để thử lại. ${error.message}`
      : 'Không thể xác minh trạng thái đánh giá. Bấm để thử lại.';
    button.dataset.reviewAction = 'retry';
    button.classList.remove('cursor-not-allowed');
    button.classList.add('cursor-pointer');
  }

  function initializeCancelResultToast() {
    const toast = document.createElement('div');
    toast.id = 'cancel-result-message';
    toast.className = 'cancel-result-toast';
    toast.hidden = true;
    toast.setAttribute('role', 'status');
    const message = document.createElement('span');
    message.dataset.cancelResultMessage = '';
    const close = document.createElement('button');
    close.className = 'cancel-result-toast-close';
    close.type = 'button';
    close.textContent = 'Đóng';
    close.setAttribute('aria-label', 'Đóng thông báo hủy');
    close.addEventListener('click', () => {
      window.clearTimeout(cancelResultTimer);
      toast.hidden = true;
    });
    toast.append(message, close);
    document.getElementById('cancel-result-message').replaceWith(toast);
    return toast;
  }

  let cancelResultTimer = null;
  elements.cancelResult = initializeCancelResultToast();

  function showCancelResult(message) {
    elements.cancelResult.querySelector('[data-cancel-result-message]').textContent = message;
    elements.cancelResult.hidden = false;
    window.clearTimeout(cancelResultTimer);
    cancelResultTimer = window.setTimeout(() => {
      elements.cancelResult.hidden = true;
    }, 6000);
  }

  const cancellationDialog = window.SportBookingCancellationDialog.initialize({
    onCancelled: async (result, message, context) => {
      if (!result) {
        if (message) showCancelResult(message);
        return;
      }
      const bookingId = String(context?.bookingId || result.booking_id || '');
      const oldCard = [...elements.list.children]
        .find((card) => card.dataset.bookingId === bookingId);
      try {
        const [bookingDetail, summary] = await Promise.all([
          window.SportBookingApi.getBooking(bookingId),
          window.SportBookingApi.getBookingSummary()
        ]);
        if (!bookingDetail || !summary) {
          throw new TypeError('Máy chủ không trả đủ dữ liệu để cập nhật đơn đã hủy.');
        }
        const refreshedBooking = {
          ...bookingDetail,
          paid_amount: bookingDetail.payment?.paid_amount ?? null,
          refunded_amount: bookingDetail.payment?.refunded_amount ?? null
        };
        const facilityData = await getFacility(refreshedBooking.slots?.[0]?.facility_id);
        const replacement = createBookingCard(refreshedBooking, facilityData);
        if (oldCard) oldCard.replaceWith(replacement);
        else await loadBookings();
        renderSummary(summary);
      } catch (error) {
        elements.errorMessage.textContent =
          `Đơn đã hủy nhưng không thể cập nhật lịch sử: ${error.message || 'Vui lòng thử lại.'}`;
        elements.error.hidden = false;
      }
      showCancelResult(state.getCancellationSuccessMessage(
        context?.bookingCode,
        result.refunded_amount,
        context?.bookingStatus
      ));
    }
  });

  function formatMoney(value) {
    if (value === null || value === undefined || value === '') return '--';
    const amount = String(value);
    if (!/^(0|[1-9]\d*)$/.test(amount)) {
      throw new TypeError('Số tiền trong đơn đặt sân không hợp lệ.');
    }
    return `${new Intl.NumberFormat('vi-VN').format(BigInt(amount))} đ`;
  }

  function formatDate(value) {
    if (value === null || value === undefined || value === '') return '--';
    const dateText = String(value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
      throw new TypeError('Ngày trong đơn đặt sân không hợp lệ.');
    }
    const date = new Date(`${dateText}T12:00:00+07:00`);
    if (Number.isNaN(date.getTime())) return '--';
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(date);
  }

  function formatTime(value) {
    if (value === null || value === undefined || value === '') return '--';
    const match = /^(\d{2}:\d{2})(?::\d{2})?$/.exec(String(value || ''));
    if (!match) throw new TypeError('Khung giờ trong đơn đặt sân không hợp lệ.');
    return match[1];
  }

  function displayText(value, fallback = '--') {
    if (typeof value !== 'string' && typeof value !== 'number') return fallback;
    const text = String(value);
    return text.trim() ? text : fallback;
  }

  function sportPresentation(value) {
    const sport = String(value || '').toUpperCase();
    if (sport === 'FOOTBALL_MINI') {
      return {
        label: 'Bóng đá mini',
        icon: 'sports_soccer',
        color: 'text-primary',
        fallbackColor: '#006b2c',
        defaultImage: '/assets/images/court-default-football-mini.svg'
      };
    }
    if (sport === 'BADMINTON') {
      return {
        label: 'Cầu lông',
        icon: 'sports',
        color: 'text-secondary',
        fallbackColor: '#9d4300',
        defaultImage: '/assets/images/court-default-badminton.svg'
      };
    }
    if (sport === 'PICKLEBALL') {
      return {
        label: 'Pickleball',
        icon: 'sports',
        color: 'text-tertiary',
        fallbackColor: '#0051d5',
        defaultImage: '/assets/images/court-default-pickleball.svg'
      };
    }
    return {
      label: '--',
      icon: 'sports',
      color: 'text-on-surface-variant',
      fallbackColor: '#e9edff',
      defaultImage: '/assets/images/court-default-football-mini.svg'
    };
  }

  function statusClasses(code) {
    if (code === 'PENDING') return 'bg-orange-100 text-secondary';
    if (code === 'EXPIRED') return 'bg-gray-100 text-gray-400';
    if (code === 'CANCELLED') return 'bg-red-50 text-red-600';
    if (code === 'COMPLETED') return 'bg-blue-50 text-tertiary';
    if (code === 'UPCOMING') return 'bg-primary/10 text-primary';
    if (code === 'IN_PROGRESS') return 'bg-emerald-100 text-emerald-800 animate-pulse border border-emerald-200';
    throw new TypeError('Trạng thái hiển thị của đơn đặt sân không hợp lệ.');
  }

  function currentPagePath() {
    return `${window.location.pathname}${window.location.search}`;
  }

  function updateUrl() {
    const query = new URLSearchParams({ page: String(current.page), page_size: String(pageSize) });
    const status = filterStatuses[current.filter];
    if (status) query.set('status', status);
    if (current.q) query.set('q', current.q);
    if (current.sport !== 'all') query.set('sport', current.sport);
    window.history.replaceState(null, '', `${window.location.pathname}?${query.toString()}`);
  }

  function renderSummary(summary) {
    const presentation = state.getBookingSummaryPresentation(summary);
    elements.upcomingCount.textContent = presentation.upcomingCount;
    elements.completedCount.textContent = presentation.completedCount;
    elements.totalSpent.textContent = presentation.totalSpent;
    for (const [filter, count] of Object.entries(presentation.counts)) {
      if (filter === 'all') continue;
      elements.counts[filter].textContent = `(${count})`;
    }
  }

  function getHistoryTabCounts({
    bookingCount,
    requests,
    bookings,
    joinedMatchCount,
    matchCount,
    matchError = false
  }) {
    if (matchError || !Number.isSafeInteger(bookingCount) || bookingCount < 0) {
      return { all: null, matches: null };
    }
    if (Array.isArray(requests) && Array.isArray(bookings)) {
      const visibleMatches = removeOwnedMatchCardsWithBookings(requests, bookings);
      return { all: bookingCount + visibleMatches.length, matches: requests.length };
    }
    if (!Number.isSafeInteger(joinedMatchCount) || joinedMatchCount < 0
        || !Number.isSafeInteger(matchCount) || matchCount < 0) {
      return { all: null, matches: null };
    }
    return { all: bookingCount + joinedMatchCount, matches: matchCount };
  }

  function updateHistoryTabCounts(countInputs) {
    const counts = getHistoryTabCounts(countInputs);
    elements.counts.all.textContent = Number.isSafeInteger(counts.all) && counts.all >= 0
      ? `(${counts.all})`
      : '(--)';
    elements.counts.matches.textContent = Number.isSafeInteger(counts.matches) && counts.matches >= 0
      ? `(${counts.matches})`
      : '(--)';
  }

  function setTabStyle(activeTab) {
    for (const tab of elements.tabs) {
      tab.className = tab === activeTab
        ? 'status-tab px-4 py-2 rounded-xl text-sm transition-all whitespace-nowrap bg-primary-container text-on-primary-container font-bold shadow-sm cursor-pointer'
        : 'status-tab px-4 py-2 rounded-xl text-sm transition-all whitespace-nowrap bg-surface-container-low hover:bg-surface-container text-on-surface-variant font-medium cursor-pointer';
    }
  }

  function showLoading() {
    elements.loading.hidden = false;
    elements.error.hidden = true;
    elements.matchError.hidden = true;
    elements.empty.hidden = true;
    elements.list.replaceChildren();
    elements.pagination.hidden = true;
  }

  function showError(error) {
    const action = state.getBookingErrorAction(error?.status);
    if (action === 'login') {
      const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      window.location.assign(`/dang-nhap.html?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }
    elements.loading.hidden = true;
    elements.empty.hidden = true;
    elements.list.replaceChildren();
    elements.pagination.hidden = true;
    elements.errorMessage.textContent = 'Không tải được dữ liệu, vui lòng thử lại';
    elements.error.hidden = false;
  }

  async function getFacility(id) {
    const facilityId = String(id || '');
    if (!/^[1-9]\d*$/.test(facilityId)) return null;
    if (!current.facilities.has(facilityId)) {
      const request = window.SportBookingApi.getFacility(facilityId)
        .catch((error) => {
          if (error?.status === 404) return null;
          current.facilities.delete(facilityId);
          throw error;
        });
      current.facilities.set(facilityId, request);
    }
    return current.facilities.get(facilityId);
  }

  function countdownText(node, remaining) {
    node.title = `${node.dataset.statusLabel} · Còn lại ${state.formatCountdown(remaining)} để thanh toán`;
  }

  function createBookingFallbackCard(booking) {
    const fallback = document.createElement('article');
    const bookingCode = displayText(
      booking?.booking_code,
      booking?.booking_id ? `#${booking.booking_id}` : 'Đơn đặt sân'
    );
    fallback.className = 'booking-card bg-surface-container-lowest rounded-2xl border border-gray-100 p-4';
    fallback.dataset.bookingId = String(booking?.booking_id || '');
    fallback.setAttribute('role', 'status');
    fallback.textContent = `${bookingCode} · Không hiển thị được chi tiết`;
    return fallback;
  }

  function createBookingCard(booking, facilityData) {
    const slots = Array.isArray(booking?.slots)
      ? booking.slots.filter((slot) => slot && typeof slot === 'object')
      : [];
    const fromPath = currentPagePath();
    const presentation = state.getBookingPresentation(booking, fromPath);
    const firstSlot = slots[0] || {};
    const card = elements.template.content.firstElementChild.cloneNode(true);
    card.dataset.historyEntry = 'booking';
    const detailUrl = window.SportBookingBackNav.buildDetailUrl(booking.booking_id, fromPath);
    const sport = sportPresentation(firstSlot.sport_type);
    const imageFrame = card.querySelector('[data-detail-image-link]');
    const image = card.querySelector('[data-booking-image]');
    const facilityHeading = card.querySelector('[data-facility-name]');
    const timeIcon = card.querySelector('[data-time-icon]');
    const status = card.querySelector('[data-status-badge]');
    const statusIcon = card.querySelector('[data-status-icon]');
    const ticketStatus = card.querySelector('[data-ticket-status]');
    const primaryAction = card.querySelector('[data-primary-action]');
    const primaryActionIcon = card.querySelector('[data-primary-action-icon]');
    const detailActionIcon = card.querySelector('[data-detail-action-icon]');
    const facilityAddressIcon = card.querySelector('[data-facility-address-icon]');
    const soonAction = card.querySelector('[data-soon-action]');
    const cancelAction = card.querySelector('[data-cancel-action]');
    const facility = facilityData?.facility;
    const facilityName = typeof facility?.name === 'string' && facility.name.trim()
      ? facility.name.trim()
      : typeof firstSlot.facility_name === 'string' && firstSlot.facility_name.trim()
        ? firstSlot.facility_name.trim()
        : '--';
    const courtName = displayText(firstSlot.court_name);
    const showCourtName = courtName !== '--'
      && courtName.trim().toLowerCase() !== facilityName.trim().toLowerCase();

    card.dataset.status = booking.display_status_code;
    card.dataset.bookingId = String(booking.booking_id);
    card.dataset.category = displayText(firstSlot.sport_type, '');
    card.querySelector('[data-booking-code]').textContent = displayText(booking.booking_code);
    card.querySelector('[data-court-name]').textContent = courtName;
    card.querySelector('[data-court-name]').hidden = !showCourtName;
    card.querySelector('[data-court-separator]').hidden = !showCourtName;
    card.querySelector('[data-facility-name]').textContent = facilityName;
    image.alt = facilityName;
    const facilityAddress = card.querySelector('[data-facility-address]');
    facilityAddress.textContent = displayText(facility?.address);
    facilityAddress.title = displayText(facility?.address, '');
    const formattedDate = slots
      .map((slot) => formatDate(slot.service_date))
      .filter((date, index, dates) => dates.indexOf(date) === index)
      .join(' – ') || '--';
    card.querySelector('[data-date]').textContent = formattedDate;
    card.querySelector('[data-time-range]').textContent = slots
      .map((slot) => {
        const start = formatTime(slot.starts_at);
        const end = formatTime(slot.ends_at);
        return start === '--' || end === '--' ? '--' : `${start} – ${end}`;
      })
      .join(', ') || '--';
    const matchRequest = booking.match_request;
    if (matchRequest && typeof matchRequest === 'object' && matchRequest.status) {
      const matchSummary = document.createElement('p');
      matchSummary.className = 'text-sm font-semibold text-secondary';
      const matchLabel = matchRequest.status === 'SEARCHING'
        ? 'đang tìm'
        : MatchFormat.statusLabel(matchRequest.status).toLocaleLowerCase('vi');
      matchSummary.textContent = `Tìm đối: ${matchLabel}`
        + (matchRequest.match_code ? ` · ${matchRequest.match_code}` : '');
      card.querySelector('[data-booking-content]').prepend(matchSummary);
      if (matchRequest.status === 'MATCHED' && matchRequest.id) {
        const matchLink = document.createElement('a');
        matchLink.className = 'inline-flex items-center gap-1 rounded-xl border border-primary px-4 py-2 text-xs font-bold text-primary';
        matchLink.textContent = 'Xem trận ghép';
        matchLink.href = `/ghep-doi-thanh-cong.html?request_id=${encodeURIComponent(String(matchRequest.id))}`;
        card.querySelector('[data-booking-actions]').append(matchLink);
      }
    }
    const amount = card.querySelector('[data-paid-amount]');
    amount.textContent = formatMoney(booking.paid_amount);
    window.SportBookingIcons.setIcon(card.querySelector('[data-sport-icon]'), sport.icon);
    card.querySelector('[data-sport-icon]').classList.add(sport.color);
    window.SportBookingIcons.setIcon(timeIcon, 'schedule');
    window.SportBookingIcons.setIcon(facilityAddressIcon, 'location_on');
    window.SportBookingIcons.setIcon(detailActionIcon, 'arrow_forward');
    card.querySelector('[data-sport-label]').textContent = sport.label;

    imageFrame.style.backgroundColor = sport.fallbackColor;
    imageFrame.classList.toggle('grayscale', booking.display_status_code === 'CANCELLED');
    card.classList.toggle('opacity-80', booking.display_status_code === 'CANCELLED');
    facilityHeading.classList.toggle('text-gray-500', booking.display_status_code === 'CANCELLED');
    facilityHeading.classList.toggle('line-through', booking.display_status_code === 'CANCELLED');
    facilityHeading.classList.toggle('hover:text-primary', booking.display_status_code !== 'CANCELLED');
    if (booking.display_status_code === 'CANCELLED') {
      facilityHeading.classList.remove('text-on-surface');
    }

    const courtNameElement = card.querySelector('[data-court-name]');
    courtNameElement.classList.remove('text-primary', 'text-secondary', 'text-gray-600');
    courtNameElement.classList.add(
      booking.display_status_code === 'UPCOMING' || booking.display_status_code === 'IN_PROGRESS'
        ? 'text-primary'
        : (booking.display_status_code === 'PENDING' ? 'text-secondary' : 'text-gray-600')
    );
    timeIcon.classList.remove('text-primary', 'text-secondary', 'text-gray-400');
    timeIcon.classList.add(
      booking.display_status_code === 'UPCOMING' || booking.display_status_code === 'IN_PROGRESS'
        ? 'text-primary'
        : (booking.display_status_code === 'PENDING' ? 'text-secondary' : 'text-gray-400')
    );
    const statusLabel = status.querySelector('[data-status-label]');
    statusLabel.textContent = presentation.label;
    status.dataset.statusLabel = presentation.label;
    status.classList.add(...statusClasses(booking.display_status_code).split(' '));
    ticketStatus.textContent = presentation.ticketPresentation.label;
    ticketStatus.dataset.ticketStatus = presentation.ticketPresentation.status;
    ticketStatus.title = presentation.ticketPresentation.reason || presentation.ticketPresentation.label;
    const statusIcons = {
      PENDING: ['timer', 'text-secondary'],
      EXPIRED: ['timer', 'text-gray-400'],
      UPCOMING: ['check', 'text-primary'],
      IN_PROGRESS: ['timer', 'text-emerald-800'],
      COMPLETED: ['check_circle', 'text-tertiary'],
      CANCELLED: ['cancel', 'text-red-600']
    };
    const [statusIconName, statusIconColor] = statusIcons[booking.display_status_code];
    statusIcon.classList.add(statusIconColor);
    window.SportBookingIcons.setIcon(statusIcon, statusIconName);
    const detailAction = card.querySelector('[data-detail-link]');
    for (const link of [detailAction, imageFrame]) {
      link.href = detailUrl;
      link.addEventListener('click', (event) => {
        event?.preventDefault?.();
        window.location.assign(detailUrl);
      });
    }
    imageFrame.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        window.location.assign(detailUrl);
      }
    });
    facilityHeading.addEventListener('click', () => window.location.assign(detailUrl));
    let usingFacilityImage = Boolean(facility?.image_url);
    image.onerror = () => {
      if (usingFacilityImage) {
        usingFacilityImage = false;
        image.src = sport.defaultImage;
      } else {
        image.hidden = true;
      }
    };
    image.src = facility?.image_url || sport.defaultImage;

    const actionLabels = {
      'continue-payment': ['Tiếp tục thanh toán', presentation.href],
      'view-ticket': ['Xem vé', presentation.href]
    };
    if (actionLabels[presentation.action]) {
      const [label, href] = actionLabels[presentation.action];
      primaryAction.href = href;
      primaryAction.addEventListener('click', (event) => {
        event?.preventDefault?.();
        window.location.assign(href);
      });
      primaryAction.querySelector('[data-primary-action-label]').textContent = label;
      window.SportBookingIcons.setIcon(primaryActionIcon, 'arrow_forward');
      if (booking.status === 'PENDING') {
        primaryAction.classList.remove('py-2', 'bg-primary', 'hover:bg-primary-container', 'shadow-sm');
        primaryAction.classList.add('py-2.5', 'bg-secondary-container', 'hover:bg-secondary', 'shadow-md');
        detailAction.classList.replace('py-2', 'py-2.5');
      }
      primaryAction.hidden = false;
    } else {
      primaryAction.hidden = true;
    }

    const canReview = booking.status === 'COMPLETED'
      && booking.display_status_code === 'COMPLETED';
    soonAction.hidden = !canReview;
    soonAction.disabled = true;
    soonAction.setAttribute('aria-disabled', 'true');
    delete soonAction.dataset.reviewAction;
    delete soonAction.dataset.bookingId;
    soonAction.classList.remove('cursor-pointer', 'bg-primary', 'text-white');
    soonAction.classList.add('cursor-not-allowed');
    if (canReview) {
      const bookingId = String(booking.booking_id);
      soonAction.textContent = 'Đang kiểm tra đánh giá...';
      soonAction.title = 'Đang kiểm tra trạng thái đánh giá';
      soonAction.dataset.bookingId = bookingId;
      const getOwnReview = window.SportBookingReviewsApi?.getOwn;
      if (typeof getOwnReview === 'function') {
        Promise.resolve()
          .then(() => getOwnReview(bookingId))
          .then((result) => configureReviewAction(soonAction, result?.review || null))
          .catch((error) => configureReviewRetry(soonAction, error));
      } else {
        configureReviewRetry(soonAction);
      }
    }
    const refundedAmount = booking.refunded_amount;
    const hasRefund = refundedAmount !== null && refundedAmount !== undefined
      && /^(?:[1-9]\d*)$/.test(String(refundedAmount));
    if (booking.display_status_code === 'CANCELLED') {
      if (hasRefund) {
        card.querySelector('[data-paid-label]').textContent = 'Đã hoàn:';
        amount.textContent = formatMoney(refundedAmount);
      }
      amount.classList.remove('text-primary');
      amount.classList.add(...(hasRefund ? ['text-gray-500'] : ['text-gray-400', 'line-through']));
    } else if (booking.display_status_code === 'COMPLETED') {
      amount.classList.remove('text-primary');
      amount.classList.add('text-on-surface');
    } else if (booking.display_status_code === 'PENDING') {
      amount.classList.remove('text-primary');
      amount.classList.add('text-secondary');
    }
    cancelAction.hidden = !state.canCancelBooking(booking);
    if (!cancelAction.hidden) {
      cancelAction.dataset.bookingId = booking.booking_id;
      cancelAction.disabled = false;
    }

    const countdown = card.querySelector('[data-countdown]');
    if (presentation.remainingSeconds !== null) {
      countdownText(status, presentation.remainingSeconds);
      current.countdowns.set(status, {
        remaining: presentation.remainingSeconds,
        updatedAt: Date.now()
      });
    }
    return card;
  }

  function renderPagination(pagination) {
    current.totalPages = pagination.total_pages;
    const itemLabel = current.filter === 'all' || current.filter === 'matches'
      ? 'kết quả'
      : 'đơn';
    elements.paginationInfo.textContent = pagination.total_pages > 0
      ? `Trang ${pagination.page} / ${pagination.total_pages} · ${pagination.total} ${itemLabel}`
      : `${pagination.total} ${itemLabel}`;
    elements.currentPage.textContent = pagination.total_pages > 0
      ? String(pagination.page)
      : '0';
    elements.previous.disabled = pagination.page <= 1;
    elements.next.disabled = pagination.page >= pagination.total_pages;
    elements.pagination.hidden = pagination.total_pages <= 1;
  }

  async function renderBookings(bookings, requestSequence) {
    const cards = await Promise.all(bookings.map(async (booking) => {
      return renderBookingCard(booking);
    }));
    if (requestSequence !== current.requestSequence) return false;
    elements.list.replaceChildren(...cards);
    return true;
  }

  async function renderBookingCard(booking) {
    let facilityData = null;
    try {
      facilityData = await getFacility(booking?.slots?.[0]?.facility_id);
    } catch (error) {
      console.error(
        `Không thể tải thông tin cơ sở của đơn ${booking?.booking_id || '(không rõ mã)'}.`,
        error
      );
    }
    try {
      return createBookingCard(booking, facilityData);
    } catch (error) {
      console.error(
        `Không thể hiển thị đơn đặt sân ${booking?.booking_id || '(không rõ mã)'}.`,
        { error, booking }
      );
      return createBookingFallbackCard(booking);
    }
  }

  async function loadAllBookings() {
    const requestPageSize = 50;
    const filters = {
      status: undefined,
      page: 1,
      pageSize: requestPageSize,
      q: current.q,
      sport: current.sport === 'all' ? undefined : current.sport
    };
    const first = await window.SportBookingApi.listBookings(filters);
    if (!Array.isArray(first?.bookings)
        || !Number.isInteger(first?.pagination?.total_pages)
        || !Number.isSafeInteger(Number(first?.pagination?.total))) {
      throw new TypeError('Máy chủ trả về lịch sử đặt sân không hợp lệ.');
    }
    const remainingPages = Array.from(
      { length: Math.max(0, first.pagination.total_pages - 1) },
      (_, index) => index + 2
    );
    const pages = await Promise.all(remainingPages.map((page) => (
      window.SportBookingApi.listBookings({ ...filters, page })
    )));
    if (pages.some((result) => !Array.isArray(result?.bookings)
        || !Number.isInteger(result?.pagination?.total_pages))) {
      throw new TypeError('Máy chủ trả về lịch sử đặt sân không hợp lệ.');
    }
    return {
      bookings: [first, ...pages].flatMap((result) => result.bookings),
      total: Number(first.pagination.total),
      pagination: {
        page: 1,
        total: Number(first.pagination.total),
        total_pages: first.pagination.total_pages
      }
    };
  }

  async function loadBookingCount() {
    const result = await window.SportBookingApi.listBookings({
      status: undefined,
      page: 1,
      pageSize: 1,
      q: current.q,
      sport: current.sport === 'all' ? undefined : current.sport
    });
    if (!Array.isArray(result?.bookings)
        || !Number.isSafeInteger(Number(result?.pagination?.total))
        || Number(result.pagination.total) < 0) {
      throw new TypeError('Máy chủ trả về số lượng đơn đặt sân không hợp lệ.');
    }
    return { total: Number(result.pagination.total) };
  }

  async function loadMatchSource(fetchPage, options, loadAll) {
    const pageSizeForRequest = loadAll ? 50 : 1;
    const first = await fetchPage({
      ...options,
      page: 1,
      page_size: pageSizeForRequest
    });
    if (!Array.isArray(first?.match_requests)
        || !Number.isInteger(first?.pagination?.total_pages)
        || !Number.isSafeInteger(Number(first?.pagination?.total))) {
      throw new TypeError('Lịch sử trận ghép không hợp lệ.');
    }
    if (!loadAll || first.pagination.total_pages <= 1) {
      return {
        requests: loadAll ? first.match_requests : [],
        total: Number(first.pagination.total)
      };
    }
    const pages = await Promise.all(Array.from(
      { length: first.pagination.total_pages - 1 },
      (_, index) => fetchPage({
        ...options,
        page: index + 2,
        page_size: pageSizeForRequest
      })
    ));
    if (pages.some((result) => !Array.isArray(result?.match_requests)
        || !Number.isInteger(result?.pagination?.total_pages))) {
      throw new TypeError('Lịch sử trận ghép không hợp lệ.');
    }
    return {
      requests: [first, ...pages].flatMap((result) => result.match_requests),
      total: Number(first.pagination.total)
    };
  }

  async function loadMatchHistory(loadAll) {
    if (window.SportBookingConfig?.matchmakingEnabled === false) {
      return { requests: [], total: 0, joinedTotal: 0, error: null };
    }
    const api = window.SportBookingMatchmakingApi;
    if (!api || typeof api.getMyMatches !== 'function'
        || typeof api.getOwnedRequests !== 'function') {
      return {
        requests: [],
        total: null,
        joinedTotal: null,
        error: 'Không tải được lịch sử trận ghép.'
      };
    }
    const groups = await Promise.allSettled([
      loadMatchSource(api.getMyMatches.bind(api), {}, loadAll),
      loadMatchSource(api.getOwnedRequests.bind(api), { status: 'MATCHED' }, loadAll)
    ]);
    const requests = [];
    const ids = new Set();
    const failures = [];
    let total = 0;
    let joinedTotal = 0;
    for (const [index, result] of groups.entries()) {
      if (result.status === 'rejected') {
        const apiName = index === 0 ? 'getMyMatches' : 'getOwnedRequests';
        const endpoint = api.endpointContract?.find((item) => item.name === apiName);
        api.logFailure?.(result.reason, endpoint?.path);
        failures.push(
          api.getUserFacingErrorMessage?.(result.reason)
            || 'Không tải được lịch sử trận ghép.'
        );
        continue;
      }
      total += result.value.total;
      if (index === 0) joinedTotal = result.value.total;
      for (const request of result.value.requests) {
        const id = String(request.id || '');
        if (!id || ids.has(id)) continue;
        ids.add(id);
        requests.push({ ...request, is_owner: index === 1 });
      }
    }
    return {
      requests,
      total: failures.length ? null : total,
      joinedTotal: failures.length ? null : joinedTotal,
      error: failures.length ? [...new Set(failures)].join(' ') : null
    };
  }

  function filterMatchHistory(requests) {
    const search = current.q.toLocaleLowerCase('vi');
    return requests.filter((request) => {
      if (current.sport !== 'all'
          && String(request.sport_type || '').toUpperCase() !== current.sport) return false;
      if (!search) return true;
      return [
        request.match_code,
        request.booking_code,
        request.facility_name,
        request.court_name
      ].some((value) => String(value || '').toLocaleLowerCase('vi').includes(search));
    });
  }

  function createMatchHistoryCard(match) {
    const card = document.createElement('article');
    card.className = 'rounded-2xl border border-slate-200 bg-white p-5';
    card.dataset.historyEntry = 'match';
    card.dataset.matchId = String(match.id);
    const facilityName = displayText(match.facility_name, 'Cơ sở');
    const courtName = displayText(match.court_name, 'Sân');
    const venue = courtName.trim().toLocaleLowerCase('vi')
      === facilityName.trim().toLocaleLowerCase('vi')
      ? facilityName
      : `${facilityName} · ${courtName}`;
    const title = document.createElement('h2');
    title.className = 'text-lg font-bold';
    title.textContent = `Trận ghép · ${venue}`;
    const schedule = document.createElement('p');
    schedule.className = 'mt-2 text-sm text-slate-600';
    schedule.textContent = `${formatDate(match.service_date)} · ${String(match.starts_at || '').slice(0, 5)}–${String(match.ends_at || '').slice(0, 5)}`;
    const code = document.createElement('p');
    code.className = 'mt-2 font-mono font-bold text-emerald-700';
    code.textContent = match.match_code || '--';
    const contribution = document.createElement('p');
    contribution.className = 'mt-2 text-sm';
    contribution.textContent = `Tiền đóng góp tại sân: ${/^(0|[1-9]\d*)$/.test(String(match.contribution_amount)) ? `${new Intl.NumberFormat('vi-VN').format(BigInt(match.contribution_amount))} đ` : '--'}`;
    const detailLink = document.createElement('a');
    detailLink.className = 'mt-4 inline-flex items-center gap-1 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white';
    detailLink.textContent = 'Xem chi tiết';
    detailLink.href = match.is_owner === true
      ? window.SportBookingBackNav.buildDetailUrl(match.booking_id, currentPagePath())
      : `/ghep-doi-thanh-cong.html?request_id=${encodeURIComponent(String(match.id))}`;
    card.append(title, schedule, code, contribution, detailLink);
    return card;
  }

  function removeOwnedMatchCardsWithBookings(requests, bookings) {
    const bookingIds = new Set(bookings.map((booking) => String(booking.booking_id || '')));
    return requests.filter((request) => (
      request.is_owner !== true || !bookingIds.has(String(request.booking_id || ''))
    ));
  }

  function historyItemTimestamp(item) {
    const record = item.record;
    const timestamp = item.kind === 'match'
      ? record.matched_at || record.created_at
      : record.created_at;
    const parsed = Date.parse(timestamp || '');
    if (Number.isFinite(parsed)) return parsed;
    const slot = item.kind === 'match' ? record : record.slots?.[0];
    const scheduled = Date.parse(`${slot?.service_date || ''}T${slot?.starts_at || '00:00:00'}+07:00`);
    return Number.isFinite(scheduled) ? scheduled : 0;
  }

  async function renderCombinedHistory(bookingRows, matchRows, requestSequence) {
    const items = [
      ...bookingRows.map((record) => ({ kind: 'booking', record })),
      ...matchRows.map((record) => ({ kind: 'match', record }))
    ].sort((left, right) => historyItemTimestamp(right) - historyItemTimestamp(left));
    const total = items.length;
    const totalPages = Math.ceil(total / pageSize);
    current.totalPages = totalPages;
    if (totalPages > 0 && current.page > totalPages) {
      current.page = totalPages;
      updateUrl();
    }
    const pageItems = items.slice((current.page - 1) * pageSize, current.page * pageSize);
    const cards = await Promise.all(pageItems.map((item) => item.kind === 'match'
      ? createMatchHistoryCard(item.record)
      : renderBookingCard(item.record)));
    if (requestSequence !== current.requestSequence) return;
    elements.list.replaceChildren(...cards);
    renderPagination({
      page: totalPages ? current.page : 0,
      total_pages: totalPages,
      total
    });
    elements.loading.hidden = true;
    elements.error.hidden = true;
    elements.empty.hidden = total !== 0 || Boolean(elements.matchError && !elements.matchError.hidden);
    elements.emptyTitle.textContent = current.filter === 'matches'
      ? 'Chưa có trận ghép'
      : 'Bạn chưa có đơn đặt sân hoặc trận ghép nào';
    elements.emptyDescription.textContent = current.filter === 'matches'
      ? 'Các trận ghép thành công sẽ xuất hiện tại đây.'
      : 'Hãy tìm sân và đặt khung giờ phù hợp để đơn xuất hiện tại đây.';
  }

  async function loadBookings({ quiet = false, refreshSummary = false } = {}) {
    if (current.loading && quiet) return;
    current.loading = true;
    const requestSequence = ++current.requestSequence;
    elements.counts.all.textContent = '(--)';
    elements.counts.matches.textContent = '(--)';
    if (!quiet) showLoading();
    current.countdowns.clear();
    updateUrl();
    try {
      const combinedView = current.filter === 'all' || current.filter === 'matches';
      const needsFilteredCounts = Boolean(current.q) || current.sport !== 'all';
      const loadAllForCounts = combinedView || needsFilteredCounts;
      const shouldRefreshSummary = refreshSummary
        || !quiet
        || Date.now() - summaryRefreshedAt >= 30000;
      const [result, summary, matchHistory, countBookings] = await Promise.all([
        combinedView
          ? loadAllBookings()
          : window.SportBookingApi.listBookings({
            status: filterStatuses[current.filter],
            page: current.page,
            pageSize,
            q: current.q,
            sport: current.sport === 'all' ? undefined : current.sport
          }),
        shouldRefreshSummary
          ? window.SportBookingApi.getBookingSummary()
          : Promise.resolve(null),
        loadMatchHistory(loadAllForCounts),
        !combinedView
          ? needsFilteredCounts ? loadAllBookings() : loadBookingCount()
          : Promise.resolve(null)
      ]);
      if (requestSequence !== current.requestSequence) return;
      if (shouldRefreshSummary && !summary) return;
      if (result && (!Array.isArray(result.bookings) || !result.pagination)) {
        throw new TypeError('Máy chủ trả về lịch sử đặt sân không hợp lệ.');
      }
      elements.matchError.hidden = !matchHistory.error;
      if (matchHistory.error) {
        elements.matchErrorMessage.textContent = matchHistory.error;
      }
      if (summary) {
        renderSummary(summary);
        summaryRefreshedAt = Date.now();
      }
      if (combinedView) {
        const matchedRequests = filterMatchHistory(matchHistory.requests);
        updateHistoryTabCounts({
          bookingCount: result.total,
          requests: matchedRequests,
          bookings: result.bookings,
          matchError: Boolean(matchHistory.error)
        });
        if (current.filter === 'matches') {
          await renderCombinedHistory([], matchedRequests, requestSequence);
          return;
        }
        const visibleMatches = removeOwnedMatchCardsWithBookings(
          matchedRequests,
          result.bookings
        );
        await renderCombinedHistory(result.bookings, visibleMatches, requestSequence);
        return;
      }
      if (Array.isArray(countBookings.bookings)) {
        updateHistoryTabCounts({
          bookingCount: countBookings.total,
          requests: filterMatchHistory(matchHistory.requests),
          bookings: countBookings.bookings,
          matchError: Boolean(matchHistory.error)
        });
      } else {
        updateHistoryTabCounts({
          bookingCount: countBookings.total,
          joinedMatchCount: matchHistory.joinedTotal,
          matchCount: matchHistory.total,
          matchError: Boolean(matchHistory.error)
        });
      }
      if (result.pagination.total_pages > 0 && current.page > result.pagination.total_pages) {
        current.page = result.pagination.total_pages;
        current.loading = false;
        await loadBookings();
        return;
      }
      if (result.bookings.length === 0) {
        elements.loading.hidden = true;
        elements.error.hidden = true;
        elements.list.replaceChildren();
        elements.emptyTitle.textContent = current.filter === 'all'
          ? 'Bạn chưa có đơn đặt sân nào'
          : 'Không có đơn đặt sân ở trạng thái này';
        elements.emptyDescription.textContent = 'Hãy tìm sân và đặt khung giờ phù hợp để đơn xuất hiện tại đây.';
        elements.empty.hidden = false;
        elements.pagination.hidden = true;
        return;
      }
      const rendered = await renderBookings(result.bookings, requestSequence);
      if (!rendered) return;
      elements.loading.hidden = true;
      elements.errorMessage.textContent = '';
      elements.error.hidden = true;
      elements.empty.hidden = true;
      renderPagination(result.pagination);
    } catch (error) {
      if (requestSequence === current.requestSequence) showError(error);
    } finally {
      if (requestSequence === current.requestSequence) current.loading = false;
    }
  }

  for (const tab of elements.tabs) {
    tab.addEventListener('click', () => {
      if (!(tab.dataset.filter in filterStatuses)) return;
      current.filter = tab.dataset.filter;
      current.page = 1;
      setTabStyle(tab);
      loadBookings();
    });
  }
  let searchTimer = null;
  elements.search.value = current.q;
  elements.sport.value = current.sport;
  elements.search.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      current.q = elements.search.value.trim();
      current.page = 1;
      loadBookings();
    }, 300);
  });
  elements.sport.addEventListener('change', () => {
    current.sport = elements.sport.value;
    current.page = 1;
    loadBookings();
  });
  elements.retry.addEventListener('click', () => loadBookings());
  elements.matchRetry.addEventListener('click', () => loadBookings());
  function closeReviewModal() {
    elements.reviewModal?.classList.add('hidden');
    elements.reviewModal?.classList.remove('flex');
    current.reviewPendingImages.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    current.reviewPendingImages = [];
    elements.reviewImagesPreview?.replaceChildren();
    if (elements.reviewImagesProgress) elements.reviewImagesProgress.hidden = true;
    if (elements.reviewImagesStatus) elements.reviewImagesStatus.textContent = '';
    current.reviewBookingId = null;
    current.reviewExisting = null;
    current.reviewStatusVerified = false;
  }

  function reviewImageCount() {
    return (current.reviewExisting?.images?.length || 0) + current.reviewPendingImages.length;
  }

  function renderReviewImages() {
    if (!elements.reviewImagesPreview) return;
    const nodes = [];
    const addImagePreview = (url, label, removeImage) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'relative aspect-square overflow-hidden rounded-lg border border-gray-200';
      const image = document.createElement('img');
      image.className = 'h-full w-full object-cover';
      image.src = url;
      image.alt = label;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'absolute right-1 top-1 rounded-full bg-white px-2 py-1 text-xs font-bold text-error shadow';
      remove.textContent = 'Xóa';
      remove.setAttribute('aria-label', `Xóa ${label}`);
      remove.addEventListener('click', (event) => removeImage(event, remove));
      wrapper.append(image, remove);
      nodes.push(wrapper);
    };

    (current.reviewExisting?.images || []).forEach((image) => {
      addImagePreview(image.url, 'Ảnh đánh giá', async (_event, button) => {
        button.disabled = true;
        try {
          await window.SportBookingReviewsApi.deleteImage(current.reviewExisting.id, image.id);
          current.reviewExisting.images = current.reviewExisting.images
            .filter((entry) => entry.id !== image.id);
          elements.reviewImagesStatus.textContent = 'Đã xóa ảnh.';
          renderReviewImages();
        } catch (error) {
          button.disabled = false;
          elements.reviewImagesStatus.textContent = error.message || 'Không thể xóa ảnh.';
        }
      });
    });
    current.reviewPendingImages.forEach((item, index) => {
      addImagePreview(item.previewUrl, 'Ảnh mới chưa tải lên', () => {
        URL.revokeObjectURL(item.previewUrl);
        current.reviewPendingImages.splice(index, 1);
        elements.reviewImagesStatus.textContent = 'Đã bỏ ảnh chưa tải lên.';
        renderReviewImages();
      });
    });
    elements.reviewImagesPreview.replaceChildren(...nodes);
  }

  async function addReviewImageFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (reviewImageCount() + files.length > 3) {
      elements.reviewImagesStatus.textContent = 'Mỗi đánh giá chỉ được có tối đa 3 ảnh.';
      return;
    }
    try {
      for (const file of files) {
        await window.SportBookingAvatar.validateImageFile(file);
      }
      for (const file of files) {
        current.reviewPendingImages.push({
          file,
          previewUrl: URL.createObjectURL(file)
        });
      }
      elements.reviewImagesStatus.textContent = `Đã chọn ${reviewImageCount()}/3 ảnh.`;
      renderReviewImages();
    } catch (error) {
      elements.reviewImagesStatus.textContent = error.message || 'Ảnh không hợp lệ.';
    } finally {
      elements.reviewImagesInput.value = '';
    }
  }

  async function uploadPendingReviewImages() {
    const pending = current.reviewPendingImages.slice();
    if (!pending.length) return;
    elements.reviewImagesProgress.hidden = false;
    for (let index = 0; index < pending.length; index += 1) {
      const item = pending[index];
      elements.reviewImagesStatus.textContent = `Đang tải ảnh ${index + 1}/${pending.length}...`;
      const uploaded = await window.SportBookingReviewsApi.uploadImage(
        current.reviewExisting.id,
        item.file,
        (fraction) => {
          const progress = Math.round(((index + fraction) / pending.length) * 100);
          elements.reviewImagesProgress.value = progress;
          elements.reviewImagesStatus.textContent = `Đang tải ảnh lên: ${progress}%.`;
        }
      );
      current.reviewPendingImages = current.reviewPendingImages.filter((entry) => entry !== item);
      URL.revokeObjectURL(item.previewUrl);
      current.reviewExisting.images = [...(current.reviewExisting.images || []), uploaded];
      renderReviewImages();
    }
    elements.reviewImagesProgress.hidden = true;
    elements.reviewImagesStatus.textContent = 'Đã tải ảnh lên.';
  }

  async function openReviewModal(bookingId, verifiedReview) {
    if (!window.SportBookingReviewsApi || !elements.reviewModal || !elements.reviewForm) return;
    current.reviewBookingId = String(bookingId);
    current.reviewExisting = null;
    current.reviewStatusVerified = verifiedReview !== undefined;
    elements.reviewError.textContent = '';
    elements.reviewRating.value = '';
    elements.reviewComment.value = '';
    elements.reviewNamePublic.checked = true;
    elements.reviewNameAnonymous.checked = false;
    elements.reviewCommentCount.textContent = '0/1000';
    current.reviewPendingImages.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    current.reviewPendingImages = [];
    elements.reviewImagesStatus.textContent = '';
    elements.reviewImagesProgress.hidden = true;
    elements.reviewImagesProgress.value = 0;
    elements.reviewImagesInput.disabled = true;
    elements.reviewImagesInput.value = '';
    renderReviewImages();
    elements.reviewSubmit.disabled = !current.reviewStatusVerified;
    elements.reviewSubmit.textContent = 'Gửi đánh giá';
    elements.reviewModalCourt.textContent = 'Đơn đặt sân #' + String(bookingId);
    elements.reviewModal.classList.remove('hidden');
    elements.reviewModal.classList.add('flex');
    const applyReview = (review) => {
      if (review?.status === 'HIDDEN') {
        current.reviewStatusVerified = false;
        elements.reviewSubmit.disabled = true;
        elements.reviewImagesInput.disabled = true;
        elements.reviewError.textContent = 'Đánh giá này đã bị ẩn và không thể sửa.';
        return;
      }
      current.reviewExisting = review || null;
      current.reviewStatusVerified = true;
      elements.reviewRating.value = review ? String(review.rating) : '';
      elements.reviewComment.value = review?.comment || '';
      elements.reviewNamePublic.checked = !review?.is_anonymous;
      elements.reviewNameAnonymous.checked = review?.is_anonymous === true;
      elements.reviewCommentCount.textContent = `${elements.reviewComment.value.length}/1000`;
      elements.reviewSubmit.disabled = false;
      elements.reviewSubmit.textContent = review ? 'Lưu thay đổi' : 'Gửi đánh giá';
      elements.reviewImagesInput.disabled = false;
      renderReviewImages();
    };
    if (verifiedReview !== undefined) {
      applyReview(verifiedReview);
      return;
    }
    try {
      const result = await window.SportBookingReviewsApi.getOwn(bookingId);
      applyReview(result?.review || null);
    } catch (error) {
      current.reviewStatusVerified = false;
      elements.reviewSubmit.disabled = true;
      elements.reviewError.textContent = error.status === 401
        ? 'Phiên đăng nhập đã hết hạn.'
        : 'Không thể tải đánh giá hiện tại.';
    }
  }

  async function retryReviewAction(button) {
    const getOwnReview = window.SportBookingReviewsApi?.getOwn;
    if (typeof getOwnReview !== 'function') {
      configureReviewRetry(button);
      return;
    }
    const bookingId = button.dataset.bookingId;
    button.disabled = true;
    button.setAttribute('aria-disabled', 'true');
    button.textContent = 'Đang kiểm tra đánh giá...';
    try {
      const result = await getOwnReview(bookingId);
      if (button.isConnected === false) return;
      const review = result?.review || null;
      configureReviewAction(button, review);
      if (review?.status !== 'HIDDEN') {
        await openReviewModal(bookingId, review);
      }
    } catch (error) {
      configureReviewRetry(button, error);
    }
  }

  elements.list.addEventListener('click', (event) => {
    const cancelButton = event.target.closest('[data-cancel-action]');
    if (cancelButton && !cancelButton.hidden) {
      event.preventDefault();
      cancellationDialog.open(cancelButton.dataset.bookingId);
      return;
    }
    const reviewButton = event.target.closest('[data-review-action]');
    if (reviewButton && !reviewButton.disabled) {
      event.preventDefault();
      if (reviewButton.dataset.reviewAction === 'retry') {
        retryReviewAction(reviewButton);
      } else if (reviewButton.dataset.reviewAction === 'open') {
        openReviewModal(
          reviewButton.dataset.bookingId,
          reviewStateByAction.get(reviewButton)
        );
      }
    }
  });
  elements.reviewModalClose?.addEventListener('click', () => {
    if (!current.reviewSubmitting) closeReviewModal();
  });
  elements.reviewModal?.addEventListener('click', (event) => {
    if (event.target === elements.reviewModal && !current.reviewSubmitting) closeReviewModal();
  });
  elements.reviewComment?.addEventListener('input', () => {
    elements.reviewCommentCount.textContent = `${elements.reviewComment.value.length}/1000`;
  });
  elements.reviewImagesInput?.addEventListener('change', () => {
    addReviewImageFiles(elements.reviewImagesInput.files);
  });
  elements.reviewImagesDropzone?.addEventListener('dragover', (event) => {
    event.preventDefault();
    elements.reviewImagesDropzone.classList.add('border-primary');
  });
  elements.reviewImagesDropzone?.addEventListener('dragleave', () => {
    elements.reviewImagesDropzone.classList.remove('border-primary');
  });
  elements.reviewImagesDropzone?.addEventListener('drop', (event) => {
    event.preventDefault();
    elements.reviewImagesDropzone.classList.remove('border-primary');
    addReviewImageFiles(event.dataTransfer?.files);
  });
  elements.reviewForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (current.reviewSubmitting || !current.reviewBookingId) return;
    if (!current.reviewStatusVerified) {
      elements.reviewError.textContent = 'Chưa thể xác minh trạng thái đánh giá. Vui lòng thử lại.';
      return;
    }
    const rating = Number(elements.reviewRating.value);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      elements.reviewError.textContent = 'Vui lòng chọn từ 1 đến 5 sao.';
      return;
    }
    const comment = elements.reviewComment.value.trim();
    const isAnonymous = elements.reviewNameAnonymous.checked;
    if (comment.length > 1000) {
      elements.reviewError.textContent = 'Nhận xét tối đa 1.000 ký tự.';
      return;
    }
    current.reviewSubmitting = true;
    elements.reviewSubmit.disabled = true;
    elements.reviewSubmit.textContent = 'Đang lưu...';
    elements.reviewModalClose.disabled = true;
    elements.reviewImagesInput.disabled = true;
    elements.reviewError.textContent = '';
    try {
      let review;
      if (current.reviewExisting) {
        review = await window.SportBookingReviewsApi.update(
          current.reviewBookingId,
          rating,
          comment,
          isAnonymous
        );
      } else {
        review = await window.SportBookingReviewsApi.create(
          current.reviewBookingId,
          rating,
          comment,
          isAnonymous
        );
      }
      current.reviewExisting = review;
      await uploadPendingReviewImages();
      current.reviewSubmitting = false;
      closeReviewModal();
      await loadBookings({ refreshSummary: true });
    } catch (error) {
      elements.reviewError.textContent = error?.message || 'Không thể lưu đánh giá.';
    } finally {
      current.reviewSubmitting = false;
      elements.reviewModalClose.disabled = false;
      if (elements.reviewModal.classList.contains('flex')) {
        elements.reviewSubmit.disabled = !current.reviewStatusVerified;
        elements.reviewSubmit.textContent = current.reviewExisting ? 'Lưu thay đổi' : 'Gửi đánh giá';
        elements.reviewImagesInput.disabled = !current.reviewStatusVerified;
      }
    }
  });
  elements.previous.addEventListener('click', () => {
    if (current.page > 1) {
      current.page -= 1;
      loadBookings();
    }
  });
  elements.next.addEventListener('click', () => {
    if (current.page < current.totalPages) {
      current.page += 1;
      loadBookings();
    }
  });
  window.addEventListener('popstate', () => {
    const query = new URLSearchParams(window.location.search);
    const status = query.get('status') || '';
    current.filter = statusFilters[status] || 'all';
    const page = Number(query.get('page') || 1);
    current.page = Number.isSafeInteger(page) && page > 0 ? page : 1;
    current.q = query.get('q') || '';
    const sport = query.get('sport') || 'all';
    current.sport = allowedSports.has(sport) ? sport : 'all';
    elements.search.value = current.q;
    elements.sport.value = current.sport;
    setTabStyle(elements.tabs.find((tab) => tab.dataset.filter === current.filter));
    loadBookings();
  });

  function startPageTimers() {
    if (document.hidden) return;
    if (!countdownTimer) countdownTimer = window.setInterval(() => {
    for (const [node, timer] of current.countdowns) {
      const elapsed = Math.floor((Date.now() - timer.updatedAt) / 1000);
      if (elapsed < 1) continue;
      timer.updatedAt += elapsed * 1000;
      timer.remaining = Math.max(0, timer.remaining - elapsed);
      if (!node.isConnected) {
        current.countdowns.delete(node);
      } else {
        countdownText(node, timer.remaining);
      }
    }
    }, 250);
    if (!historyPollTimer) {
      historyPollTimer = window.setInterval(() => loadBookings({ quiet: true }), 5000);
    }
  }

  function stopPageTimers() {
    window.clearInterval(countdownTimer);
    window.clearInterval(historyPollTimer);
    countdownTimer = null;
    historyPollTimer = null;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopPageTimers();
      return;
    }
    startPageTimers();
    loadBookings({ quiet: true, refreshSummary: true });
  });

  setTabStyle(elements.tabs.find((tab) => tab.dataset.filter === current.filter));
  startPageTimers();
  loadBookings();
})();
