import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { credentials } from './client.mjs';
import { fail, AgentError } from './errors.mjs';
import { CLIENT_ID, ORIGINS } from './transport.mjs';

// Fixed copy only: callback codes, state and private account data never enter HTML.
function callbackPage(response, approved) {
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  // Match only the two fixed translations. Keep browser order for equal weights.
  let french = false;
  let priority = 0;
  for (const item of (response.req.headers['accept-language'] ?? '').split(',')) {
    const match =
      /^\s*(fr|en)(?:-[a-z0-9]{1,8})*\s*(?:;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/i.exec(
        item,
      );
    if (!match) {
      continue;
    }
    const weight = Number(match[2] ?? 1);
    if (weight > priority) {
      french = match[1].toLowerCase() === 'fr';
      priority = weight;
    }
  }
  const copy = french
    ? {
        lang: 'fr',
        received: 'Autorisation reçue',
        declined: 'Accès refusé',
        close: 'Tu peux fermer cet onglet.',
        back: 'Retourne dans ton terminal',
        verify: 'Vérifie que la connexion a réussi.',
        refusal: 'L’agent n’a obtenu aucun nouvel accès.',
      }
    : {
        lang: 'en',
        received: 'Authorization received',
        declined: 'Access declined',
        close: 'You can close this tab.',
        back: 'Return to your terminal',
        verify: 'Check whether the connection succeeded.',
        refusal: 'This request granted no new access.',
      };
  const title = approved ? copy.received : copy.declined;
  // Official entry brand.svg, inlined so the loopback page never loads an asset.
  const mark =
    '<svg class="sh-face" viewBox="0 0 220 150" role="img" aria-label="Genius"><g class="ck-head"><rect x="62.5" y="12" width="102.5" height="110" rx="24.5" fill="#40359F"/><rect x="55" y="12" width="102.5" height="110" rx="24.5" fill="#7148DE"/><g class="ck-eyes"><circle class="ck-eye" cx="90.7" cy="67" r="8.9" fill="#fff"/><circle class="ck-eye" cx="129.6" cy="67" r="8.9" fill="#fff"/></g><g stroke="#fff" stroke-linecap="round" fill="none"><path class="ck-brow ck-brow-l" d="M80.8 48.6L100.5 53" stroke-width="5"/><path class="ck-brow ck-brow-r" d="M119.5 51.2L139.8 46" stroke-width="5"/><path class="ck-mouth" d="M89 87.6C100 100 120 100 131.5 86.6" stroke-width="4.6"/></g></g></svg>';
  response.end(`<!doctype html>
<html lang="${copy.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>GeniusTasker · ${title}</title>
<style>
  :root {
    color-scheme: light dark;
    color: #17191c;
    --ground: #f2f1f0; --surface: #fff; --muted: #555961;
    --edge: rgba(38,33,27,.14); --rule: rgba(38,33,27,.12);
    --accent: #4e33c4; --positive: #1e8a57;
    --tint: rgba(124,92,246,.12); --shadow: rgba(78,51,196,.22);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      color: #f6f7f8;
      --ground: #15171b; --surface: #171a1e; --muted: #b0b5be;
      --edge: rgba(255,255,255,.14); --rule: rgba(255,255,255,.1);
      --accent: #b5a6ff; --positive: #5fd39a;
      --tint: rgba(124,92,246,.15); --shadow: rgba(181,166,255,.22);
    }
  }
  * { box-sizing: border-box }
  body {
    display: grid; grid-template-columns: minmax(0, 1fr); place-items: center;
    min-height: 100vh; min-height: 100svh; margin: 0; padding: 40px 24px;
    background: radial-gradient(ellipse at 50% 0%, var(--tint), transparent 70%), var(--ground);
    font: 400 15px/1.5 Rubik, system-ui, sans-serif; overflow-wrap: anywhere;
  }
  main {
    width: 100%; max-width: 528px; padding: 40px;
    background: var(--surface); border: 1px solid var(--edge); border-radius: 24px;
    box-shadow: 0 18px 54px -28px var(--shadow), 0 4px 12px -8px var(--rule);
  }
  .brand { display: flex; align-items: center; gap: 9px; font-size: 18px; font-weight: 680; letter-spacing: -.035em }
  .mark { display: grid; place-content: center; flex: none; width: 36px; height: 36px; overflow: hidden }
  .sh-face { width: 60px; height: 41px; transform: translateY(2px) }
  h1 {
    display: flex; align-items: center; gap: 12px; margin: 36px 0 10px;
    font-size: 32px; font-weight: 650; line-height: 1.12; letter-spacing: -.038em; text-wrap: balance;
  }
  h1 svg { flex: none; color: var(--${approved ? 'positive' : 'muted'}) }
  p { color: var(--muted); margin: 0 }
  .next {
    display: flex; align-items: flex-start; gap: 14px;
    margin-top: 28px; padding-top: 24px; border-top: 1px solid var(--rule);
  }
  .next svg { flex: none; color: var(--accent) }
  .next strong { font-size: 17px; font-weight: 600; letter-spacing: -.015em }
  .next p { margin-top: 3px }
  @media (max-width: 799px) {
    h1 { margin-top: 22px; font-size: 28px }
  }
  @media (max-width: 520px) {
    body { padding: 16px 10px }
    main { padding: 26px 20px; border-radius: 18px }
    h1 { align-items: flex-start; gap: 9px; font-size: 25px }
    h1 svg { width: 24px; height: 24px; margin-top: 2px }
  }
  @media (max-width: 340px) {
    body { padding: 8px 4px }
    main { padding-inline: 12px }
    .brand { flex-wrap: wrap }
    h1 { font-size: 23px }
    h1, .next { flex-direction: column }
  }
</style>
</head>
<body>
<main>
  <div class="brand"><span class="mark" aria-hidden="true">${mark}</span>GeniusTasker</div>
  <h1>
    <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <path d="${approved ? 'M8 12l3 3 5-6' : 'M9 9l6 6M15 9l-6 6'}"/>
    </svg>
    ${title}
  </h1>
  <p>${copy.close}</p>
  <div class="next">
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="3"/>
      <path d="M7 8l4 4-4 4M13 16h4"/>
    </svg>
    <div>
      <strong>${copy.back}</strong>
      <p>${approved ? copy.verify : copy.refusal}</p>
    </div>
  </div>
</main>
</body>
</html>`);
}

function loginResult(session) {
  return {
    connected: true,
    origin: session.origin,
    connectionId: session.connection_id,
    profileId: session.profile_id,
    sessionId: session.session_id,
  };
}
async function saveLogin(client, exchange) {
  // Hold the context lock throughout consent so two terminals cannot overwrite
  // independent connections and leave an inaccessible active session behind.
  return client.store.locked(async () => {
    if (await client.store.read()) {
      fail('already_authenticated', 'This context already has a session.', {
        remediation: 'Run auth logout first, or choose another --context.',
      });
    }
    const result = await exchange();
    const session = credentials(result, client.transport.origin);
    try {
      await client.store.write(session);
    } catch {
      try {
        await client.transport.oauth('revoke', { token: session.refresh_token });
      } catch {
        fail(
          'credential_save_failed',
          'Login succeeded but local storage failed; server revocation could not be confirmed.',
          { remediation: 'Revoke the new connection in Account → Agents before trying again.' },
        );
      }
      fail('credential_save_failed', 'Local storage failed. The new server session was revoked.');
    }
    return loginResult(session);
  }, client.transport.signal);
}

/** Consent URLs are server data. Restrict automatic navigation to the product
 * app paired with this API (or the explicitly opted-in local development app). */
export function consentUrl(value, origin) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail('invalid_response', 'Invalid consent URL.');
  }
  // The issuer sends the primary .io URL. The app also serves the .cloud alias.
  const expected =
    origin === ORIGINS.production
      ? [
          'https://app-geniustasker.pulsarinteractive.io',
          'https://app-geniustasker.pulsarinteractive.cloud',
        ]
      : origin === ORIGINS.development
        ? [
            'https://dev-app-geniustasker.pulsarinteractive.io',
            'https://dev-app-geniustasker.pulsarinteractive.cloud',
          ]
        : null;
  if (
    url.username ||
    url.password ||
    url.hash ||
    url.pathname !== '/agents/connect' ||
    (expected
      ? !expected.includes(url.origin)
      : url.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))
  ) {
    fail('invalid_response', 'The consent URL is not a trusted GeniusTasker application.');
  }
  return url.href;
}

