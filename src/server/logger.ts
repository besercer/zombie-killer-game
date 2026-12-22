/**
 * Structured logger for the game server.
 *
 * - Log levels: debug, info, warn, error
 * - JSON output in production, human-readable in development
 * - Scoped loggers with context (requestId, socketId, etc.)
 * - Zero external dependencies
 */

import { logBuffer } from './utils/log-ring-buffer.js';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogContext {
  [key: string]: unknown;
}

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
  [key: string]: unknown;
}

const LOG_LEVEL_VALUES: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const isProduction = process.env['NODE_ENV'] === 'production';
const minLevelEnv = process.env['LOG_LEVEL'] as LogLevel | undefined;
const minLevel: LogLevel = minLevelEnv && minLevelEnv in LOG_LEVEL_VALUES ? minLevelEnv : 'info';

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVEL_VALUES[level] >= LOG_LEVEL_VALUES[minLevel];
}

function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    return {
      errorName: err.name,
      errorMessage: err.message,
      ...(isProduction ? {} : { stack: err.stack }),
    };
  }
  return { errorMessage: String(err) };
}

function formatEntry(entry: LogEntry): string {
  if (isProduction) {
    return JSON.stringify(entry);
  }

  // Development: human-readable
  const { timestamp: _ts, level, scope, message, ...extra } = entry;
  const extraStr = Object.keys(extra).length > 0 ? ` ${JSON.stringify(extra)}` : '';
  return `[${level.toUpperCase()}] [${scope}] ${message}${extraStr}`;
}

interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, error?: unknown, context?: LogContext): void;
}

/**
 * Create a scoped logger.
 *
 * @param scope - Log scope, e.g. 'server', 'socket', 'auth-routes'
 */
function createLogger(scope: string): Logger {
  function log(level: LogLevel, message: string, context?: LogContext): void {
    if (!shouldLog(level)) return;

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      scope,
      message,
      ...context,
    };

    const formatted = formatEntry(entry);

    if (level === 'error') {
      console.error(formatted);
    } else if (level === 'warn') {
      console.warn(formatted);
    } else {
      // eslint-disable-next-line no-console
      console.log(formatted);
    }

    // Push to in-memory ring buffer for admin log viewer (ADR-0015)
    logBuffer.push({
      timestamp: entry.timestamp,
      level,
      scope,
      message,
      ...(context ? { context } : {}),
    });
  }

  return {
    debug: (message: string, context?: LogContext) => {
      log('debug', message, context);
    },
    info: (message: string, context?: LogContext) => {
      log('info', message, context);
    },
    warn: (message: string, context?: LogContext) => {
      log('warn', message, context);
    },
    error: (message: string, err?: unknown, context?: LogContext) => {
      log('error', message, { ...serializeError(err), ...context });
    },
  };
}

export { createLogger };
export type { Logger, LogContext };
