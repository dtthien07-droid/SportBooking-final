'use strict';

const dnsPromises = require('node:dns').promises;
const config = require('../config/email-domains.json');

const COMMON_EMAIL_DOMAINS = Object.freeze(config.commonProviders);
const COMMON_TLDS = Object.freeze(config.commonTlds);
const TYPO_TLDS = Object.freeze(config.typoTlds);
const ALLOWED_DOMAINS = Object.freeze(config.allowedDomains);
const SOFT_SUGGESTION_PROVIDERS = Object.freeze(config.softSuggestionProviders);
const DNS_CACHE = new Map();
const DNS_CACHE_TTL_MS = 60_000;

function damerauLevenshtein(left, right) {
  if (left === right) return 0;
  const matrix = Array.from(
    { length: left.length + 1 },
    () => new Array(right.length + 1).fill(0)
  );

  for (let i = 0; i <= left.length; i += 1) matrix[i][0] = i;
  for (let j = 0; j <= right.length; j += 1) matrix[0][j] = j;

  for (let i = 1; i <= left.length; i += 1) {
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
      if (
        i > 1
        && j > 1
        && left[i - 1] === right[j - 2]
        && left[i - 2] === right[j - 1]
      ) {
        matrix[i][j] = Math.min(matrix[i][j], matrix[i - 2][j - 2] + 1);
      }
    }
  }

  return matrix[left.length][right.length];
}

function maskEmail(email) {
  if (typeof email !== 'string') return '[invalid-email]';
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf('@');
  if (at <= 0) return '[invalid-email]';
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  return `${local.slice(0, 1)}***@${domain}`;
}

function isAllowedDomain(domain) {
  return ALLOWED_DOMAINS.includes(domain)
    || ALLOWED_DOMAINS.some((allowed) => domain.endsWith(`.${allowed}`));
}

function suggestSoftEmailDomain(email) {
  if (typeof email !== 'string') return null;
  const normalized = email.trim().toLowerCase();
  const at = normalized.indexOf('@');
  if (at <= 0 || (normalized.match(/@/g) || []).length !== 1) return null;
  const domain = normalized.slice(at + 1);
  if (COMMON_EMAIL_DOMAINS.includes(domain) || isAllowedDomain(domain)) return null;
  const labels = domain.split('.');
  const label = labels[0] || '';
  if (!label || label.length > 3) return null;

  let closest = null;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (const provider of SOFT_SUGGESTION_PROVIDERS) {
    const distance = damerauLevenshtein(label, provider);
    const reversed = label.split('').reverse().join('');
    const subsequence = isSubsequence(label, provider)
      || isSubsequence(reversed, provider);
    const transposed = damerauLevenshtein(label, provider) === 1;
    if (subsequence || transposed || distance <= 3) {
      if (distance < closestDistance) {
        closest = provider;
        closestDistance = distance;
      }
    }
  }
  return closest ? `${normalized.slice(0, at)}@${closest}.com` : null;
}

function localPartAndDomainSane(normalized) {
  if (normalized.length > 254) return false;
  if ((normalized.match(/@/g) || []).length !== 1) return false;
  const at = normalized.indexOf('@');
  if (at <= 0 || at === normalized.length - 1) return false;
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (local.length > 64 || domain.length > 253) return false;
  if (/[\s,;"'()[\]<>]/.test(normalized)) return false;
  if (/\.\./.test(normalized) || local.startsWith('.') || local.endsWith('.')) return false;
  if (normalized.includes('@@')) return false;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false;
  if (!/^[a-z0-9.-]+$/i.test(domain)) return false;
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some((label) => (
    !label || label.length > 63 || !/^[a-z0-9-]+$/i.test(label)
    || label.startsWith('-') || label.endsWith('-')
  ))) return false;
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || !/^[a-z]+$/i.test(tld)) return false;
  return true;
}

function repeatedDomainTld(domain) {
  const labels = domain.split('.');
  if (labels.length < 3) return null;
  const last = labels[labels.length - 1];
  const previous = labels[labels.length - 2];
  return last === previous ? last : null;
}

