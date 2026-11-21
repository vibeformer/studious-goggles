/**
 * Prints a new VAPID key pair for Web Push. Nothing is written to disk.
 *   npm run vapid:generate
 * The public key goes in worker/wrangler.toml [vars] VAPID_PUBLIC_KEY and in the app build as
 * VITE_VAPID_PUBLIC_KEY. The private key is a secret: paste it into
 *   npx wrangler secret put VAPID_PRIVATE_KEY --config worker/wrangler.toml
 * (or the gitignored worker/.dev.vars for wrangler dev). Never commit it.
 */
export {};

const b64url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
if (!d) throw new Error('The private key has no d component');

process.stdout.write(
  [
    `VAPID_PUBLIC_KEY=${publicKey}`,
    `VAPID_PRIVATE_KEY=${d}`,
    '',
    'Public key: set VAPID_PUBLIC_KEY in worker/wrangler.toml and VITE_VAPID_PUBLIC_KEY for the app build.',
    'Private key: run `npx wrangler secret put VAPID_PRIVATE_KEY --config worker/wrangler.toml` and paste it. Do not save it in the repo.',
    '',
  ].join('\n'),
);
