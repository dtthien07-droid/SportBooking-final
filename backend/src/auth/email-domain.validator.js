'use strict';

const dnsPromises = require('node:dns').promises;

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

module.exports = { createEmailDomainValidator };
