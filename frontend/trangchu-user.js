'use strict';

(() => {
  const grid = document.getElementById('featuredCourtsGrid');
  if (!grid) return;

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function safeUrl(value) {
    if (typeof value !== 'string' || value.trim() === '') return null;
    try {
      const url = new URL(value, window.location.origin);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
    } catch {
      return null;
    }
  }

  function showState(message, isError = false, retry = false) {
    const statsSection = document.getElementById('statisticsSection');
    if (statsSection) statsSection.hidden = true;
    grid.replaceChildren();
    const state = makeElement(
      'div',
      `col-span-full rounded-2xl bg-surface-container-lowest p-8 text-center ${isError ? 'text-error' : 'text-on-surface-variant'}`
    );
    state.setAttribute('role', isError ? 'alert' : 'status');
    state.textContent = message;
    if (retry) {
      const button = makeElement(
        'button',
        'mt-4 rounded-xl bg-primary px-4 py-2 font-bold text-white cursor-pointer',
        'Thử lại'
      );
      button.type = 'button';
      button.addEventListener('click', load);
      state.append(button);
    }
    grid.append(state);
  }

  function getFacilitySportList(facility) {
    return Array.isArray(facility.sports) ? facility.sports : [];
  }

  function detailUrl(facility) {
    const params = new URLSearchParams({
      id: String(facility.id),
      returnTo: '/tim-san.html'
    });
    return `/chi-tiet-san.html?${params}`;
  }

  function updateStats(facilities, total) {
    const statsSection = document.getElementById('statisticsSection');
    if (statsSection) statsSection.hidden = false;
    document.querySelectorAll('[data-stat-total]').forEach((totalStat) => {
      totalStat.textContent = `${total} Cụm Sân`;
    });

    document.querySelectorAll('[data-stat-sport]').forEach((stat) => {
      const code = stat.dataset.statSport;
      const count = facilities.filter((facility) => getFacilitySportList(facility).includes(code)).length;
      stat.textContent = `${count} cơ sở`;
    });

    document.querySelectorAll('[data-sport-count]').forEach((countNode) => {
      const code = countNode.dataset.sportCount;
      const count = facilities.filter((facility) => getFacilitySportList(facility).includes(code)).length;
      countNode.textContent = `${count} cơ sở`;
    });

    const districtCount = new Set(facilities.map((facility) => facility.district).filter(Boolean)).size;
    const districtStat = document.querySelector('[data-district-count]');
    if (districtStat) districtStat.textContent = String(districtCount);
  }

  function createFacilityCard(facility) {
    const inactive = facility.is_active === false
      || (Number.isFinite(Number(facility.active_court_count))
        && Number(facility.active_court_count) === 0);
    const card = makeElement(
      'article',
      `bg-surface-container-lowest rounded-2xl shadow-sm hover:shadow-md transition-all p-4 flex flex-col gap-3 border border-gray-100${inactive ? ' opacity-70' : ''}`
    );
    const href = detailUrl(facility);
    card.setAttribute('role', 'link');
    card.tabIndex = 0;
    card.addEventListener('click', (event) => {
      if (!event.target.closest('a, button')) window.location.assign(href);
    });
    card.addEventListener('keydown', (event) => {
      if (event.target === card && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        window.location.assign(href);
      }
    });
    const imageWrap = makeElement('div', 'relative h-44 overflow-hidden rounded-xl bg-surface-container flex items-center justify-center');
    const imageUrl = safeUrl(facility.image_url || '');
    if (imageUrl) {
      const image = makeElement('img', 'h-full w-full object-cover');
      image.src = imageUrl;
      image.alt = facility.name || '';
      image.addEventListener('error', () => {
        image.remove();
        imageWrap.append(window.SportBookingIcons.createIcon('stadium', 'text-4xl text-primary'));
      }, { once: true });
      imageWrap.append(image);
    } else {
      imageWrap.append(window.SportBookingIcons.createIcon('stadium', 'text-4xl text-primary'));
    }
    if (inactive) {
      imageWrap.append(makeElement(
        'span',
        'absolute top-2 left-2 rounded-full bg-surface px-2 py-1 text-xs font-bold text-error shadow-sm',
        'Tạm ngưng hoạt động'
      ));
    }
    card.append(imageWrap);

    const title = makeElement('h3', 'text-base font-bold text-on-surface truncate', facility.name || '');
    card.append(title);

    const sport = makeElement('p', 'text-xs font-semibold text-primary', facility.sport_name || '');
    card.append(sport);

    const address = [facility.district, facility.address].filter(Boolean).join(' · ');
    card.append(makeElement('p', 'text-sm text-on-surface-variant line-clamp-2', address));

    const details = makeElement('div', 'flex items-center justify-between gap-2 text-sm');
    const rating = window.SportBookingFormat.formatFacilityRating(facility.rating);
    if (rating !== null) {
      details.append(makeElement('span', 'font-semibold text-amber-600', `★ ${rating}`));
    }
    if (facility.price_min !== null && facility.price_min !== undefined) {
      details.append(makeElement(
        'span',
        'font-bold text-primary',
        `Từ ${Number(facility.price_min).toLocaleString('vi-VN')} đ`
      ));
    }
    card.append(details);

    const link = makeElement(
      'a',
      'mt-auto inline-flex items-center justify-center gap-1 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-white shadow-sm',
      'Xem sân'
    );
    link.href = href;
    card.append(link);
    return card;
  }

  async function load() {
    showState('Đang tải danh sách sân nổi bật...');
    try {
      let page = 1;
      let data;
      const facilities = [];
      do {
        data = await window.SportBookingFacilities.list({ page, page_size: 50 });
        if (!data) return;
        facilities.push(...data.facilities);
        page += 1;
      } while (page <= data.pagination.total_pages);

      updateStats(facilities, data.pagination.total);
      if (facilities.length === 0) {
        showState('Chưa có cơ sở sân phù hợp. Hãy mở Tìm sân để thử bộ lọc khác.');
        return;
      }

      const featured = [...facilities]
        .sort((left, right) => (Number(right.rating) || 0) - (Number(left.rating) || 0)
          || String(left.name || '').localeCompare(String(right.name || ''), 'vi'))
        .slice(0, 4);
      grid.replaceChildren(...featured.map(createFacilityCard));
    } catch (error) {
      showState(error.message || 'Không thể tải danh sách sân. Vui lòng thử lại.', true, true);
    }
  }

  document.querySelectorAll('[data-home-sport]').forEach((card) => {
    const navigate = () => {
      const params = new URLSearchParams({ sport: card.dataset.homeSport });
      window.location.assign(`/tim-san.html?${params}`);
    };
    card.setAttribute('role', 'link');
    card.tabIndex = 0;
    card.addEventListener('click', navigate);
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        navigate();
      }
    });
  });

  load();
})();

