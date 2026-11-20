export type PushMode = 'real' | 'mock' | 'off';

export interface RuntimeConfig {
  pushMode: PushMode;
  pushApiUrl: string | null;
  vapidPublicKey: string | null;
}

export interface RuntimeEnv {
  VITE_PUSH_MODE?: string;
  VITE_PUSH_API_URL?: string;
  VITE_VAPID_PUBLIC_KEY?: string;
}

/**
 * Resolves the push mode. An explicit VITE_PUSH_MODE wins, except that 'real'
 * falls back to 'off' without an API URL and VAPID key. With no explicit mode,
 * the default is 'real' when both are set and 'off' otherwise.
 */
export function resolveRuntime(env: RuntimeEnv): RuntimeConfig {
  const pushApiUrl = env.VITE_PUSH_API_URL?.trim() || null;
  const vapidPublicKey = env.VITE_VAPID_PUBLIC_KEY?.trim() || null;
  const canReal = pushApiUrl !== null && vapidPublicKey !== null;
  const requested = env.VITE_PUSH_MODE?.trim();
  let pushMode: PushMode;
  if (requested === 'mock' || requested === 'off') pushMode = requested;
  else if (requested === 'real') pushMode = canReal ? 'real' : 'off';
  else pushMode = canReal ? 'real' : 'off';
  return { pushMode, pushApiUrl, vapidPublicKey };
}

export const runtime: RuntimeConfig = resolveRuntime({
  VITE_PUSH_MODE: import.meta.env.VITE_PUSH_MODE,
  VITE_PUSH_API_URL: import.meta.env.VITE_PUSH_API_URL,
  VITE_VAPID_PUBLIC_KEY: import.meta.env.VITE_VAPID_PUBLIC_KEY,
});
