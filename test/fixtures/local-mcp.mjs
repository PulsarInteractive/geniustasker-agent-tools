import { InMemoryTransport } from '@modelcontextprotocol/server';
import { Client } from '@modelcontextprotocol/client';
import { createMcpServer } from '../../src/mcp.mjs';

/** Run actual MCP schemas and handlers against the test's isolated API fixture. */
export async function connectLocalMcp(t, agentClient) {
  const server = createMcpServer(agentClient);
  const client = new Client({ name: 'local-workflow', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => {
    await client.close();
    await server.close();
  });
  return client;
}