(() => {
  const section = document.getElementById('matchmakingSection');
  const loading = document.getElementById('matchmakingLoading');
  const error = document.getElementById('matchmakingError');
  const errorMessage = document.getElementById('matchmakingErrorMessage');
  const retry = document.getElementById('matchmakingRetry');
  const ownedError = document.getElementById('matchmakingOwnedError');
  const ownedErrorMessage = document.getElementById('matchmakingOwnedErrorMessage');
  const ownedRetry = document.getElementById('matchmakingOwnedRetry');
  const joinResult = document.getElementById('matchmakingJoinResult');
  const empty = document.getElementById('matchmakingEmpty');
  const list = document.getElementById('matchmakingList');
  const ownedSection = document.getElementById('matchmakingOwnedSection');
  const ownedList = document.getElementById('matchmakingOwnedList');
  const ownedHeadingText = document.getElementById('matchmakingOwnedHeadingText');
  const othersTitle = document.getElementById('matchmakingOthersTitle');
  const groupDivider = document.getElementById('matchmakingGroupDivider');
  const othersEmpty = document.getElementById('matchmakingOthersEmpty');
  const title = document.getElementById('matchmakingTitle');
  const prev = document.getElementById('matchmakingPrev');
  const next = document.getElementById('matchmakingNext');
  if (!section || !list) return;
  let matchmakingTimer = null;
  let matchmakingLoading = false;
  let matchmakingLoaded = false;
  let matchmakingServerTime = null;

  function updateCarouselArrows() {
    const scrollWidth = Number(list.scrollWidth) || 0;
    const clientWidth = Number(list.clientWidth) || 0;
    const scrollLeft = Number(list.scrollLeft) || 0;
    if (prev) prev.hidden = scrollWidth <= clientWidth || scrollLeft <= 1;
    if (next) next.hidden = scrollWidth <= clientWidth
      || scrollLeft + clientWidth >= scrollWidth - 1;
  }

  function stopCardTimers(container) {
    for (const card of container.children || []) {
      card._stopCountdown?.();
    }
  }

  function makeCard(request) {
    return window.SportBookingMatchmakingCard.createCard(request, {
      serverTime: matchmakingServerTime,
      onJoin: (id) => window.SportBookingJoinConfirmation?.open(id),
      onDetail: (id) => window.SportBookingJoinConfirmation?.open(id, { mode: 'detail' })
    });
  }

  async function loadMatchmaking({ quiet = false } = {}) {
    if (!window.SportBookingConfig?.matchmakingEnabled || matchmakingLoading) return;
    matchmakingLoading = true;
    section.hidden = false;
    if (prev) prev.hidden = true;
    if (next) next.hidden = true;
    if (!quiet) loading.hidden = false;
    error.hidden = true;
    if (ownedError) ownedError.hidden = true;
    if (!quiet) {
      empty.hidden = true;
      list.hidden = true;
    }
    const scrollLeft = list.scrollLeft || 0;
    try {
      const [listSettled, ownedSettled] = await Promise.allSettled([
        window.SportBookingMatchmakingApi.listRequests({ page_size: 50 }),
        window.SportBookingMatchmakingApi.getOwnedRequests()
      ]);
      const listFailed = listSettled.status === 'rejected'
        || !Array.isArray(listSettled.value?.match_requests);
      const ownedFailed = ownedSettled.status === 'rejected'
        || !Array.isArray(ownedSettled.value?.match_requests);
      const listFailure = listSettled.status === 'rejected'
        ? listSettled.reason
        : new TypeError('Danh sách tìm đối không hợp lệ.');
      const ownedFailure = ownedSettled.status === 'rejected'
        ? ownedSettled.reason
        : new TypeError('Danh sách trận của bạn không hợp lệ.');
      const result = listFailed ? null : listSettled.value;
      const ownedResult = ownedFailed ? null : ownedSettled.value;
      const featured = listFailed ? [] : result.match_requests.filter((request) =>
        ['SEARCHING', 'WAITING_RELAX'].includes(request.status)
        && request.is_owner !== true
      ).slice(0, 10);
      const owned = ownedFailed ? [] : ownedResult.match_requests.filter((request) =>
        ['SEARCHING', 'WAITING_RELAX', 'MATCHED'].includes(request.status)
      ).slice(0, 5);
      matchmakingServerTime = result?.server_time
        || ownedResult?.server_time || new Date().toISOString();
      const model = window.SportBookingMatchmakingViewModel.getHomeViewModel({
        requests: featured,
        ownedRequests: owned,
        requestsError: listFailed,
        ownedError: ownedFailed
      });
      loading.hidden = true;
      matchmakingLoaded = !listFailed || !ownedFailed;
      prev.hidden = true;
      next.hidden = true;
      ownedSection.hidden = !model.showOwned && !model.showOwnedError;
      ownedList.hidden = !model.showOwned;
      const showGroupLabels = model.showOwned && model.requestsState === 'data';
      if (othersTitle) othersTitle.hidden = !showGroupLabels;
      if (groupDivider) groupDivider.hidden = !showGroupLabels;
      if (ownedHeadingText) ownedHeadingText.hidden = !showGroupLabels;
      if (ownedError) ownedError.hidden = !model.showOwnedError;
      if (ownedErrorMessage) {
        ownedErrorMessage.textContent =
          window.SportBookingMatchmakingApi.getUserFacingErrorMessage(ownedFailure);
      }
      stopCardTimers(ownedList);
      ownedList.replaceChildren(...(model.showOwned ? owned.map((request) => (
        window.SportBookingMatchmakingCard.createCard(request, {
          serverTime: ownedResult.server_time || matchmakingServerTime,
          owned: true,
          onCancel: (id) => window.SportBookingMatchmakingApi.cancelRequest(id)
            .then(() => loadMatchmaking())
        })
      )) : []));
      if (othersEmpty) othersEmpty.hidden = model.ownedState !== 'data'
        || model.requestsState !== 'empty';
      if (model.showRequestsError) {
        error.hidden = false;
        errorMessage.textContent =
          window.SportBookingMatchmakingApi.getUserFacingErrorMessage(listFailure);
        list.replaceChildren();
        list.hidden = true;
        empty.hidden = true;
      } else if (model.requestsState === 'empty') {
        list.replaceChildren();
        list.hidden = true;
        empty.hidden = model.ownedState === 'data';
      } else {
        stopCardTimers(list);
        list.replaceChildren(...model.requests.map(makeCard));
        list.hidden = false;
        empty.hidden = true;
      }
      updateCarouselArrows();
      list.scrollLeft = scrollLeft;
    } catch (loadError) {
      loading.hidden = true;
      error.hidden = false;
      list.replaceChildren();
      list.hidden = true;
      empty.hidden = true;
      errorMessage.textContent =
        window.SportBookingMatchmakingApi.getUserFacingErrorMessage(loadError);
      if (prev) prev.hidden = true;
      if (next) next.hidden = true;
    } finally {
      matchmakingLoading = false;
    }
  }

  retry?.addEventListener('click', () => loadMatchmaking());
  ownedRetry?.addEventListener('click', () => loadMatchmaking());
  prev?.addEventListener('click', () => list.scrollBy({ left: -320, behavior: 'smooth' }));
  next?.addEventListener('click', () => list.scrollBy({ left: 320, behavior: 'smooth' }));
  list.addEventListener('scroll', updateCarouselArrows);
  window.addEventListener('resize', updateCarouselArrows);

  function initializeMatchmaking() {
    if (!window.SportBookingConfig?.matchmakingEnabled) return;
    loadMatchmaking();
    if (!matchmakingTimer) {
      matchmakingTimer = window.setInterval(() => {
        if (!document.hidden && matchmakingLoaded) loadMatchmaking({ quiet: true });
      }, 5000);
    }
  }

  if (window.SportBookingConfig) initializeMatchmaking();
  else window.addEventListener('sportbooking:user-ready', initializeMatchmaking, { once: true });
  window.addEventListener('pagehide', () => window.clearInterval(matchmakingTimer), { once: true });
})();
