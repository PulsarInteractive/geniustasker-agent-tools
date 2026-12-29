# Projects and planning

Use `geniustasker workflow show --topic planning --json` or `tasker_workflow`
with `topic: planning` for the same guide in CLI, local MCP and ChatGPT.
Inspect `capabilities` and the current record before preparing a command.

For a plan proposal, follow [the existing project](FIRST_MISSION.md) first.
Read the relevant tickets and Documentation. Reuse matching ticket IDs
in the proposal and mark new items as proposed. When you authorize recording
the plan, check for duplicates again and create only the missing deliverables.

## Plan a release in two phases

> For pre-release, check installation, launch and the first save. For the final release, update the listing by 16:00 in Brussels on 15 January 2027. Publish after test sign-off. Show me a plan first.

Start with a read-only proposal. Reuse the current validation ticket and offer two project tags so the team can filter by phase. If the project already uses “Beta” for pre-release, reuse that name. Ask about ambiguous matches. Leave any missing label as a proposal until its creation is authorized.

| Phase       | Result                   | What to track                                                                                                                                      |
| ----------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pre-release | Validate the build       | One ticket with three checklist items. Keep its existing prerequisites. Record who gives sign-off.                                                 |
| Final       | Update the store listing | One ticket with the agreed deadline. The editor can start while testing continues.                                                                 |
| Final       | Publish the release      | A separate outcome that needs test sign-off. Put the validation ID in the publishing ticket’s `dependencies`. Confirm any other required handoffs. |

Suggest following the validation ticket if a decision matters. A request for a plan leaves subscriptions unchanged. Checking the last item grants no approval and never publishes anything.

### Show sections without editing the project

If you want to see the release by phase, open **More → Task views → Planning and saved views** in the project. In **View settings** choose **Group by → Tag** and **Apply**. Choose **Assignee** to see who is responsible, or **No grouping** for the plain list. This choice stays on your device for this project.

On a narrow screen, expand the current view, for example **View · List**, or **Options** if that is the control shown.

In French, look for **Plus → Vues des tâches → Planification et vues enregistrées**, then **Réglages de la vue → Grouper par → Étiquette** or **Responsable**. Confirm with **Appliquer**.

An agent can group its answer using existing labels or assignees. It cannot change that display preference through MCP. A ticket tagged both **Mobile** and **Pre-release** can appear in both sections. Count that ticket once in the total. If only part of the project is visible, say which tickets the count covers.

### Save an approved grouping

