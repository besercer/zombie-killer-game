import { describe, expect, it } from 'vitest';

import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  buildClearSessionCookie,
  buildSessionCookie,
  parseCookieValue,
} from './session-middleware';

describe('parseCookieValue', () => {
  it('parses a single cookie', () => {
    expect(parseCookieValue('zk-session=abc123', 'zk-session')).toBe('abc123');
  });

  it('parses a specific cookie from multiple', () => {
    const header = 'theme=dark; zk-session=token123; lang=de';
    expect(parseCookieValue(header, 'zk-session')).toBe('token123');
  });

  it('returns null when cookie is not found', () => {
    expect(parseCookieValue('theme=dark; lang=de', 'zk-session')).toBeNull();
  });

  it('returns null for empty cookie header', () => {
    expect(parseCookieValue('', 'zk-session')).toBeNull();
  });

  it('handles cookie values with = signs', () => {
    expect(parseCookieValue('token=abc=def=ghi', 'token')).toBe('abc=def=ghi');
  });

  it('handles cookies with leading/trailing spaces', () => {
    const header = '  zk-session=value  ; theme=dark  ';
    expect(parseCookieValue(header, 'zk-session')).toBe('value');
  });
});

describe('buildSessionCookie', () => {
  it('builds cookie string for development (no Secure flag)', () => {
    const cookie = buildSessionCookie('mytoken', false);

    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=mytoken`);
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain(`Max-Age=${String(SESSION_MAX_AGE_SECONDS)}`);
    expect(cookie).not.toContain('Secure');
  });

  it('builds cookie string for production (with Secure flag)', () => {
    const cookie = buildSessionCookie('mytoken', true);

    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=mytoken`);
    expect(cookie).toContain('Secure');
  });

  it('uses correct max age (30 days)', () => {
    expect(SESSION_MAX_AGE_SECONDS).toBe(30 * 24 * 60 * 60);
  });
});

describe('buildClearSessionCookie', () => {
  it('builds a clear cookie with Max-Age=0', () => {
    const cookie = buildClearSessionCookie();

    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Max-Age=0');
  });
});

describe('SESSION_COOKIE_NAME', () => {
  it('equals zk-session', () => {
    expect(SESSION_COOKIE_NAME).toBe('zk-session');
  });
});
