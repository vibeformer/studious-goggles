import { describe, expect, it } from 'vitest';
import { parseHash, routes } from './router';

describe('parseHash', () => {
  it('maps every route', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#/')).toEqual({ name: 'home' });
    expect(parseHash('#/start')).toEqual({ name: 'start' });
    expect(parseHash('#/onboarding')).toEqual({ name: 'onboarding' });
    expect(parseHash('#/session')).toEqual({ name: 'session' });
    expect(parseHash('#/settings')).toEqual({ name: 'settings' });
    expect(parseHash('#/credits')).toEqual({ name: 'credits' });
    expect(parseHash(routes.level('maps-01'))).toEqual({ name: 'level', id: 'maps-01' });
    expect(parseHash(routes.volume('maps'))).toEqual({ name: 'volume', chapterId: 'maps' });
    expect(parseHash('#/level/%E0%A4%A')).toEqual({ name: 'not-found', path: 'level/%E0%A4%A' });
    expect(parseHash('#/nowhere')).toEqual({ name: 'not-found', path: 'nowhere' });
  });
});
