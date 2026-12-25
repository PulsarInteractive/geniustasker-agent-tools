import { isDeepStrictEqual } from 'node:util';
import { AgentClient } from '../../src/client.mjs';
import { runMcp } from '../../src/mcp.mjs';
import { CredentialStore } from '../../src/store.mjs';
import { Transport } from '../../src/transport.mjs';
import { origin } from '../helpers.mjs';

// Each fixture defines the ordered GETs for one synthetic account. Any extra
// call, changed selection or write fails that request and all subsequent reads.
const responses = JSON.parse(process.argv[3]);
async function respond(url, init) {
  const [route, query, result] = responses.shift() ?? [];
  if (
    init.method !== 'GET' ||
    url.pathname !== '/api/agents/v1/' + route ||
    !isDeepStrictEqual(Object.fromEntries(url.searchParams), query)
  ) {
    responses.length = 0;
    return Response.json({ error: { code: 'unexpected_fixture_request' } }, { status: 400 });
  }
  return Response.json(result);
}

await runMcp(
  new AgentClient(
    new Transport(origin, { fetchImpl: respond }),
    new CredentialStore({ directory: process.argv[2] }),
  ),
);
