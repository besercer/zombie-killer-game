import { describe, expect, it } from 'vitest';

import { generateGuestToken } from './guest-token';

describe('generateGuestToken', () => {
  it('generates a unique playerId (UUID v4)', () => {
    const token = generateGuestToken('Alice');
    expect(token.playerId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('uses provided nickname', () => {
    const token = generateGuestToken('Alice');
    expect(token.nickname).toBe('Alice');
  });

  it('generates default nickname when none provided', () => {
    const token = generateGuestToken();
    expect(token.nickname).toMatch(/^Player-[0-9a-f]{4}$/);
  });

  it('generates unique IDs on successive calls', () => {
    const a = generateGuestToken();
    const b = generateGuestToken();
    expect(a.playerId).not.toBe(b.playerId);
  });
});
