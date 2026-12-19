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
  assert.equal(suggestEmailDomain('User@GIL.COM'), 'user@gmail.com');
  assert.equal(suggestEmailDomain('  User@GMAI.COM  '), 'user@gmail.com');
  assert.equal(suggestEmailDomain('user@gmial.com'), 'user@gmail.com');
  assert.equal(suggestEmailDomain('user@gmail.con'), 'user@gmail.com');
  assert.equal(suggestEmailDomain('user@hotmial.com'), 'user@hotmail.com');
  assert.equal(suggestEmailDomain('user@gmail.com'), null);
});

test('near misspellings are detected with Damerau-Levenshtein', () => {
  assert.equal(suggestEmailDomain('dtthien07@gail.com'), 'dtthien07@gmail.com');
  assert.equal(suggestEmailDomain('user@gnail.com'), 'user@gmail.com');
  assert.equal(suggestEmailDomain('user@gmail.co'), 'user@gmail.com');
  assert.equal(suggestEmailDomain('user@hotmal.com'), 'user@hotmail.com');
  assert.equal(suggestEmailDomain('user@outlok.com'), 'user@outlook.com');
  assert.equal(suggestEmailDomain('user@gmail.com'), null);
  assert.equal(suggestEmailDomain('user@outlook.com'), null);
  assert.equal(suggestEmailDomain('user@student.tdtu.edu.vn'), null);
  assert.equal(suggestEmailDomain('user@company.example'), null);
});

test('email validation table covers typo, syntax and repeated TLD cases', async () => {
  const dns = async () => true;
  const typoDomains = [
    'gl.com', 'gil.com', 'gail.com', 'gmil.com', 'gmai.com', 'gmial.com',
    'gnail.com', 'gmaill.com', 'gmail.co', 'gmail.con', 'gmail.cm',
    'gmail.comm', 'gmail.com.com', 'gmailcom', 'gmail,com', 'a@@gmail.com',
    'a b@gmail.com', 'a@gmail', 'a@.com', 'a@gmail..com', 'hotmal.com',
    'yaho.com', 'outlok.com', 'iclod.com'
  ];
  for (const email of typoDomains) {
    const { validateEmailAddress } = require('../src/auth/email-domain.validator');
    const result = await validateEmailAddress(email, { emailDomainValidator: dns });
    assert.equal(result.ok, false, email);
  }

  for (const email of [
    'gmail.com',
    'outlook.com',
    'yahoo.com.vn',
    'hotmail.com',
    'ten.ho+tag@gmail.com'
  ]) {
    assert.equal(suggestEmailDomain(email), null);
  }
});

test('soft domain suggestions do not block and honor allowed domains', async () => {
  const { suggestSoftEmailDomain, validateEmailAddress } = require('../src/auth/email-domain.validator');
  assert.equal(suggestSoftEmailDomain('user@lg.com'), 'user@gmail.com');
  assert.equal(suggestSoftEmailDomain('user@gm.com.vn'), 'user@gmail.com');
  assert.equal(suggestSoftEmailDomain('user@gmail.com'), null);
  assert.equal(suggestSoftEmailDomain('user@outlook.com'), null);
  assert.equal(suggestSoftEmailDomain('user@student.tdtu.edu.vn'), null);
  const result = await validateEmailAddress('user@lg.com', {
    emailDomainValidator: async () => true
  });
  assert.equal(result.ok, true);
  assert.equal(result.softSuggestion, 'user@gmail.com');
});
