'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const Format = require('../matchmaking/matchmaking-format.js');
const { createCard } = require('../matchmaking/matchmaking-card.js');
const Avatar = require('../shared/avatar.js');

class FakeNode {
  constructor(tagName) {
    this.tagName = tagName;
    this.className = '';
    this.textContent = '';
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.parentNode = null;
    this.disabled = false;
    this.classList = {
      add: (name) => {
        const classes = new Set(this.className.split(/\s+/).filter(Boolean));
        classes.add(name);
        this.className = [...classes].join(' ');
      }
    };
  }

  append(...nodes) {
    nodes.forEach((node) => { node.parentNode = this; });
    this.children.push(...nodes);
  }

  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  addEventListener(name, listener) {
    this.listeners.set(name, listener);
  }

  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter((node) => node !== this);
      this.parentNode = null;
    }
  }
}

function visit(node, callback) {
  callback(node);
  node.children.forEach((child) => visit(child, callback));
}

function setupDom() {
  const originalWindow = global.window;
  const originalDocument = global.document;
  global.window = {
    SportBookingMatchmakingFormat: Format,
    SportBookingAvatar: Avatar,
    setInterval() { return 1; },
    clearInterval() {}
  };
  global.document = {
    createElement(tagName) {
      const node = new FakeNode(tagName);
      node.ownerDocument = global.document;
      return node;
    }
  };
  return () => {
    global.window = originalWindow;
    global.document = originalDocument;
  };
}

function request(canJoin) {
  return {
    id: '18',
    status: 'SEARCHING',
    can_join: canJoin,
    sport_type: 'BADMINTON',
    owner_name: 'Lâm Thị Lan',
    owner_avatar_url: '/uploads/avatars/avatar-owner.png',
    facility_name: 'Cơ sở Cầu Giấy',
    court_name: 'Sân 1',
    service_date: '2026-12-20',
    starts_at: '09:00:00',
    ends_at: '10:00:00',
    skill_criterion: 'INTERMEDIATE',
    format: 'DOUBLES',
    gender_criterion: 'FEMALE',
    contribution_amount: '60000',
    cycle_expires_at: '2026-12-20T10:00:00.000Z',
    join_block_reason: 'Hồ sơ chưa đủ trình độ.'
  };
}

test('shared card renders the owner avatar and a single eligible status row', () => {
  const restore = setupDom();
  try {
    const card = createCard(request(true), {
      serverTime: '2026-12-20T09:00:00.000Z',
      onDetail() {},
      onJoin() {}
    });
    const nodes = [];
    visit(card, (node) => nodes.push(node));
    const owner = nodes.find((node) => node.className === 'matchmaking-card__owner');
    const status = nodes.filter((node) => node.className.includes('matchmaking-card__eligibility'));
    const actions = nodes.find((node) => node.className === 'matchmaking-card__actions');

    const ownerName = owner.children.find((node) => node.className === 'matchmaking-card__owner-name');
    const ownerAvatar = owner.children.find((node) => node.className.includes('matchmaking-card__avatar'));
    assert.equal(ownerName.textContent, 'Chủ trận: Lan L.');
    assert.equal(ownerAvatar.children.find((node) => node.tagName === 'img').src,
      '/uploads/avatars/avatar-owner.png');
    assert.equal(status.length, 1);
    assert.equal(status[0].textContent, 'Đủ điều kiện ghép đối theo yêu cầu');
    assert.equal(actions.children.length, 2);
    assert.match(actions.children[0].className, /matchmaking-card__action--detail/);
    assert.match(actions.children[1].className, /matchmaking-card__action--join/);
    assert.doesNotMatch(nodes.map((node) => node.className).join(' '), /creator-frame/i);

    const stylesheet = fs.readFileSync(
      path.join(__dirname, '..', 'matchmaking', 'matchmaking.css'),
      'utf8'
    );
    assert.match(stylesheet, /grid-template-columns:\s*1fr 1fr/);
    assert.match(stylesheet, /height:\s*44px/);
  } finally {
    restore();
  }
});

test('shared card renders one blocked status row above the same two-column actions', () => {
  const restore = setupDom();
  try {
    const card = createCard(request(false), {
      serverTime: '2026-12-20T09:00:00.000Z'
    });
    const nodes = [];
    visit(card, (node) => nodes.push(node));
    const status = nodes.filter((node) => node.className.includes('matchmaking-card__eligibility'));
    const actions = nodes.find((node) => node.className === 'matchmaking-card__actions');
    const statusIndex = card.children.indexOf(status[0]);
    const actionsIndex = card.children.indexOf(actions);

    assert.equal(status.length, 1);
    assert.equal(status[0].textContent, 'Hồ sơ chưa đủ trình độ.');
    assert.ok(statusIndex < actionsIndex);
    assert.equal(actions.children.length, 2);
    assert.equal(actions.children[1].disabled, true);
    assert.match(status[0].className, /matchmaking-card__eligibility--blocked/);
  } finally {
    restore();
  }
});

test('football request card labels team skill and omits singles/doubles format', () => {
  const restore = setupDom();
  try {
    const football = {
      ...request(true),
      sport_type: 'FOOTBALL_MINI',
      skill_criterion: 'GOOD',
      format: 'SINGLES'
    };
    const card = createCard(football, { serverTime: '2026-12-20T09:00:00.000Z' });
    const nodes = [];
    visit(card, (node) => nodes.push(node));
    const criteria = nodes
      .filter((node) => node.className.includes('matchmaking-card__criterion'))
      .map((node) => node.textContent);

    assert.ok(criteria.includes('Trình độ đội: Khá'));
    assert.equal(criteria.some((text) => /Thể thức: (Đơn|Đôi)/.test(text)), false);
  } finally {
    restore();
  }
});

test('football request card remains joinable without a personal-profile warning', () => {
  const restore = setupDom();
  try {
    const football = {
      ...request(true),
      sport_type: 'FOOTBALL_MINI',
      profile_missing: false,
      join_block_reason: null
    };
    const card = createCard(football, {
      serverTime: '2026-12-20T09:00:00.000Z',
      onJoin() {}
    });
    const nodes = [];
    visit(card, (node) => nodes.push(node));
    const status = nodes.find((node) =>
      node.className.includes('matchmaking-card__eligibility')
    );
    const join = nodes.find((node) =>
      node.className.includes('matchmaking-card__action--join')
    );

    assert.equal(status.textContent, 'Đủ điều kiện ghép đối theo yêu cầu');
    assert.equal(join.disabled, false);
  } finally {
    restore();
  }
});
