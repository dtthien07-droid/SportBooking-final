'use strict';

(() => {
  const controls = document.querySelector('[data-matchmaking-controls]');
  const comingSoon = document.querySelector('[data-matchmaking-coming-soon]');
  const dateFilter = document.getElementById('matchDateFilter');
  const sportFilter = document.getElementById('matchSportFilter');
  const skillFilterLabel = document.getElementById('matchSkillFilterLabel');
  const skillFilterAll = document.getElementById('matchSkillFilterAll');
  const areaFilter = document.getElementById('matchAreaFilter');
  const startTimeFilter = document.getElementById('matchStartTimeFilter');
  const modeFilter = document.getElementById('matchModeFilter');
  const skillFilter = document.getElementById('matchSkillFilter');
  const clearFilters = document.getElementById('matchClearFilters');
  const refreshButton = document.getElementById('matchRefresh');
  const previousPageButton = document.getElementById('matchPreviousPage');
  const nextPageButton = document.getElementById('matchNextPage');
  const pagination = document.getElementById('matchPagination');
  const paginationInfo = document.getElementById('matchPaginationInfo');
  const retryButton = document.getElementById('matchRetry');
  const message = document.getElementById('matchListMessage');
  const loadingState = document.getElementById('matchLoading');
  const errorState = document.getElementById('matchError');
  const errorMessage = document.getElementById('matchErrorMessage');
  const emptyState = document.getElementById('matchEmpty');
  const emptyClearButton = document.getElementById('matchEmptyClear');
  const ownedSection = document.getElementById('matchOwnedSection');
  const ownedList = document.getElementById('matchOwnedList');
  const ownedErrorState = document.getElementById('matchOwnedError');
  const ownedErrorMessage = document.getElementById('matchOwnedErrorMessage');
  const ownedRetryButton = document.getElementById('matchOwnedRetry');
  const ownedEmpty = document.getElementById('matchOwnedEmpty');
  const list = document.getElementById('matchRequestsList');
  const roomTab = document.getElementById('matchRoomTab');
  const historyTab = document.getElementById('matchHistoryTab');
  const roomPanel = document.getElementById('matchRoomPanel');
  const historyPanel = document.getElementById('matchHistoryPanel');
  const historyGroups = {
    owned: {
      api: 'getOwnedRequests',
      emptyText: 'Bạn chưa tạo yêu cầu tìm đối nào.',
      status: '',
      page: 1
    },
    joined: {
      api: 'getMyMatches',
      emptyText: 'Bạn chưa xin ghép trận nào.',
      status: '',
      page: 1
    }
  };
  const historyPageSize = 10;
  const historyLoading = { owned: false, joined: false };
  const historyFilters = {
    owned: [...document.querySelectorAll('[data-history-filters="owned"] button')],
    joined: [...document.querySelectorAll('[data-history-filters="joined"] button')]
  };
  let pollTimer = null;
  let loading = false;
  let requestSequence = 0;
  let page = 1;
  const pageSize = 12;
  let activeTab = 'phong-cho';

  function updateSkillFilterLabels() {
    const football = sportFilter?.value === 'FOOTBALL_MINI';
    if (skillFilterLabel) skillFilterLabel.textContent = football ? 'Trình độ đội' : 'Trình độ';
    if (skillFilterAll) skillFilterAll.textContent = football ? 'Tất cả trình độ đội' : 'Tất cả trình độ';
  }

  function friendlyErrorMessage(error) {
    return window.SportBookingMatchmakingApi.getUserFacingErrorMessage(error);
  }

  function readUrlState() {
    const params = new URLSearchParams(window.location.search);
    if (dateFilter) dateFilter.value = params.get('date') || '';
    if (sportFilter) sportFilter.value = params.get('sport') || '';
    if (areaFilter) areaFilter.value = params.get('area') || '';
    if (startTimeFilter) startTimeFilter.value = params.get('start_time') || '';
    if (modeFilter) modeFilter.value = params.get('mode') || '';
    if (skillFilter) skillFilter.value = params.get('skill') || '';
    const urlPage = Number(params.get('page'));
    page = Number.isInteger(urlPage) && urlPage > 0 ? urlPage : 1;
    activeTab = params.get('tab') === 'lich-su' ? 'lich-su' : 'phong-cho';
    for (const [group, state] of Object.entries(historyGroups)) {
      state.status = params.get(`${group}_status`) || '';
      const historyPage = Number(params.get(`${group}_page`));
      state.page = Number.isInteger(historyPage) && historyPage > 0 ? historyPage : 1;
    }
  }

  function writeUrlState() {
    const params = new URLSearchParams();
    const values = {
      date: dateFilter?.value,
      sport: sportFilter?.value,
      area: areaFilter?.value,
      start_time: startTimeFilter?.value,
      mode: modeFilter?.value,
      skill: skillFilter?.value
    };
    for (const [key, value] of Object.entries(values)) {
      if (value) params.set(key, value);
    }
    if (page > 1) params.set('page', String(page));
    if (activeTab === 'lich-su') params.set('tab', activeTab);
    for (const [group, state] of Object.entries(historyGroups)) {
      if (state.status) params.set(`${group}_status`, state.status);
      if (state.page > 1) params.set(`${group}_page`, String(state.page));
    }
    const suffix = params.toString();
    const url = `${window.location.pathname}${suffix ? `?${suffix}` : ''}`;
    window.history?.replaceState(null, '', url);
  }

  function applyTabState({ load = true } = {}) {
    const isHistory = activeTab === 'lich-su';
    roomTab?.setAttribute('aria-selected', String(!isHistory));
    roomTab?.setAttribute('tabindex', isHistory ? '-1' : '0');
    historyTab?.setAttribute('aria-selected', String(isHistory));
    historyTab?.setAttribute('tabindex', isHistory ? '0' : '-1');
    if (roomPanel) roomPanel.hidden = isHistory;
    if (historyPanel) historyPanel.hidden = !isHistory;
    if (!load) return;
    if (isHistory) loadHistory();
    else loadRequests();
  }

  function selectTab(tab) {
    activeTab = tab;
    writeUrlState();
    applyTabState();
    (tab === 'lich-su' ? historyTab : roomTab)?.focus();
  }

  function handleTabKeydown(currentTab) {
    return (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
      const nextTab = event.key === 'Home'
        ? 'phong-cho'
        : event.key === 'End'
          ? 'lich-su'
          : event.key === 'ArrowRight'
            ? (currentTab === 'phong-cho' ? 'lich-su' : 'phong-cho')
            : (currentTab === 'lich-su' ? 'phong-cho' : 'lich-su');
      selectTab(nextTab);
    };
  }

  function historyElement(tag, className = '', text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function historyGroupElements(group) {
    const prefix = group === 'owned' ? 'ownedHistory' : 'joinedHistory';
    return {
      list: document.getElementById(`${prefix}List`),
      loading: document.getElementById(`${prefix}Loading`),
      error: document.getElementById(`${prefix}Error`),
      errorMessage: document.getElementById(`${prefix}ErrorMessage`),
      empty: document.getElementById(`${prefix}Empty`),
      pagination: document.getElementById(`${prefix}Pagination`),
      paginationInfo: document.getElementById(`${prefix}PaginationInfo`),
      previous: document.getElementById(`${prefix}Previous`),
      next: document.getElementById(`${prefix}Next`)
    };
  }

  function renderHistoryRequest(request, group) {
    const Format = window.SportBookingMatchmakingFormat;
    const card = historyElement('article', 'matchmaking-history-card');
    card.dataset.historyGroup = group;
    const courtName = Format.courtDisplayName(request.facility_name, request.court_name);
    card.append(
      historyElement('span', 'text-sm font-bold text-slate-900',
        courtName
          ? `${request.facility_name} · ${courtName}`
          : request.facility_name || 'Cơ sở'),
      historyElement('span', 'text-sm text-slate-700',
        `${Format.formatDateVi(request.service_date)} · ${Format.formatTimeRange(request.starts_at, request.ends_at)}`)
    );
    const status = historyElement(
      'span',
      'matchmaking-history-card__status',
      Format.historyStatusLabel(request.status)
    );
    status.setAttribute('data-history-status', request.status);
    card.append(status);
    card.append(historyElement(
      'span',
      'matchmaking-card__sport',
      Format.sportLabel(request.sport_type)
    ));

    const criteria = historyElement('div', 'matchmaking-history-card__criteria');
    const labels = [];
    if (request.search_mode) labels.push(Format.modeLabel(request.search_mode));
    if (request.skill_criterion) {
      labels.push(`${request.sport_type === 'FOOTBALL_MINI' ? 'Trình độ đội' : 'Trình độ'}: ${Format.levelLabel(request.skill_criterion)}`);
    }
    if (request.gender_criterion) {
      labels.push(`Giới tính: ${Format.genderLabel(request.gender_criterion)}`);
    }
    if (request.format && request.sport_type !== 'FOOTBALL_MINI') {
      labels.push(`Thể thức: ${Format.formatLabel(request.format)}`);
    }
    for (const label of labels) {
      criteria.append(historyElement(
        'span',
        'matchmaking-card__criterion matchmaking-card__criterion--format',
        label
      ));
    }
    card.append(criteria);

    if (request.match_code) {
      card.append(historyElement('p', 'text-sm font-bold text-slate-800', request.match_code));
    }
    if (request.partner_name) {
      const partner = historyElement('div', 'flex items-center gap-2 text-sm text-slate-700');
      partner.append(
        window.SportBookingAvatar.createAvatar(
          request.partner_name,
          request.partner_avatar_url,
          'matchmaking-card__avatar'
        ),
        historyElement('span', '', `Đối tác: ${Format.shortName(request.partner_name)}`)
      );
      card.append(partner);
    }
    const link = historyElement(
      'a',
      'matchmaking-history-card__action',
      group === 'owned' ? 'Xem đơn' : 'Xem kết quả'
    );
    link.href = group === 'owned'
      ? `/chi-tiet-don-dat-san.html?booking_id=${encodeURIComponent(request.booking_id || '')}`
      : `/ghep-doi-thanh-cong.html?request_id=${encodeURIComponent(request.id)}`;
    card.append(link);
    return card;
  }

  async function loadHistoryGroup(group, { quiet = false } = {}) {
    if (historyLoading[group]) return;
    historyLoading[group] = true;
    const state = historyGroups[group];
    const elements = historyGroupElements(group);
    if (!quiet) {
      const view = window.SportBookingMatchmakingViewModel.getHistoryGroupViewModel({
        loading: true
      });
      elements.loading.hidden = !view.showLoading;
      elements.error.hidden = !view.showError;
      elements.empty.hidden = !view.showEmpty;
      elements.pagination.hidden = true;
    }
    try {
      const result = await window.SportBookingMatchmakingApi[state.api]({
        status: state.status,
        page: state.page,
        page_size: historyPageSize
      });
      if (!Array.isArray(result?.match_requests)
          || !Number.isInteger(result?.pagination?.total_pages)) {
        throw new TypeError('Lịch sử tìm đối không hợp lệ.');
      }
      elements.list.replaceChildren(
        ...result.match_requests.map((request) => renderHistoryRequest(request, group))
      );
      const view = window.SportBookingMatchmakingViewModel.getHistoryGroupViewModel({
        requests: result.match_requests
      });
      elements.loading.hidden = !view.showLoading;
      elements.error.hidden = !view.showError;
      elements.empty.hidden = !view.showEmpty;
      elements.empty.textContent = state.emptyText;
      elements.pagination.hidden = result.pagination.total_pages <= 1;
      elements.paginationInfo.textContent =
        `Trang ${result.pagination.page} / ${Math.max(1, result.pagination.total_pages)} · ${result.pagination.total} yêu cầu`;
      elements.previous.disabled = result.pagination.page <= 1;
      elements.next.disabled = result.pagination.page >= result.pagination.total_pages;
    } catch (error) {
      const endpoint = window.SportBookingMatchmakingApi.endpointContract.find(
        (item) => item.name === state.api
      );
      window.SportBookingMatchmakingApi.logFailure(error, endpoint?.path);
      const view = window.SportBookingMatchmakingViewModel.getHistoryGroupViewModel({
        error: true
      });
      elements.loading.hidden = !view.showLoading;
      elements.error.hidden = !view.showError;
      elements.empty.hidden = !view.showEmpty;
      elements.pagination.hidden = true;
      elements.errorMessage.textContent =
        window.SportBookingMatchmakingApi.getUserFacingErrorMessage(error);
    } finally {
      historyLoading[group] = false;
    }
  }

  function loadHistory(options = {}) {
    return Promise.allSettled([
      loadHistoryGroup('owned', options),
      loadHistoryGroup('joined', options)
    ]);
  }

  function setHistoryFilter(group, status) {
    historyGroups[group].status = status;
    historyGroups[group].page = 1;
    historyFilters[group].forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.historyStatus === status));
    });
    writeUrlState();
    return loadHistoryGroup(group);
  }

  function hasActiveFilters() {
    return [dateFilter, sportFilter, areaFilter, startTimeFilter, modeFilter, skillFilter]
      .some((filter) => Boolean(filter?.value));
  }

  function makeCard(request) {
    return window.SportBookingMatchmakingCard.createCard(request, {
      serverTime: window.SportBookingMatchmakingServerTime,
      onJoin: (id) => window.SportBookingJoinConfirmation?.open(id),
      onDetail: (id) => window.SportBookingJoinConfirmation?.open(id, { mode: 'detail' })
    });
  }

  async function loadRequests({ quiet = false } = {}) {
    if (loading || !window.SportBookingConfig?.matchmakingEnabled) return;
    loading = true;
    const currentRequest = ++requestSequence;
    const scrollX = window.scrollX || 0;
    const scrollY = window.scrollY || 0;
    const listScrollLeft = list?.scrollLeft || 0;
    if (!quiet && loadingState) {
      loadingState.hidden = false;
      loadingState.replaceChildren();
      for (let index = 0; index < 4; index += 1) {
        const skeleton = document.createElement('div');
        skeleton.className = 'h-44 animate-pulse rounded-2xl bg-slate-100';
        loadingState.append(skeleton);
      }
    }
    if (errorState) errorState.hidden = true;
    if (ownedErrorState) ownedErrorState.hidden = true;
    if (!quiet) {
      if (emptyState) emptyState.hidden = true;
      if (list) list.replaceChildren();
    }
    try {
      const [listSettled, ownedSettled] = await Promise.allSettled([
        window.SportBookingMatchmakingApi.listRequests({
          date: dateFilter?.value,
          sport: sportFilter?.value,
          area: areaFilter?.value,
          start_time: startTimeFilter?.value,
          mode: modeFilter?.value,
          skill: skillFilter?.value,
          page,
          page_size: pageSize
        }),
        window.SportBookingMatchmakingApi.getOwnedRequests()
      ]);
      if (currentRequest !== requestSequence) return;
      let listFailure = listSettled.status === 'rejected'
        ? listSettled.reason
        : null;
      let ownedFailure = ownedSettled.status === 'rejected'
        ? ownedSettled.reason
        : null;
      let result = listFailure ? null : listSettled.value;
      const ownedResult = ownedFailure ? null : ownedSettled.value;
      if (!listFailure && (!Array.isArray(result?.match_requests)
          || !result.pagination
          || !Number.isInteger(result.pagination.total_pages))) {
        listFailure = new TypeError('Danh sách yêu cầu tìm đối không hợp lệ.');
      }
      if (listFailure) result = null;
      if (!ownedFailure && !Array.isArray(ownedResult?.match_requests)) {
        ownedFailure = new TypeError('Danh sách trận của bạn không hợp lệ.');
      }
      window.SportBookingMatchmakingServerTime = result?.server_time
        || ownedResult?.server_time || new Date().toISOString();
      const owned = !ownedFailure
        ? ownedResult.match_requests.filter((request) =>
          ['SEARCHING', 'WAITING_RELAX', 'MATCHED'].includes(request.status)
        )
        : [];
      const requests = listFailure ? [] : [...result.match_requests].sort((left, right) =>
        `${left.service_date || ''} ${left.starts_at || ''}`.localeCompare(
          `${right.service_date || ''} ${right.starts_at || ''}`
        )
      );
      if (listFailure) {
        list.replaceChildren();
        if (errorState) errorState.hidden = false;
        if (errorMessage) {
          errorMessage.textContent = friendlyErrorMessage(listFailure);
        }
        if (message) message.textContent = '';
        if (pagination) pagination.hidden = true;
        if (emptyState) emptyState.hidden = true;
      } else {
        list.replaceChildren(...requests.map(makeCard));
        if (errorState) errorState.hidden = true;
      }
      ownedList?.replaceChildren(...owned.map((request) => (
        window.SportBookingMatchmakingCard.createCard(request, {
          serverTime: ownedResult?.server_time || window.SportBookingMatchmakingServerTime,
          owned: true,
          onCancel: (id) => window.SportBookingMatchmakingApi.cancelRequest(id)
            .then(() => loadRequests())
        })
      )));
      if (ownedSection) ownedSection.hidden = owned.length === 0 && !ownedFailure;
      if (ownedErrorState) ownedErrorState.hidden = !ownedFailure;
      if (ownedErrorMessage && ownedFailure) {
        ownedErrorMessage.textContent = friendlyErrorMessage(ownedFailure);
      }
      if (ownedEmpty) {
        ownedEmpty.hidden = Boolean(ownedFailure)
          || owned.length === 0
          || !result
          || result.match_requests.length !== 0
          || hasActiveFilters();
      }
      if (loadingState) loadingState.hidden = true;
      if (emptyState) {
        emptyState.hidden = !result
          || result.match_requests.length !== 0
          || (owned.length > 0 && !hasActiveFilters());
        const emptyTitle = emptyState.querySelector?.('p');
        if (emptyTitle) {
          emptyTitle.textContent = hasActiveFilters()
            ? 'Không có trận phù hợp bộ lọc'
            : 'Hiện chưa có trận nào đang chờ đối thủ';
        }
      }
      if (emptyClearButton) emptyClearButton.hidden = !hasActiveFilters();
      if (pagination && result) pagination.hidden = result.pagination.total_pages <= 1;
      if (paginationInfo) {
        paginationInfo.textContent = result
          ? `Trang ${result.pagination.page} / ${Math.max(1, result.pagination.total_pages)} · ${result.pagination.total} phòng chờ`
          : '';
      }
      if (previousPageButton && result) previousPageButton.disabled = result.pagination.page <= 1;
      if (nextPageButton && result) nextPageButton.disabled = result.pagination.page >= result.pagination.total_pages;
      if (message && result) {
        message.textContent = `${result.pagination.total} trận đang tìm đối`;
      }
      if (window.scrollTo) window.scrollTo(scrollX, scrollY);
      if (list) list.scrollLeft = listScrollLeft;
    } catch (error) {
      if (currentRequest !== requestSequence) return;
      const endpoint = window.SportBookingMatchmakingApi.endpointContract.find(
        (item) => item.name === 'listRequests'
      );
      window.SportBookingMatchmakingApi.logFailure(error, endpoint?.path);
      if (loadingState) loadingState.hidden = true;
      if (errorState) errorState.hidden = false;
      if (errorMessage) {
        errorMessage.textContent = friendlyErrorMessage(error);
      }
      if (message) message.textContent = '';
      if (pagination) pagination.hidden = true;
    } finally {
      loading = false;
    }
  }

  function resetPageAndLoad() {
    page = 1;
    writeUrlState();
    loadRequests();
  }

  function initialize() {
    const enabled = window.SportBookingConfig?.matchmakingEnabled === true;
    controls.hidden = !enabled;
    comingSoon.hidden = enabled;
    if (!enabled) return;
    readUrlState();
    applyTabState({ load: false });
    roomTab?.addEventListener('click', () => selectTab('phong-cho'));
    historyTab?.addEventListener('click', () => selectTab('lich-su'));
    roomTab?.addEventListener('keydown', handleTabKeydown('phong-cho'));
    historyTab?.addEventListener('keydown', handleTabKeydown('lich-su'));
    refreshButton?.addEventListener('click', resetPageAndLoad);
    retryButton?.addEventListener('click', loadRequests);
    ownedRetryButton?.addEventListener('click', loadRequests);
    document.getElementById('ownedHistoryRetry')?.addEventListener(
      'click',
      () => loadHistoryGroup('owned')
    );
    document.getElementById('joinedHistoryRetry')?.addEventListener(
      'click',
      () => loadHistoryGroup('joined')
    );
    for (const group of Object.keys(historyGroups)) {
      historyFilters[group].forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.historyStatus === historyGroups[group].status));
        button.addEventListener('click', () => {
          setHistoryFilter(group, button.dataset.historyStatus || '');
        });
      });
      const prefix = group === 'owned' ? 'ownedHistory' : 'joinedHistory';
      document.getElementById(`${prefix}Previous`)?.addEventListener('click', () => {
        if (historyGroups[group].page <= 1) return;
        historyGroups[group].page -= 1;
        writeUrlState();
        loadHistoryGroup(group);
      });
      document.getElementById(`${prefix}Next`)?.addEventListener('click', () => {
        historyGroups[group].page += 1;
        writeUrlState();
        loadHistoryGroup(group);
      });
    }
    clearFilters?.addEventListener('click', () => {
      if (sportFilter) sportFilter.value = '';
      if (areaFilter) areaFilter.value = '';
      if (startTimeFilter) startTimeFilter.value = '';
      if (modeFilter) modeFilter.value = '';
      if (skillFilter) skillFilter.value = '';
      if (dateFilter) dateFilter.value = '';
      resetPageAndLoad();
    });
    emptyClearButton?.addEventListener('click', () => clearFilters?.click());
    for (const filter of [dateFilter, areaFilter, startTimeFilter, modeFilter, skillFilter]) {
      filter?.addEventListener('change', resetPageAndLoad);
    }
    sportFilter?.addEventListener('change', () => {
      updateSkillFilterLabels();
      resetPageAndLoad();
    });
    updateSkillFilterLabels();
    previousPageButton?.addEventListener('click', () => {
      if (page > 1) {
        page -= 1;
        writeUrlState();
        loadRequests();
      }
    });
    nextPageButton?.addEventListener('click', () => {
      page += 1;
      writeUrlState();
      loadRequests();
    });
    if (activeTab === 'lich-su') loadHistory();
    else loadRequests();
    pollTimer = window.setInterval(() => {
      if (document.hidden) return;
      if (activeTab === 'lich-su') loadHistory({ quiet: true });
      else loadRequests({ quiet: true });
    }, 5000);
    window.addEventListener('popstate', () => {
      readUrlState();
      for (const [group, buttons] of Object.entries(historyFilters)) {
        buttons.forEach((button) => {
          button.setAttribute('aria-pressed', String(
            button.dataset.historyStatus === historyGroups[group].status
          ));
        });
      }
      applyTabState();
    });
  }

  if (window.SportBookingConfig) initialize();
  else window.addEventListener('sportbooking:user-ready', initialize, { once: true });

  window.addEventListener('pagehide', () => {
    window.clearInterval(pollTimer);
  }, { once: true });
})();
