'use strict';

const dnsPromises = require('node:dns').promises;

const COMMON_TYPOS = new Map([
  ['gmai.com', 'gmail.com'],
  ['gmial.com', 'gmail.com'],
  ['gamil.com', 'gmail.com'],
  ['gmail.con', 'gmail.com'],
  ['gmail.co', 'gmail.com'],
  ['hotmial.com', 'hotmail.com'],
  ['hotmai.com', 'hotmail.com'],
  ['yaho.com', 'yahoo.com'],
  ['yahoo.con', 'yahoo.com'],
  ['outlok.com', 'outlook.com'],
  ['outlook.con', 'outlook.com']
]);

function suggestEmailDomain(email) {
  if (typeof email !== 'string') return null;
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf('@');
  if (at <= 0 || at === normalized.length - 1) return null;
  const domain = normalized.slice(at + 1);
  const suggestion = COMMON_TYPOS.get(domain);
  if (!suggestion) return null;
  return `${normalized.slice(0, at)}@${suggestion}`;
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

module.exports = { createEmailDomainValidator, suggestEmailDomain };
