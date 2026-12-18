'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createEmailDomainValidator,
  suggestEmailDomain
} = require('../src/auth/email-domain.validator');

function dnsError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

test('email domain validation rejects DNS-confirmed nonexistent domains', async () => {
  const validator = createEmailDomainValidator({
    dns: {
      async resolveMx() {
        throw dnsError('ENOTFOUND');
      },
      async lookup() {
        assert.fail('NXDOMAIN should not trigger an A/AAAA fallback lookup.');
      }
    },
    timeoutMs: 20
  });

  assert.equal(await validator('person@missing.example'), false);
});

test('email domain validation accepts domains with MX records or an A/AAAA fallback', async () => {
  const withMx = createEmailDomainValidator({
    dns: {
      async resolveMx() {
        return [{ exchange: 'mx.example.test', priority: 10 }];
      },
      async lookup() {
        assert.fail('MX records should not need fallback lookup.');
      }
    }
  });
  const withAddressFallback = createEmailDomainValidator({
    dns: {
      async resolveMx() {
        throw dnsError('ENODATA');
      },
      async lookup() {
        return [{ address: '192.0.2.1', family: 4 }];
      }
    }
  });

  assert.equal(await withMx('person@example.test'), true);
  assert.equal(await withAddressFallback('person@example.test'), true);
});

test('email domain validation rejects an explicit null MX record', async () => {
  const validator = createEmailDomainValidator({
    dns: {
      async resolveMx() {
        return [{ exchange: '.', priority: 0 }];
      },
      async lookup() {
        assert.fail('A null MX explicitly disables email delivery.');
      }
    }
  });

  assert.equal(await validator('person@example.test'), false);
});

test('email domain validation fails open for transient DNS errors and timeout', async () => {
  const networkFailure = createEmailDomainValidator({
    dns: {
      async resolveMx() {
        throw dnsError('EAI_AGAIN');
      },
      async lookup() {
        assert.fail('Transient DNS errors should fail open immediately.');
      }
    },
    timeoutMs: 20
  });
  const timeout = createEmailDomainValidator({
    dns: {
      resolveMx() {
        return new Promise(() => {});
      },
      async lookup() {
        assert.fail('A timed-out MX query should not trigger fallback lookup.');
      }
    },
    timeoutMs: 5
  });

  assert.equal(await networkFailure('person@example.test'), true);
  assert.equal(await timeout('person@example.test'), true);
});

test('common misspelled domains return a Gmail-style correction', () => {
  assert.equal(suggestEmailDomain('  User@GMAI.COM  '), 'user@gmail.com');
  assert.equal(suggestEmailDomain('user@gmial.com'), 'user@gmail.com');
  assert.equal(suggestEmailDomain('user@gmail.con'), 'user@gmail.com');
  assert.equal(suggestEmailDomain('user@hotmial.com'), 'user@hotmail.com');
  assert.equal(suggestEmailDomain('user@gmail.com'), null);
});
