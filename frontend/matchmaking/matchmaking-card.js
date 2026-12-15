'use strict';

(function exposeMatchmakingCard(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingMatchmakingCard = api;
}(typeof window === 'undefined' ? null : window, () => {
  function makeNode(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function money(value) {
    if (!/^(0|[1-9]\d*)$/.test(String(value ?? ''))) return '--';
    return `${new Intl.NumberFormat('vi-VN').format(BigInt(value))} đ`;
  }

  function ownedDetailHref(request) {
    return `/chi-tiet-don-dat-san.html?booking_id=${encodeURIComponent(request.booking_id || '')}`;
  }

  function startCountdown(card, element, deadline, serverTime, Format) {
    const deadlineMs = Date.parse(deadline);
    const serverMs = Date.parse(serverTime);
    if (!Number.isFinite(deadlineMs) || !Number.isFinite(serverMs)) {
      element.textContent = 'Đồng hồ đếm ngược: 00:00:00';
      return;
    }
    const startedAt = Date.now();
    const update = () => {
      const elapsed = Date.now() - startedAt;
      const remaining = deadlineMs - (serverMs + elapsed);
      element.textContent =
        `Đồng hồ đếm ngược: ${Format.formatCountdownClock(remaining)}`;
    };
    update();
    const timer = window.setInterval(update, 1000);
    card._stopCountdown = () => window.clearInterval(timer);
  }

  function createCard(request, {
    serverTime,
    owned = false,
    detailHref = '/phong-cho.html',
    onJoin,
    onCancel,
    onDetail
  } = {}) {
    const Format = window.SportBookingMatchmakingFormat;
    const card = makeNode('article',
      'matchmaking-card min-w-[300px] snap-start rounded-2xl bg-white p-5 shadow-sm flex flex-col');
    card.setAttribute('data-match-sport', request.sport_type || 'OTHER');
    if (owned) card.classList.add('matchmaking-card--owned');

    const facilityName = String(request.facility_name || 'Cơ sở SportBooking').trim();
    const courtName = Format.courtDisplayName(facilityName, request.court_name);
    const venueName = courtName ? `${facilityName} · ${courtName}` : facilityName;
    const detailHrefForOwned = ownedDetailHref(request);

    if (owned) {
      const top = makeNode('div', 'flex items-start justify-between gap-3');
      top.append(
        makeNode('h2', 'text-sm font-bold text-on-surface', 'Đơn của bạn'),
        makeNode('span',
          'rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary',
          Format.statusLabel(request.status))
      );
      card.append(top);
      card.append(makeNode('h3', 'mt-3 text-base font-bold text-on-surface', venueName));
      card.append(makeNode('p', 'mt-2 text-sm text-on-surface-variant',
        `${Format.formatDateVi(request.service_date)} · ${
          Format.formatTimeRange(request.starts_at, request.ends_at)
        }`));

      const countdown = makeNode(
        'p',
        'mt-2 font-mono text-sm font-bold text-secondary',
        'Đồng hồ đếm ngược: 00:00:00'
      );
      card.append(countdown);
      startCountdown(card, countdown,
        request.status === 'WAITING_RELAX'
          ? request.relax_decision_expires_at
          : request.cycle_expires_at,
        serverTime,
        Format);
      card.append(makeNode(
        'p',
        'mt-2 text-xs font-semibold text-primary',
        'Trận của bạn đang hiển thị cho người chơi khác.'
      ));

      if (request.status === 'MATCHED') {
        const opponentName = Format.shortName(
          request.opponent?.full_name || request.partner_name
        );
        card.append(makeNode(
          'p',
          'mt-2 text-sm font-semibold text-primary',
          `Đối tác: ${opponentName}`
        ));
      }

      const actions = makeNode('div', 'matchmaking-card__actions');
      const addDetailLink = (label, extraClass = '') => {
        const link = makeNode('a',
          `matchmaking-card__action matchmaking-card__action--detail ${extraClass}`,
          label);
        link.href = detailHrefForOwned;
        actions.append(link);
      };
      addDetailLink('Xem đơn');
      const cancel = makeNode('button',
        'matchmaking-card__action matchmaking-card__action--cancel',
        'Hủy tìm đối');
      cancel.type = 'button';
      cancel.addEventListener('click', () => onCancel?.(request.id));
      actions.append(cancel);
      card.append(actions);
      return card;
    }

    const top = makeNode('div', 'flex items-start justify-between gap-3');
    const chips = makeNode('div', 'flex flex-wrap items-center gap-2');
    chips.append(
      makeNode('span', 'matchmaking-card__status',
        Format.statusLabel(request.status)),
      makeNode('span', 'matchmaking-card__sport',
        request.sport_type === 'BADMINTON' ? 'Cầu lông'
          : request.sport_type === 'PICKLEBALL' ? 'Pickleball'
            : request.sport_type === 'FOOTBALL_MINI' ? 'Bóng đá mini' : 'Môn thể thao')
    );
    top.append(chips);
    const deadline = Date.parse(request.cycle_expires_at);
    const reference = Date.parse(serverTime);
    card.append(top);

    const owner = makeNode('div', 'matchmaking-card__owner');
    owner.append(
      window.SportBookingAvatar.createAvatar(
        request.owner_name || 'Người chơi',
        request.owner_avatar_url,
        'matchmaking-card__avatar'
      ),
      makeNode('span', 'matchmaking-card__owner-name',
        `Chủ trận: ${Format.shortName(request.owner_name)}`)
    );
    card.append(owner);
    card.append(makeNode('h3', 'matchmaking-card__facility', facilityName));
    if (courtName !== facilityName) {
      card.append(makeNode('p', 'matchmaking-card__court', courtName));
    }
    card.append(makeNode('p', 'matchmaking-card__date',
      `${Format.formatDateVi(request.service_date)} · ${Format.formatTimeRange(request.starts_at, request.ends_at)}`));
    card.append(makeNode('p', 'matchmaking-card__address',
      [request.facility_district, request.facility_address].filter(Boolean).join(' · ')
        || 'Thông tin khu vực đang cập nhật'));

    const criteria = makeNode('div', 'matchmaking-card__criteria');
    const chipsData = [];
    const football = request.sport_type === 'FOOTBALL_MINI';
    if (request.search_mode === 'RANDOM') {
      chipsData.push({ label: 'Ngẫu nhiên', kind: 'random' });
    }
    if (request.skill_criterion) {
      chipsData.push({
        label: `${football ? 'Trình độ đội' : 'Trình độ'}: ${Format.levelLabel(request.skill_criterion)}`,
        kind: 'skill'
      });
    }
    if (request.format && !football) {
      chipsData.push({
        label: `Thể thức: ${Format.formatLabel(request.format)}`,
        kind: 'format'
      });
    }
    if (request.gender_criterion) {
      chipsData.push({
        label: `Giới tính: ${Format.genderLabel(request.gender_criterion)}`,
        kind: 'gender'
      });
    }
    chipsData.forEach(({ label, kind }) => criteria.append(makeNode(
      'span',
      `matchmaking-card__criterion matchmaking-card__criterion--${kind}`,
      label
    )));
    card.append(criteria);
    const contribution = makeNode('div', 'matchmaking-card__contribution');
    contribution.append(
      makeNode('span', 'matchmaking-card__contribution-label', 'Đóng góp tại sân:'),
      makeNode('strong', 'matchmaking-card__contribution-value',
        money(request.contribution_amount))
    );
    card.append(contribution);

    card.append(makeNode('p', 'matchmaking-card__remaining',
      `Thời gian còn lại: ${Number.isFinite(deadline) && Number.isFinite(reference)
        ? Format.formatRemaining(deadline - reference)
        : 'Đang cập nhật'}`));

    const actions = makeNode('div', 'matchmaking-card__actions');
    const detail = onDetail
      ? makeNode('button',
        'matchmaking-card__action matchmaking-card__action--detail',
        'Xem chi tiết')
      : makeNode('a',
        'matchmaking-card__action matchmaking-card__action--detail',
        'Xem chi tiết');
    if (onDetail) {
      detail.type = 'button';
      detail.addEventListener('click', () => onDetail(request.id));
    } else {
      detail.href = detailHref;
    }
    actions.append(detail);

    const join = makeNode('button',
      'matchmaking-card__action matchmaking-card__action--join',
      'Xin ghép');
    join.type = 'button';
    join.disabled = request.can_join !== true;
    if (join.disabled) join.classList.add('matchmaking-card__action--disabled');
    join.addEventListener('click', () => {
      if (join.disabled) return;
      onJoin?.(request.id);
    });
    actions.append(join);
    const eligibility = makeNode('p', 'matchmaking-card__eligibility');
    eligibility.classList.add(request.can_join === true
      ? 'matchmaking-card__eligibility--eligible'
      : 'matchmaking-card__eligibility--blocked');
    eligibility.textContent = request.can_join === true
      ? 'Đủ điều kiện ghép đối theo yêu cầu'
      : request.join_block_reason || 'Chưa đủ điều kiện để xin ghép.';
    card.append(eligibility, actions);
    return card;
  }

  return { createCard };
}));
