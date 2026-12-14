'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const Format = require('../matchmaking/matchmaking-format.js');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'matchmaking', 'join-confirmation.js'),
  'utf8'
);

class FakeNode {
  constructor(tagName) {
    this.tagName = tagName;
    this.attributes = new Map();
    this.children = [];
    this.listeners = new Map();
    this.className = '';
    this.classList = {
      add() {},
      remove() {}
    };
    this.style = { removeProperty() {} };
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.type = '';
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  replaceChildren(...nodes) {
    this.children = [...nodes];
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  addEventListener(name, listener) {
    this.listeners.set(name, listener);
  }

  focus() {}
}

function findNode(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children) {
    const found = findNode(child, predicate);
    if (found) return found;
  }
  return null;
}

async function openJoin(request) {
  const body = new FakeNode('body');
  const assignedUrls = [];
  const joinPayloads = [];
  const document = {
    body,
    activeElement: null,
    createElement(tagName) { return new FakeNode(tagName); },
    addEventListener() {}
  };
  const window = {
    SportBookingMatchmakingFormat: Format,
    SportBookingMatchmakingApi: {
      async getRequest() { return { match_request: request }; },
      async joinRequest(_id, payload) { joinPayloads.push(payload); }
    },
    location: { assign(url) { assignedUrls.push(url); } }
  };
  vm.runInNewContext(source, { window, document, Intl, BigInt, URLSearchParams });
  window.SportBookingJoinConfirmation.open(request.id);
  await new Promise((resolve) => setImmediate(resolve));

  const teamSkill = findNode(body, (node) =>
    node.attributes.get('aria-label') === 'Trình độ đội'
  );
  const teamGender = findNode(body, (node) =>
    node.attributes.get('aria-label') === 'Đội nam/nữ'
  );
  const participantKind = findNode(body, (node) =>
    node.attributes.get('aria-label') === 'Tham gia với vai trò'
  );
  const participantRole = findNode(body, (node) =>
    node.tagName === 'p' && node.textContent.startsWith('Bạn ')
  );
  const profile = findNode(body, (node) =>
    node.className.includes('border-slate-200')
  );
  const teamSelection = findNode(body, (node) =>
    node.className.includes('border-emerald-200')
  );
  const actions = findNode(body, (node) =>
    node.className.includes('flex flex-col-reverse')
  );
  return {
    actions,
    assignedUrls,
    joinPayloads,
    participantKind,
    participantRole,
    profile,
    teamGender,
    teamSelection,
    teamSkill
  };
}

function footballRequest(criteria = {}) {
  return {
    id: '18',
    is_owner: false,
    can_join: true,
    search_mode: 'CRITERIA',
    gender_criterion: 'FEMALE',
    skill_criterion: 'INTERMEDIATE',
    format: 'DOUBLES',
    profile_missing: false,
    profile_match: null,
    contribution_amount: '60000',
    slots: [{
      sport_type: 'FOOTBALL_MINI',
      facility_name: 'Sân bóng',
      court_name: 'Sân 1',
      service_date: '2027-01-02',
      starts_at: '09:00:00',
      ends_at: '10:00:00'
    }],
    ...criteria
  };
}

test('football join uses required team choices and submits only team criteria', async () => {
  const join = await openJoin(footballRequest());
  const confirm = join.actions.children[1];

  assert.equal(join.participantKind, null);
  assert.equal(join.participantRole.textContent, 'Bạn đại diện đội');
  assert.equal(join.teamSelection.hidden, false);
  assert.equal(join.profile.hidden, true);
  assert.equal(confirm.disabled, true);

  join.teamSkill.value = 'GOOD';
  join.teamGender.value = 'FEMALE';
  join.teamSkill.listeners.get('change')();
  join.teamGender.listeners.get('change')();
  assert.equal(confirm.disabled, true);

  join.teamSkill.value = 'INTERMEDIATE';
  join.teamGender.value = 'MALE';
  join.teamSkill.listeners.get('change')();
  join.teamGender.listeners.get('change')();
  assert.equal(confirm.disabled, true);

  join.teamGender.value = 'FEMALE';
  join.teamGender.listeners.get('change')();
  assert.equal(confirm.disabled, false);

  await confirm.listeners.get('click')();
  assert.deepEqual(JSON.parse(JSON.stringify(join.joinPayloads[0])), {
    participant_kind: 'TEAM_REP',
    team_skill: 'INTERMEDIATE',
    team_gender: 'FEMALE'
  });
  assert.equal(join.assignedUrls[0], '/ghep-doi-thanh-cong.html?request_id=18');
});

test('football ANY and relaxed criteria do not block the selected team', async () => {
  const anyGender = await openJoin(footballRequest({
    gender_criterion: 'ANY',
    skill_criterion: null
  }));
  anyGender.teamSkill.value = 'GOOD';
  anyGender.teamGender.value = 'MALE';
  anyGender.teamSkill.listeners.get('change')();
  anyGender.teamGender.listeners.get('change')();
  assert.equal(anyGender.actions.children[1].disabled, false);

  const relaxed = await openJoin(footballRequest({
    relaxed: true
  }));
  relaxed.teamSkill.value = 'GOOD';
  relaxed.teamGender.value = 'MALE';
  relaxed.teamSkill.listeners.get('change')();
  relaxed.teamGender.listeners.get('change')();
  assert.equal(relaxed.actions.children[1].disabled, false);
});

test('singles and doubles automatically select their matching participant role', async () => {
  for (const [sportType, format, label, participantKind] of [
    ['BADMINTON', 'SINGLES', 'Bạn tham gia cá nhân (1 đấu 1)', 'INDIVIDUAL'],
    ['PICKLEBALL', 'DOUBLES', 'Bạn đại diện cho cặp của mình (2 người)', 'TEAM_REP']
  ]) {
    const request = footballRequest({
      format,
      slots: [{
        sport_type: sportType,
        facility_name: 'Nhà thi đấu',
        court_name: 'Sân 1',
        service_date: '2027-01-02',
        starts_at: '09:00:00',
        ends_at: '10:00:00'
      }]
    });
    const join = await openJoin(request);
    assert.equal(join.participantKind, null);
    assert.equal(join.participantRole.textContent, label);

    await join.actions.children[1].listeners.get('click')();
    assert.deepEqual(JSON.parse(JSON.stringify(join.joinPayloads[0])), {
      participant_kind: participantKind,
      format
    });
  }
});

test('legacy request without format remains joinable using the default individual role', async () => {
  const request = footballRequest({
    slots: [{
      sport_type: 'BADMINTON',
      facility_name: 'Nhà thi đấu',
      court_name: 'Sân 1',
      service_date: '2027-01-02',
      starts_at: '09:00:00',
      ends_at: '10:00:00'
    }]
  });
  delete request.format;
  const join = await openJoin(request);

  assert.equal(join.participantRole.textContent, 'Bạn tham gia cá nhân (1 đấu 1)');
  await join.actions.children[1].listeners.get('click')();
  assert.deepEqual(JSON.parse(JSON.stringify(join.joinPayloads[0])), {
    participant_kind: 'INDIVIDUAL'
  });
});
