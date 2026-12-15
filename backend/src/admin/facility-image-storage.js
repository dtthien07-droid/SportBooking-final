'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Map([
  ['image/jpeg', { extension: 'jpg', matches: (bytes) => (
    bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  ) }],
  ['image/png', { extension: 'png', matches: (bytes) => (
    bytes.length >= 8
      && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) }],
  ['image/webp', { extension: 'webp', matches: (bytes) => (
    bytes.length >= 12
      && bytes.toString('ascii', 0, 4) === 'RIFF'
      && bytes.toString('ascii', 8, 12) === 'WEBP'
  ) }]
]);
const IMAGE_CATEGORIES = Object.freeze({
  facilities: 'facility',
  avatars: 'avatar',
  reviews: 'review'
});
const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

function uploadError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.expose = true;
  return error;
}

function detectImageType(contentType, bytes) {
  const type = IMAGE_TYPES.get(String(contentType || '').toLowerCase().split(';')[0].trim());
  if (!type || !Buffer.isBuffer(bytes) || bytes.length === 0
      || bytes.length > MAX_IMAGE_BYTES || !type.matches(bytes)) {
    throw uploadError(
      bytes?.length > MAX_IMAGE_BYTES ? 413 : 400,
      bytes?.length > MAX_IMAGE_BYTES ? 'IMAGE_TOO_LARGE' : 'INVALID_IMAGE',
      bytes?.length > MAX_IMAGE_BYTES
        ? 'Mỗi ảnh không được vượt quá 5 MB.'
        : 'Tệp ảnh không hợp lệ. Chỉ nhận JPG, PNG hoặc WEBP đúng định dạng.'
    );
  }
  return type;
}

function cloudinaryConfiguration(env) {
  const cloudName = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET || '').trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw uploadError(
      503,
      'IMAGE_STORAGE_NOT_CONFIGURED',
      'Lưu trữ ảnh online chưa được cấu hình. Quản trị viên cần thiết lập Cloudinary trong biến môi trường.'
    );
  }
  return { cloudName, apiKey, apiSecret };
}

