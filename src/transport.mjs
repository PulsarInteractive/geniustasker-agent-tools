import { createHash } from 'node:crypto';
import { messageFileHeaders, messageFileProof } from './message-file.mjs';
import { AgentError, fail } from './errors.mjs';
import catalog from './command-catalog.mjs';
import { edgeRefusal, retryAfterSeconds } from './recovery.mjs';

export const ORIGINS = Object.freeze({
  production: 'https://api-geniustasker.pulsarinteractive.cloud',
  development: 'https://dev-api-geniustasker.pulsarinteractive.cloud',
});
export const CLIENT_ID = 'geniustasker-cli';
const storageQuotas = new Set([
  'account_data',
  'media_storage',
  'project_count',
  'project_members',
  'space_count',
  'monitors',
  'messages',
]);
/** Resolve an approved API origin; loopback is available only by explicit opt-in. */
export function originOf(value = ORIGINS.production, allowLocal = false) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail('invalid_origin', 'An absolute API origin is required.');
  }
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !(
      Object.values(ORIGINS).includes(url.origin) ||
      (allowLocal && url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname))
    )
  ) {
    fail(
      'invalid_origin',
      'Use a GeniusTasker API origin or an explicit loopback origin with --allow-local.',
    );
  }
  return url.origin;
}

const identifier = (value) =>
  typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(value) ? value : undefined;
const boundedText = (value) =>
  typeof value === 'string' &&
  value.length <= 500 &&
  // eslint-disable-next-line no-control-regex -- Reject control characters in untrusted input.
  !/[\u0000-\u001f\u007f]/u.test(value) &&
  !/gta1\.|wd[ar]_|sk-proj-/u.test(value)
    ? value
    : undefined;
// Only stream failures are transport errors. Keep local filesystem errors
// distinct so the caller can select another destination if needed.
async function* ticketChunks(body) {
  try {
    yield* body;
  } catch {
    fail('network_unavailable', 'The original ticket attachment transfer was interrupted.', {
      retryable: true,
      execution: 'not_applicable',
      remediation: 'Check the connection and download the same ticket attachment again.',
    });
  }
}

/**
 * Bounded HTTP transport for delegated endpoints, with no implicit retries.
 * Call originOf before construction; inject fetch/signal for controlled tests
 * and operation-level cancellation. Error serialization excludes raw responses.
 */
