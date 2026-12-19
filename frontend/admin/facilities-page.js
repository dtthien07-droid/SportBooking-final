'use strict';

(() => {
  const state = window.SportBookingAdminState;
  const shell = window.SportBookingAdminShell;
  const api = window.SportBookingAdminApi;
  const reviewsApi = window.SportBookingReviewsApi;
  const exportDownload = window.SportBookingExportDownload;
  const facilityState = window.SportBookingAdminFacilitiesState;
  const requestedView = new URLSearchParams(window.location.search).get('view');
  const initialView = requestedView === 'reviews' ? 'reviews' : 'facilities';
  if (!state || !shell || !api || !reviewsApi || !exportDownload || !facilityState) {
    throw new Error('Thiếu cấu hình trang cơ sở và sân.');
  }
  shell.mountAdminShell({ active: initialView });
  const el = {
    guard: document.getElementById('adminGuard'),
    guardMessage: document.getElementById('adminGuardMessage'),
    guardRetry: document.getElementById('adminGuardRetry'),
    app: document.getElementById('adminApp'),
    header: document.getElementById('adminHeaderMount'),
    filterForm: document.getElementById('facilityFilters'),
    search: document.getElementById('facilitySearch'),
    district: document.getElementById('facilityDistrict'),
    active: document.getElementById('facilityActive'),
    reset: document.getElementById('resetFacilityFilters'),
    rows: document.getElementById('facilityRows'),
    status: document.getElementById('facilitiesStatus'),
    banner: document.getElementById('facilityMutationBanner'),
    summary: document.getElementById('facilityPaginationSummary'),
    previous: document.getElementById('previousFacilitiesPage'),
    next: document.getElementById('nextFacilitiesPage'),
    exportButton: document.getElementById('facilitiesExport'),
    exportStatus: document.getElementById('facilitiesExportStatus'),
    drawerAdd: document.getElementById('open-drawer-btn'),
    add: document.getElementById('addFacility'),
    dialog: document.getElementById('facilityDialog'),
    title: document.getElementById('facilityDialogTitle'),
    drawerBackdrop: document.getElementById('facility-drawer-backdrop'),
    drawer: document.getElementById('facility-drawer'),
    drawerTitle: document.querySelector('#facility-drawer h2'),
    drawerSave: document.getElementById('save-facility-drawer-btn'),
    drawerSaveLabel: document.querySelector('#save-facility-drawer-btn span:last-child'),
    preview: document.getElementById('previewFacility'),
    previewBackdrop: document.getElementById('facilityPreviewBackdrop'),
    previewClose: document.getElementById('closeFacilityPreview'),
    imageInput: document.getElementById('facilityImageFiles'),
    imageDropzone: document.getElementById('facilityImageDropzone'),
    imageGallery: document.getElementById('facilityImageGallery'),
    imageStatus: document.getElementById('facilityImageStatus'),
    map: document.getElementById('facilityMap'),
    mapStatus: document.getElementById('facilityMapStatus'),
    latitude: document.getElementById('facilityLatitude'),
    longitude: document.getElementById('facilityLongitude'),
    form: document.getElementById('facilityForm'),
    formError: document.getElementById('facilityFormError'),
    courtsSection: document.getElementById('facilityCourts'),
    courtRows: document.getElementById('courtRows'),
    addCourt: document.getElementById('addCourt'),
    courtForm: document.getElementById('courtForm'),
    courtFormTitle: document.getElementById('courtFormTitle'),
    courtError: document.getElementById('courtFormError'),
    cancelCourt: document.getElementById('cancelCourtEdit'),
    views: [...document.querySelectorAll('[data-admin-view]')],
    sidebar: document.querySelector('[data-admin-sidebar]'),
    reviewFacilityCourt: document.getElementById('reviewFacilityCourtFilter'),
    reviewRating: document.getElementById('reviewRatingFilter'),
    reviewStatus: document.getElementById('reviewStatusFilter'),
    reviewRefresh: document.getElementById('reviewAdminRefresh'),
    reviewMessage: document.getElementById('reviewAdminMessage'),
    reviewFacilityMessage: document.getElementById('reviewFacilityMessage'),
    reviewRows: document.getElementById('reviewAdminRows'),
    reviewPrevious: document.getElementById('reviewAdminPrevious'),
    reviewNext: document.getElementById('reviewAdminNext'),
    reviewPageLabel: document.getElementById('reviewAdminPageLabel'),
    reviewStatsTotal: document.getElementById('reviewStatsTotal'),
    reviewStatsAverage: document.getElementById('reviewStatsAverage'),
    reviewStatsStatus: document.getElementById('reviewStatsStatus')
  };
  const facilityFields = {
    name: 'facilityName',
    address: 'facilityAddress',
    district: 'facilityDistrictEdit',
    opening_time: 'facilityOpening',
    closing_time: 'facilityClosing',
    hotline: 'facilityHotline',
    map_url: 'facilityMapUrl',
    image_url: 'facilityImageUrl',
    amenities: 'facilityAmenities',
    description: 'facilityDescription',
    rules: 'facilityRules',
    cancellation_policy: 'facilityPolicy'
  };
  const courtFields = {
    name: 'courtName',
    sport_type: 'courtSport',
    price_normal: 'courtNormalPrice',
    price_peak: 'courtPeakPrice',
    description: 'courtDescription'
  };
  const FACILITY_PAGE_SIZE = 20;
  let draftFilters = {
    q: '',
    district: '',
    is_active: document.getElementById('mockupFacilityActive')?.value === 'active' ? 'true' : ''
  };
  let appliedFilters = { ...draftFilters, page: 1 };
  let latestFacilities = [];
  let latestTotal = 0;
  let latestSummary = {
    total_facilities: 0,
    active_facilities: 0,
    inactive_facilities: 0,
    avg_fill_rate_percent: 0
  };
  let currentFacility = null;
  let currentCourts = [];
  let facilityImages = [];
  let leafletMap = null;
  let facilityMarker = null;
  let geocodeTimeout = null;
  let geocodeSequence = 0;
  let polling = null;
  let pageCount = 1;
  let requestId = 0;
  let pending = false;
  let facilityStatusUpdates = 0;
  let reviewFacilitiesRequestId = 0;
  let reviewListRequestId = 0;
  let reviewPage = 1;
  let reviewTotalPages = 1;
  let adminView = initialView;
  for (const section of el.views) {
    section.hidden = section.dataset.adminView !== initialView;
  }

  function node(tag, text = '') {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function buildFacilityThumbnail(facility) {
    const wrap = node('div');
    wrap.className = 'w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-surface-container-high flex items-center justify-center';
    const showPlaceholder = () => {
      wrap.replaceChildren(window.SportBookingIcons.createIcon('stadium', 'text-primary'));
    };
    const url = facilityState.resolveFacilityCover(facility.images, facility.image_url);
    if (!url) {
      showPlaceholder();
      return wrap;
    }
    const image = document.createElement('img');
    image.src = url;
    image.alt = '';
    image.className = 'w-full h-full object-cover';
    image.addEventListener('error', showPlaceholder, { once: true });
    wrap.append(image);
    return wrap;
  }

  function initializeFacilityMap() {
    if (!window.L) {
      el.mapStatus.textContent = 'Không tải được thư viện bản đồ. Có thể nhập tọa độ thủ công.';
      return false;
    }
    if (!leafletMap) {
      leafletMap = window.L.map(el.map, { scrollWheelZoom: false })
        .setView([10.762622, 106.660172], 12);
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(leafletMap);
      leafletMap.on('click', (event) => {
        updateFacilityCoordinates(event.latlng.lat, event.latlng.lng, 'Đã đặt marker thủ công.');
      });
    }
    window.requestAnimationFrame(() => leafletMap.invalidateSize());
    return true;
  }

  function updateFacilityCoordinates(latitude, longitude, message = '') {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)
        || lat < -90 || lat > 90 || lon < -180 || lon > 180) return false;
    el.latitude.value = lat.toFixed(7);
    el.longitude.value = lon.toFixed(7);
    if (initializeFacilityMap()) {
      const position = [lat, lon];
      leafletMap.setView(position, Math.max(leafletMap.getZoom(), 15));
      if (!facilityMarker) {
        facilityMarker = window.L.marker(position, { draggable: true }).addTo(leafletMap);
        facilityMarker.on('dragend', () => {
          const point = facilityMarker.getLatLng();
          updateFacilityCoordinates(point.lat, point.lng, 'Đã tinh chỉnh vị trí thủ công.');
        });
      } else {
        facilityMarker.setLatLng(position);
      }
    }
    if (message) el.mapStatus.textContent = message;
    return true;
  }

  async function geocodeFacilityAddress(address, sequence) {
    el.mapStatus.textContent = 'Đang tìm vị trí theo địa chỉ...';
    try {
      const result = await api.geocodeFacilityAddress(address);
      if (sequence !== geocodeSequence) return;
      if (!result.found) {
        el.mapStatus.textContent = 'Không tìm thấy địa chỉ. Hãy bấm bản đồ hoặc nhập tọa độ thủ công.';
        return;
      }
      updateFacilityCoordinates(
        result.latitude,
        result.longitude,
        `Đã định vị: ${result.display_name || 'vị trí theo địa chỉ'}. Có thể kéo marker để tinh chỉnh.`
      );
    } catch (error) {
      if (sequence === geocodeSequence) {
        el.mapStatus.textContent = error.message || 'Không thể tìm tọa độ lúc này. Có thể đặt marker thủ công.';
      }
    }
  }

  function scheduleFacilityGeocode(address, delay = 800) {
    window.clearTimeout(geocodeTimeout);
    const sequence = ++geocodeSequence;
    const value = address.trim();
    if (value.length < 5) {
      el.mapStatus.textContent = 'Nhập địa chỉ chi tiết để tìm vị trí trên bản đồ.';
      return;
    }
    geocodeTimeout = window.setTimeout(() => geocodeFacilityAddress(value, sequence), delay);
  }

  function setFacilityCoordinateInputs(latitude, longitude) {
    el.latitude.value = latitude === null || latitude === undefined ? '' : String(latitude);
    el.longitude.value = longitude === null || longitude === undefined ? '' : String(longitude);
    if (latitude !== null && latitude !== undefined
        && longitude !== null && longitude !== undefined) {
      updateFacilityCoordinates(latitude, longitude, 'Đã tải tọa độ đã lưu.');
    } else {
      initializeFacilityMap();
      facilityMarker?.remove();
      facilityMarker = null;
    }
  }

  function setAdminView(view, { updateUrl = true } = {}) {
    adminView = view === 'reviews' ? 'reviews' : 'facilities';
    for (const section of el.views) {
      section.hidden = section.dataset.adminView !== adminView;
    }
    shell.setActiveAdminNav(adminView);
    if (updateUrl) {
      const url = new URL(window.location.href);
      if (adminView === 'reviews') url.searchParams.set('view', 'reviews');
      else url.searchParams.delete('view');
      window.history.pushState(
        window.history.state,
        '',
        `${url.pathname}${url.search}${url.hash}`
      );
    }
    if (adminView === 'reviews') {
      loadReviewFacilities();
      loadReviews();
    } else {
      polling?.refreshNow();
    }
  }

  function redirectForReviewStatus(error) {
    if (error.status === 401) {
      window.location.replace('/dang-nhap.html');
      return true;
    }
    if (error.status === 403) {
      window.location.replace(state.USER_HOME);
      return true;
    }
    return false;
  }

  async function loadReviewFacilities() {
    const requestId = ++reviewFacilitiesRequestId;
    const selectedCourtId = el.reviewFacilityCourt.value;
    el.reviewFacilityMessage.textContent = 'Đang tải danh sách sân...';
    el.reviewFacilityCourt.disabled = true;
    try {
      const firstPage = await api.listAdminFacilities({ page: 1, page_size: 50 });
      if (!Array.isArray(firstPage.facilities) || !firstPage.pagination) {
        throw new Error('Danh sách cơ sở không hợp lệ.');
      }
      const pageCount = Math.max(1, Number(firstPage.pagination.total_pages) || 1);
      const facilities = [...firstPage.facilities];
      for (let page = 2; page <= pageCount; page += 1) {
        const result = await api.listAdminFacilities({ page, page_size: 50 });
        if (!Array.isArray(result.facilities) || !result.pagination) {
          throw new Error('Danh sách cơ sở không hợp lệ.');
        }
        facilities.push(...result.facilities);
      }
      const facilitiesWithCourts = await Promise.all(facilities.map(async (facility) => {
        const result = await api.getAdminFacility(facility.id);
        if (!result.facility || !Array.isArray(result.courts)) {
          throw new Error(`Danh sách sân của ${facility.name} không hợp lệ.`);
        }
        return { facility: result.facility, courts: result.courts };
      }));
      if (requestId !== reviewFacilitiesRequestId) return;
      const courtsById = new Map();
      for (const { facility, courts } of facilitiesWithCourts) {
        for (const court of courts) {
          const id = String(court.id);
          if (!/^[1-9]\d*$/.test(id)) {
            throw new Error(`Mã sân không hợp lệ tại cơ sở ${facility.name}.`);
          }
          if (!courtsById.has(id)) {
            courtsById.set(id, {
              id,
              name: court.name,
              isActive: Boolean(court.is_active) && Boolean(facility.is_active)
            });
          }
        }
      }
      const options = [new Option('Tất cả cơ sở', '')];
      const courts = [...courtsById.values()].sort((first, second) =>
        first.name.localeCompare(second.name, 'vi') || first.id.localeCompare(second.id)
      );
      for (const court of courts) {
        const label = court.isActive ? court.name : `${court.name} (Tạm khóa)`;
        options.push(new Option(label, court.id));
      }
      el.reviewFacilityCourt.replaceChildren(...options);
      const selectedCourtExists = selectedCourtId === '' || courtsById.has(selectedCourtId);
      el.reviewFacilityCourt.value = selectedCourtExists ? selectedCourtId : '';
      el.reviewFacilityCourt.disabled = false;
      el.reviewFacilityMessage.textContent = '';
      if (!selectedCourtExists) {
        reviewPage = 1;
        if (adminView === 'reviews') loadReviews();
      }
    } catch (error) {
      if (requestId !== reviewFacilitiesRequestId) return;
      if (!redirectForReviewStatus(error)) {
        el.reviewFacilityCourt.disabled = true;
        el.reviewFacilityMessage.textContent = error.message || 'Không thể tải danh sách sân.';
      }
    }
  }

  function getReviewLocationFilters() {
    const value = el.reviewFacilityCourt.value;
    if (value === '') return {};
    if (!/^[1-9]\d*$/.test(value)) throw new Error('Lựa chọn sân không hợp lệ.');
    return { court_id: value };
  }

  function appendReviewCell(row, text, className = '') {
    const cell = node('td', text);
    cell.className = `py-3 px-space-md align-top ${className}`.trim();
    row.append(cell);
    return cell;
  }

  function formatReviewDate(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    return new Intl.DateTimeFormat('vi-VN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Ho_Chi_Minh'
    }).format(date);
  }

  function renderReviewStats(reviews, total) {
    const visible = reviews.filter((review) => review.status !== 'HIDDEN').length;
    const hidden = reviews.length - visible;
    const average = reviews.length
      ? reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length
      : null;
    el.reviewStatsTotal.textContent = Number.isFinite(total)
      ? new Intl.NumberFormat('vi-VN').format(total)
      : '—';
    const formattedAverage = window.SportBookingFormat.formatFacilityRating(average);
    el.reviewStatsAverage.textContent = formattedAverage === null ? '—' : `${formattedAverage}/5`;
    el.reviewStatsStatus.textContent = total === null ? '—' : `${visible} · ${hidden}`;
  }

  function createReviewRowsMessage(message) {
    const row = document.createElement('tr');
    const cell = node('td', message);
    cell.colSpan = 9;
    cell.className = 'py-8 px-space-md text-center text-on-surface-variant';
    row.append(cell);
    return row;
  }

  function renderReviewRowsMessage(message) {
    el.reviewRows.replaceChildren(createReviewRowsMessage(message));
  }

  function renderAdminReviews(reviews) {
    const rows = reviews.map((review) => {
      const row = document.createElement('tr');
      row.className = 'hover:bg-surface-container-low transition-colors';
      appendReviewCell(row, review.facility_name || '—');
      appendReviewCell(row, review.court_name || '—', 'font-semibold text-on-surface');
      const rating = window.SportBookingFormat.formatFacilityRating(review.rating);
      appendReviewCell(row, rating === null ? '—' : `${rating}/5`, 'whitespace-nowrap');
      appendReviewCell(row, review.comment || 'Không có nhận xét', 'max-w-[360px] whitespace-pre-wrap break-words');
      const images = appendReviewCell(row, '', 'min-w-[140px]');
      const imageGrid = node('div', '');
      imageGrid.className = 'flex flex-wrap gap-1';
      (review.images || []).forEach((image, index) => {
        const link = node('a', '');
        link.href = image.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', `Xem ảnh đánh giá ${index + 1} kích thước lớn`);
        const thumbnail = node('img', '');
        thumbnail.src = image.url;
        thumbnail.alt = `Ảnh đánh giá ${index + 1}`;
        thumbnail.loading = 'lazy';
        thumbnail.className = 'h-12 w-12 rounded-md object-cover';
        link.append(thumbnail);
        imageGrid.append(link);
      });
      images.append(imageGrid);
      appendReviewCell(row, formatReviewDate(review.created_at), 'whitespace-nowrap');
      appendReviewCell(
        row,
        review.is_anonymous ? 'Người chơi ẩn danh' : review.reviewer_name || 'Người dùng'
      );
      appendReviewCell(row, review.status === 'HIDDEN' ? 'Đã ẩn' : 'Đang hiển thị');

      const actions = document.createElement('td');
      actions.className = 'py-3 px-space-md text-right align-top';
      const hideButton = node('button', review.status === 'HIDDEN' ? 'Đã ẩn' : 'Ẩn đánh giá');
      hideButton.type = 'button';
      hideButton.className = 'rounded-lg border border-error/30 px-3 py-2 font-label-sm text-label-sm text-error disabled:opacity-50';
      hideButton.disabled = review.status === 'HIDDEN';
      hideButton.setAttribute(
        'aria-label',
        review.status === 'HIDDEN' ? 'Đánh giá đã ẩn' : `Ẩn đánh giá ${review.court_name || ''}`
      );
      hideButton.addEventListener('click', async () => {
        if (!window.confirm('Xác nhận ẩn đánh giá này?')) return;
        hideButton.disabled = true;
        try {
          await reviewsApi.hide(review.id);
          await loadReviews();
        } catch (error) {
          if (!redirectForReviewStatus(error)) {
            el.reviewMessage.textContent = error.message || 'Không thể ẩn đánh giá.';
          }
          hideButton.disabled = false;
        }
      });
      actions.append(hideButton);
      row.append(actions);
      return row;
    });
    if (rows.length === 0) {
      renderReviewRowsMessage('Chưa có đánh giá phù hợp.');
      return;
    }
    el.reviewRows.replaceChildren(...rows);
  }

  async function loadReviews() {
    const requestId = ++reviewListRequestId;
    el.reviewMessage.textContent = 'Đang tải đánh giá...';
    renderReviewStats([], null);
    renderReviewRowsMessage('Đang tải danh sách đánh giá...');
    try {
      const data = await reviewsApi.listAdmin({
        ...getReviewLocationFilters(),
        rating: el.reviewRating.value,
        status: el.reviewStatus.value,
        page: reviewPage,
        limit: 10
      });
      if (requestId !== reviewListRequestId) return;
      if (!Array.isArray(data.reviews) || !data.pagination) {
        throw new Error('Dữ liệu đánh giá không hợp lệ.');
      }
      reviewTotalPages = Math.max(1, Number(data.pagination.totalPages) || 1);
      if (reviewPage > reviewTotalPages) {
        reviewPage = reviewTotalPages;
        await loadReviews();
        return;
      }
      renderAdminReviews(data.reviews);
      renderReviewStats(data.reviews, Number(data.pagination.total));
      el.reviewPrevious.disabled = reviewPage <= 1;
      el.reviewNext.disabled = reviewPage >= reviewTotalPages;
      el.reviewPageLabel.textContent = `Trang ${reviewPage}/${reviewTotalPages}`;
      el.reviewMessage.textContent = `${Number(data.pagination.total) || 0} đánh giá`;
    } catch (error) {
      if (requestId !== reviewListRequestId) return;
      if (!redirectForReviewStatus(error)) {
        const message = error.message || 'Không thể tải danh sách đánh giá.';
        el.reviewMessage.textContent = message;
        renderReviewRowsMessage(message);
      }
    }
  }

  const initialFacilityRow = document.createElement('tr');
  const initialFacilityCell = node('td', 'Đang tải danh sách cơ sở...');
  initialFacilityCell.colSpan = 8;
  initialFacilityCell.className = 'py-6 text-center text-on-surface-variant';
  initialFacilityRow.append(initialFacilityCell);
  document.getElementById('mockupFacilityRows')?.replaceChildren(initialFacilityRow);
  document.querySelectorAll('span.material-symbols-outlined').forEach((span) => {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const classes = span.className.split(/\s+/)
      .filter((name) => name && name !== 'material-symbols-outlined');
    if (classes.length) icon.setAttribute('class', classes.join(' '));
    window.SportBookingIcons.setIcon(icon, span.textContent.trim());
    span.replaceWith(icon);
  });
  function formatMoney(value) {
    return `${new Intl.NumberFormat('vi-VN').format(Number(value) || 0)} đ`;
  }

  async function authorize() {
    return Boolean(await shell.authorizeAdmin({
      api,
      state,
      guard: el.guard,
      guardMessage: el.guardMessage,
      guardRetry: el.guardRetry,
      app: el.app,
      header: el.header
    }));
  }

  function updateDistrictOptions(facilities) {
    const mockupDistrict = document.getElementById('mockupFacilityDistrict');
    const selected = el.district.value;
    const districts = [...new Set(facilities.map((facility) => facility.district).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right, 'vi'));
    const options = [new Option('Tất cả', '')];
    for (const district of districts) options.push(new Option(district, district));
    el.district.replaceChildren(...options);
    if (districts.includes(selected)) el.district.value = selected;
    if (mockupDistrict && !mockupDistrict.value) mockupDistrict.value = selected;
  }

  function renderFacilities(facilities, total = latestTotal) {
    latestFacilities = facilities;
    updateDistrictOptions(facilities);
    renderMockupFacilities(facilities, total);
    const rows = facilities.map((facility) => {
      const row = document.createElement('tr');
      const identity = node('td');
      const identityGroup = node('div');
      identityGroup.className = 'flex items-center gap-3';
      const details = node('div');
      details.className = 'flex flex-col min-w-0';
      details.append(
        node('strong', facility.name),
        node('span', `${facility.address} · ${facility.district}`)
      );
      identityGroup.append(buildFacilityThumbnail(facility), details);
      if (facilityState.buildFacilityRowModel(facility).no_courts) {
        const noCourts = node('span', 'Chưa có sân');
        noCourts.className = 'admin-facility-empty-courts';
        noCourts.setAttribute('data-no-courts', '');
        details.append(noCourts);
      }
      identity.append(identityGroup);
      row.append(identity);
      const hours = facility.opening_time && facility.closing_time
        ? `${facilityState.formatHours(facility.opening_time)} - ${facilityState.formatHours(facility.closing_time)}`
        : 'Chưa thiết lập giờ hoạt động';
      row.append(node('td', hours));
      row.append(node('td', `${facility.active_court_count}/${facility.court_count}`));
      row.append(node('td', facility.active_booking_count));
      const status = node('td');
      status.className = 'admin-facility-status';
      status.dataset.active = String(facility.is_active);
      status.append(node('span', facility.is_active ? 'Đang hoạt động' : 'Tạm khóa'));
      const statusToggle = node('input');
      statusToggle.type = 'checkbox';
      statusToggle.checked = Boolean(facility.is_active);
      statusToggle.dataset.facilityId = String(facility.id);
      statusToggle.setAttribute(
        'aria-label',
        `${facility.is_active ? 'Tạm khóa' : 'Mở lại'} ${facility.name}`
      );
      statusToggle.addEventListener('change', toggleFacility);
      status.append(statusToggle);
      row.append(status);
      const actions = node('td');
      actions.className = 'admin-facility-actions';
      const edit = node('button', 'Sửa');
      edit.type = 'button';
      edit.className = 'admin-button admin-button--quiet';
      edit.prepend(window.SportBookingIcons.createIcon('edit', 'w-4 h-4'));
      edit.setAttribute('aria-label', `Sửa cơ sở ${facility.name}`);
      edit.addEventListener('click', () => openFacilityDialog(facility.id));
      actions.append(edit);
      const remove = node('button', 'Xóa');
      remove.type = 'button';
      remove.className = 'admin-button admin-button--danger';
      remove.prepend(window.SportBookingIcons.createIcon('delete', 'w-4 h-4'));
      remove.setAttribute('aria-label', `Xóa cơ sở ${facility.name}`);
      remove.addEventListener('click', () => deleteFacility(facility));
      actions.append(remove);
      row.append(actions);
      return row;
    });
    if (rows.length === 0) {
      const row = document.createElement('tr');
      const cell = node('td', 'Không có cơ sở phù hợp.');
      cell.colSpan = 6;
      row.append(cell);
      rows.push(row);
    }
    el.rows.replaceChildren(...rows);
  }

  function renderMockupFacilities(facilities, total) {
    const body = document.getElementById('mockupFacilityRows');
    if (!body) return;
    const range = document.querySelector('[data-admin-facility-pagination-range]');
    const paginationTotal = document.querySelector('[data-admin-facility-pagination-total]');
    if (range) {
      const first = total ? (appliedFilters.page - 1) * FACILITY_PAGE_SIZE + 1 : 0;
      range.textContent = `${first} - ${Math.min(first + facilities.length - 1, total)}`;
    }
    if (paginationTotal) paginationTotal.textContent = new Intl.NumberFormat('vi-VN').format(total);
    const rows = facilities.map((facility, index) => buildMockupFacilityRow(facility, index));
    if (!rows.length) {
      const row = document.createElement('tr');
      const cell = node('td', 'Không có cơ sở phù hợp.');
      cell.colSpan = 8;
      cell.className = 'py-6 text-center text-on-surface-variant';
      row.append(cell);
      rows.push(row);
    }
    body.replaceChildren(...rows);
    window.SportBookingIcons?.renderAll(body);
  }

  function buildMockupFacilityRow(facility, pageIndex) {
      const model = facilityState.buildFacilityRowModel(facility);
      const row = document.createElement('tr');
      row.dataset.facilityId = model.id;
      row.className = 'hover:bg-surface-container-low transition-colors';

      const serialNumber = facilityState.facilitySerialNumber(
        appliedFilters.page,
        pageIndex,
        FACILITY_PAGE_SIZE
      );
      const sequence = node('td', String(serialNumber));
      sequence.className = 'py-4 px-space-md font-label-sm text-label-sm font-semibold text-primary';
      row.append(sequence);

      const identity = document.createElement('td');
      identity.className = 'py-4 px-space-md';
      const identityGroup = document.createElement('div');
      identityGroup.className = 'flex items-center gap-3';
      const image = buildFacilityThumbnail(facility);
      const details = document.createElement('div');
      details.className = 'flex flex-col min-w-0';
      const name = node('span', facility.name);
      name.className = 'font-label-lg text-label-lg text-on-surface font-semibold truncate';
      const address = node('span', `${facility.address} · ${facility.district}`);
      address.className = 'font-body-sm text-body-sm text-on-surface-variant truncate';
      details.append(name, address);
      if (model.no_courts) {
        const noCourts = node('span', 'Chưa có sân');
        noCourts.className = 'text-xs text-on-surface-variant';
        noCourts.setAttribute('data-no-courts', '');
        details.append(noCourts);
      }
      identityGroup.append(image, details);
      identity.append(identityGroup);
      row.append(identity);

      const addressCell = node('td');
      addressCell.className = 'py-4 px-space-md text-on-surface-variant max-w-[220px]';
      const addressWrapper = node('div');
      addressWrapper.className = 'flex items-start gap-1 min-w-0';
      const placeIcon = window.SportBookingIcons.createIcon(
        'place',
        'text-[16px] shrink-0 mt-0.5'
      );
      const addressText = node('span', facility.address || '—');
      addressText.className = 'line-clamp-2 break-words';
      addressWrapper.append(placeIcon, addressText);
      addressCell.append(addressWrapper);
      row.append(addressCell);

      const hoursCell = node('td', model.hours);
      hoursCell.className = 'py-4 px-space-md font-label-md text-label-md text-on-surface whitespace-nowrap';
      row.append(hoursCell);

      const courtCount = node('td', `${facility.active_court_count}/${facility.court_count}`);
      courtCount.className = 'py-4 px-space-md text-center';
      row.append(courtCount);

      const hotline = node('td', facility.hotline || '—');
      hotline.className = 'py-4 px-space-md font-label-md text-label-md text-on-surface max-w-[130px] whitespace-nowrap overflow-hidden text-ellipsis';
      hotline.title = facility.hotline || '';
      row.append(hotline);

      const status = document.createElement('td');
      status.className = 'py-4 px-space-md text-center';
      const statusText = node('span', model.status_text);
      statusText.className = 'mr-2';
      status.append(statusText);
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = model.is_active;
      toggle.className = 'sr-only peer';
      toggle.dataset.facilityId = model.id;
      toggle.setAttribute('aria-label', model.toggle_label);
      toggle.addEventListener('change', toggleFacility);
      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'relative inline-flex items-center cursor-pointer';
      const toggleTrack = node('div');
      toggleTrack.className = 'w-11 h-6 bg-surface-variant rounded-full peer peer-checked:bg-primary after:content-[\'\'] after:absolute after:top-[2px] after:left-[2px] after:bg-surface-container-lowest after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full';
      toggleLabel.append(toggle, toggleTrack);
      status.append(toggleLabel);
      row.append(status);

      const actions = document.createElement('td');
      actions.className = 'py-4 px-space-md text-right';
      const edit = node('button', 'Sửa');
      edit.type = 'button';
      edit.className = 'inline-flex items-center gap-2 rounded-lg bg-surface-container px-3 py-2 text-on-surface hover:bg-surface-container-high';
      edit.prepend(window.SportBookingIcons.createIcon('edit', 'w-4 h-4'));
      edit.setAttribute('aria-label', `Sửa cơ sở ${facility.name}`);
      edit.addEventListener('click', () => openFacilityDialog(facility.id));
      actions.append(edit);
      const remove = node('button', 'Xóa');
      remove.type = 'button';
      remove.className = 'inline-flex items-center gap-2 rounded-lg border border-error/30 bg-error-container px-3 py-2 text-error hover:bg-error-container/80';
      remove.prepend(window.SportBookingIcons.createIcon('delete', 'w-4 h-4'));
      remove.setAttribute('aria-label', `Xóa cơ sở ${facility.name}`);
      remove.addEventListener('click', () => deleteFacility(facility));
      actions.append(remove);
      row.append(actions);
      return row;
  }

  function renderSummary(summary = latestSummary) {
    const values = facilityState.updateFacilitySummary(summary);
    latestSummary = values;
    const number = new Intl.NumberFormat('vi-VN');
    const total = document.querySelector('[data-admin-facility-total]');
    const active = document.querySelector('[data-admin-facility-active-facilities]');
    const inactive = document.querySelector('[data-admin-facility-inactive-facilities]');
    const fillRate = document.querySelector('[data-admin-facility-fill-rate]');
    if (total) total.textContent = number.format(values.total_facilities);
    if (active) active.textContent = number.format(values.active_facilities);
    if (inactive) inactive.textContent = number.format(values.inactive_facilities);
    if (fillRate) {
      fillRate.textContent = `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })
        .format(values.avg_fill_rate_percent)}%`;
    }
  }

  function updateMockupPagination() {
    const buttons = [...document.querySelectorAll('[data-admin-page-number]')];
    const start = Math.max(1, Math.min(appliedFilters.page - 1, pageCount - buttons.length + 1));
    buttons.forEach((button, index) => {
      const page = start + index;
      button.dataset.adminPageNumber = String(page);
      button.hidden = page > pageCount;
      button.disabled = page > pageCount;
      button.className = page === appliedFilters.page
        ? 'w-8 h-8 rounded-lg bg-primary text-on-primary font-semibold flex items-center justify-center shadow-sm'
        : 'w-8 h-8 rounded-lg bg-surface-container-lowest hover:bg-surface-container-high text-on-surface flex items-center justify-center transition-all';
    });
    document.querySelectorAll('[data-admin-page="previous"]').forEach((button) => {
      button.disabled = appliedFilters.page <= 1;
    });
    document.querySelectorAll('[data-admin-page="next"]').forEach((button) => {
      button.disabled = appliedFilters.page >= pageCount;
    });
  }

  async function loadFacilities(isPolling = false) {
    const id = ++requestId;
    try {
      const result = await api.listAdminFacilities({
        ...appliedFilters,
        page_size: FACILITY_PAGE_SIZE
      });
      if (id !== requestId) return false;
      if (!Array.isArray(result.facilities) || !result.pagination) {
        throw new Error('Danh sách cơ sở không hợp lệ.');
      }
      if (!result.summary || [
        'total_facilities', 'active_facilities', 'inactive_facilities', 'avg_fill_rate_percent'
      ].some((key) => !Number.isFinite(Number(result.summary[key])))) {
        throw new Error('Số liệu tổng hợp cơ sở không hợp lệ.');
      }
      pageCount = Math.max(1, Number(result.pagination.total_pages) || 1);
      if (appliedFilters.page > pageCount) {
        appliedFilters.page = pageCount;
        return loadFacilities(isPolling);
      }
      latestFacilities = result.facilities;
      latestTotal = Number(result.pagination.total) || 0;
      renderSummary({
        total_facilities: Number(result.summary.total_facilities),
        active_facilities: Number(result.summary.active_facilities),
        inactive_facilities: Number(result.summary.inactive_facilities),
        avg_fill_rate_percent: Number(result.summary.avg_fill_rate_percent)
      });
      if (el.drawerBackdrop.hidden) renderFacilities(latestFacilities, latestTotal);
      el.summary.textContent = `Trang ${appliedFilters.page} / ${pageCount} · ${result.pagination.total} cơ sở`;
      el.previous.disabled = appliedFilters.page <= 1;
      el.next.disabled = appliedFilters.page >= pageCount;
      updateMockupPagination();
      el.status.textContent = 'Danh sách được cập nhật tự động.';
      return true;
    } catch (error) {
      if (error.status === 401) window.location.replace('/dang-nhap.html');
      else if (error.status === 403) window.location.replace(state.USER_HOME);
      else if (!isPolling) el.status.textContent = error.message || 'Không thể tải danh sách cơ sở.';
      if (isPolling) throw error;
      return false;
    }
  }

  function fillFacilityForm(facility) {
    for (const [field, id] of Object.entries(facilityFields)) {
      const input = document.getElementById(id);
      const value = facility[field];
      input.value = field === 'amenities'
        ? Array.isArray(value) ? value.join('\n') : ''
        : field.endsWith('_time') ? facilityState.formatHours(value) : value || '';
    }
    document.getElementById('facilityIsActive').checked = facility.is_active;
  }

  function fillCourtForm(court = {}) {
    for (const [field, id] of Object.entries(courtFields)) {
      document.getElementById(id).value = court[field] ?? '';
    }
    document.getElementById('courtIsActive').checked = court.is_active !== false;
    el.courtForm.dataset.courtId = court.id || '';
    el.courtForm.dataset.updatedAt = court.updated_at || '';
    el.courtForm.dataset.isActive = String(court.is_active !== false);
    document.getElementById('courtActiveLabel').textContent =
      court.is_active === false ? 'Tạm khóa' : 'Đang hoạt động';
    el.courtFormTitle.textContent = court.id ? 'Chỉnh sửa sân' : 'Thêm sân';
    el.courtError.hidden = true;
    el.courtForm.hidden = false;
    document.getElementById('courtName').focus();
  }

  function renderCourts(courts) {
    const rows = courts.map((court) => {
      const row = node('article');
      row.className = 'admin-facility-court';
      const details = node('div');
      details.append(
        node('strong', court.name),
        node('span', `${court.sport_type} · ${formatMoney(court.price_normal)} - ${formatMoney(court.price_peak)} · ${court.is_active ? 'Đang hoạt động' : 'Tạm khóa'}`)
      );
      const edit = node('button', 'Sửa');
      edit.type = 'button';
      edit.className = 'admin-button admin-button--quiet';
      edit.addEventListener('click', () => fillCourtForm(court));
      edit.setAttribute('aria-label', `Sửa sân ${court.name}`);
      const remove = node('button', 'Xóa');
      remove.type = 'button';
      remove.className = 'admin-button admin-button--danger';
      remove.setAttribute('aria-label', `Xóa sân ${court.name}`);
      remove.addEventListener('click', () => deleteCourt(court));
      const actions = node('div');
      actions.className = 'admin-facility-form__actions';
      actions.append(edit, remove);
      row.append(details, actions);
      return row;
    });
    if (!rows.length) rows.push(node('p', 'Cơ sở chưa có sân.'));
    el.courtRows.replaceChildren(...rows);
  }

  function fillDrawerFacility(facility) {
    for (const field of document.querySelectorAll('[data-facility-field]')) {
      const key = field.dataset.facilityField;
      const value = facility[key];
      field.value = key.endsWith('_time') && typeof value === 'string'
        ? value.slice(0, 5)
        : value || '';
    }
    const amenities = Array.isArray(facility.amenities) ? facility.amenities : [];
    for (const checkbox of document.querySelectorAll('[data-facility-amenity]')) {
      const label = checkbox.closest('label')?.querySelector('span:last-child')?.textContent.trim();
      checkbox.checked = Boolean(label && amenities.includes(label));
    }
  }

  function revokeFacilityImagePreviews() {
    for (const image of facilityImages) {
      if (image.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(image.previewUrl);
    }
    facilityImages = [];
  }

  function renderFacilityImages() {
    const cards = facilityImages.map((image, index) => {
      const card = node('article');
      card.className = 'admin-facility-image';
      const thumbnail = node('img');
      thumbnail.src = image.previewUrl || image.url;
      thumbnail.alt = image.is_cover ? 'Ảnh bìa cơ sở' : `Ảnh cơ sở ${index + 1}`;
      thumbnail.addEventListener('error', () => {
        thumbnail.replaceWith(window.SportBookingIcons.createIcon('stadium', 'text-primary'));
      }, { once: true });
      card.append(thumbnail);
      if (image.progress !== undefined && image.progress < 100) {
        const progress = document.createElement('progress');
        progress.max = 100;
        progress.value = image.progress;
        progress.setAttribute('aria-label', `Tải ảnh ${index + 1}: ${image.progress}%`);
        card.append(progress);
      }
      const status = node('p', image.status || (image.url ? 'Đã tải lên' : 'Sẵn sàng tải lên khi lưu'));
      status.className = 'px-2 text-body-sm text-on-surface-variant';
      card.append(status);
      const actions = document.createElement('div');
      actions.className = 'admin-facility-image__actions';
      const cover = node('button', image.is_cover ? 'Ảnh bìa' : 'Chọn ảnh bìa');
      cover.type = 'button';
      cover.disabled = Boolean(image.is_cover || pending);
      cover.addEventListener('click', () => {
        facilityImages.forEach((entry, entryIndex) => { entry.is_cover = entryIndex === index; });
        renderFacilityImages();
      });
      actions.append(cover);
      for (const [direction, label] of [[-1, 'Lên'], [1, 'Xuống']]) {
        const move = node('button', label);
        move.type = 'button';
        move.disabled = Boolean(pending || index + direction < 0
          || index + direction >= facilityImages.length);
        move.addEventListener('click', () => {
          const target = index + direction;
          [facilityImages[index], facilityImages[target]] = [facilityImages[target], facilityImages[index]];
          renderFacilityImages();
        });
        actions.append(move);
      }
      const remove = node('button', 'Xóa ảnh');
      remove.type = 'button';
      remove.disabled = pending;
      remove.addEventListener('click', () => {
        const [removed] = facilityImages.splice(index, 1);
        if (removed.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(removed.previewUrl);
        if (removed.is_cover && facilityImages.length) facilityImages[0].is_cover = true;
        renderFacilityImages();
      });
      actions.append(remove);
      card.append(actions);
      return card;
    });
    el.imageGallery.replaceChildren(...cards);
  }

  async function addFacilityImageFiles(files) {
    const selected = [...files];
    if (!selected.length) return;
    const available = Math.max(0, 6 - facilityImages.length);
    const accepted = selected.slice(0, available);
    const errors = [];
    for (const file of accepted) {
      try {
        await facilityState.validateFacilityImageFile(file);
        facilityImages.push({
          file,
          previewUrl: URL.createObjectURL(file),
          is_cover: facilityImages.length === 0,
          progress: 0,
          status: 'Chờ tải lên'
        });
      } catch (error) {
        errors.push(`${file.name || 'Ảnh'}: ${error.message}`);
      }
    }
    if (selected.length > accepted.length) errors.push('Chỉ được tải tối đa 6 ảnh.');
    el.imageStatus.textContent = errors.join(' ') || `${facilityImages.length} / 6 ảnh đã chọn.`;
    renderFacilityImages();
  }

  async function uploadPendingFacilityImages() {
    for (const image of facilityImages) {
      if (!image.file || image.url) continue;
      image.status = 'Đang tải lên...';
      renderFacilityImages();
      try {
        const result = await api.uploadFacilityImage(image.file, (progress) => {
          image.progress = progress;
          renderFacilityImages();
        });
        image.url = result.url;
        image.file = null;
        image.progress = 100;
        image.status = 'Đã tải lên';
        renderFacilityImages();
      } catch (error) {
        image.status = 'Tải lên thất bại';
        renderFacilityImages();
        throw error;
      }
    }
  }

  function collectDrawerFacilityFormValues() {
    const values = {};
    for (const field of document.querySelectorAll('[data-facility-field]')) {
      values[field.dataset.facilityField] = field.value;
    }
    const existingAmenities = Array.isArray(currentFacility?.amenities)
      ? currentFacility.amenities
      : [];
    const options = [...document.querySelectorAll('[data-facility-amenity]')].map((checkbox) => (
      checkbox.closest('label')?.querySelector('span:last-child')?.textContent.trim()
    )).filter(Boolean);
    const selected = [...document.querySelectorAll('[data-facility-amenity]:checked')].map((checkbox) => (
      checkbox.closest('label')?.querySelector('span:last-child')?.textContent.trim()
    )).filter(Boolean);
    values.amenities = [
      ...existingAmenities.filter((amenity) => !options.includes(amenity)),
      ...selected
    ].join('\n');
    values.map_url = currentFacility?.map_url || '';
    values.image_url = currentFacility?.image_url || '';
    values.description = currentFacility?.description || '';
    values.rules = currentFacility?.rules || '';
    values.is_active = currentFacility?.is_active !== false;
    values.latitude = el.latitude.value;
    values.longitude = el.longitude.value;
    if (!values.closing_time && currentFacility?.closing_time) {
      values.closing_time = currentFacility.closing_time.slice(0, 5);
    }
    return values;
  }

  function readDrawerFacilityForm({ requireHotline = !currentFacility } = {}) {
    const values = collectDrawerFacilityFormValues();
    return facilityState.normalizeFacilityForm(values, { requireHotline });
  }

  function readFirstCourtForm() {
    return facilityState.normalizeCourtForm({
      name: document.getElementById('firstCourtName').value,
      sport_type: document.getElementById('firstCourtSport').value,
      price_normal: document.getElementById('firstCourtNormalPrice').value,
      price_peak: document.getElementById('firstCourtPeakPrice').value,
      description: '',
      is_active: true
    });
  }

  function showFacilityPreview() {
    const values = collectDrawerFacilityFormValues();
    const cover = facilityState.resolveFacilityCover(facilityImages, null);
    const coverElement = document.getElementById('facilityPreviewCover');
    const coverPlaceholder = document.getElementById('facilityPreviewCoverPlaceholder');
    coverElement.hidden = !cover;
    coverPlaceholder.hidden = Boolean(cover);
    coverElement.onerror = () => {
      coverElement.hidden = true;
      coverPlaceholder.hidden = false;
    };
    if (cover) coverElement.src = cover;
    const galleryItems = facilityImages.map((image, index) => {
      const thumbnail = node('img');
      thumbnail.src = image.previewUrl || image.url;
      thumbnail.alt = image.is_cover ? 'Ảnh bìa' : `Ảnh cơ sở ${index + 1}`;
      thumbnail.addEventListener('error', () => {
        thumbnail.replaceWith(window.SportBookingIcons.createIcon('stadium', 'text-primary'));
      }, { once: true });
      return thumbnail;
    });
    document.getElementById('facilityPreviewGallery').replaceChildren(...galleryItems);
    document.getElementById('facilityPreviewName').textContent = values.name || 'Tên cơ sở';
    document.getElementById('facilityPreviewAddress').textContent = values.address || 'Địa chỉ';
    document.getElementById('facilityPreviewHours').textContent =
      `Giờ hoạt động: ${values.opening_time || '—'} - ${values.closing_time || '—'}`;
    document.getElementById('facilityPreviewHotline').textContent =
      `Hotline: ${values.hotline || '—'}`;
    const amenities = values.amenities.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    document.getElementById('facilityPreviewAmenities').replaceChildren(
      ...(amenities.length ? amenities : ['Chưa cập nhật']).map((value) => node('li', value))
    );
    const courts = currentCourts.map((court) => ({ ...court }));
    if (!currentFacility) {
      courts.push({
        name: document.getElementById('firstCourtName').value,
        sport_type: document.getElementById('firstCourtSport').value,
        price_normal: document.getElementById('firstCourtNormalPrice').value,
        price_peak: document.getElementById('firstCourtPeakPrice').value
      });
    } else if (!el.courtForm.hidden) {
      const draftCourt = {
        id: el.courtForm.dataset.courtId,
        name: document.getElementById('courtName').value,
        sport_type: document.getElementById('courtSport').value,
        price_normal: document.getElementById('courtNormalPrice').value,
        price_peak: document.getElementById('courtPeakPrice').value
      };
      const existingIndex = courts.findIndex((court) => String(court.id) === draftCourt.id);
      if (existingIndex < 0) courts.push(draftCourt);
      else courts[existingIndex] = draftCourt;
    }
    const formatDraftPrice = (value) => /^\d+$/.test(String(value))
      ? formatMoney(Number(value))
      : '—';
    document.getElementById('facilityPreviewPrices').replaceChildren(
      ...(courts.length ? courts : [{ name: 'Chưa có sân', price_normal: '', price_peak: '' }])
        .map((court) => node('li', `${court.name || 'Sân'} · ${formatDraftPrice(court.price_normal)} / ${formatDraftPrice(court.price_peak)}`))
    );
    document.getElementById('facilityPreviewPolicy').textContent =
      values.cancellation_policy || 'Chưa có chính sách riêng.';
    const latitude = Number(el.latitude.value);
    const longitude = Number(el.longitude.value);
    const map = document.getElementById('facilityPreviewMap');
    const mapStatus = document.getElementById('facilityPreviewMapStatus');
    if (el.latitude.value && el.longitude.value
        && Number.isFinite(latitude) && Number.isFinite(longitude)
        && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
      const delta = 0.008;
      const params = new URLSearchParams({
        bbox: `${longitude - delta},${latitude - delta},${longitude + delta},${latitude + delta}`,
        layer: 'mapnik',
        marker: `${latitude},${longitude}`
      });
      map.src = `https://www.openstreetmap.org/export/embed.html?${params.toString()}`;
      map.hidden = false;
      mapStatus.textContent = 'Vị trí theo tọa độ trong bản nháp.';
    } else {
      map.removeAttribute('src');
      map.hidden = true;
      mapStatus.textContent = 'Chưa có vị trí bản đồ.';
    }
    el.previewBackdrop.hidden = false;
  }

  function clearFacilityErrors() {
    document.getElementById('facilityDrawerError').hidden = true;
    for (const error of document.querySelectorAll('[data-facility-error]')) error.hidden = true;
  }

  function showFacilityError(error) {
    const field = error.field || error.details?.field;
    const fieldError = field
      ? document.querySelector(`[data-facility-error="${field}"]`)
      : null;
    if (fieldError) {
      fieldError.textContent = error.message;
      fieldError.hidden = false;
      document.querySelector(`[data-facility-field="${field}"]`)?.focus();
      return;
    }
    const drawerError = document.getElementById('facilityDrawerError');
    drawerError.textContent = error.message || 'Không thể lưu cơ sở.';
    drawerError.hidden = false;
  }

  async function openFacilityDialog(id = '') {
    clearFacilityErrors();
    el.formError.hidden = true;
    el.courtForm.hidden = true;
    document.getElementById('newFacilityCourtFields').hidden = Boolean(id);
    revokeFacilityImagePreviews();
    window.clearTimeout(geocodeTimeout);
    geocodeSequence += 1;
    setFacilityCoordinateInputs(null, null);
    if (!id) {
      currentFacility = null;
      currentCourts = [];
      document.querySelector('[data-facility-field="hotline"]').required = true;
      el.drawerTitle.textContent = 'Thêm / Chỉnh sửa cơ sở thể thao';
      fillDrawerFacility({
        name: '', address: '', district: '', opening_time: '', closing_time: '',
        hotline: '', map_url: '', image_url: '', amenities: [], description: '',
        rules: '', cancellation_policy: '', is_active: true
      });
      document.getElementById('firstCourtName').value = '';
      document.getElementById('firstCourtSport').value = 'BADMINTON';
      document.getElementById('firstCourtNormalPrice').value = '';
      document.getElementById('firstCourtPeakPrice').value = '';
      el.mapStatus.textContent = 'Nhập địa chỉ để tìm vị trí trên bản đồ.';
      el.imageStatus.textContent = '';
      renderFacilityImages();
      el.drawerBackdrop.hidden = false;
      initializeFacilityMap();
      document.querySelector('[data-facility-field="name"]').focus();
      return true;
    }
    try {
      const result = await api.getAdminFacility(id);
      currentFacility = result.facility;
      currentCourts = result.courts;
      document.querySelector('[data-facility-field="hotline"]').required = false;
      el.drawerTitle.textContent = 'Thêm / Chỉnh sửa cơ sở thể thao';
      fillDrawerFacility(result.facility);
      renderCourts(result.courts);
      facilityImages = (result.facility.images || (result.facility.image_url ? [{
        url: result.facility.image_url,
        sort_order: 0,
        is_cover: true
      }] : [])).map((image) => ({
        url: image.url,
        previewUrl: image.url,
        is_cover: Boolean(image.is_cover),
        progress: 100,
        status: 'Đã lưu'
      }));
      renderFacilityImages();
      el.imageStatus.textContent = `${facilityImages.length} / 6 ảnh đã lưu.`;
      setFacilityCoordinateInputs(result.facility.latitude, result.facility.longitude);
      el.drawerBackdrop.hidden = false;
      initializeFacilityMap();
      if (result.facility.latitude === null || result.facility.latitude === undefined
          || result.facility.longitude === null || result.facility.longitude === undefined) {
        scheduleFacilityGeocode(result.facility.address, 0);
      }
      document.querySelector('[data-facility-field="name"]').focus();
      return true;
    } catch (error) {
      el.status.textContent = error.message || 'Không thể tải thông tin cơ sở.';
      return false;
    }
  }

  function confirmStatusChange({ resource, name, next }) {
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const modal = document.createElement('div');
      modal.className = 'admin-modal';
      const dialog = document.createElement('section');
      dialog.className = 'admin-dialog';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', 'facilityStatusConfirmationTitle');
      const header = document.createElement('header');
      header.className = 'admin-dialog__header';
      const title = document.createElement('h2');
      title.id = 'facilityStatusConfirmationTitle';
      title.textContent = next ? `Mở lại ${resource}` : `Tạm khóa ${resource}`;
      const body = document.createElement('div');
      body.className = 'admin-dialog__body';
      const description = document.createElement('p');
      description.className = 'admin-dialog__description';
      description.textContent = `${next ? 'Bạn muốn mở lại' : 'Bạn muốn tạm khóa'} ${resource} “${name}”?`;
      body.append(description);
      const footer = document.createElement('footer');
      footer.className = 'admin-dialog__footer';
      const cancel = node('button', 'Hủy');
      cancel.type = 'button';
      cancel.className = 'admin-button admin-button--quiet';
      const confirm = node('button', next ? 'Mở lại' : 'Tạm khóa');
      confirm.type = 'button';
      confirm.className = next
        ? 'admin-button admin-button--quiet'
        : 'admin-button admin-button--danger';
      footer.append(cancel, confirm);
      header.append(title);
      dialog.append(header, body, footer);
      modal.append(dialog);
      document.body.append(modal);

      function close(accepted) {
        document.removeEventListener('keydown', onKeydown);
        modal.remove();
        if (previousFocus?.isConnected) previousFocus.focus();
        resolve(accepted);
      }

      function onKeydown(event) {
        if (event.key === 'Escape') {
          event.preventDefault();
          close(false);
        } else if (event.key === 'Tab') {
          event.preventDefault();
          (document.activeElement === cancel ? confirm : cancel).focus();
        }
      }

      modal.addEventListener('click', (event) => {
        if (event.target === modal) close(false);
      });
      cancel.addEventListener('click', () => close(false));
      confirm.addEventListener('click', () => close(true));
      document.addEventListener('keydown', onKeydown);
      cancel.focus();
    });
  }

  function confirmDeletion(model) {
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const modal = document.createElement('div');
      modal.className = 'admin-modal';
      const dialog = document.createElement('section');
      dialog.className = 'admin-dialog';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', 'facilityDeleteConfirmationTitle');
      const header = document.createElement('header');
      header.className = 'admin-dialog__header';
      const title = node('h2', model.title);
      title.id = 'facilityDeleteConfirmationTitle';
      const body = document.createElement('div');
      body.className = 'admin-dialog__body';
      const description = node('p', model.description);
      description.className = 'admin-dialog__description';
      body.append(description);
      const footer = document.createElement('footer');
      footer.className = 'admin-dialog__footer';
      const keep = node('button', model.keep_label);
      keep.type = 'button';
      keep.className = 'admin-button admin-button--quiet';
      const confirm = node('button', model.confirm_label);
      confirm.type = 'button';
      confirm.className = 'admin-button admin-button--danger';
      footer.append(keep, confirm);
      header.append(title);
      dialog.append(header, body, footer);
      modal.append(dialog);
      document.body.append(modal);

      function close(accepted) {
        document.removeEventListener('keydown', onKeydown);
        modal.remove();
        if (previousFocus?.isConnected) previousFocus.focus();
        resolve(accepted);
      }

      function onKeydown(event) {
        if (event.key === 'Escape') {
          event.preventDefault();
          close(false);
        } else if (event.key === 'Tab') {
          event.preventDefault();
          (document.activeElement === keep ? confirm : keep).focus();
        }
      }

      modal.addEventListener('click', (event) => {
        if (event.target === modal) close(false);
      });
      keep.addEventListener('click', () => close(false));
      confirm.addEventListener('click', () => close(true));
      document.addEventListener('keydown', onKeydown);
      keep.focus();
    });
  }

  function confirmFacilityDeletion(facility) {
    return confirmDeletion(facilityState.buildFacilityDeleteConfirmation(facility));
  }

  function confirmCourtDeletion(court) {
    return confirmDeletion({
      title: `Xóa sân ${court.name}?`,
      description: 'Sân có lịch sử đặt sẽ không thể xóa. Hành động này không thể hoàn tác.',
      keep_label: 'Giữ lại',
      confirm_label: 'Xóa sân'
    });
  }

  function showFacilityMutationBanner(message, isError = false) {
    el.banner.textContent = message;
    el.banner.dataset.kind = isError ? 'error' : 'success';
    el.banner.hidden = false;
  }

  async function deleteFacility(facility) {
    if (!await confirmFacilityDeletion(facility)) return false;
    facilityStatusUpdates += 1;
    try {
      await api.deleteAdminFacility(facility.id, {
        expected_updated_at: facility.updated_at
      });
      latestFacilities = latestFacilities.filter(
        (item) => String(item.id) !== String(facility.id)
      );
      latestTotal = Math.max(0, latestTotal - 1);
      renderFacilities(latestFacilities, latestTotal);
      const refreshed = await loadFacilities();
      showFacilityMutationBanner(`Đã xóa cơ sở ${facility.name}`);
      if (!refreshed) {
        el.status.textContent = 'Đã xóa cơ sở nhưng không thể làm mới số liệu; hãy thử tải lại.';
      }
      return true;
    } catch (error) {
      showFacilityMutationBanner(error.message || 'Không thể xóa cơ sở.', true);
      return false;
    } finally {
      facilityStatusUpdates -= 1;
    }
  }

  async function deleteCourt(court) {
    if (pending || !currentFacility || !await confirmCourtDeletion(court)) return false;
    pending = true;
    try {
      await api.deleteAdminCourt(court.id, {
        expected_updated_at: court.updated_at
      });
      const refreshed = await openFacilityDialog(currentFacility.id);
      el.status.textContent = refreshed
        ? `Đã xóa sân ${court.name}`
        : `Đã xóa sân ${court.name}, nhưng không thể tải lại danh sách sân.`;
      polling?.refreshNow();
      return true;
    } catch (error) {
      el.status.textContent = error.message || 'Không thể xóa sân.';
      return false;
    } finally {
      pending = false;
    }
  }

  function facilityMatchesFilters(facility) {
    if (appliedFilters.district && facility.district !== appliedFilters.district) return false;
    if (appliedFilters.is_active !== ''
        && Boolean(facility.is_active) !== (appliedFilters.is_active === 'true')) return false;
    const query = String(appliedFilters.q || '').trim().toLocaleLowerCase('vi');
    return !query || `${facility.name} ${facility.address}`.toLocaleLowerCase('vi').includes(query);
  }

  function updateFacilityRow(facility) {
    const index = latestFacilities.findIndex((item) => String(item.id) === String(facility.id));
    if (index >= 0) latestFacilities[index] = facility;

    const body = document.getElementById('mockupFacilityRows');
    if (!body) return;
    const row = [...body.querySelectorAll('tr[data-facility-id]')].find(
      (item) => item.dataset.facilityId === String(facility.id)
    );
    if (row) {
      const rowIndex = [...body.querySelectorAll('tr[data-facility-id]')].indexOf(row);
      if (facilityMatchesFilters(facility)) {
        row.replaceWith(buildMockupFacilityRow(facility, rowIndex));
      } else row.remove();
    }
    if (body.children.length === 0) {
      const emptyRow = document.createElement('tr');
      const cell = node('td', 'Không có cơ sở phù hợp.');
      cell.colSpan = 8;
      cell.className = 'py-6 text-center text-on-surface-variant';
      emptyRow.append(cell);
      body.append(emptyRow);
    }
    window.SportBookingIcons?.renderAll(body);
  }

  async function toggleFacility(event) {
    const control = event.currentTarget;
    const facility = facilityState.findFacilityForToggleEvent(event, latestFacilities);
    if (!facility) {
      control.checked = false;
      el.status.textContent = 'Không xác định được cơ sở cần cập nhật.';
      return false;
    }
    const next = !facility.is_active;
    if (!await confirmStatusChange({ resource: 'cơ sở', name: facility.name, next })) {
      control.checked = Boolean(facility.is_active);
      return false;
    }
    try {
      facilityStatusUpdates += 1;
      await api.updateAdminFacility(facility.id, {
        expected_updated_at: facility.updated_at,
        is_active: next
      });
    } catch (error) {
      control.checked = Boolean(facility.is_active);
      el.status.textContent = error.message || 'Không thể cập nhật trạng thái cơ sở.';
      return false;
    } finally {
      facilityStatusUpdates -= 1;
    }

    const successMessage = `${next ? 'Đã mở lại' : 'Đã tạm khóa'} ${facility.name}`;
    facility.is_active = next;
    control.checked = next;
    el.status.textContent = successMessage;
    updateFacilityRow({
      ...facility,
      active_court_count: next ? Number(facility.active_court_count) : 0
    });
    try {
      const [detail, list] = await Promise.all([
        api.getAdminFacility(facility.id),
        api.listAdminFacilities({ page: 1, page_size: 1 })
      ]);
      const updatedFacility = {
        ...facility,
        ...detail.facility,
        id: String(facility.id),
        court_count: detail.courts.length,
        active_court_count: detail.courts.filter((court) => court.is_active).length
      };
      renderSummary(list.summary);
      updateFacilityRow(updatedFacility);
      el.status.textContent = successMessage;
    } catch (error) {
      el.status.textContent = `${successMessage}; không thể làm mới số liệu: ${error.message}`;
      polling?.refreshNow();
    }
    return true;
  }

  async function saveFacility(event) {
    event?.preventDefault();
    if (pending) return;
    clearFacilityErrors();
    let suppressRefresh = false;
    try {
      const values = readDrawerFacilityForm();
      const updating = Boolean(currentFacility);
      const firstCourt = updating ? null : readFirstCourtForm();
      const facilityName = values.name;
      pending = true;
      el.drawerSave.disabled = true;
      el.drawerSaveLabel.textContent = 'Đang tải ảnh...';
      await uploadPendingFacilityImages();
      values.images = facilityImages.map((image, index) => ({
        url: image.url,
        sort_order: index,
        is_cover: image.is_cover
      }));
      values.image_url = facilityImages.find((image) => image.is_cover)?.url || '';
      el.drawerSaveLabel.textContent = 'Đang lưu...';
      facilityStatusUpdates += 1;
      suppressRefresh = true;
      const result = updating
        ? await api.updateAdminFacility(currentFacility.id, {
          ...values,
          expected_updated_at: currentFacility.updated_at
        })
        : await api.createAdminFacility({ ...values, courts: [firstCourt] });
      const facilityId = currentFacility?.id || result.id || result.facility?.id;
      if (!facilityId) throw new Error('Máy chủ không trả về mã cơ sở sau khi lưu.');
      el.drawerBackdrop.hidden = true;
      el.dialog.hidden = true;
      currentFacility = null;
      currentCourts = [];
      el.courtForm.hidden = true;
      revokeFacilityImagePreviews();
      const refreshed = await loadFacilities();
      if (refreshed) {
        el.status.textContent = updating
          ? `Đã cập nhật ${facilityName}`
          : `Đã lưu cơ sở ${facilityName}`;
      } else {
        el.status.textContent = `Đã lưu ${facilityName}, nhưng không thể làm mới danh sách và số liệu.`;
      }
    } catch (error) {
      showFacilityError(error);
    } finally {
      if (suppressRefresh) facilityStatusUpdates -= 1;
      pending = false;
      el.drawerSave.disabled = false;
      el.drawerSaveLabel.textContent = 'Lưu thông tin cơ sở';
    }
  }

  async function saveCourt(event) {
    event.preventDefault();
    if (pending || !currentFacility) return;
    el.courtError.hidden = true;
    try {
      const values = {};
      for (const [field, id] of Object.entries(courtFields)) {
        values[field] = document.getElementById(id).value;
      }
      values.is_active = document.getElementById('courtIsActive').checked;
      const normalized = facilityState.normalizeCourtForm(values);
      const id = el.courtForm.dataset.courtId;
      const courtName = normalized.name;
      if (id && String(normalized.is_active) !== el.courtForm.dataset.isActive
          && !await confirmStatusChange({
            resource: 'sân',
            name: values.name,
            next: normalized.is_active
          })) {
        document.getElementById('courtIsActive').checked = el.courtForm.dataset.isActive === 'true';
        document.getElementById('courtActiveLabel').textContent =
          el.courtForm.dataset.isActive === 'true' ? 'Đang hoạt động' : 'Tạm khóa';
        return;
      }
      pending = true;
      const updating = Boolean(id);
      if (id) {
        await api.updateAdminCourt(id, {
          ...normalized,
          expected_updated_at: el.courtForm.dataset.updatedAt
        });
      } else {
        await api.createAdminCourt({ ...normalized, facility_id: currentFacility.id });
      }
      const refreshed = await openFacilityDialog(currentFacility.id);
      el.status.textContent = refreshed
        ? `${updating ? 'Đã cập nhật' : 'Đã thêm'} sân ${courtName}`
        : `${updating ? 'Đã cập nhật' : 'Đã thêm'} sân ${courtName}, nhưng không thể tải lại danh sách sân.`;
      polling?.refreshNow();
    } catch (error) {
      el.courtError.textContent = error.message || 'Không thể lưu sân.';
      el.courtError.hidden = false;
    } finally {
      pending = false;
    }
  }

  function closeDialog() {
    if (pending) return;
    el.dialog.hidden = true;
    el.drawerBackdrop.hidden = true;
    currentFacility = null;
    currentCourts = [];
    revokeFacilityImagePreviews();
    el.courtForm.hidden = true;
    renderFacilities(latestFacilities, latestTotal);
    polling?.refreshNow();
  }

  el.filterForm.addEventListener('submit', (event) => {
    event.preventDefault();
    appliedFilters = { ...draftFilters, page: 1 };
    api.clearCache();
    loadFacilities();
  });
  const mockupSearch = document.getElementById('mockupFacilitySearch');
  const mockupDistrict = document.getElementById('mockupFacilityDistrict');
  const mockupActive = document.getElementById('mockupFacilityActive');
  mockupSearch?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    draftFilters.q = mockupSearch.value.trim();
    appliedFilters = { ...draftFilters, page: 1 };
    api.clearCache();
    loadFacilities();
  });
  mockupDistrict?.addEventListener('change', () => {
    draftFilters.district = mockupDistrict.value;
    el.district.value = mockupDistrict.value;
    appliedFilters = { ...draftFilters, page: 1 };
    api.clearCache();
    loadFacilities();
  });
  mockupActive?.addEventListener('change', () => {
    draftFilters.is_active = mockupActive.value === 'active'
      ? 'true'
      : mockupActive.value === 'inactive' ? 'false' : '';
    appliedFilters = { ...draftFilters, page: 1 };
    api.clearCache();
    loadFacilities();
  });
  document.querySelector('[title="Làm mới bộ lọc"]')?.addEventListener('click', () => {
    draftFilters = { q: '', district: '', is_active: '' };
    appliedFilters = { ...draftFilters, page: 1 };
    if (mockupSearch) mockupSearch.value = '';
    if (mockupDistrict) mockupDistrict.value = '';
    if (mockupActive) mockupActive.value = 'all';
    api.clearCache();
    loadFacilities();
  });
  document.getElementById('close-drawer-btn')?.addEventListener('click', closeDialog);
  document.getElementById('cancel-drawer-btn')?.addEventListener('click', closeDialog);
  el.drawerSave.addEventListener('click', saveFacility);
  el.drawerBackdrop.addEventListener('click', (event) => {
    if (event.target === el.drawerBackdrop) closeDialog();
  });
  document.querySelectorAll('[data-admin-page]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.adminPage === 'previous' && appliedFilters.page > 1) {
        appliedFilters.page -= 1;
        loadFacilities();
      } else if (button.dataset.adminPage === 'next' && appliedFilters.page < pageCount) {
        appliedFilters.page += 1;
        loadFacilities();
      }
    });
  });
  document.querySelectorAll('[data-admin-page-number]').forEach((button) => {
    button.addEventListener('click', () => {
      const page = Number(button.dataset.adminPageNumber);
      if (page > pageCount || page === appliedFilters.page) return;
      appliedFilters.page = page;
      loadFacilities();
    });
  });
  el.search.addEventListener('input', () => { draftFilters.q = el.search.value; });
  el.district.addEventListener('change', () => { draftFilters.district = el.district.value; });
  el.active.addEventListener('change', () => { draftFilters.is_active = el.active.value; });
  el.reset.addEventListener('click', () => {
    draftFilters = { q: '', district: '', is_active: '' };
    appliedFilters = { ...draftFilters, page: 1 };
    el.search.value = '';
    el.district.value = '';
    el.active.value = '';
    api.clearCache();
    loadFacilities();
  });
  el.previous.addEventListener('click', () => {
    if (appliedFilters.page > 1) { appliedFilters.page -= 1; loadFacilities(); }
  });
  el.next.addEventListener('click', () => {
    if (appliedFilters.page < pageCount) { appliedFilters.page += 1; loadFacilities(); }
  });
  el.add.addEventListener('click', () => openFacilityDialog());
  el.drawerAdd.addEventListener('click', () => openFacilityDialog());
  el.preview.addEventListener('click', showFacilityPreview);
  el.previewClose.addEventListener('click', () => { el.previewBackdrop.hidden = true; });
  el.previewBackdrop.addEventListener('click', (event) => {
    if (event.target === el.previewBackdrop) el.previewBackdrop.hidden = true;
  });
  el.imageInput.addEventListener('change', async () => {
    await addFacilityImageFiles(el.imageInput.files);
    el.imageInput.value = '';
  });
  el.imageDropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      el.imageInput.click();
    }
  });
  el.imageDropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    el.imageDropzone.dataset.dragging = 'true';
  });
  el.imageDropzone.addEventListener('dragleave', () => {
    delete el.imageDropzone.dataset.dragging;
  });
  el.imageDropzone.addEventListener('drop', async (event) => {
    event.preventDefault();
    delete el.imageDropzone.dataset.dragging;
    await addFacilityImageFiles(event.dataTransfer.files);
  });
  document.querySelector('[data-facility-field="address"]').addEventListener('input', (event) => {
    if (currentFacility
        && event.currentTarget.value.trim() !== String(currentFacility.address || '').trim()) {
      setFacilityCoordinateInputs(null, null);
    }
    scheduleFacilityGeocode(event.currentTarget.value);
  });
  for (const input of [el.latitude, el.longitude]) {
    input.addEventListener('change', () => {
      if (!el.latitude.value || !el.longitude.value) {
        el.mapStatus.textContent = 'Nhập đủ vĩ độ và kinh độ để đặt marker.';
        return;
      }
      updateFacilityCoordinates(el.latitude.value, el.longitude.value, 'Đã tinh chỉnh tọa độ thủ công.');
    });
  }
  el.exportButton.addEventListener('click', () => exportDownload.download(
    el.exportButton,
    el.exportStatus,
    () => api.exportFacilities({
      q: appliedFilters.q,
      district: appliedFilters.district,
      is_active: appliedFilters.is_active
    })
  ));
  el.form.addEventListener('submit', saveFacility);
  el.addCourt.addEventListener('click', () => fillCourtForm());
  document.getElementById('courtIsActive').addEventListener('change', (event) => {
    document.getElementById('courtActiveLabel').textContent =
      event.target.checked ? 'Đang hoạt động' : 'Tạm khóa';
  });
  el.courtForm.addEventListener('submit', saveCourt);
  el.cancelCourt.addEventListener('click', () => { el.courtForm.hidden = true; });
  document.querySelectorAll('[data-facility-dialog-close]').forEach((button) => {
    button.addEventListener('click', closeDialog);
  });
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!el.previewBackdrop.hidden) el.previewBackdrop.hidden = true;
    else if (!el.drawerBackdrop.hidden) closeDialog();
  });
  el.guardRetry.addEventListener('click', initialize);
  el.sidebar.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-admin-nav]');
    if (!link || !['facilities', 'reviews'].includes(link.dataset.adminNav)
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setAdminView(link.dataset.adminNav === 'reviews' ? 'reviews' : 'facilities');
  });
  window.addEventListener('popstate', () => {
    const view = new URLSearchParams(window.location.search).get('view') === 'reviews'
      ? 'reviews'
      : 'facilities';
    setAdminView(view, { updateUrl: false });
  });
  el.reviewFacilityCourt.addEventListener('change', () => {
    reviewPage = 1;
    loadReviews();
  });
  for (const filter of [el.reviewRating, el.reviewStatus]) {
    filter.addEventListener('change', () => {
      reviewPage = 1;
      loadReviews();
    });
  }
  el.reviewRefresh.addEventListener('click', loadReviews);
  el.reviewPrevious.addEventListener('click', () => {
    if (reviewPage <= 1) return;
    reviewPage -= 1;
    loadReviews();
  });
  el.reviewNext.addEventListener('click', () => {
    if (reviewPage >= reviewTotalPages) return;
    reviewPage += 1;
    loadReviews();
  });
  window.addEventListener('admin-data-changed', () => {
    if (facilityStatusUpdates === 0) polling?.refreshNow();
    if (adminView === 'reviews') loadReviewFacilities();
  });
  window.addEventListener('pagehide', () => polling?.stop(), { once: true });

  async function initialize() {
    if (!await authorize()) return;
    await loadFacilities();
    if (adminView === 'reviews') {
      await loadReviewFacilities();
      await loadReviews();
    }
    polling = shell.startPolling(async ({ signal }) => {
      if (adminView !== 'facilities') return;
      api.setPollingSignal(signal);
      try {
        await loadFacilities(true);
      } finally {
        api.setPollingSignal(null);
      }
    }, 5000, (status) => shell.mountSyncStatus(el.status.parentElement, status));
  }

  window.SportBookingIcons?.renderAll(document);
  initialize();
})();
