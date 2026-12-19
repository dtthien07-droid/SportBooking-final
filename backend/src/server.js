'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const { createApp } = require('./app');
const { closePool, getPool } = require('./config/database');
const { logDatabaseError } = require('./config/database-error-logger');
const { checkRequiredAdminMigrations } = require('./config/required-admin-migrations');
const { readExpirySweepInterval } = require('./matchmaking/match-schedule');
const {
  readSlotDaysAhead,
  readSlotGeneratorEnabled,
  runSlotGenerator
} = require('./facilities/slot-generator');

const port = Number(process.env.PORT || 3000);
const matchmakingExpiryIntervalMs = readExpirySweepInterval(process.env);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port.');
}

const app = createApp({ pool: getPool() });
const server = app.listen(port);
checkRequiredAdminMigrations(getPool(), {
  databaseName: process.env.DB_NAME,
  logger: console
})
  .catch((error) => {
    if (!logDatabaseError(error, {
      module: 'admin',
      operation: 'startupSchemaCheck'
    })) {
      console.error('[Admin schema] Startup schema check failed.', error);
    }
  });
app.locals.matchmakingService.checkSchema()
  .then((schema) => {
    if (schema.tableExists && schema.missingColumns.length === 0) return;
    const missing = schema.tableExists
      ? schema.missingColumns.join(', ')
      : `match_requests (${schema.missingColumns.join(', ')})`;
    console.warn(
      `[Matchmaking] Schema chưa sẵn sàng; thiếu: ${missing}. `
      + `Chạy: node infra/database/migrate-bookings.js --database=${process.env.DB_NAME}`
    );
  })
  .catch((error) => {
    if (!logDatabaseError(error, {
      module: 'matchmaking',
      operation: 'startupSchemaCheck'
    })) {
      console.error('[Matchmaking] Startup schema check failed.', error);
    }
  });
const expiryTimer = setInterval(() => {
  app.locals.userRepository.cleanupExpiredPending(7)
    .then((count) => {
      if (count > 0) console.info(`[Pending Account Cleanup] removed=${count}`);
    })
    .catch((error) => {
      console.error('[Pending Account Cleanup] Failed.');
    });
  app.locals.bookingsService.releaseExpiredBookings().catch((error) => {
    if (!logDatabaseError(error, {
      module: 'bookings',
      operation: 'releaseExpiredBookings'
    })) {
      console.error('[Booking Expiry Job] Failed.');
    }
  });
  app.locals.bookingsService.completeDueBookings().catch((error) => {
    if (!logDatabaseError(error, {
      module: 'bookings',
      operation: 'completeDueBookings'
    })) {
      console.error('[Booking Completion Job] Failed.');
    }
  });
}, 60_000);
expiryTimer.unref();
let matchmakingExpiryRunning = false;
const matchmakingExpiryTimer = setInterval(() => {
  if (!app.locals.matchmakingEnabled || matchmakingExpiryRunning) return;
  matchmakingExpiryRunning = true;
  app.locals.matchmakingService.expireDueRequests()
    .catch((error) => {
      if (!logDatabaseError(error, {
        module: 'matchmaking',
        operation: 'expireDueRequests'
      })) {
        console.error('[Matchmaking Expiry Job] Failed.');
      }
    })
    .finally(() => {
      matchmakingExpiryRunning = false;
    });
}, matchmakingExpiryIntervalMs);
matchmakingExpiryTimer.unref();

const slotGeneratorEnabled = readSlotGeneratorEnabled();
const slotDaysAhead = readSlotDaysAhead();
console.info(`[Slot Generator] Config: APP_ENV=${process.env.APP_ENV}, DB_NAME=${process.env.DB_NAME}, enabled=${slotGeneratorEnabled}, days=${slotDaysAhead}.`);
let slotGeneratorRunning = false;
let slotGeneratorTimer = null;

function runSlotGeneration() {
  if (slotGeneratorRunning) return;
  slotGeneratorRunning = true;
  Promise.resolve()
    .then(() => runSlotGenerator(getPool(), { daysAhead: slotDaysAhead, logger: console }))
    .catch(() => {
      console.error('[Slot Generator] Failed; see the diagnostic log above.');
    })
    .finally(() => {
      slotGeneratorRunning = false;
    });
}

if (slotGeneratorEnabled) {
  runSlotGeneration();
  slotGeneratorTimer = setInterval(runSlotGeneration, 60 * 60 * 1000);
  slotGeneratorTimer.unref();
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    clearInterval(expiryTimer);
    clearInterval(matchmakingExpiryTimer);
    if (slotGeneratorTimer) clearInterval(slotGeneratorTimer);
    server.close((error) => {
      if (error) {
        process.exitCode = 1;
      }
      closePool().catch(() => {
        console.error('Failed to close database connections.');
        process.exitCode = 1;
      });
    });
  });
}
