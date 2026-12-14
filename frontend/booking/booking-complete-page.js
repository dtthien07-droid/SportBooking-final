'use strict';

(() => {
  const MatchFormat = window.SportBookingMatchmakingFormat;
  const bookingId = new URLSearchParams(window.location.search).get('booking_id');
  const loading = document.getElementById('ticketLoading');
  const errorPanel = document.getElementById('ticketError');
  const errorMessage = document.getElementById('ticketErrorMessage');
  const retryButton = document.getElementById('ticketRetry');
  const main = document.querySelector('main');
  let radarTimer = null;
  let radarCountdownTimer = null;
  let radarDeadlineMs = null;

  function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value == null || value === '' ? '—' : String(value);
  }

  function showError(message) {
    loading.hidden = true;
    main.hidden = true;
    errorMessage.textContent = message;
    errorPanel.hidden = false;
  }

  function formatCountdown(milliseconds) {
    return MatchFormat.formatCountdownClock(milliseconds);
  }

  function parseBackendTime(value) {
    if (!value) return null;
    const text = String(value);
    const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(text);
    if (match) {
      const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(text);
      const local = new Date(`${match[1]}T${match[2]}${hasTimezone ? 'Z' : '+07:00'}`);
      return Number.isNaN(local.getTime()) ? null : local.getTime();
    }
    const direct = new Date(text);
    if (!Number.isNaN(direct.getTime())) return direct.getTime();
    return null;
  }

  function renderMatchCriteria(matchRequest) {
    if (!matchRequest) return 'Chưa chọn';
    const football = (matchRequest.slots?.[0]?.sport_type || matchRequest.sport_type)
      === 'FOOTBALL_MINI';
    const criteria = [
      MatchFormat.modeLabel(matchRequest.search_mode),
      matchRequest.gender_criterion && matchRequest.gender_criterion !== 'ANY'
        ? `Giới tính: ${MatchFormat.genderLabel(matchRequest.gender_criterion)}`
        : null,
      matchRequest.skill_criterion
        ? `${football ? 'Trình độ đội' : 'Trình độ'}: ${MatchFormat.levelLabel(matchRequest.skill_criterion)}`
        : null,
      matchRequest.format && !football
        ? `Thể thức: ${MatchFormat.formatLabel(matchRequest.format)}`
        : null
    ].filter(Boolean);
    return criteria.join(' · ');
  }

  function stopRadarCountdown() {
    if (radarCountdownTimer) window.clearInterval(radarCountdownTimer);
    radarCountdownTimer = null;
  }

  function startRadarCountdown(deadlineMs) {
    stopRadarCountdown();
    radarDeadlineMs = deadlineMs;
    const countdown = document.getElementById('radarCountdown');
    if (!countdown || !Number.isFinite(deadlineMs)) return;
    const update = () => {
      const remaining = radarDeadlineMs - Date.now();
      countdown.textContent = formatCountdown(remaining);
      if (remaining <= 0) {
        stopRadarCountdown();
        loadMatchRadar();
      }
    };
    update();
    radarCountdownTimer = window.setInterval(update, 1000);
  }

  function renderMatchRadar(matchRequest, booking) {
    const panel = document.getElementById('matchmakingRadar');
    if (!panel) return;
    const activeView = document.getElementById('radarActiveView');
    const status = document.getElementById('radarStatus');
    const countdown = document.getElementById('radarCountdown');
    const criteria = document.getElementById('radarCriteria');
    const opponent = document.getElementById('radarOpponent');
    const codeRow = document.getElementById('radarCodeRow');
    const code = document.getElementById('radarCode');
    const schedule = document.getElementById('radarSchedule');
    const cancel = document.getElementById('radarCancel');
    const live = document.getElementById('radarStatusLive');
    const error = document.getElementById('radarError');
    const reason = document.getElementById('radarReason');
    const retry = document.getElementById('radarRetry');
    const open = document.getElementById('radarOpen');
    const invite = document.getElementById('radarInvite');
    const sweep = document.getElementById('radarSweep');
    stopRadarCountdown();
    if (open) open.hidden = true;
    if (invite) invite.hidden = true;

    if (matchRequest?.creation_error) {
      panel.hidden = false;
      activeView.hidden = true;
      reason.hidden = true;
      error.hidden = false;
      error.textContent = window.SportBookingMatchmakingApi.getUserFacingErrorMessage({
        code: matchRequest.creation_error
      });
      return;
    }
    if (!matchRequest) {
      if (booking.match_preference && booking.status === 'CONFIRMED') {
        panel.hidden = false;
        error.hidden = true;
        activeView.hidden = true;
        open.hidden = false;
        invite.hidden = false;
        const leadMinutes = Number(window.SportBookingConfig?.minLeadMinutes);
        const firstSlot = booking.slots?.[0];
        const firstStart = firstSlot
          ? new Date(`${firstSlot.service_date}T${String(firstSlot.starts_at).slice(0, 8)}+07:00`).getTime()
          : NaN;
        const canOpen = Number.isFinite(leadMinutes)
          && Number.isFinite(firstStart)
          && firstStart - Date.now() >= leadMinutes * 60_000;
        open.disabled = !canOpen;
        reason.hidden = false;
        reason.textContent = canOpen
          ? 'Bạn có thể mở yêu cầu tìm đối.'
          : Number.isFinite(leadMinutes)
            ? `Chỉ bật tìm đối khi còn ít nhất ${window.SportBookingFormat.formatMatchLeadMinutes(leadMinutes)} trước giờ đá.`
            : 'Không thể tải cấu hình tìm đối. Vui lòng tải lại trang.';
      } else {
        panel.hidden = true;
      }
      return;
    }

    panel.hidden = false;
    error.hidden = true;
    error.textContent = '';
    reason.hidden = true;
    reason.textContent = '';
    retry.hidden = true;
    codeRow.hidden = true;
    setText('radarCriteria', renderMatchCriteria(matchRequest));
    setText('radarOpponent', 'Chưa ghép được');
    setText('radarSchedule', booking.slots?.map((slot) =>
      `${MatchFormat.formatDateVi(slot.service_date)} · ${
        MatchFormat.formatTimeRange(slot.starts_at, slot.ends_at)
      }`
    ).join(', ') || 'Chưa có dữ liệu');
    cancel.hidden = true;
    live.hidden = true;
    activeView.hidden = false;
    countdown.hidden = false;
    sweep.hidden = true;

    const matchStatus = matchRequest.effective_status || matchRequest.status;
    if (matchStatus === 'SEARCHING') {
      setText('radarStatus', 'ĐANG QUÉT TÌM KIẾM');
      live.hidden = false;
      sweep.hidden = false;
      cancel.hidden = false;
      const deadline = parseBackendTime(matchRequest.cycle_expires_at);
      startRadarCountdown(deadline);
      return;
    }
    if (matchStatus === 'WAITING_RELAX') {
      setText('radarStatus', 'ĐANG CHỜ NỚI LỎNG TIÊU CHÍ');
      live.hidden = false;
      cancel.hidden = false;
      const deadline = parseBackendTime(matchRequest.relax_decision_expires_at);
      startRadarCountdown(deadline);
      return;
    }
    if (matchStatus === 'MATCHED') {
      stopRadarCountdown();
      setText('radarStatus', 'ĐÃ TÌM THẤY ĐỐI THỦ');
      setText('radarOpponent', matchRequest.opponent?.full_name || 'Người chơi đã ghép');
      setText('radarCode', matchRequest.match_code || '--');
      codeRow.hidden = false;
      countdown.hidden = true;
      cancel.hidden = true;
      return;
    }
    if (matchStatus === 'CANCELLED') {
      setText('radarStatus', 'YÊU CẦU TÌM ĐỐI ĐÃ DỪNG');
      countdown.hidden = true;
      cancel.hidden = true;
      activeView.hidden = false;
    } else {
      setText('radarStatus', matchStatus === 'EXPIRED'
        ? 'ĐÃ HẾT THỜI GIAN TÌM ĐỐI'
        : 'TRẠNG THÁI TÌM ĐỐI ĐANG ĐƯỢC CẬP NHẬT');
      countdown.hidden = true;
      cancel.hidden = true;
    }
    if (['CANCELLED', 'EXPIRED'].includes(matchStatus)) {
      reason.textContent = matchRequest.status_reason || 'Yêu cầu tìm đối không còn hiệu lực.';
      reason.hidden = false;
    }
  }

  async function loadMatchRadar() {
    if (!bookingId) return;
    try {
      const booking = await window.SportBookingApi.getBooking(bookingId);
      renderMatchRadar(booking.match_request, booking);
      const matchStatus = booking.match_request?.effective_status || booking.match_request?.status;
      if (!['SEARCHING', 'WAITING_RELAX'].includes(matchStatus)
          && radarTimer) {
        window.clearInterval(radarTimer);
        radarTimer = null;
      }
    } catch (error) {
      const panel = document.getElementById('matchmakingRadar');
      const radarError = document.getElementById('radarError');
      if (panel && radarError) {
        panel.hidden = false;
        radarError.textContent =
          window.SportBookingMatchmakingApi.getUserFacingErrorMessage(error);
        radarError.hidden = false;
        const retryButton = document.getElementById('radarRetry');
        if (retryButton) retryButton.hidden = false;
      }
    }
  }

  function redirectToLogin() {
    const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.location.assign(`/dang-nhap.html?returnTo=${encodeURIComponent(returnTo)}`);
  }

  function resolveMapUrl(model) {
    if (model.mapUrl) {
      try {
        const url = new URL(model.mapUrl, window.location.origin);
        if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
      } catch {
        // An invalid map URL uses the address-based search link below.
      }
    }
    return `https://www.google.com/maps/search/?api=1&query=${
      encodeURIComponent(model.address || model.facilityName)
    }`;
  }

  function renderBooking(booking, userData, facilityData) {
    const model = window.SportBookingTicketData.buildTicketViewModel(
      booking,
      userData,
      facilityData
    );
    const payment = booking.payment || {};
    const openTicket = document.getElementById('openTicket');
    const ticketQrLink = document.getElementById('ticketQrLink');
    const qrPanel = document.getElementById('bookingQrPanel');
    const bookingDetail = document.getElementById('bookingDetailLink');
    const fromPath = `${window.location.pathname}${window.location.search}`;
    renderMatchRadar(booking.match_request, booking);
    const radarCancel = document.getElementById('radarCancel');
    if (radarCancel) {
      radarCancel.onclick = async () => {
        if (!booking.match_request?.id || radarCancel.disabled) return;
        radarCancel.disabled = true;
        try {
          await window.SportBookingMatchmakingApi.cancelRequest(booking.match_request.id);
          await loadMatchRadar();
        } catch (error) {
          const radarError = document.getElementById('radarError');
          radarError.textContent =
            window.SportBookingMatchmakingApi.getUserFacingErrorMessage(error);
          radarError.hidden = false;
        } finally {
          radarCancel.disabled = false;
        }
        const radarOpen = document.getElementById('radarOpen');
        if (radarOpen) {
          radarOpen.onclick = async () => {
            if (radarOpen.disabled) return;
            radarOpen.disabled = true;
            try {
              await window.SportBookingMatchmakingApi.openForBooking(booking.booking_id);
              await loadMatchRadar();
            } catch (openError) {
              const radarError = document.getElementById('radarError');
              if (radarError) {
                radarError.textContent =
                  window.SportBookingMatchmakingApi.getUserFacingErrorMessage(openError);
                radarError.hidden = false;
              }
            } finally {
              radarOpen.disabled = false;
            }
          };
        }
        const radarInvite = document.getElementById('radarInvite');
        if (radarInvite) {
          radarInvite.onclick = async () => {
            const url = `${window.location.origin}/dat-san.html`;
            if (navigator.share) {
              await navigator.share({ title: 'SportBooking', text: 'Mời bạn cùng đặt sân và ghép đối.', url });
            } else if (navigator.clipboard) {
              await navigator.clipboard.writeText(url);
              radarInvite.textContent = 'Đã sao chép liên kết';
            }
          };
        }
      };
    }
    const radarRetry = document.getElementById('radarRetry');
    if (radarRetry) radarRetry.onclick = loadMatchRadar;
    const matchStatus = booking.match_request?.effective_status || booking.match_request?.status;
    if (['SEARCHING', 'WAITING_RELAX'].includes(matchStatus)) {
      if (radarTimer) window.clearInterval(radarTimer);
      radarTimer = window.setInterval(loadMatchRadar, 5000);
    } else if (radarTimer) {
      window.clearInterval(radarTimer);
      radarTimer = null;
    }

    setText('bookingIdText', `#${model.bookingCode}`);
    setText('ticketFacilityName', model.facilityName);
    setText('ticketAddress', model.address || 'Chưa có địa chỉ');
    setText('ticketAddressMap', model.address || 'Chưa có địa chỉ');
    setText('ticketStatus', model.statusLabel);
    setText('ticketCourtName', `${model.courtName} · ${model.sportName}`);
    setText('displayMatchSlot', model.timeRange);
    setText('displayMatchDayOfWeek', model.date.weekday);
    setText('displayMatchDate', model.date.label);
    setText('displayBookerName', model.bookerName);
    setText('displayBookerPhone', model.maskedPhone);
    setText('displayNotificationEmail', userData.user?.email || userData.email);
    setText('ticketTotalAmount', window.SportBookingTicketData.formatMoney(booking.total_amount));
    setText('ticketPaidAmount', window.SportBookingTicketData.formatMoney(payment.paid_amount || '0'));
    setText('ticketVenueAmount', window.SportBookingTicketData.formatMoney(
      booking.amount_due_at_venue || '0'
    ));

    const ticketUrl = window.SportBookingBackNav.buildTicketUrl(bookingId, fromPath);
    openTicket.href = ticketUrl;
    openTicket.hidden = false;
    bookingDetail.href = window.SportBookingBackNav.buildDetailUrl(bookingId, fromPath);
    if (booking.status === 'CONFIRMED') {
      document.getElementById('bookingQr').innerHTML = window.SportBookingQRCode.toSvg(
        model.qrPayload
      );
      ticketQrLink.href = ticketUrl;
      ticketQrLink.hidden = false;
      qrPanel.hidden = false;
    }
    const mapLink = document.getElementById('ticketMapLink');
    mapLink.href = resolveMapUrl(model);
    mapLink.target = '_blank';
    mapLink.rel = 'noopener noreferrer';
    const hotline = document.getElementById('ticketHotline');
    if (model.hotline) {
      hotline.href = `tel:${model.hotline}`;
      hotline.textContent = model.hotline;
    } else {
      hotline.removeAttribute('href');
      hotline.textContent = 'Chưa có thông tin';
    }

    document.getElementById('copyBtn').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(model.bookingCode);
        setText('copyFeedback', 'Đã chép!');
      } catch {
        setText('copyFeedback', 'Không thể sao chép.');
      }
    });

    if (window.SportBookingStepper) {
      window.SportBookingStepper.render(document.querySelector('[data-booking-stepper]'), 'complete');
    }
    loading.hidden = true;
    errorPanel.hidden = true;
    main.hidden = false;
  }

  async function loadBooking() {
    loading.hidden = false;
    errorPanel.hidden = true;
    main.hidden = true;
    if (!bookingId || !/^[1-9]\d*$/.test(bookingId)) {
      showError('Thiếu mã đơn đặt sân.');
      return;
    }
    try {
      await window.SportBookingHeaderReady;
      const booking = await window.SportBookingApi.getBooking(bookingId);
      if (!booking) return;
      if (booking.status === 'PENDING') {
        window.location.assign(`/thanh-toan.html?booking_id=${encodeURIComponent(bookingId)}`);
        return;
      }
      if (booking.status === 'CANCELLED' || booking.status === 'EXPIRED') {
        showError('Đơn không còn hiệu lực');
        return;
      }
      const facilityId = booking.slots?.[0]?.facility_id;
      const facilityRequest = facilityId
        ? window.SportBookingApi.getFacility(facilityId).catch((error) => {
          if (error?.status === 404) return null;
          throw error;
        })
        : Promise.resolve(null);
      const [userData, facilityData] = await Promise.all([
        window.SportBookingApi.getCurrentUser(),
        facilityRequest
      ]);
      if (!userData) return;
      renderBooking(booking, userData, facilityData);
    } catch (error) {
      if (error?.status === 401) {
        redirectToLogin();
      } else if (error?.status === 403 || error?.status === 404) {
        showError('Không tìm thấy đơn');
      } else {
        showError(error?.message || 'Không thể tải thông tin đơn. Vui lòng thử lại.');
      }
    }
  }

  retryButton.addEventListener('click', () => {
    loadBooking().catch((error) => showError(error.message || 'Không thể tải thông tin đơn.'));
  });
  loadBooking().catch((error) => showError(error.message || 'Không thể tải thông tin đơn.'));
})();
