'use strict';

function databaseErrorMetadata(error) {
  if (!error || typeof error !== 'object') return null;

  const code = typeof error.code === 'string' ? error.code : null;
  const errno = Number.isInteger(error.errno) ? error.errno : null;
  const sqlState = typeof error.sqlState === 'string' ? error.sqlState : null;
  const isDatabaseError = errno !== null
    || sqlState !== null
    || (code !== null && /^(?:ER_|CR_|PROTOCOL_|ECONN|ETIMEDOUT)/i.test(code));
  if (!isDatabaseError) return null;

  return {
    code: code || 'UNKNOWN_DATABASE_ERROR',
    errno,
    sqlState
  };
}

function safeDiagnosticText(value) {
  if (typeof value !== 'string') return null;
  if (/password|credential|private sql|personal data|parameters|token|cookie|session/i.test(value)) {
    return '[REDACTED]';
  }
  return value;
}

function logDatabaseError(error, {
  module,
  operation,
  requestId = null,
  logger = console
} = {}) {
  const metadata = databaseErrorMetadata(error);
  if (!metadata) return false;

  logger.error(JSON.stringify({
    timestamp: new Date().toISOString(),
    ...metadata,
    message: safeDiagnosticText(error.message),
    sqlMessage: safeDiagnosticText(error.sqlMessage),
    module,
    operation,
    requestId
  }));
  return true;
}

module.exports = { databaseErrorMetadata, logDatabaseError };