Read `tags` in the project through `tasker_read_tasks` or `tasker_resources`, following every continuation. Reuse IDs, preserve existing labels and check the [shared tag rules](CLI.md#custom-project-tags) for missing labels. A tag groups tickets for filtering. Creating or moving an Epic changes the work breakdown. A saved filter changes shared configuration. Choose these independently.

For example, the team agrees to add the existing Final tag to the listing ticket and set its deadline. With verified IDs and the latest revision, this is the `data` portion of `task.update` when the ticket already has the Store tag.

```json
{
  "tags": ["store-tag-id", "final-tag-id"],
  "enableDueDate": true,
  "dueDate": "2027-01-15T16:00:00+01:00"
}
```

Replace the example IDs. The tags array replaces the whole list. Omit unrelated fields. If only the date was requested, omit `tags`. Preserve the full list of other prerequisites when changing `dependencies`. Read both lists again after conflicts and verify the saved result.

For ordinary creation use `task.create` with fields directly in `data`. For rich content or hierarchy in Details, `ticket.create` accepts `data.planning.tags` and `data.details` holds the repeated title, description, any dependencies and both deadline fields. In Basic, omit `parent` and `planning` and apply tags with `task.update` after reading the new ticket. Discover commands on the current connection. If grouping is unavailable, keep the same headings in the draft and say which labels remain unsaved.

### Find the tickets in one phase

In the app, select the project tag in the task filters. With MCP, `tasker_task_search` matches a number, ID, title or status. It has no tag filter. A ticket titled “Publish the listing” can belong to Final, while “Final draft” can belong to Pre-release.

1. Resolve the name to one tag ID in this project. For a known set of tickets, read only those IDs. For the entire active group, use `tasker_read_tasks` with that `scope`, `collection` set to `tasks` and `archive` set to `active`.
2. Compare the ID with each ticket’s `data.tags`. Keep other labels. Follow `nextAfter` as `after` with the original epoch, checkpoint and filters, even across an empty page. If the snapshot changes, restart the read before combining results.
3. State the scope of the answer. If a limit interrupts the read or tags are unavailable, describe the gap. A partial result cannot establish an empty group. Leave archived tickets out unless specifically requested and authorized.

## Find an existing outcome first

If a search for `L'invitation` misses `L’invitation`, try `invitation` within
the same project. A query like `2026` can select ticket number 2026 instead
of a title. Use a distinctive word, or read a bounded set of active tickets
and compare their actual titles and outcomes. Keep filters fixed through the
cursor sequence. An interrupted or inconclusive result cannot establish that
a ticket is missing. Resolve ambiguity before proposing a new record.

## Change the rich description of a ticket

Ask which ticket and section to change if either is unclear. A ticket's
short summary, rich description, project documents and Documentation
pages are different records.

1. Check the selected project, `tasks:read`, the editable command
   `ticket.brief.save`, `tasks:write` and the current person's rights.
   Read the ticket and its `documents` with that exact `taskId`. Follow
   the cursor if needed. An incomplete read cannot establish that the
   ticket has no rich description.
2. Keep the current project epoch, the task ID and the task revision.
   Target the **document ID** with its own `expectedRevision`. For a
   confirmed first brief choose one new UUID and a null document
   revision. Check the current `tasker_command_help` for this kind.
3. Put the ticket ID in `data.task`, its revision string in
   `data.taskRevision` and the entire edited Quill Delta as serialized
   JSON in `data.content`. Keep unrelated text, attributes, checklist
   sections and existing inline media intact. If the read is incomplete,
   stop. Never replace the rich document with a plain text summary.
4. Prepare one command. In ChatGPT send the returned command unchanged
   through `tasker_edit_tasks`. With a local journal send the prepared
   operation once using its operation ID. Read back the same ticket
   document before reporting success.
5. On a conflict, reread both records before applying the intended change.
   If a run owns the ticket, wait for an explicit handoff or the end of
   that run. Never end a run or restore an archived ticket as a side effect.

Use `task.update` for the short summary. Use `document.update` for a project
document and `memory.page.update` for a Documentation page.

## Ticket hierarchy and prerequisites

1. Discover the intended project by name and ID. Read its planning features,
   existing tickets, due dates and dependencies. Reuse existing work before creating
   a parallel plan. Use only features and commands advertised for this project.
2. With hierarchy enabled in Details, group distinct outcomes under an Epic. Create each
   deliverable as a Ticket with the Epic's ID in `parent`. For a separately
   verifiable part, create a Subtask with its Ticket's ID in `parent`. For example,
   “Release the wiki” → “Publish spell pages” → “Verify the preview on iPad”.
   Use a checklist for steps that share the same owner and acceptance decision.
3. Use `ticket.create` with the advertised `kind` and `parent` fields for hierarchy.
   In Basic use `kind: Ticket` and omit `parent` and `planning`.
   Read back the saved IDs and parent links at every level. Set a deadline
   only if the task has an agreed due date.
4. Add an explicit prerequisite when one ticket needs another ticket's result.
   In projects where children gate completion, the parent already waits for each
   child. A child that waits for its parent creates a cycle. The same is true
   across intermediate tickets. On a cycle rejection, reread the current parent,
   children and prerequisites on both ends. Correct the specific proposed link
   and verify the saved task links. Keep the existing tickets and their progress.

## Progress and effort

Use the task's actual progress: `New` means not yet started, `InProgress` means
current, identifiable execution, `Paused` records a known interruption, and
`Done` means the intended work and
acceptance criteria are verified. Partly implemented code, an undelivered lot
or unfinished acceptance criteria do not by themselves establish active work.
Creating a plan, assigning an owner or claiming an agent run does not itself
start or finish the task. Update progress when the work changes. A finished
process, published protocol or completed run is not proof that a task is done.
Never force completion to clear a dependency or make a plan appear finished.

Keep several tasks InProgress only when people or agents are actually working
on them concurrently, with identifiable responsibility and current activity.
For example, one agent implementing a change and another actively running its
independent verification can justify two active tasks. Twenty partially coded
lots waiting while one agent works on a different lot cannot. Reconcile only
the authorized work whose activity is known; do not reset another person's
tasks because their reports or lease are stale.

For a known pause or interruption of work you control, preserve descriptions,
comments and verified results, and record a useful reason plus the concrete
point at which work should resume. Read [explicit pause/resume](TASK_PAUSES.md)
and discover `task.pause/resume` or the live run equivalents before use.
If your connection lacks those commands, keep an authorized note and explain the missing transition.
Use dedicated commands to pause/resume; never patch status or relabel started
work as New or Done. Resume explicitly only for actual execution. A manual lock
requires an actual obstacle, not merely switching to another work item.
Silence, an absent heartbeat or lease expiry is not proof of interruption.

`estimateDays` measures approximate effort in working days: `0.1` is one tenth
of a working day and `1` is one working day. It is not a deadline, elapsed
calendar time, time spent waiting, or an AI execution timer. Do not convert it
to hours without the user's working-day convention. Deadlines and protocol
`dueAfterDays` are separate scheduling choices, never automatic conversions of
estimated effort.

Whenever creating a task or taking charge of existing work, actively check
`estimateDays`; do not wait for a separate request to consider effort. Supply
an estimate within the authorized work when the scope and known assumptions
support one. Apply the same check to each step of a new or explicitly revised
protocol. Preserve an existing human estimate or deliberate choice unless its
revision is within the user's request.

Use `null` when the effort is unknown. Explain the useful missing assumption in
the planning response or an authorized progress note, then reassess after that
uncertainty is clarified. There is no separate estimate-reason API field. Do
not manufacture a value to fill a task, convert elapsed AI time into effort,
or silently replace unknown with a default day. A request to reuse a published
protocol does not authorize rewriting its steps, digest or saved retries.
When the scope or understanding changes, reassess the effort and explain a
proposed or authorized revision. Do not silently replace another person's
estimate with elapsed agent time or a faster model's runtime.

Current client schemas accept finite estimates from `0.1` through `60`, including
optional protocol-step estimates. Inspect current command help and
capabilities before sending them. An older deployment can
reject the new field or values below `0.25`; explain the limitation and retain
the intended estimate rather than rounding it or changing transports to bypass
validation. Task create/update help includes generated field
schemas: creation requires a title and update preserves omitted fields. Native
permissions, live references and lifecycle rules remain server-authoritative.

For a blocked task or an authorized manual lock, read
[task locks and current availability](TASK_LOCKS.md). Locked is an effective
availability state, independent of canonical progress and a known pause.

| Operation             | Commands                                                       | Required access                                                                                       |
| --------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| New project           | `project.create`                                               | `projects:write`, all-resources consent including future projects, available account quota            |
| Project settings      | `project.update`, `project.features`                           | `projects:write`, native project administration                                                       |
| Agent instructions    | `project.configureInstructions`                                | `projects:write`, actual project owner, agent contributions already enabled                           |
| Recurring tasks       | `schedule.create/update/delete`                                | `tasks:write`, native schedule rights                                                                 |
| Project documents     | `document.create/update/delete`, `folder.create/update/delete` | `tasks:write`, native content rights                                                                  |
| Documentation folders | `memory.page.create/update` with `directory: true`             | `memory:write`, Documentation content rights. Retire only non-folder notes with `memory.page.delete`. |

Existing credentials retain their original permissions. Reconnect and approve
`projects:write` to use project administration. A grant restricted to selected
existing projects cannot create another project. A new project created through
the connector has agent contributions enabled; an existing project's opt-out
remains controlled by a human administrator. Use the separate
[MCP invitation tools](COLLABORATION.md) for an explicitly authorized invite
or response. Manage roles, access rules and agent consent in the app.

## Create and configure a project

Generate a UUID v4 once. Use it as `id` and `epoch`, with scope `project:<id>`
and `expectedRevision: null`. `project.create` accepts a title, optional key,
type and icon; omitted type/icon default to `Details` and `layers`.
Keep the returned revision for subsequent edits. Other commands require the
latest target revision. Never manufacture a revision from a local timestamp.

For an explicit request to set up or revise project agent instructions, first
discover `project.configureInstructions` in the connected service and command
help. Read `project` to preserve existing guidance, its current revision and
`agentsEnabled`. Only the actual project owner can use this command; project
administration alone is insufficient. Existing consent must include
`projects:write` and this project. A disabled project requires the separate human
configuration flow; the command cannot enable itself or change any grant.

Send the complete intended replacement as `data: {"instructions": "..."}`,
targeting the project ID with its current epoch and revision. The limit is
12,000 characters; tabs and line breaks are allowed, other ASCII controls are
rejected, and the server trims leading/trailing whitespace. Empty text explicitly
clears the instructions, so use it only for an intended removal. Preserve
unrelated human guidance; do not copy credentials or unrelated private context.
Retain the exact operation after uncertainty. After success, read the same
project and confirm `agentInstructions` plus unchanged `agentsEnabled`.
These instructions guide authorized work; they cannot grant new permissions.
This source addition is pending release/deployment: older clients reject this
command. If unavailable, explain the gap and keep the prepared text rather than
using private account APIs or disguising it as an ordinary project update.

Before calling `project.features`, read the current project and preserve
unrelated values. Send the boolean `hierarchy` from `hierarchyEnabled` and
the IANA `timeZone` from `projectTimeZone` (for example `Europe/Brussels`).
Only a Details project can enable hierarchy. Check the saved revision after
changing these settings. Existing tickets retain their own due dates.

For an assignment, read the approved project member’s `userId`. Never copy
the membership row ID. In Basic and Details, pass that `userId` in `owner` on
`task.create` or `task.update`. Use a new ID and null `expectedRevision` on
creation or the ticket ID and current revision on update. For a rich brief in
Basic, use `ticket.create` with kind `Ticket` and omit `parent` and `planning`.
Read back the saved owner and revision before any requested reassignment.

Only Details projects support `ticket.plan`. Use the current project revision
and numeric `expectedVersion` for each changed ticket. For an assignment
pair `changeOwner: true` with `owner` in that ticket’s change. In Details
`ticket.create` can set those two fields in `planning`.
Read back the owner, parent, status and priority for each affected ticket.
On a conflict, refresh all affected records before deciding what still applies.

## Deadlines and dependencies

An enabled task deadline supplies its due date. A weekly schedule creates
dated occurrences in the schedule’s time zone. Preserve the recurring rule
when the user wants to change only one occurrence. A parent waits for its
unfinished children. Verify prerequisite links before changing the hierarchy.

## Recurrences and documents

Recurring tasks use `period`, `interval`, `startTime`, `weekDay`, `timeZoneId`
and optional assignee, deadline, notification and dependency fields. Inspect
command help for the exact field list. Resolve ambiguous dates/time zones with
the user. Do not write scheduler state (`disabled`, `nextCheck`, `lastCreation`).
Deleting a recurrence preserves previously generated tasks.

Project folders use `name` and `parent`; project documents use `title`, `content`
and `folder`. They are separate from Documentation pages. Documentation folders use the
existing page command with `directory: true`, `path` and `parentId`; documents
keep stable page and block IDs. Folder cycles are rejected by the server.

Prepare then execute one immutable operation. Retain its ID, timestamp and body
for uncertain retries. Read back affected collections after success. Open apps
receive the same realtime changes as edits made in the native UI.

## Temporary personal focus and deferral

Read workflow `intents` before using this capability. It is available only when
`intent.change` appears in the connected deployment's capabilities. It needs
`tasks:read` for reads/previews, `tasks:write` for commands and the project's
existing human-controlled agent opt-in.

```sh
geniustasker workflow show --topic intents --json
geniustasker intents read --scope project:PROJECT_ID --json --environment development --context tasker-dev
geniustasker intents preview --file preview.json --json --environment development --context tasker-dev
geniustasker commands describe --kind intent.change --json
```

A preview file contains `scope` and `selection`: kind `focus` or `defer`, its
objective, 1–20 exact open `taskIds`, `startsAt` (null means commit time), and an
explicit `endsAt`. Duration and advance scheduling are each bounded to 14 days.
Focus objectives are `finish`, `unblock`, `consistency`; defer uses `pause`.
Resolve a user's local timezone before selecting dates. No recursive selector
implicitly includes descendants.

Local MCP exposes `tasker_intents` and `tasker_intent_preview`; the hosted
connector has the same tools. A preview makes no changes. Review its full
replacement list: overlap with part of an earlier group retires that whole
instruction, not just the overlapping task. Ask for clarification when that
would exceed the requested change.

The command's outer `id` is the **connected human's ID** from identity. Its
`expectedRevision` is the preview's `intentRevision`, including null only for
an initially absent instruction aggregate. The separate `data.id` is a new
instruction UUID. Copy `expectedIntentRevision`, `selection`, `sourceVersion`
and `replaces` exactly from the preview and use `decision: set`. The server
owns attribution; never include internal action or author fields.

For `decision: cancel`, use the existing instruction's UUID, the latest
aggregate revision in both revision fields, `selection: null`,
`sourceVersion: null`, and `replaces: []`. It never revives a superseded focus.
Use the ordinary immutable command journal on CLI/local MCP or the exact
prepared command with `tasker_edit_tasks` in the hosted connector. Retry the
same operation after uncertainty. A definitive conflict requires a fresh read
and preview, not a forced overwrite.

Read back through `tasker_intents`; private command receipts deliberately have
no public changed items. These instructions do not change shared deadlines,
status, importance, XP or agent execution claims. Reassignment, deletion and
access changes make affected instructions stale. They belong only to the
connected owner; another collaborator's instructions are not exposed.

A project or an entire space can be removed only through the owner interface. Agents can edit or delete a single authorized Documentation page with its current revision. Never emulate removal of a whole space by processing its children.
