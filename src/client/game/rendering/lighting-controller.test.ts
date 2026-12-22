import { afterEach, describe, expect, it } from 'vitest';

import { VisibilityLightingController } from './lighting-controller';
import {
  AMBIENT_RADIUS,
  getEffectiveAmbientRadius,
  getEffectiveLightRadius,
  LIGHT_RADIUS,
  setAmbientRadiusOverride,
  setLightRadiusOverride,
} from './visibility';

describe('VisibilityLightingController', () => {
  afterEach(() => {
    // Visibility overrides are module-global — always restore defaults
    setLightRadiusOverride(0);
    setAmbientRadiusOverride(0);
  });

  it('setProfile applies the light radius override', () => {
    const controller = new VisibilityLightingController();
    controller.setProfile({ lightRadiusOverride: 120 });
    expect(getEffectiveLightRadius()).toBe(120);
    // Ambient untouched (undefined field)
    expect(getEffectiveAmbientRadius()).toBe(AMBIENT_RADIUS);
  });

  it('setProfile applies the ambient radius override', () => {
    const controller = new VisibilityLightingController();
    controller.setProfile({ ambientRadiusOverride: 90 });
    expect(getEffectiveAmbientRadius()).toBe(90);
    expect(getEffectiveLightRadius()).toBe(LIGHT_RADIUS);
  });

  it('resetProfile restores engine defaults', () => {
    const controller = new VisibilityLightingController();
    controller.setProfile({ lightRadiusOverride: 110, ambientRadiusOverride: 90 });
    controller.resetProfile();
    expect(getEffectiveLightRadius()).toBe(LIGHT_RADIUS);
    expect(getEffectiveAmbientRadius()).toBe(AMBIENT_RADIUS);
  });

  it('applyTransient + restore returns to the stored profile', () => {
    const controller = new VisibilityLightingController();
    controller.setProfile({ lightRadiusOverride: 110 });
    controller.applyTransient({ lightRadiusOverride: 100_000, ambientRadiusOverride: 100_000 });
    expect(getEffectiveLightRadius()).toBe(100_000);
    expect(getEffectiveAmbientRadius()).toBe(100_000);

    controller.restore();
    expect(getEffectiveLightRadius()).toBe(110);
    // Ambient was not part of the stored profile → back to default
    expect(getEffectiveAmbientRadius()).toBe(AMBIENT_RADIUS);
  });

  it('restore without a stored profile resets to defaults', () => {
    const controller = new VisibilityLightingController();
    controller.applyTransient({ lightRadiusOverride: 100_000 });
    controller.restore();
    expect(getEffectiveLightRadius()).toBe(LIGHT_RADIUS);
    expect(getEffectiveAmbientRadius()).toBe(AMBIENT_RADIUS);
  });
});
