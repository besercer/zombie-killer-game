/* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-deprecated */
import { weatherConfig } from '@shared/config';
import { describe, expect, it, vi } from 'vitest';

// Mock PixiJS Graphics
vi.mock('pixi.js', () => ({
  Graphics: class {
    clear = vi.fn();
    moveTo = vi.fn();
    lineTo = vi.fn();
    stroke = vi.fn();
    circle = vi.fn();
    fill = vi.fn();
  },
}));

import { WeatherRenderer } from './weather-renderer';

describe('WeatherRenderer', () => {
  it('creates a Graphics instance', () => {
    const weather = new WeatherRenderer();
    expect(weather.graphics).toBeDefined();
    expect(weather.activeKind).toBeUndefined();
  });

  it('draws nothing while weather is clear', () => {
    const weather = new WeatherRenderer();
    weather.update(16);
    expect(weather.graphics.clear).not.toHaveBeenCalled();
    expect(weather.graphics.stroke).not.toHaveBeenCalled();
  });

  it('rain draws one streak per configured particle', () => {
    const weather = new WeatherRenderer();
    weather.setWeather('rain');
    weather.update(16);
    const count = weatherConfig.rain.particleDensity;
    expect(weather.graphics.moveTo).toHaveBeenCalledTimes(count);
    expect(weather.graphics.lineTo).toHaveBeenCalledTimes(count);
    expect(weather.graphics.stroke).toHaveBeenCalledTimes(count);
    // Rain has no gust puffs
    expect(weather.graphics.circle).not.toHaveBeenCalled();
  });

  it('storm draws streaks plus wind gust puffs', () => {
    const weather = new WeatherRenderer();
    weather.setWeather('storm');
    weather.update(16);
    expect(weather.graphics.stroke).toHaveBeenCalledTimes(weatherConfig.rain.particleDensity);
    // Gust puffs are drawn as filled circles
    expect(weather.graphics.circle).toHaveBeenCalled();
    expect(weather.graphics.fill).toHaveBeenCalled();
  });

  it('clears graphics each active frame', () => {
    const weather = new WeatherRenderer();
    weather.setWeather('rain');
    weather.update(16);
    weather.update(16);
    expect(weather.graphics.clear).toHaveBeenCalledTimes(2);
  });

  it('setWeather(undefined) clears visuals and stops drawing', () => {
    const weather = new WeatherRenderer();
    weather.setWeather('rain');
    weather.update(16);
    weather.setWeather(undefined);
    expect(weather.activeKind).toBeUndefined();
    const strokesBefore = vi.mocked(weather.graphics.stroke).mock.calls.length;
    weather.update(16);
    expect(vi.mocked(weather.graphics.stroke).mock.calls.length).toBe(strokesBefore);
  });

  it('setting the same weather twice does not rebuild particles', () => {
    const weather = new WeatherRenderer();
    weather.setWeather('rain');
    weather.setWeather('rain');
    weather.update(16);
    expect(weather.graphics.stroke).toHaveBeenCalledTimes(weatherConfig.rain.particleDensity);
  });

  it('keeps drawing after the viewer jumps far away (respawn)', () => {
    const weather = new WeatherRenderer();
    weather.setWeather('storm');
    weather.setViewerPosition(0, 0);
    weather.update(16);
    weather.setViewerPosition(10000, 10000);
    weather.update(16);
    // All streaks respawned around the new viewer and are still drawn
    expect(weather.graphics.stroke).toHaveBeenCalledTimes(weatherConfig.rain.particleDensity * 2);
  });
});