function isSubsequence(short, long) {
  let index = 0;
  for (const char of long) {
    if (char === short[index]) index += 1;
    if (index === short.length) return true;
  }
  return short.length > 0 && index === short.length;
}

const KEYBOARD_NEIGHBORS = Object.freeze({
  g: 'fhvrtb',
  n: 'bmhj',
  a: 'qwsz',
  i: 'uiojkl',
  l: 'kop',
  o: 'iplk',
  m: 'njk',
  h: 'gjy',
  t: 'rygf',
  k: 'jlom',
  j: 'hikm',
  u: 'yihj',
  y: 'tugh'
});

function isKeyboardNeighborTypo(label, commonLabel) {
  if (Math.max(label.length, commonLabel.length) - Math.min(label.length, commonLabel.length) > 1) return false;
  let mismatches = 0;
  for (let index = 0; index < Math.max(label.length, commonLabel.length); index += 1) {
    const left = label[index];
    const right = commonLabel[index];
    if (left === right) continue;
    mismatches += 1;
    if (!left || !right || !KEYBOARD_NEIGHBORS[right]?.includes(left)) return false;
  }
  return mismatches === 1;
}

function suggestEmailDomain(email) {
  if (typeof email !== 'string') return null;
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf('@');
  if (at <= 0 || at === normalized.length - 1) return null;
  const domain = normalized.slice(at + 1);
  if (COMMON_EMAIL_DOMAINS.includes(domain)) return null;

  const labels = domain.split('.');
  const tld = labels.at(-1);
  if (tld && TYPO_TLDS.includes(tld)) {
    const commonWithSameLabel = COMMON_EMAIL_DOMAINS.find((common) => (
      labels[0] === common.split('.')[0]
    ));
    if (commonWithSameLabel) {
      const fixed = commonWithSameLabel.endsWith('.vn')
        ? commonWithSameLabel
        : commonWithSameLabel;
      return `${normalized.slice(0, at)}@${fixed}`;
    }
  }

  let closestDomain = null;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (const commonDomain of COMMON_EMAIL_DOMAINS) {
    const distance = damerauLevenshtein(domain, commonDomain);
    if (distance < closestDistance) {
      closestDomain = commonDomain;
      closestDistance = distance;
    }
  }

  const shortDomain = Math.max(domain.length, closestDomain.length) <= 8;
  const distanceMatch = closestDistance <= (shortDomain ? 1 : 2);
  const commonLabel = closestDomain?.split('.')[0] || '';
  const inputLabel = labels[0] || '';
  if (['lg', 'gm'].includes(inputLabel) && inputLabel.length <= 3) {
    return null;
  }
  const subsequenceMatch = inputLabel.length >= 2
    && isSubsequence(inputLabel, commonLabel);
  const keyboardMatch = isKeyboardNeighborTypo(inputLabel, commonLabel);
  const extraLabelMatch = inputLabel.includes(commonLabel)
    && inputLabel !== commonLabel;
  const gluedMatch = inputLabel === `${commonLabel}${tld}`
    || inputLabel === `${commonLabel}${labels.slice(1).join('')}`;

  if (distanceMatch || subsequenceMatch || keyboardMatch || extraLabelMatch || gluedMatch) {
    return `${normalized.slice(0, at)}@${closestDomain}`;
  }
  return null;
}

function isNameNotFound(error) {
  return error && ['ENOTFOUND', 'ENNXDOMAIN', 'NXDOMAIN'].includes(error.code);
}

async function runWithTimeout(operation, timeoutMs) {
  let timeout;
  const result = await Promise.race([
    Promise.resolve()
      .then(operation)
      .then((value) => ({ value }), (error) => ({ error })),
    new Promise((resolve) => {
      timeout = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
    })
  ]);
  clearTimeout(timeout);
  return result;
}

