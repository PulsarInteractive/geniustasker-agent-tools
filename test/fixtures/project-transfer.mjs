import { createHash } from 'node:crypto';
import { AgentClient } from '../../src/client.mjs';
import { runMcp } from '../../src/mcp.mjs';
import { CredentialStore } from '../../src/store.mjs';
import { Transport } from '../../src/transport.mjs';
import { origin } from '../helpers.mjs';

// Offline API for the child process. The real client, journal, transport and
// MCP handlers run against one project in a private temporary directory.
const target = { scope: 'project:atelier', ownerId: 'owner', epoch: 'edition' };
let reservation;
let bytes;
let published = false;
let checked = false;
async function respond(url, init) {
  const { scope, ownerId, id, source, view } = Object.fromEntries(url.searchParams);
  const route = init.method + ' ' + url.pathname;
  const input = init.method === 'POST' ? JSON.parse(init.body) : {};
  const session = () =>
    Response.json({
      id: reservation.id,
      ownerId: target.ownerId,
      size: reservation.size,
      fileName: reservation.fileName,
      state: bytes ? 'stored' : 'pending',
      published,
    });
  if (route === 'GET /api/agents/v1/project/files/target' && scope === target.scope) {
    checked = true;
    return Response.json(target);
  }
  if (
    route === 'POST /api/agents/v1/media/sessions' &&
    checked &&
    input.scope === target.scope &&
    input.expectedEpoch === target.epoch &&
    input.kind === 'project' &&
    !input.purpose
  ) {
    checked = false;
    reservation ??= input;
    if (JSON.stringify(input) === JSON.stringify(reservation)) {
      return session();
    }
  }
  if (
    route === 'PUT /api/agents/v1/media/content' &&
    !published &&
    scope === target.scope &&
    ownerId === target.ownerId &&
    id === reservation.id &&
    createHash('sha256').update(init.body).digest('hex') === reservation.sha256
  ) {
    bytes = Buffer.from(init.body);
    return new Response(null, { status: 204 });
  }
  if (
    route === 'POST /api/agents/v1/media/actions' &&
    bytes &&
    input.id === reservation.id &&
    input.ownerId === target.ownerId &&
    input.scope === target.scope &&
    input.action === 'publish'
  ) {
    published = true;
    return session();
  }
  if (published && scope === target.scope && id === reservation.id) {
    if (route === 'GET /api/agents/v1/project/files') {
      const { fileName, contentType, size } = reservation;
      return Response.json({
        ...target,
        items: [{ id, fileName, contentType, sizeBytes: size }],
        next: null,
      });
    }
    if (
      route === 'GET /api/agents/v1/media/content' &&
      ownerId === target.ownerId &&
      source === 'project'
    ) {
      if (view === 'text' && reservation.contentType === 'text/plain') {
        return new Response(bytes, {
          headers: {
            'Content-Type': reservation.contentType,
            'Content-Length': String(reservation.size),
            'Content-Disposition':
              "attachment; filename*=UTF-8''" + encodeURIComponent(reservation.fileName),
            'X-Content-SHA256': reservation.sha256,
          },
        });
      }
      return new Response(bytes, {
        headers: { 'Content-Type': view === 'preview' ? 'image/webp' : 'application/octet-stream' },
      });
    }
  }
  return Response.json({ error: { code: 'unexpected_fixture_request' } }, { status: 400 });
}

await runMcp(
  new AgentClient(
    new Transport(origin, { fetchImpl: respond }),
    new CredentialStore({ directory: process.argv[2] }),
  ),
);
