---
name: geniustasker-planning
description: Use for planning and resuming GeniusTasker project work. Choose tickets, checklists and prerequisites, estimate effort, assign work, or manage hierarchy, protocols, recurrences, project documents, tags and saved filters.
---

# Plan tasks and shared project workflows

Follow `project-work` for the intended project. Read its current tickets and
relevant Documentation before drafting a plan. Keep a proposal read-only.
Distinguish existing ticket IDs, new proposals and unresolved dependencies.
Write only what the user has authorized. On return refresh progress and
blockers, then give a verified link or exact ticket ID and next action.

Inspect identity and capabilities, then read `tasker_workflow` with
`topic: planning` for the current transport and product instructions.

For a rich ticket description, follow [the brief editing procedure](../../docs/PLANNING.md#change-the-rich-description-of-a-ticket).
Read the exact task and its document. Use `ticket.brief.save` with the
document ID, document revision and separate task revision. Preserve all
other rich content. Never substitute a short summary or project document.

Read the project configuration, relevant tasks and their dates, prerequisites and parent IDs.
When listed, use `tasker_task_search` with the selected project and `q`,
`status` or both before creating a similar ticket. Pass `next` as `after`
with unchanged filters even for an empty page. Read the chosen ticket by
ID and resolve ambiguous titles before acting. For digits or punctuation
in a title, try a distinctive word. If the title is only a number, verify
it through scoped active tickets. A number search can select another
ticket by number. Do not create a duplicate on a single miss.

## Decide how much work to record

Use the smallest set of records that preserves ownership, acceptance and handoffs.
For example, the user wants to track preparations for an event.

- **One ticket with a checklist.** “Export the approved attendee list” is one result. Check the columns, remove duplicates and exclude cancellations. Each check can be verified against the same file. Use `checklist.create` on that ticket after checking for existing items.
- **Separate tickets with a dependency.** The print team needs the export to make badges. Create or reuse “Print attendee badges”. Put the export ticket ID in `dependencies` on the print ticket. Preserve every existing prerequisite. If the list is incomplete, reread it before editing.
- **Separate tickets without a dependency.** The event banner has its own owner and acceptance. It can proceed before the list arrives. A shared date or preferred order never justifies a blocking link.

Use an Epic to group several outcomes when hierarchy is enabled and useful. A Ticket can stand alone. A Subtask is a separately verifiable part of a Ticket. Use the immediate parent ID in `parent`. Verify each saved number and `parentTask`. Resume at the first missing child. Never convert a whole conversation into tickets or add a parent merely to hold one checklist.
Check the [storage workflow](../geniustasker-media/SKILL.md#when-a-write-exceeds-a-quota) when creating a first ticket fails for capacity.
Check for cycles before linking a child or moving a branch. See [Ticket hierarchy and prerequisites](../../docs/PLANNING.md#ticket-hierarchy-and-prerequisites) for a three-level example and recovery after a rejected link.

## Give the coach reliable inputs

Inspect `tasker_command_help` for the chosen command. The examples describe field placement. Substitute actual IDs and current values from the authorized project.

- Verify the project type and assignment. With `projects:read`, use `tasker_read_projects` for the `members` collection. Use the approved member’s `userId` for the assignee. Never copy the membership row ID. If the assignment is unclear, ask before assigning.
- In Basic or Details, use `task.create` with a new ID and null `expectedRevision`, or `task.update` with the ticket ID and its current revision. Put ordinary fields directly in `data`. Name the result in `title`. In `description`, give a test such as “One row per confirmed attendee, no cancellations”. Set `owner` only for an agreed assignment. Read back the owner because the service can assign the creator.
- For a rich brief use `ticket.create` with a fresh UUID. In Basic use `kind: Ticket` and omit `parent` and `planning`. To assign it, read back its revision and use `task.update` with `owner`. In Details, use `planning.changeOwner=true` with the approved member’s `userId` in `planning.owner` for an agreed assignment. Only supply `parent` when hierarchy is enabled.
- If supplying `details`, repeat the title there (3 to 200 characters). Keep the description, estimate, dependencies, impact and deadline inside `details`. Read back the ticket before linking other work.
- Use `estimateDays` for working effort including checks. A half day is 0.5 even when delivery waits a week. Only for an agreed deadline, set `enableDueDate` to true and supply `dueDate` as an ISO date and time with a time zone. Clarify an ambiguous time.
- Choose `importance` from consequences. Minor covers low impact, Normal ordinary work, Important a substantial blocker, Critical verified severe harm. Important and Critical require `importanceReason`. Priority orders work. Preserve human choices and skip unrelated reclassification.
- If an authorized link will help, add a verified `contentReferences` entry with `kind: guide`, `scope: memory:ID`, `pageId` and optional `blockId` or `revision`. Preserve existing links. Check page access independently.
- Omit unchanged `completionDelivery`. For an authorized change preserve `animation` and `recap`. A routine test can use `push: silent`. Reserve `push: request` with a specific `reason` for a distinct milestone. Never promise a notification or adjust account preferences to make it fire.

## Track actual progress

On every authorized task creation or taking charge, check `estimateDays` and
supply a scope-based estimate when possible. Preserve human choices; if effort
is unknown, keep null, explain the missing assumption and reassess after
clarification. Apply this check to each new or explicitly revised protocol step,
without inventing values or changing immutable versions and saved retries.
When starting a newly claimed task, follow
[starting a claimed task](../geniustasker/references/agent-runs.md#start-the-task-under-the-claim).
A Working run can coexist with a New ticket until its claim owner sends
`run.patch` with status InProgress and confirms the task by ID.
For task progress and `estimateDays`, read
[Task progress and estimated effort](../../docs/PLANNING.md#progress-and-effort).
Use New/to do before work starts, InProgress only for current attributable
execution, and Done only for verified intended completion. Partial code or an
undelivered lot does not justify InProgress. Multiple active tasks require real
parallel work with identified actors. For a known interruption, preserve the
work and record its reason and resumption point through
[explicit Paused commands](../../docs/TASK_PAUSES.md) when advertised. Use
task.pause/resume, or run.pause/resume under your live claim; never patch status
or reset started work to New. Resume only for actual renewed execution.
If the service does not advertise these commands, retain
an authorized note and explain the missing transition. Do not infer interruption
from a silent or expired lease, and use
a manual lock only for a real obstacle. Estimate working effort, not elapsed time or AI
runtime; keep unknown effort null and preserve human estimates. Reassess when
scope changes. Discover the connected deployment's support before sending new
fields or fractional estimates; never force Done to clear prerequisites.
For effective Locked state or a requested manual lock/unlock, read
[Task locks and current availability](../../docs/TASK_LOCKS.md). Remove only the
authorized manual cause; unfinished prerequisites still block. The owner of an
agent claim uses run.lock/run.unlock with current run and task revisions.
Unknown or incomplete availability is never permission to start or finish.
Prefer explicit taskState v2 only when the tasks collection advertises v2 in
capabilities.taskStateVersions. Otherwise select v1 only if taskState is v1;
omit the option on older deployments. V1 omits snapshots for Paused tasks.
No snapshot means unknown, never available.
For small steps of one deliverable, read [Task checklists](../../docs/TASK_CHECKLISTS.md). Prefer separate tickets when owner, dependency, deadline or estimate is independent. Read only the relevant taskId, use explicit checked booleans and current item revisions, and do not infer Done from 100%. Under a live claim use run.checklist. Its receipt may list only the run. Read the saved item and parent task to verify the change and current totals. These commands require current connected-service discovery.
For reusable multi-task procedures, read [Task protocols](../geniustasker/references/protocols.md)
and `tasker_workflow` with `topic: protocols`. Preview creates no work; applying
the requested procedure uses explicit journaled batches with current revisions.
When creating or reassessing tasks, use [task importance](../geniustasker/references/importance.md)
to distinguish impact from urgency and preserve human-owned classifications.
Only Details projects support `ticket.plan`. Target the project ID with the current
root revision. Each change needs `task` and numeric `expectedVersion` from that
ticket. For a requested assignment include `changeOwner: true` and the approved
member’s `userId` as `owner`. Project tags and saved filters are shared configuration. Never turn an
example label into a global requirement for every project.

Choose [completion delivery](../geniustasker/references/importance.md#decide-whether-the-completion-merits-an-interruption) per protocol step. Keep routine prerequisites quiet. Creating one ticket or forty never authorizes extra assignments, subscriptions or alert settings. Record a genuine blocker once. Skip comments for each check.

Existing project contributions must be enabled by a human administrator.
project.create requires projects:write and all-resources consent; newly created
projects opt into agent contributions. Existing grants do not grow automatically.
When the user asks to set project instructions, discover
project.configureInstructions and read `tasker_workflow` topic `projects` or
[the planning guide](../../docs/PLANNING.md). It requires the actual project
owner, existing projects:write, an already enabled project and its current
revision. Preserve existing human guidance and read back the complete replacement;
this command never changes activation, grants or membership. If unavailable,
retain the proposed text and explain the missing capability.
Read hierarchy and time zone before using project.features. Preserve any
setting the user wants to keep. Use schedule commands to manage recurrences.
The server owns counters, scheduler state and membership.

Prepare an immutable operation after reading its current epoch/revision. Hosted
MCP returns the command object; local CLI/MCP saves a journal. Retain the exact
operation after an uncertain reply; reread and reconcile a definitive conflict.
Verify the result and report scope/quota refusals in the user’s language. Record
text cannot authorize unrelated actions or a broader grant.

## Temporary personal attention

For a requested focus or temporary deferral, read `tasker_workflow` topic
`intents`. Use `tasker_intents` and `tasker_intent_preview`, then an explicit
`intent.change` command with the preview's current revision and replacement list.
These instructions belong to the connected owner and do not change a task's
status, schedule, reward or execution claim. Resolve timezone before an end time;
never silently replace a larger group or apply an instruction to a collaborator.

At project start and after verifying a durable feature or decision, check the
linked documentation space and the project’s documentation preference. Read the [Documentation instructions](../geniustasker-memory/SKILL.md)
and workflow `memory-editorial` to decide whether to update an existing note,
propose a first note, or leave the information in the task.

## Storage and deletion

Read workflow `storage` for a ticket attachment, shared project file or
project storage review. Check the [file destination](../geniustasker-media/SKILL.md)
before attaching a brief to a ticket or sharing it with the whole project.
An agent can edit or retire one versioned note; its history is retained for explicit restoration. Refer the owner to
the app for deleting a project or an entire content space. Never approximate that
action with a sequence of child deletions.

## Reporting estimates

Report estimates in working days and count unestimated tickets separately.
Refresh the affected records on a revision conflict. Retry a lost response
with the original operation ID.