function storedImageReference(url, cloudName) {
  if (typeof url !== 'string') return null;
  const localMatch = url.match(
    new RegExp(`^/uploads/(facilities|avatars|reviews)/((facility|avatar|review)-${UUID_PATTERN})\\.(jpg|png|webp)$`)
  );
  if (localMatch) {
    const [, category, publicId, prefix, extension] = localMatch;
    if (IMAGE_CATEGORIES[category] !== prefix) return null;
    return { category, filename: `${publicId}.${extension}`, publicId: null };
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') return null;
  const cloudMatch = parsed.pathname.match(
    new RegExp(`^/${cloudName}/image/upload/(?:v\\d+/)?sportbooking/(facilities|avatars|reviews)/((facility|avatar|review)-${UUID_PATTERN})\\.(jpg|png|webp)$`)
  );
  if (!cloudMatch) return null;
  const [, category, publicId, prefix] = cloudMatch;
  if (IMAGE_CATEGORIES[category] !== prefix) return null;
  return {
    category,
    filename: null,
    publicId: `sportbooking/${category}/${publicId}`
  };
}

function createFacilityImageStorage({
  env = process.env,
  uploadDirectory = path.resolve(__dirname, '../../../infra/uploads'),
  fetchImpl = globalThis.fetch
} = {}) {
  const storage = String(env.UPLOAD_STORAGE || (env.APP_ENV === 'production' ? 'cloudinary' : 'local'))
    .trim().toLowerCase();
  if (!['local', 'cloudinary'].includes(storage)) {
    throw new Error('UPLOAD_STORAGE must be local or cloudinary.');
  }

  return {
    async upload({ contentType, bytes, category = 'facilities' }) {
      if (!Object.hasOwn(IMAGE_CATEGORIES, category)) {
        throw uploadError(400, 'INVALID_IMAGE_CATEGORY', 'Nhóm lưu ảnh không hợp lệ.');
      }
      const imageType = detectImageType(contentType, bytes);
      const publicId = `${IMAGE_CATEGORIES[category]}-${crypto.randomUUID()}`;
      if (storage === 'local') {
        const directory = path.join(uploadDirectory, category);
        const filename = `${publicId}.${imageType.extension}`;
        await fs.mkdir(directory, { recursive: true });
        await fs.writeFile(path.join(directory, filename), bytes, { flag: 'wx' });
        return { url: `/uploads/${category}/${filename}` };
      }

      const { cloudName, apiKey, apiSecret } = cloudinaryConfiguration(env);
      if (typeof fetchImpl !== 'function') {
        throw new Error('A fetch implementation is required for Cloudinary uploads.');
      }
      const timestamp = Math.floor(Date.now() / 1000);
      const folder = `sportbooking/${category}`;
      const signatureInput = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
      const signature = crypto.createHash('sha1').update(signatureInput).digest('hex');
      const form = new FormData();
      form.append('file', new Blob([bytes], { type: contentType }), `${publicId}.${imageType.extension}`);
      form.append('api_key', apiKey);
      form.append('folder', folder);
      form.append('public_id', publicId);
      form.append('timestamp', String(timestamp));
      form.append('signature', signature);

      let response;
      try {
        response = await fetchImpl(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
          { method: 'POST', body: form }
        );
      } catch (cause) {
        const error = uploadError(502, 'IMAGE_UPLOAD_FAILED', 'Không thể kết nối dịch vụ lưu trữ ảnh.');
        error.cause = cause;
        throw error;
      }
      if (!response.ok) {
        throw uploadError(502, 'IMAGE_UPLOAD_FAILED', 'Dịch vụ lưu trữ ảnh không thể nhận tệp lúc này.');
      }
      const result = await response.json();
      if (typeof result.secure_url !== 'string' || !/^https:\/\//i.test(result.secure_url)) {
        throw uploadError(502, 'IMAGE_UPLOAD_FAILED', 'Dịch vụ lưu trữ ảnh trả về địa chỉ không hợp lệ.');
      }
      return { url: result.secure_url };
    },

    async deleteByUrl(url) {
      const cloudName = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
      const reference = storedImageReference(url, cloudName);
      if (!reference) return false;
      if (reference.filename) {
        const directory = path.resolve(uploadDirectory, reference.category);
        const filename = path.resolve(directory, reference.filename);
        if (!filename.startsWith(`${directory}${path.sep}`)) return false;
        try {
          await fs.unlink(filename);
        } catch (error) {
          if (error.code === 'ENOENT') return true;
          throw uploadError(500, 'IMAGE_DELETE_FAILED', 'Không thể xóa ảnh cũ khỏi kho lưu trữ.');
        }
        return true;
      }

      const { cloudName: configuredCloudName, apiKey, apiSecret } = cloudinaryConfiguration(env);
      if (typeof fetchImpl !== 'function') {
        throw new Error('A fetch implementation is required for Cloudinary image deletion.');
      }
      const timestamp = Math.floor(Date.now() / 1000);
      const signatureInput =
        `public_id=${reference.publicId}&timestamp=${timestamp}${apiSecret}`;
      const signature = crypto.createHash('sha1').update(signatureInput).digest('hex');
      const form = new URLSearchParams({
        api_key: apiKey,
        public_id: reference.publicId,
        timestamp: String(timestamp),
        signature
      });
      let response;
      try {
        response = await fetchImpl(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(configuredCloudName)}/image/destroy`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: form
          }
        );
      } catch (cause) {
        const error = uploadError(502, 'IMAGE_DELETE_FAILED', 'Không thể kết nối dịch vụ xóa ảnh cũ.');
        error.cause = cause;
        throw error;
      }
      if (!response.ok) {
        throw uploadError(502, 'IMAGE_DELETE_FAILED', 'Dịch vụ lưu trữ ảnh không thể xóa ảnh cũ lúc này.');
      }
      const result = await response.json();
      if (result.result !== 'ok' && result.result !== 'not found') {
        throw uploadError(502, 'IMAGE_DELETE_FAILED', 'Dịch vụ lưu trữ ảnh không xác nhận đã xóa ảnh cũ.');
      }
      return true;
    }
  };
}

module.exports = {
  MAX_IMAGE_BYTES,
  createFacilityImageStorage,
  detectImageType
};
