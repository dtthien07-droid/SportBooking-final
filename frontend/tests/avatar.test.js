'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const Avatar = require('../shared/avatar.js');

class FakeNode {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
    this.className = '';
    this.textContent = '';
    this.hidden = false;
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.classList = {
      add: (value) => {
        const values = new Set(this.className.split(/\s+/).filter(Boolean));
        values.add(value);
        this.className = [...values].join(' ');
      }
    };
  }

  append(...nodes) {
    for (const node of nodes) {
      node.parentNode = this;
      this.children.push(node);
    }
  }

  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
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

function makeDocument() {
  return {
    createElement(tagName) {
      return new FakeNode(tagName, this);
    }
  };
}

function imageFile(type, bytes, size = bytes.length) {
  return {
    type,
    size,
    slice(start, end) {
      return {
        async arrayBuffer() {
          return Uint8Array.from(bytes.slice(start, end)).buffer;
        }
      };
    }
  };
}

test('avatar image validation accepts only supported MIME types and matching signatures', async () => {
  const png = [137, 80, 78, 71, 13, 10, 26, 10];
  const jpeg = [255, 216, 255, 224];
  const webp = [82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80];
  assert.equal(await Avatar.validateImageFile(imageFile('image/png', png)).then(() => true), true);
  assert.equal(await Avatar.validateImageFile(imageFile('image/jpeg', jpeg)).then(() => true), true);
  assert.equal(await Avatar.validateImageFile(imageFile('image/webp', webp)).then(() => true), true);
  await assert.rejects(Avatar.validateImageFile(imageFile('image/png', jpeg)), /không khớp/);
  await assert.rejects(Avatar.validateImageFile(imageFile('image/gif', [71, 73, 70])), /JPG, PNG hoặc WEBP/);
  await assert.rejects(
    Avatar.validateImageFile(imageFile('image/png', png, 5 * 1024 * 1024 + 1)),
    /5 MB/
  );
});

test('avatar component shows initials when the image fails to load', () => {
  const originalDocument = global.document;
  const document = makeDocument();
  global.document = document;
  try {
    const avatar = Avatar.createAvatar('Trúc Lam', '/uploads/avatars/avatar-test.png', 'test-avatar');
    const fallback = avatar.children.find((node) => node.className === 'sb-avatar-fallback');
    const image = avatar.children.find((node) => node.tagName === 'img');
    assert.equal(fallback.textContent, 'TL');
    assert.equal(fallback.hidden, true);
    assert.equal(image.src, '/uploads/avatars/avatar-test.png');
    image.listeners.get('error')();
    assert.equal(image.parentNode, null);
    assert.equal(fallback.hidden, false);
    assert.equal(avatar.children.length, 1);
  } finally {
    global.document = originalDocument;
  }
});
