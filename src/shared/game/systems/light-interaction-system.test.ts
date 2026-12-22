import { describe, expect, it } from 'vitest';

import { LightInteractionSystem } from './light-interaction-system';

describe('LightInteractionSystem', () => {
  it('reset() clears interactHeld flag', () => {
    const system = new LightInteractionSystem(undefined, () => true);

    // Simulate held state by casting to access private field
    const sys = system as unknown as { interactHeld: boolean };
    sys.interactHeld = true;

    system.reset();

    expect(sys.interactHeld).toBe(false);
  });
});