function createEmailDomainValidator({ dns = dnsPromises, timeoutMs = 1500 } = {}) {
  if (!dns || typeof dns.resolveMx !== 'function' || typeof dns.lookup !== 'function') {
    throw new TypeError('A Node DNS resolver with resolveMx and lookup is required.');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError('DNS timeout must be a positive number of milliseconds.');
  }

  async function lookupAddresses(domain) {
    const result = await runWithTimeout(
      () => dns.lookup(domain, { all: true, verbatim: true }),
      timeoutMs
    );
    if (result.timedOut) return true;
    if (result.error) return !isNameNotFound(result.error);
    const addresses = Array.isArray(result.value) ? result.value : [result.value];
    return addresses.some((address) => address && typeof address.address === 'string');
  }

  return async function emailDomainExists(email) {
    if (typeof email !== 'string' || !email.includes('@')) return false;
    const domain = email.slice(email.lastIndexOf('@') + 1);
    if (!domain) return false;

    const result = await runWithTimeout(() => dns.resolveMx(domain), timeoutMs);
    if (result.timedOut) return true;
    if (result.error) {
      if (isNameNotFound(result.error)) return false;
      if (result.error.code !== 'ENODATA' && result.error.code !== 'ENOMX') return true;
      return lookupAddresses(domain);
    }

    if (Array.isArray(result.value) && result.value.length > 0) {
      return result.value.some((record) => (
        record && typeof record.exchange === 'string' && record.exchange !== '.'
      ));
    }
    return lookupAddresses(domain);
  };
}

async function validateEmailAddress(email, options = {}) {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!localPartAndDomainSane(normalized)) {
    return {
      ok: false,
      code: 'INVALID_SYNTAX',
      message: 'Email không hợp lệ.',
      normalized
    };
  }

  const domain = normalized.slice(normalized.lastIndexOf('@') + 1);
  const labels = domain.split('.');
  const suffix = domain.includes('.')
    ? labels.slice(1).join('.')
    : '';
  if (!COMMON_TLDS.includes(suffix) && !COMMON_TLDS.includes(labels.at(-1))) {
    const repeated = repeatedDomainTld(domain);
    if (repeated) {
      return {
        ok: false,
        code: 'INVALID_TLD',
        message: 'Đuôi tên miền email bị lặp.',
        normalized,
        suggestion: null
      };
    }
    if (TYPO_TLDS.includes(labels.at(-1))) {
      const fixedTld = labels.at(-1) === 'vnn' ? 'vn' : 'com';
      const fixedDomain = `${labels.slice(0, -1).join('.')}.${fixedTld}`;
      return {
        ok: false,
        code: 'INVALID_TLD',
        message: 'Đuôi tên miền email không hợp lệ.',
        normalized,
        suggestion: `${normalized.slice(0, normalized.indexOf('@'))}@${fixedDomain}`
      };
    }
  }

  const suggestion = suggestEmailDomain(normalized);
  if (suggestion && options.confirmEmailDomain !== true && !isAllowedDomain(domain)) {
    return {
      ok: false,
      code: 'SUSPICIOUS_DOMAIN',
      message: 'Tên miền email có thể bị nhập sai.',
      normalized,
      suggestion
    };
  }

  const dnsValidator = options.emailDomainValidator || createEmailDomainValidator({
    dns: options.dns,
    timeoutMs: options.timeoutMs || 3000
  });
  const cached = DNS_CACHE.get(domain);
  const now = Date.now();
  let exists;
  if (cached && cached.expiresAt > now) {
    exists = cached.value;
  } else {
    exists = await dnsValidator(normalized);
    DNS_CACHE.set(domain, { value: exists, expiresAt: now + DNS_CACHE_TTL_MS });
  }
  if (!exists) {
    return {
      ok: false,
      code: 'DOMAIN_NOT_ACCEPTING_MAIL',
      message: 'Tên miền email không nhận được thư.',
      normalized,
      suggestion: null
    };
  }
  return {
    ok: true,
    code: 'VALID',
    message: '',
    normalized,
    softSuggestion: suggestSoftEmailDomain(normalized)
  };
}

module.exports = {
  COMMON_EMAIL_DOMAINS,
  COMMON_TLDS,
  TYPO_TLDS,
  ALLOWED_DOMAINS,
  SOFT_SUGGESTION_PROVIDERS,
  damerauLevenshtein,
  createEmailDomainValidator,
  suggestEmailDomain,
  validateEmailAddress,
  maskEmail,
  suggestSoftEmailDomain
};
