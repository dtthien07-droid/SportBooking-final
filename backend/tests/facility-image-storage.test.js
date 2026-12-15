'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  MAX_IMAGE_BYTES,
  createFacilityImageStorage,
  detectImageType
} = require('../src/admin/facility-image-storage');

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);

test('facility image upload accepts real supported signatures and rejects mismatched types', () => {
  assert.equal(detectImageType('image/png', png).extension, 'png');
  assert.throws(() => detectImageType('image/jpeg', png), {
    code: 'INVALID_IMAGE',
    status: 400
  });
  assert.throws(() => detectImageType('image/svg+xml', Buffer.from('<svg/>')), {
    code: 'INVALID_IMAGE',
    status: 400
  });
  assert.throws(() => detectImageType('image/png', Buffer.alloc(MAX_IMAGE_BYTES + 1)), {
    code: 'IMAGE_TOO_LARGE',
    status: 413
  });
});

test('local facility uploads use generated names and return a static URL', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sportbooking-images-'));
  try {
    const storage = createFacilityImageStorage({
      env: { APP_ENV: 'test', UPLOAD_STORAGE: 'local' },
      uploadDirectory: directory
    });
    const { url } = await storage.upload({ contentType: 'image/png', bytes: png });
    assert.match(url, /^\/uploads\/facilities\/facility-[0-9a-f-]+\.png$/);
    const stored = await fs.readFile(path.join(directory, 'facilities', path.basename(url)));
    assert.deepEqual(stored, png);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('shared local image storage uploads and deletes an avatar without exposing its filename input', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sportbooking-avatars-'));
  try {
    const storage = createFacilityImageStorage({
      env: { APP_ENV: 'test', UPLOAD_STORAGE: 'local' },
      uploadDirectory: directory
    });
    const { url } = await storage.upload({
      contentType: 'image/png',
      bytes: png,
      category: 'avatars'
    });
    assert.match(url, /^\/uploads\/avatars\/avatar-[0-9a-f-]+\.png$/);
    assert.deepEqual(
      await fs.readFile(path.join(directory, 'avatars', path.basename(url))),
      png
    );
    assert.equal(await storage.deleteByUrl(url), true);
    await assert.rejects(fs.access(path.join(directory, 'avatars', path.basename(url))), {
      code: 'ENOENT'
    });
    assert.equal(await storage.deleteByUrl('/uploads/avatars/not-generated.png'), false);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Cloudinary storage fails explicitly without environment credentials', async () => {
  const storage = createFacilityImageStorage({
    env: { APP_ENV: 'production', UPLOAD_STORAGE: 'cloudinary' }
  });
  await assert.rejects(
    storage.upload({ contentType: 'image/png', bytes: png }),
    {
      code: 'IMAGE_STORAGE_NOT_CONFIGURED',
      status: 503,
      message: /Cloudinary/
    }
  );
});

test('Cloudinary upload signs generated parameters and returns only its secure URL', async () => {
  let uploadedForm;
  const storage = createFacilityImageStorage({
    env: {
      APP_ENV: 'production',
      UPLOAD_STORAGE: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'test-cloud',
      CLOUDINARY_API_KEY: 'test-key',
      CLOUDINARY_API_SECRET: 'test-secret'
    },
    fetchImpl: async (url, options) => {
      assert.match(String(url), /test-cloud\/image\/upload$/);
      uploadedForm = options.body;
      return {
        ok: true,
        json: async () => ({ secure_url: 'https://res.cloudinary.com/test/image/upload/example.png' })
      };
    }
  });
  const result = await storage.upload({ contentType: 'image/png', bytes: png });
  assert.match(result.url, /^https:\/\/res\.cloudinary\.com\//);
  assert.equal(uploadedForm.get('api_key'), 'test-key');
  assert.equal(uploadedForm.get('folder'), 'sportbooking/facilities');
  assert.match(uploadedForm.get('signature'), /^[a-f0-9]{40}$/);
  assert.match(uploadedForm.get('public_id'), /^facility-[0-9a-f-]+$/);
});

test('Cloudinary image deletion signs only a generated managed image reference', async () => {
  let deletionForm;
  const storage = createFacilityImageStorage({
    env: {
      APP_ENV: 'production',
      UPLOAD_STORAGE: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'test-cloud',
      CLOUDINARY_API_KEY: 'test-key',
      CLOUDINARY_API_SECRET: 'test-secret'
    },
    fetchImpl: async (url, options) => {
      assert.match(String(url), /test-cloud\/image\/destroy$/);
      deletionForm = options.body;
      return { ok: true, json: async () => ({ result: 'ok' }) };
    }
  });
  const deleted = await storage.deleteByUrl(
    'https://res.cloudinary.com/test-cloud/image/upload/v123/sportbooking/avatars/avatar-12345678-1234-1234-1234-123456789012.png'
  );
  assert.equal(deleted, true);
  assert.equal(deletionForm.get('api_key'), 'test-key');
  assert.equal(
    deletionForm.get('public_id'),
    'sportbooking/avatars/avatar-12345678-1234-1234-1234-123456789012'
  );
  assert.match(deletionForm.get('signature'), /^[a-f0-9]{40}$/);
  assert.equal(await storage.deleteByUrl('https://untrusted.example/image.png'), false);
});
