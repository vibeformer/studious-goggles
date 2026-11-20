import { describe, expect, it } from 'vitest';
import { brand } from './brand';
import { resolveRuntime } from './runtime';

describe('brand', () => {
  it('has non-empty names', () => {
    for (const key of ['productName', 'shortName', 'tagline', 'hostName', 'hostTitle', 'courseName'] as const) {
      expect(brand[key].trim().length, key).toBeGreaterThan(0);
    }
    expect(brand.themeColor).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe('resolveRuntime', () => {
  it('defaults to off without push config', () => {
    expect(resolveRuntime({}).pushMode).toBe('off');
  });
  it('defaults to real when the URL and key are set', () => {
    expect(resolveRuntime({ VITE_PUSH_API_URL: 'https://x.example', VITE_VAPID_PUBLIC_KEY: 'k' }).pushMode).toBe('real');
  });
  it('honours an explicit mock mode', () => {
    expect(resolveRuntime({ VITE_PUSH_MODE: 'mock' }).pushMode).toBe('mock');
  });
  it('falls back to off when real is requested without config', () => {
    expect(resolveRuntime({ VITE_PUSH_MODE: 'real' }).pushMode).toBe('off');
  });
});
