'use strict';

const crypto = require('node:crypto');

function base64Url(value) {
  return Buffer.from(value, 'utf8').toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function encodeHeader(value) {
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildMultipartMail({ fromName, fromEmail, to, subject, text, html }) {
  const boundary = `b_${crypto.randomBytes(12).toString('hex')}`;
  const messageId = `<${crypto.randomUUID()}@sportbooking.local>`;
  const body = [
    `From: ${encodeHeader(fromName)} <${fromEmail}>`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text, 'utf8').toString('base64'),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(html, 'utf8').toString('base64'),
    `--${boundary}--`,
    ''
  ].join('\r\n');
  return { raw: base64Url(body), messageId };
}

function createGmailMailer({ env = process.env, fetchImpl = fetch, logger = console } = {}) {
  let cachedAccessToken = null;
  let cachedExpiresAt = 0;

  async function getAccessToken() {
    if (cachedAccessToken && cachedExpiresAt - Date.now() > 60_000) {
      return cachedAccessToken;
    }
    const required = ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN'];
    if (required.some((name) => !String(env[name] || '').trim())) {
      throw new Error('Gmail OAuth configuration is incomplete.');
    }
    const body = new URLSearchParams({
      client_id: env.GMAIL_CLIENT_ID,
      client_secret: env.GMAIL_CLIENT_SECRET,
      refresh_token: env.GMAIL_REFRESH_TOKEN,
      grant_type: 'refresh_token'
    });
    const response = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.access_token) {
      const code = payload.error || `HTTP_${response.status}`;
      logger.error(`[Gmail] OAuth token refresh failed: ${code}`);
      throw new Error(code);
    }
    cachedAccessToken = payload.access_token;
    cachedExpiresAt = Date.now() + Number(payload.expires_in || 3600) * 1000;
    return cachedAccessToken;
  }

  async function sendMail({ to, subject, text, html }) {
    if (!env.MAIL_FROM || !String(env.MAIL_FROM).trim()) {
      throw new Error('Gmail sender configuration is incomplete.');
    }
    const accessToken = await getAccessToken();
    const fromName = String(env.MAIL_FROM_NAME || 'SportBooking').trim();
    const mail = buildMultipartMail({
      fromName,
      fromEmail: env.MAIL_FROM,
      to,
      subject,
      text,
      html
    });
    const response = await fetchImpl(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ raw: mail.raw })
      }
    );
    if (!response.ok) {
      const code = response.status === 401 || response.status === 403
        ? `Gmail_HTTP_${response.status}`
        : `Gmail_HTTP_${response.status}`;
      logger.error(`[Gmail] Send failed: ${code}`);
      throw new Error(code);
    }
  }

  return { sendMail, getAccessToken, buildMultipartMail };
}

module.exports = {
  base64Url,
  buildMultipartMail,
  createGmailMailer,
  encodeHeader,
  escapeHtml
};
