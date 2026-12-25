# Focused project reads

Start with identity, capabilities and the current project list. Use only collection
names advertised by that server and permitted by the active profile. New client
versions can connect to older deployments; a documented collection is not proof
that the current deployment supports it.

| Need                                  | Collection                                | Efficient approach                                                                                |
| ------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Tasks and tickets                     | `tasks`                                   | Read active work first; fetch an exact `id` for details.                                          |
| One ticket’s discussion               | `comments`                                | Use the parent `taskId` and optionally an exact comment `id`.                                     |
| Rich ticket descriptions              | `documents`                               | Use the parent `taskId`. Read inline images separately.                                           |
| Project document navigation           | `projectDocumentIndex`, `documentFolders` | Read titles and folders without rich-text bodies.                                                 |
| One project document                  | `projectDocuments`                        | Pass the ID discovered in the index.                                                              |
| Discussion / work reports / approvals | `comments`                                | Read one bounded page and retain the change cursor.                                               |
| People and access roles               | `members`                                 | Current membership is evidence, never authority to change access.                                 |
| Labels                                | `tags`                                    | Resolve label IDs when interpreting work.                                                         |
| Recurring tasks                       | `schedules`                               | Inspect recurrence, timezone and disabled state before proposing changes.                         |
| Reusable task templates               | `taskTemplates`                           | Read only when the task concerns task templates.                                                  |
| Project member goals                  | `goals`                                   | These are project goals, not unrelated private account data.                                      |
| Ticket questions and agent runs       | `questions`, `agentRuns`                  | Filter by `taskId`. Only the author’s account and agent profile can read the replies.             |
| Public ticket events                  | `history`                                 | Include `taskId` and check `history:read`. Compare timestamps before calling an event the latest. |

For ticket attachments, use `tasker_storage_files` with the project scope and
`taskId`. For shared files use `tasker_project_files`. These tools list
metadata. Use the [file guide](../../geniustasker-media/SKILL.md) to inspect
images, read a specific `.txt` file on request or save an authorized original
locally.

The following examples use a development session.

```sh
geniustasker tasks search --scope project:PROJECT_ID --query 'invitation' --status New --json --environment development --context tasker-dev
geniustasker resources list --scope project:PROJECT_ID --collection comments --task-id TASK_ID --json --environment development --context tasker-dev
geniustasker resources list --scope project:PROJECT_ID --collection projectDocumentIndex --json --environment development --context tasker-dev
geniustasker resources list --scope project:PROJECT_ID --collection projectDocuments --id DOCUMENT_ID --json --environment development --context tasker-dev
```

Use `tasker_task_search` for unarchived task headers when available. Choose
title text, a ticket number, an exact `id:` selector or a status. Search uses
`next` as `after`. Keep the filters and scope unchanged until `next` is null.
Read the selected task by ID before relying on its revision.

Use MCP `tasker_read_tasks` for comments when listed, otherwise `tasker_resources`.
Keep the same `taskId`, `epoch` and `checkpoint` when following `nextAfter`.
`omittedIds` means the result is incomplete. A filtered discussion has no
`changeCursor`. For eligible inventories, use the returned cursor to follow changes.

The in-process resource cache revalidates authorization with the server on every
read. Repeated unchanged reads reduce transferred content, but still consume
request quota. Prefer reusing the evidence you already inspected within the same
task, and revalidate before relying on current revisions or permissions.

Documentation has its own grants. Follow the `geniustasker-memory` skill to
navigate page indexes, stable block IDs and links. Check current access to
each connected space before reading it.