/**
 * Complete device consent within the server's expiry and polling bounds.
 * The context lock covers the full exchange; credentials are saved only after
 * a validated response. notify/openBrowser are presentation callbacks.
 */
export function deviceLogin(
  client,
  { scope, notify, openBrowser, wait = delay, now = Date.now } = {},
) {
  return saveLogin(client, async () => {
    const startedAt = now();
    const device = await client.transport.oauth('device', scope ? { scope } : {});
    if (
      !device ||
      typeof device.device_code !== 'string' ||
      device.device_code.length > 256 ||
      !/^[0-9A-F]{2}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(device.user_code) ||
      !Number.isSafeInteger(device.expires_in) ||
      device.expires_in < 1 ||
      device.expires_in > 900 ||
      !Number.isSafeInteger(device.interval) ||
      device.interval < 1 ||
      device.interval > 60
    ) {
      fail('invalid_response', 'The device authorization response was invalid.');
    }
    const url = consentUrl(device.verification_uri_complete, client.transport.origin);
    notify?.({
      event: 'consent_required',
      url,
      userCode: device.user_code,
      expiresIn: device.expires_in,
    });
    await openBrowser?.(url);
    const deadline = startedAt + device.expires_in * 1000;
    let interval = device.interval;
    while (now() + interval * 1000 < deadline) {
      await wait(interval * 1000, undefined, { signal: client.transport.signal });
      try {
        return await client.transport.oauth('token', {
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          device_code: device.device_code,
        });
      } catch (error) {
        if (!(error instanceof AgentError)) {
          throw error;
        }
        if (error.code === 'authorization_pending') {
          continue;
        }
        if (error.code === 'slow_down') {
          interval = Math.max(interval + 5, error.details.interval ?? 0);
          continue;
        }
        // Rate limits are explicit; no endless polling or accidental login loop.
        throw error;
      }
    }
    fail('expired_token', 'The authorization request expired.', {
      remediation: 'Start auth login again and confirm it in the application.',
    });
  });
}

