'use strict';

(function exposeMatchmakingApi(root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingMatchmakingApi = api;
}(typeof window === 'undefined' ? null : window, (root) => {
  const endpointTemplates = Object.freeze({
    matchConfig: '/api/v1/match-config',
    requests: '/api/v1/match-requests',
    openForBooking: '/api/v1/bookings/:bookingId/match-requests',
    request: '/api/v1/match-requests/:requestId',
    matchResult: '/api/v1/match-requests/:requestId/result',
    myMatches: '/api/v1/match-requests/mine',
    ownedRequests: '/api/v1/match-requests/owned',
    join: '/api/v1/match-requests/:requestId/join',
    relax: '/api/v1/match-requests/:requestId/relax',
    autoRelax: '/api/v1/match-requests/:requestId/auto-relax',
    cancel: '/api/v1/match-requests/:requestId/cancel'
  });
  const endpointContract = Object.freeze([
    { name: 'getMatchConfig', method: 'GET', path: endpointTemplates.matchConfig, authenticated: false },
    { name: 'listRequests', method: 'GET', path: endpointTemplates.requests, authenticated: true },
    { name: 'openForBooking', method: 'POST', path: endpointTemplates.openForBooking, authenticated: true },
    { name: 'getRequest', method: 'GET', path: endpointTemplates.request, authenticated: true },
    { name: 'getMatchResult', method: 'GET', path: endpointTemplates.matchResult, authenticated: true },
    { name: 'getMyMatches', method: 'GET', path: endpointTemplates.myMatches, authenticated: true },
    { name: 'getOwnedRequests', method: 'GET', path: endpointTemplates.ownedRequests, authenticated: true },
    { name: 'joinRequest', method: 'POST', path: endpointTemplates.join, authenticated: true },
    { name: 'relaxRequest', method: 'POST', path: endpointTemplates.relax, authenticated: true },
    { name: 'setAutoRelax', method: 'PATCH', path: endpointTemplates.autoRelax, authenticated: true },
    { name: 'cancelRequest', method: 'POST', path: endpointTemplates.cancel, authenticated: true }
  ].map((endpoint) => Object.freeze(endpoint)));
  function endpointPath(name, values = {}) {
    let path = endpointTemplates[name];
    for (const [key, value] of Object.entries(values)) {
      path = path.replace(`:${key}`, encodeURIComponent(value));
    }
    return path;
  }

  function safePath(path) {
    try {
      return new URL(path, root?.location?.origin || 'http://localhost').pathname;
    } catch {
      return String(path || '').split('?')[0];
    }
  }

  function reportFailure(error, path) {
    if (error?.reported) return;
    const details = {
      path: safePath(path || error?.path),
      status: Number(error?.status) || 0,
      code: String(error?.code || 'UNKNOWN_ERROR')
    };
    (root?.console || console).error('Matchmaking API request failed.', details);
    if (error && typeof error === 'object') error.reported = true;
  }

  function createRequestError(path, status, code, userMessage, details = {}) {
    const error = new Error('Matchmaking request failed.');
    error.path = safePath(path);
    error.status = status;
    error.code = code;
    error.userMessage = typeof userMessage === 'string' ? userMessage : null;
    error.details = details && typeof details === 'object' ? details : {};
    return error;
  }

  function formatLeadTimeMessage(minutes) {
    const minLeadMinutes = Number(minutes);
    if (!Number.isFinite(minLeadMinutes) || minLeadMinutes <= 0) {
      return 'Chỉ bật tìm đối khi còn ít nhất 3 giờ trước giờ đá';
    }
    const hours = minLeadMinutes / 60;
    const requirement = Number.isInteger(hours)
      ? `${hours} giờ`
      : `${minLeadMinutes} phút`;
    return `Chỉ bật tìm đối khi còn ít nhất ${requirement} trước giờ đá`;
  }

  function getUserFacingErrorMessage(error, minLeadMinutes) {
    if (error?.code === 'INVALID_MATCH_REQUEST_ID') {
      return 'Yêu cầu tìm đối không hợp lệ.';
    }
    if (error?.code === 'MATCH_SCHEMA_NOT_READY') {
      return 'Hệ thống tìm đối đang được cập nhật, vui lòng thử lại sau';
    }
    if (error?.code === 'MATCH_LEAD_TIME_TOO_SHORT') {
      return formatLeadTimeMessage(error?.details?.min_lead_minutes ?? minLeadMinutes);
    }
    if (error?.userMessage && [400, 403, 404, 409, 410, 422].includes(error.status)) {
      return error.userMessage;
    }
    return 'Không tải được thông tin tìm đối';
  }

  async function requestJson(path, options = {}, fetchImpl) {
    const fetcher = fetchImpl || root?.fetch || globalThis.fetch;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let response;
    try {
      response = await fetcher(path, {
        ...options,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          ...(options.body ? { 'content-type': 'application/json' } : {}),
          ...options.headers
        }
      });
    } catch (cause) {
      const error = createRequestError(
        path,
        0,
        cause?.name === 'AbortError' ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR'
      );
      error.cause = cause;
      reportFailure(error, path);
      throw error;
    } finally {
      clearTimeout(timeout);
    }

    if (response.status === 401 && root) {
      if (await root.SportBookingHeaderAuth?.redirectIfAccountLocked(response)) return null;
      const returnTo = `${root.location.pathname}${root.location.search}${root.location.hash}`;
      root.location.assign(`/dang-nhap.html?returnTo=${encodeURIComponent(returnTo)}`);
      return null;
    }

    let data;
    try {
      data = await response.json();
    } catch (cause) {
      const error = createRequestError(path, response.status, 'INVALID_API_RESPONSE');
      error.cause = cause;
      reportFailure(error, path);
      throw error;
    }

    if (!response.ok) {
      const error = createRequestError(
        path,
        response.status,
        data?.error?.code || 'HTTP_ERROR',
        data?.error?.message,
        data?.error?.details
      );
      reportFailure(error, path);
      throw error;
    }
    return data;
  }

  function historyQuery(options = {}) {
    const query = new URLSearchParams({ history: '1' });
    for (const [key, value] of Object.entries(options)) {
      if (value !== undefined && value !== null && value !== '') {
        query.set(key, String(value));
      }
    }
    return `?${query.toString()}`;
  }

  function listRequests(filters = {}) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
    }
    const suffix = query.toString();
    return requestJson(`${endpointPath('requests')}${suffix ? `?${suffix}` : ''}`);
  }

  function getMyMatches(options) {
    const path = endpointPath('myMatches');
    return requestJson(options ? `${path}${historyQuery(options)}` : path);
  }

  function getOwnedRequests(options) {
    const path = endpointPath('ownedRequests');
    return requestJson(options ? `${path}${historyQuery(options)}` : path);
  }

  return Object.freeze({
    endpointContract,
    cancelRequest(requestId) {
      return requestJson(endpointPath('cancel', { requestId }), { method: 'POST' });
    },
    getMatchConfig(fetchImpl) {
      return requestJson(endpointPath('matchConfig'), {}, fetchImpl);
    },
    getRequest(requestId) {
      return requestJson(endpointPath('request', { requestId }));
    },
    getMatchResult(requestId) {
      return requestJson(endpointPath('matchResult', { requestId }));
    },
    getMyMatches,
    getOwnedRequests,
    getUserFacingErrorMessage,
    joinRequest(requestId, payload) {
      return requestJson(endpointPath('join', { requestId }), {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    },
    listRequests,
    logFailure: reportFailure,
    openForBooking(bookingId) {
      return requestJson(endpointPath('openForBooking', { bookingId }), {
        method: 'POST'
      });
    },
    relaxRequest(requestId) {
      return requestJson(endpointPath('relax', { requestId }), { method: 'POST' });
    },
    setAutoRelax(requestId, enabled) {
      return requestJson(endpointPath('autoRelax', { requestId }), {
        method: 'PATCH',
        body: JSON.stringify({ auto_relax: enabled })
      });
    }
  });
}));
