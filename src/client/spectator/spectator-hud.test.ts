// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { SpectatorHUD } from './spectator-hud';

describe('SpectatorHUD', () => {
  let container: HTMLElement;
  let hud: SpectatorHUD;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hud = new SpectatorHUD(container);
  });

  it('shows container on show()', () => {
    hud.show();
    expect(container.style.display).not.toBe('none');
  });

  it('hides container on hide()', () => {
    hud.show();
    hud.hide();
    expect(container.style.display).toBe('none');
  });

  it('renders player names in update()', () => {
    hud.update(0, false, ['Alice', 'Bob'], 0);
    expect(container.innerHTML).toContain('Alice');
    expect(container.innerHTML).toContain('Bob');
  });

  it('escapes XSS in player nicknames (SECURITY)', () => {
    const xssNick = '<script>alert("xss")</script>';
    hud.update(0, false, [xssNick], 0);
    // The raw script tag must NOT appear unescaped in innerHTML
    expect(container.innerHTML).not.toContain('<script>');
    // But the text content should be visible (escaped)
    expect(container.innerHTML).toContain('&lt;script&gt;');
  });

  it('escapes XSS in watched player viewLabel (SECURITY)', () => {
    const xssNick = '"><img src=x onerror=alert(1)>';
    hud.update(0, false, [xssNick], 0);
    expect(container.innerHTML).not.toContain('<img src=x');
    expect(container.innerHTML).toContain('&lt;img');
  });

  it('shows spectator count when > 0', () => {
    hud.update(0, false, ['Player'], 3);
    expect(container.innerHTML).toContain('3');
  });

  it('shows free-cam mode label', () => {
    hud.update(0, true, ['Player'], 0);
    // In free-cam mode, the freeCam i18n key is used (not watching)
    expect(container.innerHTML).toContain('spectator.freeCam');
  });
});