/**
 * Complete browser PKCE consent through one validated loopback callback.
 * The ephemeral listener closes on success, denial, cancellation or expiry.
 * Authentication codes and tokens never enter the callback's HTML response.
 */
export function browserLogin(client, { scope, notify, openBrowser, lifetimeMs = 600000 } = {}) {
  return saveLogin(client, async () => {
    const verifier = randomBytes(48).toString('base64url'),
      state = randomBytes(32).toString('base64url');
    let resolveCode,
      rejectCode,
      used = false,
      redirect;
    const codePromise = new Promise((resolve, reject) => {
      resolveCode = resolve;
      rejectCode = reject;
    });
    // Attach immediately so abort during navigation cannot become unhandled.
    codePromise.catch(() => {});
    const server = createServer((request, response) => {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Referrer-Policy', 'no-referrer');
      response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
      response.setHeader('Content-Type', 'text/plain; charset=utf-8');
      let url;
      try {
        url = new URL(request.url, redirect);
      } catch {
        response.writeHead(400).end('Invalid callback.');
        return;
      }
      const received = url.searchParams.get('state') ?? '';
      const validState =
        Buffer.byteLength(received) === Buffer.byteLength(state) &&
        timingSafeEqual(Buffer.from(received), Buffer.from(state));
      if (
        used ||
        request.method !== 'GET' ||
        request.headers.host !== new URL(redirect).host ||
        url.origin !== new URL(redirect).origin ||
        url.pathname !== '/callback' ||
        !validState ||
        [...url.searchParams.keys()].some(
          (key) =>
            !['state', 'code', 'error'].includes(key) || url.searchParams.getAll(key).length !== 1,
        )
      ) {
        response.writeHead(400).end('Invalid callback. Return to your terminal.');
        return;
      }
      const code = url.searchParams.get('code');
      if (url.searchParams.has('error')) {
        used = true;
        callbackPage(response, false);
        rejectCode(new AgentError('access_denied', 'Connection declined.'));
        return;
      }
      if (!code || !/^[A-Za-z0-9_.-]{1,256}$/.test(code)) {
        response.writeHead(400).end('Invalid callback.');
        return;
      }
      used = true;
      callbackPage(response, true);
      resolveCode(code);
    });
    const abort = () => rejectCode(new AgentError('login_cancelled', 'Login was cancelled.'));
    let timer;
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      redirect = `http://127.0.0.1:${server.address().port}/callback`;
      timer = setTimeout(
        () => rejectCode(new AgentError('expired_token', 'The authorization request expired.')),
        lifetimeMs,
      );
      client.transport.signal?.addEventListener('abort', abort, { once: true });
      if (client.transport.signal?.aborted) {
        abort();
      }
      const url = new URL('/api/agents/oauth/authorize', client.transport.origin);
      url.search = new URLSearchParams({
        client_id: CLIENT_ID,
        response_type: 'code',
        redirect_uri: redirect,
        state,
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        ...(scope ? { scope } : {}),
      }).toString();
      notify?.({ event: 'consent_required', url: url.href, expiresIn: lifetimeMs / 1000 });
      await openBrowser?.(url.href);
      const code = await codePromise;
      return await client.transport.oauth('token', {
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirect,
        code_verifier: verifier,
      });
    } finally {
      clearTimeout(timer);
      client.transport.signal?.removeEventListener('abort', abort);
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
