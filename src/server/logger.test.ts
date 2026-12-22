/* eslint-disable no-console */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createLogger } from './logger';
import { logBuffer } from './utils/log-ring-buffer';

describe('createLogger', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('creates a logger with all log methods', () => {
    const log = createLogger('test');
    expect(typeof log.debug).toBe('function');
    expect(typeof log.info).toBe('function');
    expect(typeof log.warn).toBe('function');
    expect(typeof log.error).toBe('function');
  });

  it('info() calls console.log', () => {
    const log = createLogger('test');
    log.info('hello');
    expect(console.log).toHaveBeenCalledOnce();
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('[INFO]'));
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('[test]'));
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('hello'));
  });

  it('warn() calls console.warn', () => {
    const log = createLogger('test');
    log.warn('caution');
    expect(console.warn).toHaveBeenCalledOnce();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('[WARN]'));
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('caution'));
  });

  it('error() calls console.error', () => {
    const log = createLogger('test');
    log.error('failed', new Error('boom'));
    expect(console.error).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('[ERROR]'));
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('failed'));
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('boom'));
  });

  it('error() handles non-Error objects', () => {
    const log = createLogger('test');
    log.error('failed', 'string error');
    expect(console.error).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('string error'));
  });

  it('includes context in log output', () => {
    const log = createLogger('test');
    log.info('request', { requestId: '123', userId: 42 });
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('requestId'));
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('123'));
  });

  it('error() merges error and context', () => {
    const log = createLogger('test');
    log.error('failed', new Error('boom'), { requestId: 'abc' });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('boom'));
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('requestId'));
  });

  it('uses scope from createLogger', () => {
    const log = createLogger('my-scope');
    log.info('test');
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('[my-scope]'));
  });

  it('debug() is suppressed at default log level (info)', () => {
    const log = createLogger('test');
    log.debug('hidden');
    expect(console.log).not.toHaveBeenCalled();
  });

  describe('logBuffer integration (ADR-0015)', () => {
    beforeEach(() => {
      logBuffer.clear();
    });

    it('info() pushes entry to logBuffer', () => {
      const log = createLogger('buf-test');
      log.info('buffered message');
      const entries = logBuffer.query({ search: 'buffered message' });
      expect(entries).toHaveLength(1);
      expect(entries[0]?.level).toBe('info');
      expect(entries[0]?.scope).toBe('buf-test');
    });

    it('warn() pushes entry to logBuffer', () => {
      const log = createLogger('buf-test');
      log.warn('warning msg');
      const entries = logBuffer.query({ level: 'warn' });
      expect(entries.length).toBeGreaterThanOrEqual(1);
      expect(entries[0]?.message).toBe('warning msg');
    });

    it('error() pushes entry to logBuffer', () => {
      const log = createLogger('buf-test');
      log.error('error msg', new Error('boom'));
      const entries = logBuffer.query({ level: 'error', search: 'error msg' });
      expect(entries).toHaveLength(1);
      expect(entries[0]?.scope).toBe('buf-test');
    });

    it('debug() does NOT push to logBuffer at default level (suppressed)', () => {
      const sizeBefore = logBuffer.size;
      const log = createLogger('buf-test');
      log.debug('should not appear');
      expect(logBuffer.size).toBe(sizeBefore);
    });

    it('context is passed to logBuffer entry', () => {
      const log = createLogger('buf-test');
      log.info('with context', { requestId: 'abc-123' });
      const entries = logBuffer.query({ search: 'with context' });
      expect(entries).toHaveLength(1);
      expect(entries[0]?.context).toEqual({ requestId: 'abc-123' });
    });
  });
});
