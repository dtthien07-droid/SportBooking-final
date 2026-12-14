'use strict';

(function exposeReviewsApi(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingReviewsApi = api;
}(typeof window === 'undefined' ? null : window, () => {
  async function requestJson(url, options = {}) {
    let response;
    try {
      response = await fetch(url, {
        ...options,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          ...(options.body ? { 'content-type': 'application/json' } : {}),
          ...options.headers
        }
      });
    } catch (error) {
      throw new Error('Không thể kết nối tới máy chủ. Vui lòng thử lại.');
    }
    let data;
    try {
      data = await response.json();
    } catch {
      const error = new Error('Máy chủ trả về phản hồi không hợp lệ.');
      error.status = response.status;
      throw error;
    }
    if (!response.ok) {
      const error = new Error(data?.error?.message || 'Yêu cầu đánh giá không thể hoàn tất.');
      error.status = response.status;
      error.code = data?.error?.code;
      error.details = data?.error?.details || {};
      throw error;
    }
    return data;
  }

  function getSummary(courtId) {
    return requestJson(`/api/v1/courts/${encodeURIComponent(courtId)}/reviews/summary`);
  }

  function listPublic(courtId, page = 1, limit = 10) {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    return requestJson(`/api/v1/courts/${encodeURIComponent(courtId)}/reviews?${query}`);
  }

  function getOwn(bookingId) {
    return requestJson(`/api/v1/bookings/${encodeURIComponent(bookingId)}/reviews`);
  }

  function create(bookingId, rating, comment, isAnonymous = false) {
    return requestJson(`/api/v1/bookings/${encodeURIComponent(bookingId)}/reviews`, {
      method: 'POST',
      body: JSON.stringify({ rating, comment, is_anonymous: isAnonymous })
    });
  }

  function update(bookingId, rating, comment, isAnonymous = false) {
    return requestJson(`/api/v1/bookings/${encodeURIComponent(bookingId)}/reviews`, {
      method: 'PUT',
      body: JSON.stringify({ rating, comment, is_anonymous: isAnonymous })
    });
  }

  function listAdmin(filters = {}) {
    const query = new URLSearchParams({ page: String(filters.page || 1), limit: String(filters.limit || 10) });
    if (filters.facility_id) query.set('facility_id', String(filters.facility_id));
    if (filters.court_id) query.set('court_id', String(filters.court_id));
    if (filters.rating) query.set('rating', String(filters.rating));
    if (filters.status) query.set('status', String(filters.status));
    return requestJson(`/api/v1/admin/reviews?${query}`);
  }

  function hide(reviewId) {
    return requestJson(`/api/v1/admin/reviews/${encodeURIComponent(reviewId)}/hide`, {
      method: 'PATCH',
      body: JSON.stringify({})
    });
  }

  return { getSummary, listPublic, getOwn, create, update, listAdmin, hide };
}));
