import { runMcp } from '../../src/mcp.mjs';
import { AgentError } from '../../src/errors.mjs';

const items = [
  { id: 'comment-1', revision: '4', data: { task: 'lyon', text: 'Il reste six places.' } },
  { id: 'comment-2', revision: '6', data: { task: 'lille', text: 'La salle est complète.' } },
];

// Exercise the real stdio server with a local, read-only resource provider.
await runMcp({
  async get(route, { scope, collection, taskId, id }) {
    if (route !== 'resources' || collection !== 'comments' || (!id && !taskId)) {
      throw new Error('Unexpected read');
    }
    if (taskId === 'legacy') {
      throw new AgentError('invalid_checklist_filter', 'Filter unavailable.', { status: 400 });
    }
    return {
      scope,
      collection,
      epoch: 'edition',
      checkpoint: '6',
      items: items.filter((c) => (!id || id === c.id) && (!taskId || taskId === c.data.task)),
      nextAfter: null,
      changeCursor: null,
    };
  },
});
