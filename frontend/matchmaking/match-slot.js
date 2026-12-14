'use strict';

(function exposeMatchSlot(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingMatchSlot = api;
}(typeof window === 'undefined' ? null : window, () => {
  function shortBlockReason(reason) {
    const normalized = String(reason || '').toLocaleLowerCase('vi');
    if (normalized.includes('trình độ')) return 'Chưa đủ trình độ';
    if (normalized.includes('giới tính')) return 'Chưa đúng tiêu chí';
    if (normalized.includes('hồ sơ')) return 'Cập nhật hồ sơ';
    if (normalized.includes('đã có sân') || normalized.includes('khung giờ')) {
      return 'Bạn đã có sân khung này';
    }
    return 'Chưa đủ điều kiện';
  }

  function getMatchSlotAction(matchRequest) {
    if (matchRequest === null || matchRequest === undefined) return null;
    if (typeof matchRequest !== 'object'
        || typeof matchRequest.id !== 'string'
        || !matchRequest.id
        || typeof matchRequest.can_join !== 'boolean'
        || typeof matchRequest.is_owner !== 'boolean') {
      throw new TypeError('Dữ liệu tìm đối của khung giờ không hợp lệ.');
    }
    if (matchRequest.is_owner) {
      return {
        kind: 'owner',
        disabled: true,
        label: 'Đơn của bạn',
        detail: 'Đang tìm đối'
      };
    }
    if (matchRequest.can_join) {
      return {
        kind: 'join',
        disabled: false,
        label: 'Xin ghép',
        detail: ''
      };
    }
    return {
      kind: 'view',
      disabled: false,
      label: 'Xin ghép',
      detail: shortBlockReason(matchRequest.join_block_reason)
    };
  }

  function bindMatchSlotAction(button, matchRequest, openConfirmation) {
    const action = getMatchSlotAction(matchRequest);
    if (!action) return null;
    button.disabled = action.disabled;
    button.setAttribute('role', 'button');
    if (action.disabled) return action;
    if (typeof openConfirmation !== 'function') {
      throw new TypeError('Thiếu hàm mở khung xác nhận xin ghép.');
    }
    button.tabIndex = 0;
    button.addEventListener('click', () => openConfirmation(matchRequest.id));
    return action;
  }

  return { bindMatchSlotAction, getMatchSlotAction };
}));
