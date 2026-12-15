'use strict';

(() => {
  const requestId = new URLSearchParams(window.location.search).get('request_id');
  const loading = document.getElementById('matchResultLoading');
  const error = document.getElementById('matchResultError');
  const retry = document.getElementById('matchResultRetry');
  const stateMessage = document.getElementById('matchResultState');
  const eyebrow = document.getElementById('matchResultEyebrow');
  const content = document.getElementById('matchResultContent');
  const historyLink = document.getElementById('matchHistoryLink');

  function money(value) {
    if (!/^(0|[1-9]\d*)$/.test(String(value ?? ''))) return '0 đ';
    return `${new Intl.NumberFormat('vi-VN').format(BigInt(value))} đ`;
  }

  function showError(loadError) {
    const endpoint = window.SportBookingMatchmakingApi.endpointContract.find(
      (item) => item.name === 'getMatchResult'
    );
    window.SportBookingMatchmakingApi.logFailure(loadError, endpoint?.path);
    loading.hidden = true;
    eyebrow.textContent = 'Không thể tải thông tin';
    stateMessage.hidden = true;
    content.hidden = true;
    historyLink.hidden = true;
    error.textContent =
      window.SportBookingMatchmakingApi.getUserFacingErrorMessage(loadError);
    error.hidden = false;
    retry.hidden = false;
  }

  function showUnmatchedState(status) {
    const messages = {
      SEARCHING: 'Trận này chưa có người ghép.',
      WAITING_RELAX: 'Trận này chưa có người ghép.',
      EXPIRED: 'Trận này đã hết hạn.',
      CANCELLED: 'Trận này đã hủy.'
    };
    const message = messages[status];
    if (!message) return false;
    loading.hidden = true;
    eyebrow.textContent = 'Trạng thái tìm đối';
    error.hidden = true;
    retry.hidden = true;
    content.hidden = true;
    stateMessage.textContent = message;
    stateMessage.hidden = false;
    historyLink.hidden = false;
    return true;
  }

  async function loadResult() {
    eyebrow.textContent = 'Đang tải kết quả';
    loading.hidden = false;
    error.hidden = true;
    retry.hidden = true;
    stateMessage.hidden = true;
    content.hidden = true;
    historyLink.hidden = true;
    if (!requestId) {
      showError(new Error('Missing match request id.'));
      return;
    }

    try {
      const data = await window.SportBookingMatchmakingApi.getMatchResult(requestId);
      const request = data?.match_request;
      if (!request) {
        const missing = new Error('Match request data is missing.');
        missing.status = 404;
        missing.code = 'MATCH_REQUEST_NOT_FOUND';
        throw missing;
      }
      const status = request.effective_status || request.status;
      if (status !== 'MATCHED') {
        if (showUnmatchedState(status)) return;
        const invalidState = new Error('Unsupported match result state.');
        invalidState.code = 'INVALID_MATCH_RESULT_STATE';
        throw invalidState;
      }
      eyebrow.textContent = 'Ghép đối thành công';
      if (!request.opponent || !Array.isArray(request.slots) || request.slots.length === 0) {
        const incomplete = new Error('Match result data is incomplete.');
        incomplete.code = 'INVALID_MATCH_RESULT';
        throw incomplete;
      }
      const first = request.slots?.[0] || {};
      const football = first.sport_type === 'FOOTBALL_MINI';
      window.SportBookingAvatar.renderAvatar(
        document.getElementById('matchOpponentAvatar'),
        request.opponent.full_name || 'Người chơi',
        request.opponent.avatar_url
      );
      document.getElementById('matchOpponentName').textContent =
        window.SportBookingMatchmakingFormat.shortName(request.opponent?.full_name);
      document.getElementById('matchOpponentSkill').textContent =
        `${football ? 'Trình độ đội' : 'Trình độ'}: ${window.SportBookingMatchmakingFormat.levelLabel(request.opponent?.skill_level)}`;
      document.getElementById('matchOpponentGender').textContent =
        request.opponent?.gender
          ? `Giới tính: ${window.SportBookingMatchmakingFormat.genderLabel(request.opponent.gender)}`
          : '';
      document.getElementById('matchMessage').textContent = request.message || 'Không có lời nhắn.';
      const phone = typeof request.opponent?.phone === 'string'
        ? request.opponent.phone.trim()
        : '';
      const email = typeof request.opponent?.email === 'string'
        ? request.opponent.email.trim()
        : '';
      const contact = document.getElementById('matchOpponentContact');
      const phoneLink = document.getElementById('matchOpponentPhone');
      const emailLink = document.getElementById('matchOpponentEmail');
      phoneLink.hidden = !phone;
      emailLink.hidden = !email;
      if (phone) {
        phoneLink.textContent = phone;
        phoneLink.href = `tel:${phone.replace(/[^\d+]/g, '')}`;
      }
      if (email) {
        emailLink.textContent = email;
        emailLink.href = `mailto:${encodeURIComponent(email)}`;
      }
      contact.hidden = !phone && !email;
      const facilityName = String(first.facility_name || 'Cơ sở').trim();
      const courtName = String(first.court_name || 'Sân').trim();
      const venue = facilityName.toLocaleLowerCase('vi') === courtName.toLocaleLowerCase('vi')
        ? facilityName
        : `${facilityName} · ${courtName}`;
      document.getElementById('matchVenue').textContent = venue;
      document.getElementById('matchSchedule').textContent = (request.slots || []).map((slot) =>
        `${window.SportBookingMatchmakingFormat.formatDateVi(slot.service_date)} · ${
          window.SportBookingMatchmakingFormat.formatTimeRange(slot.starts_at, slot.ends_at)
        }`
      ).join(', ');
      const format = document.getElementById('matchFormat');
      const supportsFormat = ['BADMINTON', 'PICKLEBALL'].includes(
        String(first.sport_type || '').toUpperCase()
      );
      format.hidden = !supportsFormat || !request.format;
      format.textContent = format.hidden
        ? ''
        : `Thể thức: ${window.SportBookingMatchmakingFormat.formatLabel(request.format)}`;
      document.getElementById('matchCode').textContent = request.match_code || '--';
      document.getElementById('matchContribution').textContent =
        `Tiền đóng góp tại sân: ${money(request.contribution_amount)} · thanh toán trực tiếp`;
      loading.hidden = true;
      error.hidden = true;
      stateMessage.hidden = true;
      content.hidden = false;
      historyLink.hidden = false;
    } catch (loadError) {
      showError(loadError);
    }
  }

  retry.addEventListener('click', loadResult);
  loadResult();
})();
