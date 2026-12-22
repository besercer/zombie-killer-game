import { describe, expect, it } from 'vitest';

import { LogRingBuffer } from './log-ring-buffer';
import type { LogEntry } from './log-ring-buffer';

function makeEntry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    timestamp: new Date().toISOString(),
    level: 'info',
    scope: 'test',
    message: 'test message',
    ...overrides,
  };
}

describe('LogRingBuffer', () => {
  it('starts empty', () => {
    const buf = new LogRingBuffer(10);
    expect(buf.size).toBe(0);
    expect(buf.query()).toEqual([]);
  });

  it('stores and returns entries in newest-first order', () => {
    const buf = new LogRingBuffer(10);
    buf.push(makeEntry({ message: 'first' }));
    buf.push(makeEntry({ message: 'second' }));
    buf.push(makeEntry({ message: 'third' }));

    const result = buf.query();
    expect(result).toHaveLength(3);
    expect(result[0]?.message).toBe('third');
    expect(result[2]?.message).toBe('first');
  });

  it('evicts oldest when full', () => {
    const buf = new LogRingBuffer(3);
    buf.push(makeEntry({ message: 'a' }));
    buf.push(makeEntry({ message: 'b' }));
    buf.push(makeEntry({ message: 'c' }));
    buf.push(makeEntry({ message: 'd' }));

    expect(buf.size).toBe(3);
    const result = buf.query();
    expect(result.map((e) => e.message)).toEqual(['d', 'c', 'b']);
  });

  it('filters by level', () => {
    const buf = new LogRingBuffer(10);
    buf.push(makeEntry({ level: 'info', message: 'info msg' }));
    buf.push(makeEntry({ level: 'error', message: 'error msg' }));
    buf.push(makeEntry({ level: 'warn', message: 'warn msg' }));

    const errors = buf.query({ level: 'error' });
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toBe('error msg');
  });

  it('filters by search text (case-insensitive)', () => {
    const buf = new LogRingBuffer(10);
    buf.push(makeEntry({ message: 'User logged in', scope: 'auth' }));
    buf.push(makeEntry({ message: 'Server started', scope: 'server' }));
    buf.push(makeEntry({ message: 'User logged out', scope: 'auth' }));

    const result = buf.query({ search: 'logged' });
    expect(result).toHaveLength(2);
  });

  it('searches scope as well as message', () => {
    const buf = new LogRingBuffer(10);
    buf.push(makeEntry({ message: 'something', scope: 'auth-routes' }));
    buf.push(makeEntry({ message: 'something', scope: 'server' }));

    const result = buf.query({ search: 'auth' });
    expect(result).toHaveLength(1);
    expect(result[0]?.scope).toBe('auth-routes');
  });

  it('respects limit', () => {
    const buf = new LogRingBuffer(10);
    for (let i = 0; i < 10; i++) {
      buf.push(makeEntry({ message: `msg ${String(i)}` }));
    }

    const result = buf.query({ limit: 3 });
    expect(result).toHaveLength(3);
    expect(result[0]?.message).toBe('msg 9');
  });

  it('combines level + search + limit filters', () => {
    const buf = new LogRingBuffer(20);
    for (let i = 0; i < 10; i++) {
      buf.push(makeEntry({ level: 'info', message: `info ${String(i)}` }));
    }
    buf.push(makeEntry({ level: 'error', message: 'database error' }));
    buf.push(makeEntry({ level: 'error', message: 'connection error' }));
    buf.push(makeEntry({ level: 'info', message: 'database connected' }));

    const result = buf.query({ level: 'error', search: 'database', limit: 5 });
    expect(result).toHaveLength(1);
    expect(result[0]?.message).toBe('database error');
  });

  it('clear() empties the buffer', () => {
    const buf = new LogRingBuffer(10);
    buf.push(makeEntry());
    buf.push(makeEntry());
    expect(buf.size).toBe(2);

    buf.clear();
    expect(buf.size).toBe(0);
    expect(buf.query()).toEqual([]);
  });

  it('works correctly after wrap-around', () => {
    const buf = new LogRingBuffer(3);
    // Fill + wrap multiple times
    for (let i = 0; i < 10; i++) {
      buf.push(makeEntry({ message: `msg ${String(i)}` }));
    }
    expect(buf.size).toBe(3);
    const result = buf.query();
    expect(result.map((e) => e.message)).toEqual(['msg 9', 'msg 8', 'msg 7']);
  });
});
