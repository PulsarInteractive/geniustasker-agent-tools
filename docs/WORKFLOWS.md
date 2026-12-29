# GeniusTasker workflows

For a related question in ChatGPT or Claude, use `project-work` when you ask for GeniusTasker or the connected project clearly matches. The agent reads the matching tickets and relevant Documentation before proposing a plan. You decide which changes to record. A question, a request to review or a plan proposal stays read-only. You can choose another source at any time.

See [how to resume from an existing ticket](FIRST_MISSION.md#resume-a-discussion) and [what to do when a save is blocked](LIMITS.md#when-storage-blocks-a-save).

| What you want               | Workflow topic  | Operations                                                                                     |
| --------------------------- | --------------- | ---------------------------------------------------------------------------------------------- |
| Find and resume work        | `project-work`  | Match existing tickets, check the last verified result and identify the next action            |
| Plan a release or project   | `planning`      | Suggest phases, checks, deadlines and handoffs before making any changes                       |
| Diagnose a refused save     | `storage`       | Preserve the draft, identify the affected allowance and check who owns it                      |
| Reuse a task procedure      | `protocols`     | Inspect immutable versions, bind variables, preview and explicitly materialize bounded batches |
| Work on a project           | `projects`      | Check project permissions, create or edit tickets, link tasks, and archive or restore work     |
| Prepare a shared workflow   | `projects`      | Project tags, saved filters and recurring schedules                                            |
| Collaborate                 | `projects`      | Comments, work reports, questions, exact action approvals and member goals                     |
| Messages and invitations    | `collaboration` | Read a conversation, send text or one file to a contact, or review invitations                 |
| Organize knowledge          | `memory`        | Documentation pages, nested pages, role-restricted content and resource references             |
| Recover an interrupted edit | `mutations`     | Preserve the exact request; read back; reconcile a revision conflict                           |
| Connect or fix permissions  | `connection`    | Correct account, consent, reconnect and shared quota                                           |

Use `tasker_workflow` in MCP or `geniustasker workflow show --topic TOPIC`.
Discover commands before editing. A readable collection does not imply a matching
write command. See [projects and planning](PLANNING.md) for lifecycle commands.
Use [the MCP invitation tools](COLLABORATION.md) for a specific request or
decision. Manage roles, leaving a project and agent consent in the app.

For importance, use the `projects` guide and
[the classification workflow](../skills/geniustasker/references/importance.md).
The four values are `Minor`, `Normal`, `Important` and `Critical`. Importance is
impact, independently of urgency or hierarchy. Agents justify the two higher
levels and preserve human classifications. Check live field availability before
using them; these fields do not establish a particular notification or Flutter UI.

## Example requests

- “Find my tasks due this week and summarize what blocks them.”
- “Create a project tag named Beta and save a shared filter for those tasks.”
- “Link these tickets to the existing parent after checking their revisions.”
- “Add this decision to the appropriate Documentation folder and give me the page ID.”
- “Refresh this repository’s configured documentation mirror.”

## Local files and linked permissions

Use local tools for repository mirrors, local comparisons and files on your
computer. ChatGPT can use one file you select in the conversation when it
lists both file tools for that destination. Follow [storage](STORAGE.md)
for tickets, projects or Documentation. For a [private message](COLLABORATION.md#attach-one-file),
check the recipient and file permission separately. An upload alone sends nothing.
Reuse stable asset IDs and compare content before replacing an image.
Page links never grant access to another document. Check
the current permissions of each linked page before using its contents.

Existing project agent contributions must be enabled by an authorized member.
New projects created with projects:write start with contributions enabled. No tool
can grant itself membership, approve an action as a human, or bypass account
[limits](LIMITS.md).

Read [Task protocols](../skills/geniustasker/references/protocols.md) for exact preview, binding and immutable recovery examples.

For real agent claims, checkpoints, scoped task patches and completion, read
[Agent runs](../skills/geniustasker/references/agent-runs.md). A recorded run does
not start or monitor an external agent automatically.

## Documentation maintenance and reading

- `memory-editorial` evaluates verified project changes, document ownership, section language, writing style, proposals and conflicts.
- `memory-reading` covers selected sections, resumable multi-page comparisons and explicitly exhaustive inventories.
- `archives` covers bounded, permission-specific task and comment lookups for historical work.
- `memory-history` covers revision metadata, scoped diffs and explicit restores.
- `memory-templates` previews an individually selected product, game, music or free-form page.
