import { randomUUID } from 'node:crypto';

import type { GuestToken } from '../../shared/network/protocol';

/**
 * Generate a guest token with a unique player ID.
 * No auth — just a session-scoped UUID v4 identifier.
 */
export function generateGuestToken(nickname?: string): GuestToken {
  return {
    playerId: randomUUID(),
    nickname: nickname ?? `Player-${randomUUID().slice(0, 4)}`,
  };
}
