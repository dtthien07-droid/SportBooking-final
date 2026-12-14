'use strict';

(() => {
  let modal = null;
  let requestId = null;
  let currentRequest = null;
  let previousActiveElement = null;
  let loading = null;
  let error = null;
  let content = null;
  let confirmButton = null;
  let participantKind = null;
  let teamSelection = null;
  let teamSkill = null;
  let teamGender = null;
  let teamStatus = null;
  let mode = 'confirm';
  let onJoinError = null;

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function money(value) {
    if (!/^(0|[1-9]\d*)$/.test(String(value ?? ''))) return '--';
    return `${new Intl.NumberFormat('vi-VN').format(BigInt(value))} đ`;
  }

  function buildModal() {
    modal = makeElement(
      'div',
      'fixed inset-0 z-[1100] hidden items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm'
    );
    modal.id = 'join-confirmation-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'join-confirmation-title');

    const panel = makeElement(
      'section',
      'relative max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl'
    );
    const header = makeElement('div', 'flex items-start justify-between gap-4');
    const heading = makeElement('div');
    heading.append(
      makeElement('p', 'text-xs font-bold uppercase tracking-wide text-emerald-700', 'Ghép đối tại sân'),
      makeElement('h2', 'mt-1 text-xl font-extrabold text-slate-900', 'Xác nhận xin ghép đối')
    );
    heading.children[1].id = 'join-confirmation-title';
    const close = makeElement(
      'button',
      'rounded-full px-3 py-2 text-xl text-slate-500 hover:bg-slate-100',
      '×'
    );
    close.type = 'button';
    close.setAttribute('aria-label', 'Đóng hộp thoại xác nhận xin ghép');
    header.append(heading, close);
    panel.append(header);

    loading = makeElement('p', 'mt-5 text-sm text-slate-600', 'Đang tải thông tin trận...');
    loading.setAttribute('role', 'status');
    panel.append(loading);

    error = makeElement(
      'p',
      'mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800'
    );
    error.setAttribute('role', 'alert');
    error.hidden = true;
    panel.append(error);

    content = makeElement('div', 'mt-5');
    content.hidden = true;
    const venue = makeElement('p', 'text-lg font-bold text-slate-900');
    const schedule = makeElement('p', 'mt-1 text-sm text-slate-600');
    const criteria = makeElement('p', 'mt-3 text-sm text-slate-700');
    const profile = makeElement(
      'p',
      'mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700'
    );
    const message = makeElement('p', 'mt-3 text-sm text-slate-600');
    const payment = makeElement(
      'div',
      'mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900'
    );
    payment.append(
      makeElement('p', 'font-bold', 'Số tiền thanh toán online: 0 đ (Miễn phí)'),
      makeElement('p', 'mt-1', 'Tiền đóng góp tại sân'),
      makeElement(
        'p',
        'mt-1',
        'Ghép đối được xác nhận ngay. Bạn tự thanh toán phần đóng góp trực tiếp tại sân.'
      )
    );
    const contribution = makeElement('p', 'mt-2 text-sm font-bold text-emerald-900');
    payment.append(contribution);
    content.append(venue, schedule, criteria);

    teamSelection = makeElement(
      'div',
      'mt-4 grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4'
    );
    teamSelection.hidden = true;
    const skillLabel = makeElement('label', 'block text-sm font-semibold text-slate-700', 'Trình độ đội');
    teamSkill = makeElement('select', 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2');
    teamSkill.setAttribute('aria-label', 'Trình độ đội');
    teamSkill.append(makeElement('option', '', 'Chọn trình độ đội'));
    teamSkill.children[0].value = '';
    for (const [value, label] of [
      ['BEGINNER', 'Mới chơi'],
      ['INTERMEDIATE', 'Trung bình'],
      ['GOOD', 'Khá']
    ]) {
      const option = makeElement('option', '', label);
      option.value = value;
      teamSkill.append(option);
    }
    skillLabel.append(teamSkill);

    const genderLabel = makeElement('label', 'block text-sm font-semibold text-slate-700', 'Đội nam/nữ');
    teamGender = makeElement('select', 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2');
    teamGender.setAttribute('aria-label', 'Đội nam/nữ');
    teamGender.append(makeElement('option', '', 'Chọn đội nam hoặc đội nữ'));
    teamGender.children[0].value = '';
    for (const [value, label] of [['MALE', 'Đội nam'], ['FEMALE', 'Đội nữ']]) {
      const option = makeElement('option', '', label);
      option.value = value;
      teamGender.append(option);
    }
    genderLabel.append(teamGender);
    teamStatus = makeElement('p', 'text-sm text-slate-700');
    teamStatus.setAttribute('role', 'status');
    teamSelection.append(skillLabel, genderLabel, teamStatus);

    content.append(teamSelection, profile, message, payment);

    const participantRow = makeElement('label', 'mt-4 block text-sm font-semibold text-slate-700');
    participantRow.textContent = 'Tham gia với vai trò';
    participantKind = makeElement('select', 'mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2');
    participantKind.setAttribute('aria-label', 'Tham gia với vai trò');
    participantRow.append(participantKind);
    content.append(participantRow);

    const reason = makeElement(
      'p',
      'mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900'
    );
    reason.hidden = true;
    content.append(reason);
    content.append(makeElement(
      'p',
      'mt-4 text-xs text-slate-600',
      'Khi ghép thành công, số điện thoại và email của bạn được chia sẻ với chủ trận'
    ));

    const actions = makeElement('div', 'mt-5 flex flex-col-reverse gap-3 sm:flex-row');
    const cancel = makeElement(
      'button',
      'rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-slate-700',
      'Quay lại'
    );
    cancel.type = 'button';
    confirmButton = makeElement(
      'button',
      'rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-400',
      'XÁC NHẬN XIN GHÉP ĐỐI'
    );
    confirmButton.type = 'button';
    actions.append(cancel, confirmButton);
    content.append(actions);
    panel.append(content);
    modal.append(panel);
    document.body.append(modal);

    close.addEventListener('click', closeModal);
    cancel.addEventListener('click', closeModal);
    modal.addEventListener('click', (event) => {
      if (event.target === modal) closeModal();
    });
    confirmButton.addEventListener('click', submitJoin);

    modal._elements = {
      heading: heading.children[1],
      venue,
      schedule,
      criteria,
      profile,
      message,
      contribution,
      reason,
      teamSelection
    };

    teamSkill.addEventListener('change', updateJoinEligibility);
    teamGender.addEventListener('change', updateJoinEligibility);
  }

  function formatServiceDate(serviceDate) {
    const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(serviceDate || ''));
    if (!dateParts) return serviceDate || '--';
    const date = new Date(Date.UTC(
      Number(dateParts[1]),
      Number(dateParts[2]) - 1,
      Number(dateParts[3])
    ));
    return new Intl.DateTimeFormat('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(date);
  }

  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    modal.classList.remove('flex');
    modal.classList.add('hidden');
    document.body.style.removeProperty('overflow');
    if (previousActiveElement?.focus) previousActiveElement.focus();
  }

  function openModal() {
    if (!modal) buildModal();
    previousActiveElement = document.activeElement;
    modal.hidden = false;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.style.overflow = 'hidden';
    confirmButton.focus();
  }

  function renderRequest(request) {
    const newRequest = !currentRequest || String(currentRequest.id) !== String(request.id);
    currentRequest = request;
    const firstSlot = request.slots?.[0] || {};
    const football = firstSlot.sport_type === 'FOOTBALL_MINI';
    const elements = modal._elements;
    if (newRequest) {
      teamSkill.value = '';
      teamGender.value = '';
    }
    const facilityName = String(firstSlot.facility_name || 'Cơ sở').trim();
    const courtName = String(firstSlot.court_name || 'Sân').trim();
    elements.venue.textContent = facilityName === courtName
      ? facilityName
      : `${facilityName} · ${courtName}`;
    const participantOptions = football
      ? [['TEAM_REP', 'Đại diện đội']]
      : [['INDIVIDUAL', 'Cá nhân'], ['TEAM_REP', 'Đại diện đội']];
    participantKind.replaceChildren();
    for (const [value, label] of participantOptions) {
      const option = makeElement('option', '', label);
      option.value = value;
      participantKind.append(option);
    }
    participantKind.value = football ? 'TEAM_REP' : 'INDIVIDUAL';
    elements.teamSelection.hidden = !football || request.is_owner === true;
    elements.schedule.textContent = (request.slots || []).map((slot) =>
      `${formatServiceDate(slot.service_date)} · ${String(slot.starts_at || '').slice(0, 5)}–${String(slot.ends_at || '').slice(0, 5)}`
    ).join(', ') || 'Chưa có lịch thi đấu';
    elements.criteria.textContent = Boolean(Number(request.relaxed))
      ? 'Chủ trận đã nới lỏng tiêu chí'
      : [
        window.SportBookingMatchmakingFormat.modeLabel(request.search_mode),
        `${football ? 'Đội đối thủ' : 'Giới tính'}: ${window.SportBookingMatchmakingFormat.genderLabel(request.gender_criterion)}`,
        `${football ? 'Trình độ đội' : 'Trình độ'}: ${window.SportBookingMatchmakingFormat.levelLabel(request.skill_criterion)}`,
        !football && request.format
          ? `Thể thức: ${window.SportBookingMatchmakingFormat.formatLabel(request.format)}`
          : null
      ].filter(Boolean).join(' · ');
    elements.profile.hidden = football;
    elements.profile.textContent = request.profile_match
      ? `Đối chiếu hồ sơ · Giới tính: ${request.profile_match.gender ? 'Đạt' : 'Không đạt'} · Trình độ: ${request.profile_match.skill_missing ? 'Chưa cập nhật' : request.profile_match.skill ? 'Đạt' : 'Không đạt'}`
      : 'Đang đối chiếu hồ sơ.';
    if (!football && request.profile_missing) {
      const profileLink = makeElement(
        'a',
        'ml-1 font-bold text-emerald-700 underline',
        'Cập nhật hồ sơ'
      );
      profileLink.href = '/profile/profile.html';
      elements.profile.append(profileLink);
    }
    elements.message.textContent = request.message
      ? `Lời nhắn: ${request.message}`
      : 'Chủ trận không để lại lời nhắn.';
    elements.contribution.textContent =
      `Tiền đóng góp tại sân: ${money(request.contribution_amount)}`;
    elements.reason.textContent = request.join_block_reason || '';
    elements.reason.hidden = !request.join_block_reason;
    elements.heading.textContent = mode === 'detail'
      ? 'Chi tiết trận tìm đối'
      : 'Xác nhận xin ghép đối';
    updateJoinEligibility();
  }

  function updateJoinEligibility() {
    if (!currentRequest || !confirmButton) return;
    const football = currentRequest.slots?.[0]?.sport_type === 'FOOTBALL_MINI';
    let teamMatches = true;
    if (football) {
      const missingSkill = !teamSkill.value;
      const missingGender = !teamGender.value;
      const strictCriteria = currentRequest.search_mode === 'CRITERIA'
        && !Boolean(Number(currentRequest.relaxed));
      const genderMismatch = strictCriteria
        && currentRequest.gender_criterion
        && currentRequest.gender_criterion !== 'ANY'
        && teamGender.value !== currentRequest.gender_criterion;
      const skillMismatch = strictCriteria
        && currentRequest.skill_criterion
        && teamSkill.value !== currentRequest.skill_criterion;
      teamMatches = !missingSkill && !missingGender && !genderMismatch && !skillMismatch;
      if (missingSkill || missingGender) {
        teamStatus.textContent = 'Chọn trình độ đội và giới tính đội để tiếp tục.';
      } else if (genderMismatch) {
        const requiredTeam = currentRequest.gender_criterion === 'MALE' ? 'đội nam' : 'đội nữ';
        teamStatus.textContent = `Trận này yêu cầu ${requiredTeam}.`;
      } else if (skillMismatch) {
        teamStatus.textContent =
          `Trận này yêu cầu trình độ đội ${window.SportBookingMatchmakingFormat.levelLabel(currentRequest.skill_criterion)}.`;
      } else {
        teamStatus.textContent = 'Đội của bạn đáp ứng tiêu chí xin ghép.';
      }
    }

    const canJoin = currentRequest.can_join === true
      && currentRequest.is_owner !== true
      && teamMatches;
    confirmButton.disabled = !canJoin;
    confirmButton.textContent = canJoin
      ? mode === 'detail' ? 'Xin ghép' : 'XÁC NHẬN XIN GHÉP ĐỐI'
      : currentRequest.can_join === true && football && !currentRequest.is_owner
        ? 'CHỌN THÔNG TIN ĐỘI'
        : 'CHƯA ĐỦ ĐIỀU KIỆN XIN GHÉP';
  }

  async function loadRequest() {
    loading.hidden = false;
    content.hidden = true;
    error.hidden = true;
    confirmButton.disabled = true;
    try {
      const result = await window.SportBookingMatchmakingApi.getRequest(requestId);
      if (!result?.match_request) throw new TypeError('Không tìm thấy yêu cầu ghép đối.');
      renderRequest(result.match_request);
      loading.hidden = true;
      content.hidden = false;
    } catch (loadError) {
      loading.hidden = true;
      error.textContent = loadError.message || 'Không thể tải thông tin xin ghép.';
      error.hidden = false;
    }
  }

  async function submitJoin() {
    if (confirmButton.disabled || !currentRequest) return;
    confirmButton.disabled = true;
    confirmButton.textContent = 'ĐANG GỬI YÊU CẦU...';
    error.hidden = true;
    try {
      const football = currentRequest.slots?.[0]?.sport_type === 'FOOTBALL_MINI';
      await window.SportBookingMatchmakingApi.joinRequest(requestId, {
        participant_kind: participantKind.value,
        ...(football ? {
          team_skill: teamSkill.value,
          team_gender: teamGender.value
        } : {}),
        ...(!football && currentRequest.format ? { format: currentRequest.format } : {})
      });
      window.location.assign(`/ghep-doi-thanh-cong.html?request_id=${encodeURIComponent(requestId)}`);
    } catch (joinError) {
      const message = joinError.message || 'Không thể xin ghép. Vui lòng thử lại.';
      await loadRequest();
      if (onJoinError) {
        error.textContent = message;
        error.hidden = false;
        await onJoinError(joinError);
      }
    } finally {
      if (!confirmButton.disabled) confirmButton.textContent = 'XÁC NHẬN XIN GHÉP ĐỐI';
    }
  }

  function open(id, options = {}) {
    if (!id) return;
    requestId = String(id);
    mode = options.mode === 'detail' ? 'detail' : 'confirm';
    onJoinError = typeof options.onJoinError === 'function' ? options.onJoinError : null;
    openModal();
    loadRequest();
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal && !modal.hidden) closeModal();
  });

  window.SportBookingJoinConfirmation = Object.freeze({ open });
})();
