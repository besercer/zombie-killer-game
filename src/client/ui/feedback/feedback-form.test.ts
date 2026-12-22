// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/translator', () => ({
  t: (key: string, vars?: Record<string, string>) => {
    if (vars && 'count' in vars) return `chars:${vars['count']}`;
    return key;
  },
}));

import { FeedbackForm } from './feedback-form';

function makeCallbacks() {
  return {
    getContext: vi.fn(() => ({ waveNumber: 5, difficulty: 'normal', mapSeed: 'ABC123' })),
    onClose: vi.fn(),
    onSuccess: vi.fn(),
  };
}

describe('FeedbackForm', () => {
  let callbacks: ReturnType<typeof makeCallbacks>;
  let form: FeedbackForm;

  beforeEach(() => {
    callbacks = makeCallbacks();
    form = new FeedbackForm(callbacks);
  });

  afterEach(() => {
    form.destroy();
    document.getElementById('feedback-form-overlay')?.remove();
  });

  it('renders overlay in document body', () => {
    expect(document.getElementById('feedback-form-overlay')).not.toBeNull();
  });

  it('has category select with 5 options', () => {
    const select = document.querySelector<HTMLSelectElement>('#fb-category');
    expect(select).not.toBeNull();
    expect(select?.options.length).toBe(5);
  });

  it('has message textarea', () => {
    expect(document.querySelector('#fb-message')).not.toBeNull();
  });

  it('close() removes overlay and calls onClose', () => {
    form.close();
    expect(document.getElementById('feedback-form-overlay')).toBeNull();
    expect(callbacks.onClose).toHaveBeenCalledOnce();
  });

  it('destroy() removes overlay', () => {
    form.destroy();
    expect(document.getElementById('feedback-form-overlay')).toBeNull();
  });

  it('cancel button calls close', () => {
    const btn = document.querySelector<HTMLButtonElement>('#fb-cancel');
    btn?.click();
    expect(callbacks.onClose).toHaveBeenCalledOnce();
  });

  it('charcount updates on textarea input', () => {
    const textarea = document.querySelector<HTMLTextAreaElement>('#fb-message');
    const charcount = document.querySelector<HTMLElement>('#fb-charcount');
    if (textarea) {
      textarea.value = 'hello';
      textarea.dispatchEvent(new Event('input'));
    }
    expect(charcount?.textContent).toContain('chars:5');
  });

  it('ESC key closes form and stops propagation (#512)', () => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    const stopSpy = vi.spyOn(event, 'stopPropagation');
    window.dispatchEvent(event);
    expect(stopSpy).toHaveBeenCalledOnce();
    expect(callbacks.onClose).toHaveBeenCalledOnce();
  });

  it('all keydown events are stopped from propagating while form is open (#512)', () => {
    const event = new KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true });
    const stopSpy = vi.spyOn(event, 'stopPropagation');
    window.dispatchEvent(event);
    expect(stopSpy).toHaveBeenCalledOnce();
    // onClose should NOT be called for non-ESC keys
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });

  it('keydown listener is removed after close (#512)', () => {
    form.close();
    const event = new KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true });
    const stopSpy = vi.spyOn(event, 'stopPropagation');
    window.dispatchEvent(event);
    expect(stopSpy).not.toHaveBeenCalled();
  });
});
