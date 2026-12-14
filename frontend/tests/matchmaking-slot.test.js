'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  bindMatchSlotAction,
  getMatchSlotAction
} = require('../matchmaking/match-slot');

test('describes eligible, owner, blocked, and ordinary booked slots', () => {
  assert.deepEqual(getMatchSlotAction({
    id: 'request-1',
    can_join: true,
    is_owner: false
  }), {
    kind: 'join',
    disabled: false,
    label: 'Xin ghép',
    detail: ''
  });

  assert.deepEqual(getMatchSlotAction({
    id: 'request-2',
    can_join: false,
    is_owner: true
  }), {
    kind: 'owner',
    disabled: true,
    label: 'Đơn của bạn',
    detail: 'Đang tìm đối'
  });

  assert.deepEqual(getMatchSlotAction({
    id: 'request-3',
    can_join: false,
    is_owner: false,
    join_block_reason: 'Trận này yêu cầu trình độ Khá, hồ sơ của bạn là Mới chơi.'
  }), {
    kind: 'view',
    disabled: false,
    label: 'Xin ghép',
    detail: 'Chưa đủ trình độ'
  });

  assert.equal(getMatchSlotAction(null), null);
});

test('binds an eligible slot click to the shared confirmation with its request id', () => {
  const listeners = new Map();
  const button = {
    disabled: true,
    tabIndex: -1,
    attributes: new Map(),
    setAttribute(name, value) {
      this.attributes.set(name, value);
    },
    addEventListener(name, listener) {
      listeners.set(name, listener);
    }
  };
  const opened = [];

  const action = bindMatchSlotAction(
    button,
    { id: 'request-42', can_join: true, is_owner: false },
    (requestId) => opened.push(requestId)
  );

  assert.equal(action.kind, 'join');
  assert.equal(button.disabled, false);
  assert.equal(button.tabIndex, 0);
  assert.equal(button.attributes.get('role'), 'button');
  listeners.get('click')();
  assert.deepEqual(opened, ['request-42']);
});