export class Transport {
  constructor(origin, { fetchImpl = fetch, timeoutMs, signal } = {}) {
    this.origin = origin;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs ?? 15000;
    this.ticketTimeoutMs = timeoutMs ?? 120000;
    this.signal = signal;
  }
  async request(
    path,
    {
      method = 'GET',
      form,
      json,
      token,
      query,
      bytes,
      partSha256,
      messageFile,
      binary = false,
      streamTicket = false,
    } = {},
  ) {
    if (
      !(path.startsWith('/api/agents/') || path === '/.well-known/oauth-authorization-server') ||
      path.startsWith('//')
    ) {
      fail('invalid_arguments', 'Only delegated endpoints are available.');
    }
    const url = new URL(path, this.origin);
    if (
      url.origin !== this.origin ||
      !(
        url.pathname.startsWith('/api/agents/') ||
        url.pathname === '/.well-known/oauth-authorization-server'
      )
    ) {
      fail('invalid_origin', 'Cross-origin or non-delegated requests are refused.');
    }
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) {
          url.searchParams.set(key, String(value));
        }
      }
    }
    const textPreview =
      binary &&
      method === 'GET' &&
      url.pathname === '/api/agents/v1/media/content' &&
      url.searchParams.get('view') === 'text';
    const historyPreview =
      ['/api/agents/v1/memory/image-version', '/api/agents/v1/memory/image'].includes(
        url.pathname,
      ) &&
      method === 'GET' &&
      bytes === undefined;
    if (
      streamTicket &&
      (!binary ||
        method !== 'GET' ||
        url.pathname !== '/api/agents/v1/media/content' ||
        !url.searchParams.get('scope')?.startsWith('project:') ||
        !url.searchParams.get('taskId') ||
        !url.searchParams.get('id') ||
        ['source', 'view', 'ownerId'].some((key) => url.searchParams.has(key)))
    ) {
      fail(
        'invalid_arguments',
        'Streaming requires the original attachment on one selected ticket.',
      );
    }
    const messageUpload = url.pathname === '/api/agents/v1/messages/files';
    if (messageUpload || messageFile !== undefined) {
      const parsed = messageFileProof.safeParse(messageFile);
      if (
        !messageUpload ||
        method !== 'POST' ||
        !parsed.success ||
        !Buffer.isBuffer(bytes) ||
        binary ||
        bytes.length !== parsed.data.size ||
        createHash('sha256').update(bytes).digest('hex') !== parsed.data.sha256 ||
        Object.keys(parsed.data.target).length !== url.searchParams.size ||
        Object.entries(parsed.data.target).some(([k, v]) => url.searchParams.get(k) !== String(v))
      ) {
        fail(
          'invalid_arguments',
          'A message upload needs the exact prepared contact, file and command.',
        );
      }
    }
    const ticketPart =
      /^\/api\/agents\/v1\/attachment-uploads\/parts\/(?:[1-9]|1[0-9]|2[0-4])$/.test(url.pathname);
    const ticketUpload = ticketPart || url.pathname === '/api/agents/v1/attachment-uploads/content';
    if (
      (partSha256 !== undefined && !ticketPart) ||
      (ticketPart && (typeof partSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(partSha256))) ||
      (ticketUpload && (bytes === undefined || binary || method !== 'PUT'))
    ) {
      fail(
        'invalid_arguments',
        'Ticket upload bytes require their bound route and a verified part digest.',
      );
    }
    const feedbackMedia =
      /^\/api\/agents\/v1\/feedback\/media\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\/content$/.test(
        url.pathname,
      );
    if (
      (bytes !== undefined || binary) &&
      ((!ticketUpload &&
        !messageUpload &&
        !feedbackMedia &&
        !historyPreview &&
        url.pathname !== '/api/agents/v1/media/content') ||
        (feedbackMedia &&
          (url.search || (bytes !== undefined ? method !== 'PUT' : method !== 'GET'))) ||
        (bytes !== undefined &&
          (!Buffer.isBuffer(bytes) ||
            bytes.length > (ticketPart ? 8_388_608 : feedbackMedia ? 4_000_000 : 15_000_000))) ||
        (bytes !== undefined && (json !== undefined || form)))
    ) {
      fail('invalid_arguments', 'Binary transfer requires the bounded delegated media endpoint.');
    }
    if (form && json !== undefined) {
      fail('invalid_arguments', 'Choose one request body format.');
    }
    const jsonBody = json === undefined ? undefined : JSON.stringify(json);
    if (jsonBody && Buffer.byteLength(jsonBody) > catalog.maxCommandBytes) {
      fail(
        'invalid_arguments',
        `Command exceeds the ${catalog.maxCommandBytes} byte request limit.`,
      );
    }
    let response;
    const timeout = AbortSignal.timeout(
      streamTicket || messageUpload ? this.ticketTimeoutMs : this.timeoutMs,
    );
    const signal = this.signal ? AbortSignal.any([timeout, this.signal]) : timeout;
    try {
      response = await this.fetch(url, {
        method,
        redirect: 'error',
        signal,
        headers: {
          ...(url.pathname === '/api/agents/v1/notification/settings'
            ? { 'x-tasker-notification-choices': 'tickets' }
            : {}),
          ...(url.pathname === '/api/agents/v1/memory/tree' && method === 'GET'
            ? { 'x-tasker-tree-order': 'editorial' }
            : {}),
          ...(partSha256 ? { 'x-part-sha256': partSha256 } : {}),
          ...(messageUpload ? messageFileHeaders(messageFile) : {}),
          ...(streamTicket || textPreview ? { 'Accept-Encoding': 'identity' } : {}),
          Accept: textPreview
            ? 'text/plain'
            : binary
              ? 'application/octet-stream'
              : 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(bytes !== undefined
            ? { 'Content-Type': 'application/octet-stream', 'Content-Length': String(bytes.length) }
            : form
              ? { 'Content-Type': 'application/x-www-form-urlencoded' }
              : jsonBody
                ? { 'Content-Type': 'application/json' }
                : {}),
        },
        ...(bytes !== undefined
          ? { body: bytes }
          : form
            ? { body: new URLSearchParams(form) }
            : jsonBody
              ? { body: jsonBody }
              : {}),
      });
    } catch {
      throw new AgentError('network_unavailable', 'The API did not return a usable response.', {
        retryable: true,
        remediation:
          'Check connectivity. Authentication exchanges are never retried automatically.',
        execution: method === 'GET' ? 'not_applicable' : 'unknown',
      });
    }
    const challenge = edgeRefusal(response, null);
    if (response.headers.get('cf-mitigated')?.toLowerCase() === 'challenge') {
      await response.body?.cancel().catch(() => {});
      throw challenge;
    }
    if (textPreview && response.ok) {
      // The shared text reader verifies the response headers and digest while
      // enforcing its own much smaller limit as it consumes the stream.
      return response;
    }
    if (streamTicket && response.ok) {
      const raw = response.headers.get('content-length');
      const length = raw === null ? null : Number(raw);
      if (
        response.status !== 200 ||
        !response.body ||
        (length !== null && (!Number.isSafeInteger(length) || length < 1 || length > 200_000_000))
      ) {
        await response.body?.cancel();
        fail(
          'invalid_response',
          'The ticket download must contain one complete attachment up to 200 MB.',
        );
      }
      return { body: ticketChunks(response.body), length };
    }
    const preview =
      binary &&
      response.ok &&
      (historyPreview ||
        (url.pathname === '/api/agents/v1/media/content' &&
          url.searchParams.get('view') === 'preview'));
    if (
      preview &&
      response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'image/webp'
    ) {
      await response.body?.cancel();
      fail('invalid_response', 'The service did not return a WebP preview.');
    }
    const binaryLimit = preview ? 512 * 1024 : feedbackMedia ? 1_000_000 : 15_000_000;
    const jsonLimit = 262144;
    const chunks = [];
    let size = 0;
    try {
      if (response.body) {
        for await (const chunk of response.body) {
          size += chunk.length;
          if (size > (binary && response.ok ? binaryLimit : jsonLimit)) {
            fail('invalid_response', 'The API response exceeded the size limit.');
          }
          chunks.push(chunk);
        }
      }
    } catch (error) {
      if (error instanceof AgentError) {
        throw error;
      }
      fail('network_unavailable', 'The API response was interrupted.', {
        retryable: true,
        execution: method === 'GET' ? 'not_applicable' : 'unknown',
      });
    }
    if (binary && response.ok) {
      const result = Buffer.concat(chunks);
      return historyPreview
        ? { bytes: result, selection: response.headers.get('X-Genius-Image-Version') }
        : result;
    }
    let data;
    try {
      data = size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    } catch {
      const refusal = edgeRefusal(response, null);
      if (refusal) {
        throw refusal;
      }
      fail('invalid_response', 'The API returned an unexpected format.', {
        status: response.status,
        retryable: response.status === 429 || response.status >= 500,
        retryAfterSeconds: retryAfterSeconds(response) ?? 60,
        execution: method === 'GET' ? 'not_applicable' : 'unknown',
      });
    }
    const refusal = edgeRefusal(response, data);
    if (refusal) {
      throw refusal;
    }
    if (!response.ok) {
      const e = data?.error;
      const code = identifier(typeof e === 'string' ? e : e?.code) ?? 'api_error';
      const temporary = response.status === 429 || response.status === 503;
      const retryable = typeof e?.retryable === 'boolean' ? e.retryable : temporary;
      const retry = retryAfterSeconds(response, e) ?? (temporary && retryable ? 60 : undefined);
      throw new AgentError(code, boundedText(e?.message) ?? 'The API refused the request.', {
        status: response.status,
        retryable,
        remediation:
          boundedText(e?.remediation) ??
          (response.status === 401
            ? 'Run auth login again; check the connection in Account → Agents.'
            : 'Check permissions, availability and command help.'),
        ...(identifier(e?.requestId) ? { requestId: e.requestId } : {}),
        ...(code === 'quota_exceeded' && storageQuotas.has(e?.quota) ? { quota: e.quota } : {}),
        ...(Number.isFinite(retry) && retry >= 0 ? { retryAfterSeconds: retry } : {}),
        ...(Number.isSafeInteger(data?.interval) && data.interval > 0
          ? { interval: data.interval }
          : {}),
        ...(identifier(e?.execution) ? { execution: e.execution } : {}),
        ...(Number.isSafeInteger(e?.resetAt) && e.resetAt > 0 ? { resetAt: e.resetAt } : {}),
      });
    }
    return data;
  }
  oauth(endpoint, form) {
    return this.request(`/api/agents/oauth/${endpoint}`, {
      method: 'POST',
      form: { client_id: CLIENT_ID, ...form },
    });
  }
}
