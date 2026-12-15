'use strict';

(() => {
  const state = window.SportBookingHistoryState;
  const MatchFormat = window.SportBookingMatchmakingFormat;
  const MatchViewModel = window.SportBookingMatchmakingViewModel;
  const bookingId = new URLSearchParams(window.location.search).get('booking_id');
  const elements = {
    loading: document.getElementById('detail-loading'),
    error: document.getElementById('detail-error'),
    errorTitle: document.getElementById('detail-error-title'),
    errorMessage: document.getElementById('detail-error-message'),
    retry: document.getElementById('detail-retry'),
    content: document.getElementById('booking-detail-content'),
    heading: document.getElementById('pageTitleOrderId'),
    statusBadge: document.getElementById('orderStatusBadge'),
    statusIcon: document.getElementById('orderStatusIcon'),
    statusText: document.getElementById('orderStatusText'),
    orderTime: document.getElementById('orderTimeDisplay'),
    pendingNotice: document.getElementById('detail-pending-notice'),
    remaining: document.getElementById('remaining-time'),
    facilityImage: document.getElementById('venueImage'),
    facilityImageFallback: document.getElementById('venueImageFallback'),
    facilityImageFallbackIcon: document.getElementById('venueImageFallbackIcon'),
    sportBadge: document.getElementById('sportBadge'),
    sportIcon: document.getElementById('sportBadgeIcon'),
    sportText: document.getElementById('sportBadgeText'),
    facilityName: document.getElementById('venueName'),
    facilityDescription: document.getElementById('venueSubName'),
    facilityAddress: document.getElementById('venueAddress'),
    mapLink: document.getElementById('venueMapLink'),
    courtName: document.getElementById('displayCourtNumber'),
    matchDate: document.getElementById('displayMatchDate'),
    matchTime: document.getElementById('displayMatchTime'),
    hotline: document.getElementById('venueHotline'),
    qrContent: document.getElementById('ticketQrContent'),
    qrImage: document.getElementById('qrCodeImage'),
    qrSubText: document.getElementById('qrSubText'),
    ticketQrRetry: document.getElementById('ticketQrRetry'),
    qrMessage: document.getElementById('ticketMessage'),
    ticketStateMessage: document.getElementById('ticketStateMessage'),
    ticketStatus: document.getElementById('ticketStatusLabel'),
    paymentTotal: document.getElementById('priceCourtTotal'),
    paymentGrandTotal: document.getElementById('priceFinalTotal'),
    paymentPaid: document.getElementById('priceDepositPaid'),
    paymentRemaining: document.getElementById('priceRemaining'),
    paymentRefunded: document.getElementById('priceRefunded'),
    paymentStatus: document.getElementById('paymentStatusSubtext'),
    paymentMethod: document.getElementById('paymentMethodText'),
    transactionId: document.getElementById('displayTransactionId'),
    transactionRow: document.getElementById('paymentTransactionRow'),
    continuePayment: document.getElementById('continuePayment'),
    openTicket: document.getElementById('openTicket'),
    matchmakingSub: document.getElementById('matchmakingSub'),
    matchSoon: document.getElementById('matchSoon'),
    matchCriteriaLabel: document.getElementById('matchCriteriaLabel'),
    matchCriteriaSummary: document.getElementById('matchCriteriaSummary'),
    matchRelaxedChip: document.getElementById('matchRelaxedChip'),
    matchRelaxedFormat: document.getElementById('matchRelaxedFormat'),
    matchRelaxedNote: document.getElementById('matchRelaxedNote'),
    matchAutoRelaxControl: document.getElementById('matchAutoRelaxControl'),
    matchAutoRelaxToggle: document.getElementById('matchAutoRelaxToggle'),
    matchDeadline: document.getElementById('matchDeadline'),
    matchRelaxDeadline: document.getElementById('matchRelaxDeadline'),
    matchOpponent: document.getElementById('matchOpponent'),
    matchOpponentAvatar: document.getElementById('matchOpponentAvatar'),
    matchMessageDetail: document.getElementById('matchMessageDetail'),
    matchCode: document.getElementById('matchCode'),
    matchContribution: document.getElementById('matchContribution'),
    matchCancelledText: document.getElementById('matchStateCancelledText'),
    matchMessage: document.getElementById('matchMessage'),
    matchRetry: document.getElementById('matchRetry'),
    matchOpen: document.getElementById('btnMatchOpen'),
    matchRelax: document.getElementById('btnMatchRelax'),
    matchCancel: document.getElementById('btnMatchCancel'),
    radarStatusLive: document.getElementById('radarStatusLive'),
    radarStatus: document.getElementById('radarStatus'),
    radarCountdown: document.getElementById('radarCountdown'),
    radarCriteria: document.getElementById('radarCriteria'),
    radarOpponent: document.getElementById('radarOpponent'),
    radarSchedule: document.getElementById('radarSchedule'),
    radarCodeRow: document.getElementById('radarCodeRow'),
    radarCode: document.getElementById('radarCode'),
    radarError: document.getElementById('radarError'),
    radarReason: document.getElementById('radarReason'),
    radarOpponentLink: document.getElementById('radarOpponentLink'),
    radarRetry: document.getElementById('radarRetry'),
    cancelAction: document.getElementById('btnOpenCancelFlow'),
    cancelResult: document.getElementById('cancel-result-message')
  };
  let countdownTimer = null;
  let pollTimer = null;
  let loadingRequest = false;
  let transactionReferenceKey = null;
  let transactionReferencePromise = null;
  let refreshAfterCurrentRequest = false;
  let activeMatchRequestId = null;
  let activeBooking = null;
  let matchCountdownTimer = null;
  let matchCountdownRefreshRequested = false;
  const facilityCache = new Map();
  const cancellationDialog = window.SportBookingCancellationDialog.initialize({
    onCancelled: async (_result, message) => {
      elements.cancelResult.textContent = message;
      elements.cancelResult.hidden = !message;
      await loadBooking({ quiet: true, forceRefresh: true });
    }
  });
  const backTarget = window.SportBookingBackNav.resolveBackTarget(
    window.location.search,
    document.referrer,
    window.location.origin
  );
  const backText = window.SportBookingBackNav.backLabel(backTarget);

  for (const button of document.querySelectorAll('[data-back-button]')) {
    button.querySelector('[data-back-label]').textContent = backText;
    button.addEventListener('click', () => window.location.assign(backTarget));
  }

  function formatMoney(value) {
    if (value === null || value === undefined || value === '') return '--';
    return window.SportBookingTicketData.formatMoney(value);
  }

  function formatDate(value) {
    const dateText = String(value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
      throw new TypeError('Ngày trong đơn đặt sân không hợp lệ.');
    }
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(new Date(`${dateText}T12:00:00+07:00`));
  }

  function formatTime(value) {
    const match = /^(\d{2}:\d{2})(?::\d{2})?$/.exec(String(value || ''));
    if (!match) throw new TypeError('Khung giờ trong đơn đặt sân không hợp lệ.');
    return match[1];
  }

  function setText(node, value) {
    if (!node) return;
    node.textContent = value == null || value === '' ? '--' : String(value);
  }

  function statusClass(code) {
    if (code === 'PENDING') return 'bg-orange-100 text-secondary';
    if (code === 'EXPIRED' || code === 'CANCELLED') return 'bg-gray-100 text-on-surface-variant';
    if (code === 'COMPLETED') return 'bg-blue-100 text-tertiary';
    if (code === 'UPCOMING' || code === 'IN_PROGRESS') return 'bg-emerald-100 text-primary';
    throw new TypeError('Trạng thái hiển thị của đơn đặt sân không hợp lệ.');
  }

  function sportPresentation(value) {
    const sport = String(value || '').toUpperCase();
    if (sport === 'FOOTBALL_MINI') return { label: 'Bóng đá mini', icon: 'sports_soccer' };
    if (sport === 'BADMINTON') return { label: 'Cầu lông', icon: 'sports' };
    if (sport === 'PICKLEBALL') return { label: 'Pickleball', icon: 'sports' };
    return { label: '--', icon: 'sports' };
  }

  function setExternalLink(link, value) {
    if (!value) {
      link.hidden = true;
      link.removeAttribute('href');
      return;
    }
    const url = new URL(String(value), window.location.origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      link.hidden = true;
      link.removeAttribute('href');
      return;
    }
    link.href = url.href;
    link.hidden = false;
  }

  function renderFacility(booking, facility) {
    const firstSlot = booking.slots[0];
    const sport = sportPresentation(firstSlot.sport_type);
    setText(elements.facilityName, facility?.name || firstSlot.facility_name);
    setText(elements.facilityDescription, facility?.description || sport.label);
    setText(elements.facilityAddress, facility?.address);
    setText(elements.courtName, firstSlot.court_name);
    setText(elements.matchDate, booking.slots.map((slot) => formatDate(slot.service_date))
      .filter((date, index, dates) => dates.indexOf(date) === index)
      .join(' – '));
    setText(elements.matchTime, booking.slots.map((slot) =>
      `${formatTime(slot.starts_at)} – ${formatTime(slot.ends_at)}`
    ).join(', '));

    setText(elements.sportText, sport.label);
    window.SportBookingIcons.setIcon(elements.sportIcon, sport.icon);
    const imagePresentation = window.SportBookingDetailState.getVenueImagePresentation(
      facility?.image_url,
      firstSlot.sport_type
    );
    if (imagePresentation.useImage) {
      elements.facilityImage.src = facility.image_url;
      elements.facilityImage.alt = facility.name || firstSlot.facility_name || 'Sân thể thao';
      elements.facilityImage.hidden = false;
      elements.facilityImageFallback.hidden = true;
    } else {
      elements.facilityImage.removeAttribute('src');
      elements.facilityImage.hidden = true;
      window.SportBookingIcons.setIcon(elements.facilityImageFallbackIcon, imagePresentation.icon);
      elements.facilityImageFallback.hidden = false;
    }

    setExternalLink(elements.mapLink, facility?.map_url);
    if (facility?.hotline) {
      elements.hotline.href = `tel:${String(facility.hotline).replace(/[^\d+]/g, '')}`;
      setText(elements.hotline, facility.hotline);
      elements.hotline.hidden = false;
    } else {
      elements.hotline.removeAttribute('href');
      elements.hotline.hidden = false;
      setText(elements.hotline, '--');
    }
  }

  function renderPayment(booking) {
    const summary = window.SportBookingPaymentSummary.buildPaymentSummary(booking);
    setText(elements.paymentTotal, formatMoney(summary.totalAmount));
    setText(elements.paymentGrandTotal, formatMoney(summary.totalAmount));
    setText(elements.paymentPaid, formatMoney(summary.paidAmount));
    setText(elements.paymentRemaining, formatMoney(summary.remainingAmount));
    setText(elements.paymentRefunded, formatMoney(summary.refundedAmount));
    setText(elements.paymentStatus, summary.status);
    elements.paymentStatus.className =
      `inline-flex w-fit rounded-full px-2 py-1 text-xs font-bold ${summary.statusClass}`;
    setText(elements.paymentMethod, summary.paymentMethod);
    loadTransactionReference(booking);
  }

  function loadTransactionReference(booking) {
    const payment = booking.payment || {};
    const key = [
      booking.booking_id,
      payment.status,
      payment.paid_amount,
      payment.refunded_amount
    ].join(':');
    if (transactionReferenceKey === key
        && (transactionReferencePromise || elements.transactionId.textContent !== '')) return;
    transactionReferenceKey = key;
    elements.transactionRow.hidden = true;
    setText(elements.transactionId, '');
    if (typeof window.SportBookingApi?.getPayments !== 'function') {
      transactionReferencePromise = null;
      return;
    }
    transactionReferencePromise = Promise.resolve()
      .then(() => window.SportBookingApi.getPayments(booking.booking_id))
      .then((result) => {
        if (transactionReferenceKey !== key) return;
        const attempts = Array.isArray(result?.attempts) ? result.attempts : [];
        const reference = attempts
          .filter((attempt) => attempt.result === 'SUCCEEDED')
          .sort((left, right) => Number(right.attempt_no) - Number(left.attempt_no))
          .map((attempt) => String(attempt.provider_reference || '').trim())
          .find(Boolean);
        if (reference) {
          setText(elements.transactionId, reference);
          elements.transactionRow.hidden = false;
        } else {
          setText(elements.transactionId, '');
          elements.transactionRow.hidden = true;
        }
      })
      .catch((error) => {
        if (transactionReferenceKey !== key) return;
        window.console?.warn('Không tải được mã giao dịch của đơn đặt sân.', {
          code: error?.code || 'PAYMENT_REFERENCE_LOAD_FAILED',
          status: Number(error?.status) || 0
        });
        setText(elements.transactionId, '');
        elements.transactionRow.hidden = true;
      })
      .finally(() => {
        if (transactionReferenceKey === key) transactionReferencePromise = null;
      });
  }

  function formatMatchDeadline(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '--';
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      dateStyle: 'short',
      timeStyle: 'short'
    }).format(date);
  }

  function startMatchCountdown(element, deadlineValue, serverTimeValue) {
    if (matchCountdownTimer) window.clearInterval(matchCountdownTimer);
    const deadline = new Date(deadlineValue).getTime();
    const serverTime = new Date(serverTimeValue).getTime();
    if (!Number.isFinite(deadline) || !Number.isFinite(serverTime)) return;
    const renderedAt = Date.now();
    const update = () => {
      const remaining = deadline - (serverTime + (Date.now() - renderedAt));
      if (remaining <= 0) {
        element.textContent = 'Đã hết thời gian';
        window.clearInterval(matchCountdownTimer);
        matchCountdownTimer = null;
        if (!matchCountdownRefreshRequested) {
          matchCountdownRefreshRequested = true;
          loadBooking({ quiet: true, forceRefresh: true });
        }
        return;
      }
      element.textContent = MatchFormat.formatCountdownClock(remaining);
    };
    update();
    matchCountdownTimer = window.setInterval(update, 1000);
  }

  function showMatchPanel(id) {
    for (const panel of document.querySelectorAll('#matchmakingSection [id^="matchState"]')) {
      panel.hidden = panel.id !== id;
    }
  }

  function renderMatchmaking(booking) {
    const view = MatchViewModel.getBookingMatchViewModel(booking);
    const matchRequest = view.request;
    activeBooking = booking;
    elements.matchMessage.hidden = true;
    elements.matchRetry.hidden = true;
    elements.matchOpen.hidden = true;
    elements.matchRelax.hidden = true;
    elements.matchCancel.hidden = true;
    elements.radarStatusLive.hidden = true;
    elements.radarError.hidden = true;
    elements.radarReason.hidden = true;
    elements.radarRetry.hidden = true;
    elements.radarCodeRow.hidden = true;
    elements.radarOpponentLink.hidden = true;
    elements.radarOpponentLink.href = '#';
    elements.matchOpponentAvatar.hidden = true;
    elements.matchCriteriaLabel.hidden = false;
    elements.matchCriteriaSummary.hidden = false;
    elements.matchRelaxedChip.hidden = true;
    elements.matchRelaxedFormat.hidden = true;
    elements.matchRelaxedNote.hidden = true;
    elements.matchAutoRelaxControl.hidden = true;
    elements.matchAutoRelaxToggle.checked = false;
    matchCountdownRefreshRequested = false;
    elements.matchOpen.disabled = false;
    elements.matchRelax.disabled = false;
    elements.matchCancel.disabled = false;
    setText(elements.matchmakingSub, 'Trạng thái ghép đối được cập nhật tự động.');
    setText(elements.radarStatus, 'Chưa có yêu cầu');
    setText(elements.radarCountdown, '--:--');
    setText(elements.radarCriteria, '--');
    setText(elements.radarOpponent, '--');
    setText(elements.radarSchedule, '--');
    setText(elements.radarCode, '--');
    if (matchCountdownTimer) window.clearInterval(matchCountdownTimer);
    matchCountdownTimer = null;
    activeMatchRequestId = matchRequest?.id || null;

    const slots = Array.isArray(booking.slots) ? booking.slots : [];
    if (slots.length > 0) {
      setText(elements.radarSchedule, slots.map((slot) => (
        `${MatchFormat.formatDateVi(slot.service_date)} · ${
          MatchFormat.formatTimeRange(slot.starts_at, slot.ends_at)
        }`
      )).join(', '));
    }

    if (['lead-time', 'schema-error', 'error'].includes(view.state)) {
      const error = {
        code: matchRequest.creation_error,
        details: { min_lead_minutes: view.minLeadMinutes }
      };
      const message = window.SportBookingMatchmakingApi.getUserFacingErrorMessage(
        error,
        view.minLeadMinutes
      );
      setText(elements.matchSoon, view.state === 'lead-time'
        ? 'Chưa đủ thời gian'
        : view.state === 'schema-error'
          ? 'Hệ thống tìm đối đang được cập nhật'
          : 'Không tải được thông tin tìm đối');
      setText(elements.radarStatus, 'Chưa thể cập nhật trạng thái');
      setText(elements.radarError, message);
      setText(elements.matchMessage, message);
      elements.radarError.hidden = false;
      elements.matchMessage.hidden = false;
      elements.radarRetry.hidden = !view.showRetry;
      elements.matchRetry.hidden = !view.showRetry;
      showMatchPanel('');
      return;
    }

    if (view.state === 'ready-to-open' || view.state === 'booking-not-ready' || view.state === 'unavailable') {
      const reason = view.reason || 'Chưa có yêu cầu';
      setText(elements.matchSoon, reason);
      setText(elements.radarStatus, view.canOpen ? 'Chưa mở tìm đối' : 'Chưa thể mở tìm đối');
      if (!view.canOpen) {
        setText(elements.radarReason, reason);
        elements.radarReason.hidden = false;
      }
      const preference = booking.match_preference;
      if (preference) {
        setText(elements.radarCriteria, [
          MatchFormat.modeLabel(preference.mode),
          preference.gender && preference.gender !== 'ANY'
            ? `Giới tính: ${MatchFormat.genderLabel(preference.gender)}` : null,
          preference.skill
            ? `${booking.slots?.[0]?.sport_type === 'FOOTBALL_MINI' ? 'Trình độ đội' : 'Trình độ'}: ${MatchFormat.levelLabel(preference.skill)}`
            : null,
          preference.format && booking.slots?.[0]?.sport_type !== 'FOOTBALL_MINI'
            ? `Thể thức: ${MatchFormat.formatLabel(preference.format)}` : null
        ].filter(Boolean).join(' · ') || '--');
      }
      showMatchPanel('');
      elements.matchOpen.hidden = !view.canOpen;
      return;
    }

    const criteria = view.criteriaLabel === 'Ngẫu nhiên'
      ? 'Ngẫu nhiên'
      : view.criteriaLabel === 'Đã nới lỏng tiêu chí'
        ? 'Đã nới lỏng tiêu chí'
        : [
          MatchFormat.modeLabel(matchRequest.search_mode),
          matchRequest.gender_criterion && matchRequest.gender_criterion !== 'ANY'
            ? `Giới tính: ${MatchFormat.genderLabel(matchRequest.gender_criterion)}` : null,
          matchRequest.skill_criterion
            ? `${matchRequest.slots?.[0]?.sport_type === 'FOOTBALL_MINI' ? 'Trình độ đội' : 'Trình độ'}: ${MatchFormat.levelLabel(matchRequest.skill_criterion)}` : null,
          matchRequest.format && matchRequest.slots?.[0]?.sport_type !== 'FOOTBALL_MINI'
            ? `Thể thức: ${MatchFormat.formatLabel(matchRequest.format)}` : null
        ].filter(Boolean).join(' · ');
    setText(elements.radarCriteria, criteria || '--');
    setText(elements.radarOpponent, view.state === 'MATCHED'
      ? MatchFormat.shortName(matchRequest.opponent?.full_name)
      : 'Chưa ghép được');
    if (matchRequest.status_reason) {
      setText(elements.radarReason, matchRequest.status_reason);
      elements.radarReason.hidden = false;
    }

    if (view.state === 'SEARCHING') {
      setText(elements.matchSoon, MatchFormat.statusLabel('SEARCHING'));
      setText(elements.radarStatus, 'ĐANG QUÉT TÌM KIẾM');
      elements.radarStatusLive.hidden = false;
      if (matchRequest.search_mode !== 'RANDOM' && Boolean(Number(matchRequest.relaxed))) {
        elements.matchCriteriaLabel.hidden = true;
        elements.matchCriteriaSummary.hidden = true;
        elements.matchRelaxedChip.hidden = false;
        const hasVisibleFormat = matchRequest.format
          && matchRequest.slots?.[0]?.sport_type !== 'FOOTBALL_MINI';
        elements.matchRelaxedFormat.hidden = !hasVisibleFormat;
        elements.matchRelaxedNote.hidden = false;
        if (hasVisibleFormat) {
          setText(
            elements.matchRelaxedFormat,
            `Thể thức: ${MatchFormat.formatLabel(matchRequest.format)}`
          );
        }
      } else {
        setText(elements.matchCriteriaSummary, criteria);
        elements.matchAutoRelaxControl.hidden = !(
          matchRequest.search_mode === 'CRITERIA'
          && Number(matchRequest.cycle_no) === 1
        );
        elements.matchAutoRelaxToggle.checked = Boolean(Number(matchRequest.auto_relax));
      }
      setText(elements.matchDeadline, `Chu kỳ hiện tại kết thúc lúc ${formatMatchDeadline(matchRequest.cycle_expires_at)}.`);
      startMatchCountdown(elements.radarCountdown, matchRequest.cycle_expires_at, matchRequest.server_time);
      showMatchPanel('matchStateFinding');
      elements.matchCancel.hidden = false;
      return;
    }
    if (view.state === 'WAITING_RELAX') {
      setText(elements.matchSoon, MatchFormat.statusLabel('WAITING_RELAX'));
      setText(elements.radarStatus, 'ĐANG CHỜ NỚI LỎNG TIÊU CHÍ');
      setText(elements.matchRelaxDeadline, `Có thể nới lỏng đến ${formatMatchDeadline(matchRequest.relax_decision_expires_at)}.`);
      startMatchCountdown(elements.radarCountdown, matchRequest.relax_decision_expires_at, matchRequest.server_time);
      showMatchPanel('matchStateWaiting');
      elements.matchRelax.hidden = false;
      elements.matchCancel.hidden = false;
      return;
    }
    if (view.state === 'MATCHED') {
      setText(elements.matchSoon, MatchFormat.statusLabel('MATCHED'));
      setText(elements.radarStatus, 'ĐÃ TÌM THẤY ĐỐI THỦ');
      if (matchRequest.id) {
        elements.radarOpponentLink.href =
          `/ghep-doi-thanh-cong.html?request_id=${encodeURIComponent(String(matchRequest.id))}`;
        elements.radarOpponentLink.hidden = false;
      }
      setText(elements.radarCode, matchRequest.match_code || '--');
      elements.radarCodeRow.hidden = false;
      setText(elements.matchOpponent, [
        MatchFormat.shortName(matchRequest.opponent?.full_name),
        matchRequest.opponent?.skill_level
          ? `${activeBooking?.slots?.[0]?.sport_type === 'FOOTBALL_MINI' ? 'Trình độ đội' : 'Trình độ'}: ${MatchFormat.levelLabel(matchRequest.opponent.skill_level)}`
          : null,
        matchRequest.opponent?.gender
          ? `Giới tính: ${MatchFormat.genderLabel(matchRequest.opponent.gender)}`
          : null
      ].filter(Boolean).join(' · '));
      window.SportBookingAvatar.renderAvatar(
        elements.matchOpponentAvatar,
        matchRequest.opponent?.full_name || 'Người chơi',
        matchRequest.opponent?.avatar_url
      );
      elements.matchOpponentAvatar.hidden = false;
      setText(elements.matchMessageDetail, matchRequest.message || 'Không có lời nhắn.');
      setText(elements.matchCode, matchRequest.match_code || '--');
      setText(elements.matchContribution, formatMoney(matchRequest.contribution_amount));
      showMatchPanel('matchStateMatched');
      return;
    }
    if (view.state === 'CANCELLED') {
      setText(elements.matchSoon, MatchFormat.statusLabel('CANCELLED'));
      setText(elements.radarStatus, 'ĐÃ HỦY YÊU CẦU');
      setText(elements.radarReason, view.cancellationReason);
      elements.radarReason.hidden = false;
      setText(elements.matchMessage, view.cancellationReason);
      elements.matchMessage.hidden = false;
      setText(elements.matchCancelledText, view.cancellationReason);
      showMatchPanel('matchStateCancelled');
      return;
    }
    if (view.state === 'EXPIRED') {
      setText(elements.matchSoon, MatchFormat.statusLabel('EXPIRED'));
      setText(elements.radarStatus, 'ĐÃ HẾT THỜI GIAN TÌM ĐỐI');
      setText(elements.radarReason,
        'Hết thời gian tìm đối mà chưa có người ghép. Đặt sân của bạn vẫn giữ nguyên.');
      elements.radarReason.hidden = false;
      showMatchPanel('matchStateExpired');
      return;
    }
    setText(elements.matchSoon, 'Không thể xác định trạng thái');
    setText(elements.radarStatus, 'Không thể xác định trạng thái');
    const message = 'Không tải được thông tin tìm đối';
    setText(elements.radarError, message);
    setText(elements.matchMessage, message);
    elements.radarError.hidden = false;
    elements.matchMessage.hidden = false;
    elements.radarRetry.hidden = false;
    elements.matchRetry.hidden = false;
    showMatchPanel('');
  }

  async function runMatchAction(button, action, loadingLabel = null, updateInPlace = false) {
    if (button.disabled) return;
    const originalLabel = button.textContent;
    button.disabled = true;
    if (loadingLabel) button.textContent = loadingLabel;
    elements.matchMessage.hidden = true;
    try {
      const result = await action();
      if (updateInPlace && result?.match_request && activeBooking) {
        activeBooking = {
          ...activeBooking,
          match_request: {
            ...result.match_request,
            server_time: result.server_time || result.match_request.server_time
          }
        };
        renderMatchmaking(activeBooking);
      } else {
        await loadBooking({ quiet: true, forceRefresh: true });
      }
    } catch (error) {
      setText(
        elements.matchMessage,
        window.SportBookingMatchmakingApi.getUserFacingErrorMessage(
          error,
          error?.details?.min_lead_minutes
        )
      );
      elements.matchMessage.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = originalLabel;
    }
  }

  elements.matchOpen.addEventListener('click', () => runMatchAction(
    elements.matchOpen,
    () => window.SportBookingMatchmakingApi.openForBooking(bookingId),
    'Đang gửi yêu cầu...',
    true
  ));
  elements.matchRelax.addEventListener('click', () => runMatchAction(
    elements.matchRelax,
    () => window.SportBookingMatchmakingApi.relaxRequest(activeMatchRequestId)
  ));
  elements.matchAutoRelaxToggle.addEventListener('change', async () => {
    if (!activeMatchRequestId || elements.matchAutoRelaxToggle.disabled) return;
    const enabled = elements.matchAutoRelaxToggle.checked;
    elements.matchAutoRelaxToggle.disabled = true;
    elements.matchMessage.hidden = true;
    try {
      await window.SportBookingMatchmakingApi.setAutoRelax(
        activeMatchRequestId,
        enabled
      );
      await loadBooking({ quiet: true, forceRefresh: true });
    } catch (error) {
      elements.matchAutoRelaxToggle.checked = !enabled;
      elements.matchMessage.textContent =
        window.SportBookingMatchmakingApi.getUserFacingErrorMessage(error);
      elements.matchMessage.hidden = false;
    } finally {
      elements.matchAutoRelaxToggle.disabled = false;
    }
  });
  elements.matchCancel.addEventListener('click', () => {
    if (!window.confirm('Hủy yêu cầu tìm đối? Booking và thanh toán sẽ không bị hủy.')) return;
    runMatchAction(elements.matchCancel, () => (
      window.SportBookingMatchmakingApi.cancelRequest(activeMatchRequestId)
    ));
  });

  function renderTicketAndActions(booking, presentation, facilityData) {
    const ticketPresentation = presentation.ticketPresentation;
    elements.qrContent.hidden = ticketPresentation.status !== 'valid';
    elements.qrImage.hidden = true;
    elements.qrImage.removeAttribute('src');
    elements.ticketQrRetry.hidden = true;
    elements.ticketStateMessage.hidden = true;
    elements.pendingNotice.hidden = presentation.action !== 'continue-payment';
    elements.continuePayment.hidden = presentation.action !== 'continue-payment';
    elements.openTicket.hidden = presentation.action !== 'view-ticket';
    renderMatchmaking(booking);
    activeMatchRequestId = booking.match_request?.id || null;

    if (presentation.action === 'continue-payment') {
      elements.continuePayment.href = presentation.href;
      elements.ticketStatus.textContent = 'CHƯA PHÁT HÀNH';
      elements.qrMessage.textContent = 'Đơn đang chờ thanh toán; không hiển thị mã QR.';
      elements.ticketStateMessage.textContent = 'Vé điện tử sẽ được phát hành sau khi thanh toán thành công.';
      elements.ticketStateMessage.hidden = false;
      startCountdown(presentation.remainingSeconds);
      return;
    }

    window.clearInterval(countdownTimer);
    elements.pendingNotice.hidden = true;
    if (ticketPresentation.status === 'valid') {
      elements.ticketStatus.textContent = 'ĐÃ PHÁT HÀNH';
      elements.qrMessage.textContent = 'Xuất trình mã QR này cho nhân viên sân.';
      elements.openTicket.href = presentation.href;
      try {
        const payload = window.SportBookingTicketData.buildTicketQrPayload(booking, facilityData);
        const svg = window.SportBookingQRCode.toSvg(payload);
        elements.qrImage.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        elements.qrImage.hidden = false;
        elements.qrSubText.textContent = 'Mã QR vé điện tử.';
      } catch (error) {
        console.error('Không thể tạo mã QR cho vé đặt sân.', error);
        elements.qrImage.hidden = true;
        elements.qrImage.removeAttribute('src');
        elements.qrSubText.textContent =
          'Không thể hiển thị mã QR lúc này. Vui lòng tải lại trang.';
        elements.ticketQrRetry.hidden = false;
      }
    } else if (ticketPresentation.status === 'invalid') {
      elements.ticketStatus.textContent = 'VÉ ĐÃ VÔ HIỆU';
      elements.ticketStateMessage.textContent = ticketPresentation.reason;
      elements.ticketStateMessage.hidden = false;
    } else {
      elements.ticketStatus.textContent = 'CHƯA PHÁT HÀNH';
      elements.ticketStateMessage.textContent = 'Đơn đặt sân này chưa có vé điện tử.';
      elements.ticketStateMessage.hidden = false;
    }
  }

  function startCountdown(seconds) {
    window.clearInterval(countdownTimer);
    let remaining = Math.max(0, Math.floor(Number(seconds) || 0));
    let lastTick = Date.now();
    const update = () => {
      elements.remaining.textContent = state.formatCountdown(remaining);
      if (remaining === 0) loadBooking({ quiet: true });
    };
    update();
    countdownTimer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = Math.floor((now - lastTick) / 1000);
      if (elapsed < 1) return;
      lastTick += elapsed * 1000;
      remaining = Math.max(0, remaining - elapsed);
      elements.remaining.textContent = state.formatCountdown(remaining);
      if (remaining === 0) {
        window.clearInterval(countdownTimer);
        loadBooking({ quiet: true });
      }
    }, 250);
  }

  async function getFacility(facilityId) {
    const key = String(facilityId || '');
    if (!key) return null;
    if (!facilityCache.has(key)) {
      const request = window.SportBookingApi.getFacility(key).catch((error) => {
        if (error?.status === 404) return null;
        facilityCache.delete(key);
        throw error;
      });
      facilityCache.set(key, request);
    }
    return facilityCache.get(key);
  }

  function startPolling() {
    if (document.hidden || pollTimer || elements.content.hidden) return;
    pollTimer = window.setInterval(() => loadBooking({ quiet: true }), 5000);
  }

  function stopPolling() {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }

  function renderBooking(booking, facilityData) {
    const presentation = state.getBookingPresentation(
      booking,
      `${window.location.pathname}${window.location.search}`
    );
    if (!Array.isArray(booking.slots) || booking.slots.length === 0) {
      throw new TypeError('Đơn đặt sân không có khung giờ.');
    }

    setText(elements.heading, `Đơn đặt sân ${booking.booking_code}`);
    elements.statusBadge.className = `inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-bold shadow-sm ${statusClass(booking.display_status_code)}`;
    setText(elements.statusText, presentation.label);
    window.SportBookingIcons.setIcon(elements.statusIcon, booking.display_status_code === 'PENDING'
      ? 'timer'
      : booking.display_status_code === 'CANCELLED' || booking.display_status_code === 'EXPIRED'
        ? 'event_busy'
        : booking.display_status_code === 'COMPLETED' ? 'check_circle' : 'verified');
    setText(elements.orderTime, window.SportBookingFormat.formatVietnamDateTime(booking.created_at));
    renderFacility(booking, facilityData?.facility);
    renderPayment(booking);
    renderTicketAndActions(booking, presentation, facilityData);
    elements.cancelAction.hidden = !state.canCancelBooking(booking);
    if (!elements.cancelAction.hidden) {
      elements.cancelAction.disabled = false;
      elements.cancelAction.classList.remove('cursor-not-allowed', 'opacity-60');
      elements.cancelAction.classList.add('cursor-pointer');
    } else {
      elements.cancelAction.disabled = true;
    }
    elements.loading.hidden = true;
    elements.error.hidden = true;
    elements.content.hidden = false;
  }

  function showError(error) {
    console.error('Không thể tải chi tiết đơn đặt sân.', error);
    const view = state.getBookingErrorView(error?.status);
    if (view.action === 'login') {
      const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      window.location.assign(`/dang-nhap.html?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }
    window.clearInterval(countdownTimer);
    stopPolling();
    elements.loading.hidden = true;
    elements.content.hidden = true;
    elements.errorTitle.textContent = view.title;
    elements.errorMessage.textContent = view.action === 'not-found'
      ? ''
      : getUserFacingErrorMessage(error);
    elements.retry.hidden = !view.showRetry;
    elements.error.hidden = false;
  }

  function getUserFacingErrorMessage(error) {
    if (error?.status === 403) return 'Bạn không có quyền xem đơn đặt sân này.';
    if (error?.status === 409) return 'Trạng thái đơn đặt sân đã thay đổi. Vui lòng tải lại trang.';
    if (error?.status === 429) return 'Hệ thống đang xử lý nhiều yêu cầu. Vui lòng thử lại sau.';
    if (Number(error?.status) >= 500) {
      return 'Hệ thống đang gặp sự cố khi tải đơn đặt sân. Vui lòng thử lại sau.';
    }
    if (error?.status) return 'Không thể tải thông tin đơn đặt sân. Vui lòng thử lại.';
    if (error?.name === 'TypeError') {
      return 'Không thể hiển thị thông tin đơn đặt sân. Vui lòng tải lại trang.';
    }
    return 'Không thể kết nối để tải đơn đặt sân. Vui lòng kiểm tra kết nối và thử lại.';
  }

  async function loadBooking({ quiet = false, forceRefresh = false } = {}) {
    if (loadingRequest) {
      if (forceRefresh) refreshAfterCurrentRequest = true;
      return;
    }
    loadingRequest = true;
    if (!quiet) {
      elements.loading.hidden = false;
      elements.error.hidden = true;
      elements.content.hidden = true;
    }
    if (!bookingId || !/^[1-9]\d*$/.test(bookingId)) {
      showError({ status: 404 });
      loadingRequest = false;
      return;
    }
    try {
      const booking = await window.SportBookingApi.getBooking(bookingId);
      if (!booking) return;
      const facilityId = booking.slots?.[0]?.facility_id;
      const facilityData = await getFacility(facilityId);
      if (!booking) return;
      renderBooking(booking, facilityData);
      startPolling();
    } catch (error) {
      showError(error);
    } finally {
      loadingRequest = false;
      if (refreshAfterCurrentRequest) {
        refreshAfterCurrentRequest = false;
        await loadBooking({ quiet: true });
      }
    }
  }

  elements.retry.addEventListener('click', () => loadBooking());
  elements.matchRetry.addEventListener('click', () => loadBooking({ quiet: true, forceRefresh: true }));
  elements.radarRetry.addEventListener('click', () => loadBooking({ quiet: true, forceRefresh: true }));
  elements.ticketQrRetry.addEventListener('click', () => window.location.reload());
  elements.cancelAction.addEventListener('click', () => cancellationDialog.open(bookingId));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopPolling();
      return;
    }
    startPolling();
    if (!elements.content.hidden) loadBooking({ quiet: true, forceRefresh: true });
  });
  loadBooking();
})();
