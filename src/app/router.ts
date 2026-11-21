/** Hash routes (the app is static, so every screen lives behind `#/`). */
import { useEffect, useState } from 'preact/hooks';

export type Route =
  | { name: 'home' }
  | { name: 'start' }
  | { name: 'onboarding' }
  | { name: 'session' }
  | { name: 'level'; id: string }
  | { name: 'volume'; chapterId: string }
  | { name: 'settings' }
  | { name: 'credits' }
  | { name: 'not-found'; path: string };

const SIMPLE: Record<string, Route> = {
  '': { name: 'home' },
  start: { name: 'start' },
  onboarding: { name: 'onboarding' },
  session: { name: 'session' },
  settings: { name: 'settings' },
  credits: { name: 'credits' },
};

const safeDecode = (s: string): string | null => {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
};

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').replace(/^\/+/, '').replace(/\/+$/, '');
  if (path in SIMPLE) return SIMPLE[path];
  const m = /^(level|volume)\/([^/]+)$/.exec(path);
  const id = m ? safeDecode(m[2]) : null;
  if (m && id) return m[1] === 'level' ? { name: 'level', id } : { name: 'volume', chapterId: id };
  return { name: 'not-found', path };
}

export const routes = {
  home: '#/',
  start: '#/start',
  onboarding: '#/onboarding',
  session: '#/session',
  settings: '#/settings',
  credits: '#/credits',
  level: (id: string) => `#/level/${encodeURIComponent(id)}`,
  volume: (chapterId: string) => `#/volume/${encodeURIComponent(chapterId)}`,
};

/** The pricing page sits next to the app folder. */
export const PRICING_URL = '../pricing.html';

export function navigate(hash: string, opts: { replace?: boolean } = {}): void {
  if (opts.replace) location.replace(hash);
  else location.hash = hash;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(location.hash));
    addEventListener('hashchange', onChange);
    return () => removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
