'use strict';

(function exposeMatchmakingViewModel(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingMatchmakingViewModel = api;
}(typeof window === 'undefined' ? null : window, () => {
  function getHomeViewModel({
    loading = false,
    error = false,
    ownedError = false,
    requestsError = false,
    requests = [],
    ownedRequests = [],
    hasActiveFilters = false
  } = {}) {
    if (loading) {
      return {
        state: 'loading',
        showArrows: false,
        showOwned: false,
        showOwnedError: false,
        showRequestsError: false
      };
    }
    if (error || (ownedError && requestsError)) {
      return {
        state: 'error',
        showArrows: false,
        showOwned: false,
        showOwnedError: ownedError || error,
        showRequestsError: requestsError || error
      };
    }
    const owned = Array.isArray(ownedRequests) ? ownedRequests.slice(0, 5) : [];
    const others = Array.isArray(requests) ? requests : [];
    const ownedState = ownedError ? 'error' : owned.length ? 'data' : 'empty';
    const requestsState = requestsError ? 'error' : others.length ? 'data' : 'empty';
    if (requestsState === 'data') {
      return {
        state: 'data',
        showArrows: true,
        showOwned: !ownedError && owned.length > 0,
        showOwnedError: ownedError,
        showRequestsError: false,
        ownedState,
        requestsState,
        owned,
        requests: others
      };
    }
    if (ownedState === 'data') {
      return {
        state: 'owned-empty',
        showArrows: false,
        showOwned: true,
        showOwnedError: false,
        showRequestsError: requestsError,
        ownedState,
        requestsState,
        owned,
        requests: []
      };
    }
    return {
      state: hasActiveFilters ? 'filtered-empty' : 'empty',
      showArrows: false,
      showOwned: false,
      showOwnedError: ownedError,
      showRequestsError: requestsError,
      ownedState,
      requestsState,
      owned: [],
      requests: []
    };
  }

  function getOwnedActionModel(status) {
    if (status === 'SEARCHING') {
      return {
        primaryLabel: 'Xem đơn',
        secondaryLabel: 'Hủy tìm đối',
        showCancel: true,
        showJoin: false
      };
    }
    if (status === 'WAITING_RELAX') {
      return {
        primaryLabel: 'Xem đơn',
        secondaryLabel: 'Hủy tìm đối',
        showCancel: true,
        showJoin: false
      };
    }
    if (status === 'MATCHED') {
      return {
        primaryLabel: 'Xem đơn',
        secondaryLabel: null,
        showCancel: false,
        showJoin: false
      };
    }
    return {
      primaryLabel: 'Xem đơn',
      secondaryLabel: null,
      showCancel: false,
      showJoin: false
    };
  }

  function getHistoryGroupViewModel({
    loading = false,
    error = false,
    requests = []
  } = {}) {
    if (loading) {
      return { state: 'loading', showLoading: true, showError: false, showEmpty: false };
    }
    if (error) {
      return { state: 'error', showLoading: false, showError: true, showEmpty: false };
    }
    const hasRequests = Array.isArray(requests) && requests.length > 0;
    return {
      state: hasRequests ? 'data' : 'empty',
      showLoading: false,
      showError: false,
      showEmpty: !hasRequests
    };
  }

  function getBookingMatchViewModel(booking) {
    const request = booking?.match_request || null;
    if (request?.creation_error) {
      const state = request.creation_error === 'MATCH_LEAD_TIME_TOO_SHORT'
        ? 'lead-time'
        : request.creation_error === 'MATCH_SCHEMA_NOT_READY'
          ? 'schema-error'
          : 'error';
      return {
        state,
        request,
        minLeadMinutes: Number(request.min_lead_minutes) || null,
        canOpen: false,
        showRetry: state !== 'lead-time'
      };
    }

    if (!request) {
      if (booking?.status === 'EXPIRED') {
        return {
          state: 'booking-not-ready',
          request: null,
          minLeadMinutes: null,
          canOpen: false,
          showRetry: false,
          reason: 'Thời gian giữ chỗ đã hết hạn.'
        };
      }
      if (booking?.payment?.status !== 'PAID') {
        return {
          state: 'booking-not-ready',
          request: null,
          minLeadMinutes: null,
          canOpen: false,
          showRetry: false,
          reason: 'Chỉ có thể tìm đối sau khi thanh toán thành công.'
        };
      }
      if (booking?.status !== 'CONFIRMED') {
        return {
          state: 'booking-not-ready',
          request: null,
          minLeadMinutes: null,
          canOpen: false,
          showRetry: false,
          reason: 'Chỉ có thể tìm đối sau khi đơn được xác nhận.'
        };
      }
      if (!booking?.match_preference) {
        return {
          state: 'unavailable',
          request: null,
          minLeadMinutes: null,
          canOpen: false,
          showRetry: false,
          reason: 'Đơn này chưa có tùy chọn tìm đối.'
        };
      }
      const canOpen = booking?.status === 'CONFIRMED'
        && booking?.payment?.status === 'PAID';
      return {
        state: canOpen ? 'ready-to-open' : 'unavailable',
        request: null,
        minLeadMinutes: null,
        canOpen,
        showRetry: false
      };
    }

    const status = request.effective_status || request.status;
    const bookingStatus = booking?.status || null;
    const cancellationSource = request.cancellation_source || null;
    const cancellationState = status === 'CANCELLED'
      ? (cancellationSource === 'BOOKING_CANCELLED'
        || (!cancellationSource && ['CANCELLED', 'EXPIRED'].includes(bookingStatus))
        ? 'booking'
        : 'owner')
      : null;
    const cancellationReason = cancellationState === 'booking'
      ? 'Yêu cầu tìm đối đã bị hủy vì đơn đặt sân không còn hiệu lực.'
      : cancellationState === 'owner'
        ? 'Bạn đã hủy yêu cầu tìm đối. Đặt sân của bạn vẫn giữ nguyên.'
        : null;
    const criteriaLabel = String(request.search_mode || '').toUpperCase() === 'RANDOM'
      ? 'Ngẫu nhiên'
      : Boolean(Number(request.relaxed))
        ? 'Đã nới lỏng tiêu chí'
        : request.search_mode
          ? 'Theo tiêu chí'
          : '--';
    const knownStates = new Set([
      'SEARCHING',
      'WAITING_RELAX',
      'MATCHED',
      'EXPIRED',
      'CANCELLED'
    ]);
    return {
      state: knownStates.has(status) ? status : 'unknown',
      request,
      cancellationState,
      cancellationReason,
      criteriaLabel,
      minLeadMinutes: Number(request.min_lead_minutes) || null,
      canOpen: false,
      showRetry: false
    };
  }

  return {
    getBookingMatchViewModel,
    getHistoryGroupViewModel,
    getHomeViewModel,
    getOwnedActionModel
  };
}));
