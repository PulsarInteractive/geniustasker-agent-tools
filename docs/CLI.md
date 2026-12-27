# GeniusTasker CLI and MCP reference

Connect your own AI tools to your projects: read progress, work on tickets,
comment, ask questions and keep a useful handoff. Your account and project
permissions remain the limit. GeniusTasker does not run your agent or bill its
external model tokens.

Run `geniustasker workflow show --help` to list the guide topics included in your installation.
For example, `geniustasker workflow show --topic checklist --json` explains how to track steps within a ticket.

Keep the environment and context you used at login. TestFlight examples use
`--environment production --context tasker-beta`. Development examples use
`--environment development --context tasker-dev`. If you named your session
differently, substitute its name on every account command and in the local MCP configuration.

## Personal settings and ticket following

Use `coach settings` for Coach preferences and `notifications settings` for
push choices and progress filters. For a requested account change, pass
one choice and its `expectedGeneration` to `notifications update --file change.json`.
Reserve `notifications filter --file change.json` for an explicit filter change.

Read `following` for one ticket. Use `task.follow` only when asked. Leave
account choices unchanged. Check `ticket_comments` for ordinary comments or
`ticket_updates` for significant changes. The `projects` choice covers
assignments only. Delegated alerts also require `agent_activity`.
See [personal settings](PERSONAL_SETTINGS.md) for all choices, grants and recovery.

## Project and ticket files

Use `projects files --scope project:ID` for shared project files. Use
`media view-text` to read up to 4,000 characters from one requested
UTF-8 `.txt` file of at most 16 KiB, or `media download` to save a selected
original. The [file guide](STORAGE.md#read-a-selected-text-file) shows
the ticket and project commands and their permissions.

## Open Documentation

Use `memory tree --scope memory:SPACE --outline home` to open a space, then `memory tree --scope memory:SPACE --parent PAGE` to expand a Documentation page. Use `memory view-image --help` to save the exact current or historical image. See the [space and image selectors](MEMORY.md#open-a-space-and-choose-its-content).

## Custom metric definitions

For custom measurement definitions, use `metrics list --scope project:ID --json`
or `metrics list --scope personal:OWNER --json` (`OWNER` is identity's
`actor.ownerId`). Current capabilities must advertise the feature and the
separate `metrics:read` / `metrics:write` grants. `metric.create`,
`metric.update`, `metric.delete`, `metric.record`, `metric.correct` and
`metric.void`, plus the discoverable `metric.goal.create/update/delete` commands,
use the standard `commands prepare/execute/retry` journal.
MCP exposes `tasker_read_metrics` and `tasker_edit_metrics`.
Read the [metric configuration guide](../skills/geniustasker/references/metrics.md)
or `workflow show --topic metrics --json` before choosing the measurement meaning.
For observations or previous correction snapshots, choose `--collection`
explicitly; definitions remain the default. Read the
[observation guide](../skills/geniustasker/references/metrics-observations.md)
before recording or correcting evidence. For linked goals, select `metricGoals`
or `personalMetricGoals` and read the [metric goal guide](../skills/geniustasker/references/metric-goals.md).
A goal is a separate explicit command; definitions and observations never create
one implicitly. Goal thresholds are decimal strings, fixed windows use source
observation time, and `Pending` progress is not final. None of these commands
starts an automatic collector or executes an external agent.

## Task protocols

Discover `taskTemplates`, `protocolInstances` and the `protocol.*` commands in
capabilities before using this workflow. Protocols are versioned procedures for
Details projects, with stable task keys, dependencies and acceptance criteria.

```sh
geniustasker workflow show --topic protocols --json
geniustasker protocols preview --file protocol-preview.json --environment development --context tasker-dev --json
```

The file contains `scope`, `protocolVersionId` and `bindings` with `instanceId`,
matching `scope`, current `epoch`, a timezone-qualified `anchor` and primitive
`values`. Preview performs one read-only POST with `tasks:read`, returns at most
20 steps and never creates tasks. For another page, preserve these fields and
add `after: nextAfter` plus the returned `digest`. Each call consumes the normal
read budget. There is no automatic pagination or apply loop.

Use `protocol.publish/start/apply/cancel` through the existing `commands prepare`
and `commands retry` workflow only for requested changes. `protocol.apply` takes
`digest`, `from` and `count` (1–20) with the current instance revision. `Applied`
means the tasks exist, not that their work is done. Cancellation preserves tasks
already created. Follow the [protocol guide](../skills/geniustasker/references/protocols.md)
for binding, importance, permissions, recovery and hosted MCP equivalents.

## Install and connect

Requires Node.js 22.13 or newer. To connect to the account you use in TestFlight, run the following commands once the pinned version is available on npm.

```sh
npm install -g @pulsarinteractive/geniustasker@0.1.0-beta.32
geniustasker auth login --environment production --context tasker-beta
geniustasker whoami --environment production --context tasker-beta --json
geniustasker capabilities --environment production --context tasker-beta --json
geniustasker projects list --environment production --context tasker-beta --json
```

Login opens your browser. Sign in to GeniusTasker, choose projects, independent memories and
permissions, then approve the connection. The CLI receives a one-use code with
PKCE; it never asks for your password. The consent page does not load the app tutorial. Decline there or use Ctrl-C to stop.
If the browser cannot open, use the link printed in your terminal.

**The standalone beta CLI defaults to development.** The bundled TestFlight plugin selects production.
Application access and agent access are approved separately. If the service
returns `agents_not_enabled`, ask the beta team to check the selected account.
Signing in again cannot enable agent access. Membership, subscription and
browser consent still apply. The CLI cannot purchase a subscription.

For TestFlight, pass `--environment production --context tasker-beta` at
login and on every subsequent CLI or local MCP invocation.

```sh
geniustasker auth login --environment production --context tasker-beta --browser chrome
geniustasker whoami --environment production --context tasker-beta --json
geniustasker capabilities --environment production --context tasker-beta --json
geniustasker projects list --environment production --context tasker-beta --json
geniustasker mcp --environment production --context tasker-beta
```

A context name does not select an environment. Existing development sessions do
not become production sessions, and changing an environment does not migrate
records or expand consent. Keep the chosen environment/context in the host's
MCP arguments too. Inspect identity before making changes; an empty project
list is not a reason to switch accounts or environments automatically. Use the
same flags for logout when revoking that connection.

For a remote machine, use `geniustasker auth login --environment production --context tasker-beta --flow device --no-browser`. Add `--browser chrome` for Chrome on the same machine. A separate context creates an independent session with the same account limits.

Review the GeniusTasker consent screen. The official CLI can preselect standard
permissions, including writes. Storage cleanup, Coach preferences, notification
settings, shared project files, ticket following, private conversations and
invitations require you to opt in.
When the server offers any of these permissions, **All** starts unchecked.
For a first read, select one project and keep only `projects:read` and `tasks:read`.
For personal preferences, explicitly select **My personal space**. See
[personal settings](PERSONAL_SETTINGS.md) for the corresponding read and write permissions.

For [private conversations and invitations](COLLABORATION.md) in local MCP,
leave **All** off. Choose **My personal space** for incoming invitations
and conversations. Reading requires `messages:read`. Sending text to an
existing contact also requires `messages:send`. For one file, also grant
`messages:attach`. In local MCP, use `tasker_message_prepare_file` and
`tasker_message_upload_file` before an explicitly requested send.
See [Attach one file](COLLABORATION.md#attach-one-file). Start new contact
requests in GeniusTasker. To invite someone to a project, select
that project with `projects:read` and `invitations:send`. The CLI can show
the guide with `geniustasker workflow show --topic collaboration --json`.

After login or a change of profile, inspect `capabilities`. Look for the
requested collection, command or specific feature flag. A tool name, a permission
or `writesAvailable: true` alone cannot confirm access. Check the selected
project, current role and contribution status before preparing an edit.

Without `--scope`, browser and device login leave the permission proposal to the
selected server. A newer CLI can therefore connect before that environment has
deployed every permission in its bundled command catalogue. The human still
reviews and approves the visible selection; login never updates an existing
connection or profile. Features absent from the deployment remain unavailable.
An explicit `--scope` is sent unchanged: unsupported permissions are rejected,
not silently removed or retried with different access.

To narrow the permissions offered by the browser, pass `--scope`, for example:

```sh
geniustasker auth login --environment production --context tasker-beta --scope 'projects:read tasks:read'
```

The browser still requires you to confirm the selected access.
Revoke a session using `geniustasker auth logout --environment production --context tasker-beta` or Account →
Agent connections in the app. Do not put tokens in commands or MCP configuration.

## Local MCP

Authenticate with `geniustasker auth login --environment production --context tasker-beta` outside the MCP process first. Configure a client capable of
launching stdio servers with this entry (adjust environment/context as needed):

```json
{
  "mcpServers": {
    "geniustasker": {
      "command": "npx",
      "args": [
        "-y",
        "--prefer-offline",
        "--ignore-scripts",
        "geniustasker-plugin@npm:@pulsarinteractive/geniustasker@0.1.0-beta.32",
        "mcp",
        "--environment",
        "production",
        "--context",
        "tasker-beta"
      ]
    }
  }
}
```

No token belongs in that configuration. The server uses the official MCP SDK
and offers `tasker_identity`, `tasker_capabilities`, `tasker_projects` and
`tasker_memories`, `tasker_resources`, plus `tasker_prepare_command`, `tasker_execute_command`,
`tasker_retry_command` and `tasker_inspect_operation`. Profile tools are
`tasker_profiles`, `tasker_create_profile`, `tasker_restrict_profile` and
`tasker_select_profile`. `tasker_question_answers` reads human responses.
`tasker_changes` and `tasker_watch` support resumable changes and bounded waits.
Only MCP JSON-RPC is written to stdout. This is a local
stdio integration, not a hosted MCP service or a marketplace-approved plugin.
The bundled `skills/geniustasker/` folder can be copied into the skill directory
supported by your chosen agent. Specific clients may use a different config
format; their integration guides and release validation remain separate work.

## Paging and failures

Commands read one bounded page. Continue with `--after` when `nextAfter` is
non-null, even for an empty filtered project page. Resource continuation also
requires `--epoch` and `--checkpoint` from the first page. A context change
requires restarting the read. `omittedIds` means oversized legacy records were
excluded. Tasks support `--archive active|archived|all`.

`--json` gives one versioned result on stdout. Login displays readable progress
by default; with `--json`, its progress uses versioned envelopes on stderr.
Error envelopes also use stderr and do not contain credentials. Exit codes: 2 usage, 3 authentication,
4 permission, 5 conflict, 6 rate limit, 7 temporary failure, 1 other failure.
Honor `retryAfterSeconds`; there is no hidden retry loop or subscription upgrade.

### Find a ticket

With `tasks:read`, search one authorized project by title text, ticket number
or status. For a known ticket ID, go directly to `resources list` for details.

```sh
geniustasker tasks search --scope project:PROJECT_ID --query 'invitation' --status InProgress --json --environment development --context tasker-dev
geniustasker tasks search --scope project:PROJECT_ID --query '#42' --json --environment development --context tasker-dev
geniustasker tasks search --scope project:PROJECT_ID --status Paused --json --environment development --context tasker-dev
```

`--query` accepts 1–128 characters, including a project key and number such as
`QA-42` or an exact identifier such as `id:TASK_ID`. A status can be `New`,
`InProgress`, `Paused` or `Done`. Supply at least one filter.

Each search returns up to 25 unarchived task headers. Pass `next` as `--after`
with the same scope and filters, even when `items` is empty. Stop at `next: null`.
On `project_search_reset_required`, discard previous pages and restart without
`--after`. The search cursor is independent of resource checkpoints.

The MCP equivalent is `tasker_task_search` with `scope`, `q`, `status` and `after`.
Resolve similar titles with the user, then read the selected `id` in the
`tasks` collection for the current revision. Use `archive query` for older
archived work when permitted.

### Read one ticket’s discussion

Use the project scope and the parent ticket ID with `tasks:read`.

```sh
geniustasker resources list --scope project:PROJECT_ID --collection comments --task-id TASK_ID --json --environment development --context tasker-dev
```

For a specific comment, add `--id COMMENT_ID`. Both filters must match.
For questions, recorded agent runs and public ticket events, use the same
`--task-id` with `--collection questions`, `--collection agentRuns` or
`--collection history`. History and archived tickets also require
`history:read`. Results follow ID order. Compare timestamps before identifying
the most recent change. A missing filter never calls for a project-wide export.
Continue with the same `--task-id`, the original `--epoch` and `--checkpoint`,
and the returned `--after` value. Follow `nextAfter` even on an empty page.
This filtered discussion has no `changeCursor`.

Older services can return `invalid_checklist_filter` for this request. If you
already know the exact comment ID, read it with `--id` and verify that
`data.task` matches the ticket. Otherwise report that this connection cannot
read the discussion by ticket. Do not fetch every comment in the project.

### Incremental reads and bounded waits

Complete an eligible resource inventory first. Its final page supplies `changeCursor`;
intermediate pages supply null. Keep this cursor with the same account, scope,
collection and archive view. For example, with the actual returned cursor:

```sh
geniustasker changes list --environment development --context tasker-dev --scope project:ID --collection tasks --cursor CURSOR --json
geniustasker changes watch --environment development --context tasker-dev --scope project:ID --collection tasks --cursor CURSOR --wait-seconds 30 --json
```

Apply all items and removal markers before retaining `nextCursor`. Follow
`hasMore` even if items is empty. These are current projections of changed IDs,
not a historical snapshot; duplicate IDs are possible and record revisions can
be newer than the page checkpoint. Apply newer/equal revisions idempotently and
never replace a newer cached row with an older one. Omissions remain incomplete
evidence. On `restart_read`, replace the collection from a fresh inventory.
Retained-history deletion also demands a full read to protect private audit IDs.

Watch returns `reason: changes|timeout`, a page (possibly null on timeout), the
number of completed polls and a continuation. It waits at most 60 seconds,
polling no faster than five seconds. Every poll uses the account's normal quota
and live permissions. Ctrl-C or MCP cancellation interrupts it; errors stop it
without blind retries. There is no daemon or automatic background agent. A
monthly budget refusal preserves `retryable: false` and its `resetAt` time.

## Account rate limits

Read `rateLimits` from identity or capabilities. [Usage limits](LIMITS.md)
explains how to interpret the connected service's limits. Each connection and
profile shares the account's allowance. A write uses a request and a write
slot even when one command changes multiple records.

For a temporary 429, wait at least `retryAfterSeconds`. Keep the operation ID,
`issuedAt` and content of the original journaled write. Each poll or retry
uses the applicable request allowance. When the monthly budget runs out,
wait until `resetAt`. A write-only limit leaves reads available while the
request and credit allowances last.

## Credential storage and recovery

Credentials live in `~/.geniustasker/<context>.json`, outside repositories.
On POSIX systems the directory is 0700 and files are 0600, with file ownership,
symlink and hard-link checks. This protects against other OS users; it is not a
keychain and does not isolate processes running as you. Windows ACL and native
keychain integration have not been validated in this preview.

Refresh is serialized across processes and writes are atomic. An uncertainty
marker is saved before rotation: after a lost response, run logout then login
instead of replaying a one-use refresh token. Logout revokes the session family
on the server before removing credentials; on failure it keeps them for retry.
The account's Agents page can revoke a session or whole connection at any time.

A killed process can leave an empty `<context>.json.lock` directory. Stop every
CLI/MCP process using that context before removing only that empty lock
directory. Never remove a live client's lock. Then run logout/login if renewal
was interrupted. `doctor` exposes no credential values.

For an isolated local backend, `--origin http://127.0.0.1:PORT --allow-local`
explicitly enables loopback HTTP. Hosted credentials are origin-bound and cannot
be sent there. Redirects on credential-bearing API requests are refused.

Protocol references: [OAuth device authorization](https://www.rfc-editor.org/rfc/rfc8628),
[OAuth token revocation](https://www.rfc-editor.org/rfc/rfc7009),
[OAuth metadata](https://www.rfc-editor.org/rfc/rfc8414), and the
[official MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk).

## Prepare, execute and recover writes

Request the relevant permissions when connecting, for example:

```sh
geniustasker auth login --environment development --context tasker-dev --scope 'projects:read tasks:read tasks:write comments:write goals:read goals:write' --browser chrome
```

The person chooses the effective grant. A project administrator must also enable
agent contributions. Discover capabilities and read the project instructions.
`commands describe --json` describes fields and the draft/request JSON schemas
from the product contract. It does not grant access or prove server activation.

Save a draft in a private JSON file (replace IDs/epoch with current reads):

```json
{
  "scope": "project:PROJECT_ID",
  "epoch": "EPOCH_FROM_READ",
  "id": "NEW_RECORD_UUID",
  "expectedRevision": null,
  "kind": "task.create",
  "data": { "title": "Prepare the next release" }
}
```

Then use the same context/environment for the whole workflow:

```sh
geniustasker commands prepare --file draft.json --environment development --context tasker-dev --json
geniustasker commands retry --operation OPERATION_ID --environment development --context tasker-dev --json
geniustasker commands inspect --operation OPERATION_ID --environment development --context tasker-dev --json
```

Prepare saves a stable UUID/timestamp and sends nothing. Retry executes that
saved operation, whether still prepared or uncertain. Alternatively,
`commands execute --file request.json` accepts a complete request containing
`operationId` and `issuedAt` and journals it before sending. Never regenerate
those values to recover a timeout. Execution errors retain the operation ID.

The journal lives in `~/.geniustasker/operations/<context>/` with private file
permissions. It contains project text and receipts, never credentials. It is
bound to the original connection, profile, session and API environment. A new
login cannot silently replay an old session's operation. Inspection is local
evidence, not a live permission check. A confirmed retry is labeled
`local_receipt`; a newly obtained receipt is labeled `server`.

After a revision conflict, reread the affected records and prepare a new edit.
A pending or lost result requires an identical retry. No write is automatically
retried. Journal locks serialize different processes. If a process is killed,
stop all clients before removing that operation's empty `.json.lock` directory.
Keep its JSON request and retry it; do not erase uncertain operations. Journal
retention/cleanup automation remains pending. Logout removes credentials but
retains these records so the outcome can still be inspected.

Commands cover tasks, dependencies, archive/restore, ticket creation/planning,
comments and goals. For assignments set `owner` to the approved member’s
`userId`. Never copy the membership row ID. In Basic use `task.create` or
`task.update` for assignments, using the current ticket revision for updates.
Only Details projects support `ticket.plan` with the project ID, root revision
and numeric `expectedVersion` per task. `ticket.create` requires a UUID record
ID. In Basic use kind `Ticket` and omit `parent` and `planning`. Comments
use a text string and mentions array. An agent can edit/delete only comments
authored by its profile. Server receipts expose changed IDs/revisions, not
record bodies; read them separately if your grant permits it.

Local validation includes separate processes sharing one write, immutable retry
after lost responses, strict inputs, receipt validation and an official MCP
client communicating through stdio to actual Worker/SQLite domain services.
Compatibility with each agent host requires its own connection test.

## Custom project tags

Tags belong to one project and have stable IDs. Discover `tags` through
capabilities, then read that collection before creating or assigning a label.
Names and colours are project choices; there are no mandatory release labels.

When advertised by the connected service, `tag.create`, `tag.update` and
`tag.delete` use the same prepared-command journal as task edits. Creating a tag
requires a new ID and `expectedRevision: null`. Updates/deletion require its
current revision. Editable fields are `name` (2–14 characters), `textColor` and
`backgroundColor` (integer colours). The connection needs `tasks:write` and its
account must administer the target project. Delegation never grants that role.

Assign tag **IDs**, not names, through the task's `tags` field. When adding a tag,
preserve the task's other selected IDs. Renaming a tag preserves those links.
Deleting a label does not delete its tasks: historical IDs may remain on them,
while newly assigned IDs must refer to live tags in the same project. A filter
that depends on a missing tag must not silently become an unfiltered task view.

## Agent profiles and terminal identity

The initial profile works without configuration. Use independent named contexts
for independent terminals or accounts; a context shared by two processes is one
session, so selecting its profile affects both. Profile names are for attribution,
not extra memberships, API budgets or permission grants.

```sh
geniustasker profiles list --environment development --context tasker-dev --json
geniustasker profiles create --file profile.json --environment development --context tasker-dev --json
geniustasker profiles select --profile PROFILE_ID --environment development --context tasker-dev --json
geniustasker whoami --environment development --context tasker-dev --json
```

`profile.json` contains `id` (one UUID chosen once and retained), `name`, and
`grant` with `allResources`, `resourceIds`, `permissions`, following `whoami`'s
grant shape. Use actual project scopes from the API. Creation never switches the
terminal automatically. The new grant must fit both the current profile and the
connection. After a lost creation reply, list profiles and reconcile that UUID;
retrying it cannot allocate a second profile. Do not replace its UUID blindly.

`profiles restrict --file restriction.json` changes only the current profile.
The file must include its `profileId`, current `expectedRevision`, `name`, and
narrower/equal `grant`. It cannot undo a previous restriction or edit another
profile. After a lost reply, read `whoami` to see the saved revision and grant
before preparing another edit. The explicit profile ID prevents a saved draft
from editing another profile when a process changed the shared context.

Selection lists only eligible profiles in the same connection, then checks the
source and destination revisions while atomically rotating both credentials.
It never extends the session's absolute lifetime. The previous access token stops
working, so a request in flight cannot silently become the selected profile.
A restricted profile cannot switch back to the broader Default profile. Broader
rights need a human decision in the app or a fresh human-approved connection.
Saved task-operation journals stay bound to their original profile and cannot be
adopted by a different one. Reconcile pending work before selecting another.

A definite `profile_selection_conflict` or `profile_selection_denied` preserves
the previous usable credentials; read the profile list again. An unknown rotation
outcome requires logout/login, just like an unknown refresh. Credentials never
appear in selection results, CLI output, MCP tool results or package artifacts.

## Ask a human on a ticket

Request `questions:write` when connecting. The project must allow agent
contributions. Its owner or an administrator can give a member the
`PROJECT.PROJECTQUESTION.UPDATE` permission for their agents. A question
belongs to one active ticket and up to 50 current members. Only the original
agent profile or the project owner may close it early.

Prepare `question.create` with a new retained question UUID, current scope epoch,
null expected revision and this `data` shape (replace IDs and deadline):

```json
{
  "task": "TICKET_ID",
  "question": "Which checks should I run before the release review?",
  "description": "I have finished the implementation and need your acceptance criteria.",
  "answerKind": "Text",
  "eligibleUsers": ["HUMAN_USER_ID"],
  "closesAt": "2026-10-05T16:00:00Z"
}
```

An explicit audience and future deadline are required for agent questions. `Text`
accepts named answers of up to 2,000 UTF-16 code units and at most 50 recipients.
`YesNo` provides the two canonical options. `Choices` requires 2–12 distinct
options, with `selection: "Single"` or `"Multiple"`; choices can be anonymous.
Only the recipient can answer. A reply does not expand API permissions
or grant authority for unrelated external actions.

Use the usual prepare/retry journal for creating and closing questions. Read
`resources list --scope project:ID --collection questions --json` to find their
current revisions, then:

```sh
geniustasker questions answers --scope project:ID --question QUESTION_ID --environment development --context tasker-dev --json
```

MCP provides `tasker_question_answers`. Use the same account and agent profile that created the question. Follow `nextAfter` with the original
`epoch` and `checkpoint`; restart after a changed snapshot. Named answers are
paged ten at a time. Anonymous questions expose no respondents or running totals;
after closing they expose only totals. A changing private answer does not alter
an open anonymous question's public checkpoint.

`question.close` takes the question's current revision and empty `data`. A
profile can close only questions it created. It cannot answer on behalf of its
owner, impersonate another profile, or use a poll result as new authorization.

## Work updates and handoffs

Prepare `task.report` through the normal command journal with the current task
revision and `tasks:write`. `phase` is `Working`, `NeedsInformation` or
`NeedsReview`; `summary` is required, `nextSteps` is required for both waiting
phases, and `evidence` is an array of up to eight `{label, url}` HTTPS links.
`mentions` is optional. The ticket must be open, unarchived and agent-enabled.

The result is one task transition and one attributed, immutable discussion
receipt. Read `workPhase`/`lastWorkReport` on the task and `workReport` on its
comment. Completing/reopening a ticket clears its current phase. A report is
progress information, not approval or proof independently verified by Tasker.
Correct published reports with a new report; never rewrite an older receipt.

## Ask for approval of one precise action

Connect with `approvals:write` explicitly, alongside the read grants needed to
review the task and its discussion. Discover the commands through capabilities.
Prepare `approval.request` with a retained request UUID, expectedRevision null and:

```json
{
  "task": "TASK_ID",
  "taskRevision": "CURRENT_TASK_REVISION",
  "title": "Publish the reviewed preview",
  "summary": "Publish build one to the private preview environment.",
  "actionJson": "{\"build\":\"one\",\"environment\":\"preview\"}",
  "approver": "HUMAN_USER_ID",
  "expiresAt": "A_FUTURE_ISO_TIMESTAMP"
}
```

The deadline is one minute to seven days ahead. The approver must be a current
human member with ticket editing rights; the requesting account needs those
rights too. Read `comments` for the request's `approval` object and revision.
The designated human reviews the request in the app. No CLI or MCP command can
approve on their behalf. A question answer, comment or work report is not an
approval. Do not store credentials in the action JSON or summary.

When Approved, prepare `approval.consume` on that comment with its current
expectedRevision and data `{ "requestVersion": "ORIGINAL_REQUEST_REVISION",
"actionJson": "THE_EXACT_REVIEWED_ACTION_JSON" }`. Only its original profile can
consume; the task and access must still match. Reuse prepare/retry/inspect for
network uncertainty. A terminal request cannot authorize a second operation.
`approval.cancel` uses current expectedRevision and `{ "requestVersion": "..." }`
when the request is no longer needed, including stale or expired requests.

Tasker records authorization and never runs the external action. Use the request
ID as an idempotency key where the external system supports it. After a crash or
an uncertain external result, inspect that system before acting again. Replaying
a successful consumption receipt does not authorize repeating its side effect.

## Package boundary

Only the CLI/MCP source, its generated public command catalog, bundled agent skill
and the selected guide/plugin files are distributed. Application source, infrastructure configuration,
private product documents, test identities and credentials are excluded. No
installation script runs and no background daemon or telemetry is installed.
The standalone client and skills are distributed under the MIT license.
Third-party components retain their original licenses.

## Independent memories

A memory is an account resource (`memory:ID`), not a project attachment. The agent
chooses which project and memory to use independently, within the user's grants.
Use a small index first, then fetch only the page you need:

```sh
geniustasker memories list --json --environment development --context tasker-dev
geniustasker resources list --scope memory:ID --collection pageIndex --json --environment development --context tasker-dev
geniustasker resources list --scope memory:ID --collection pages --path brand/identity --json --environment development --context tasker-dev
geniustasker resources list --scope memory:ID --collection pages --id PAGE_ID --json --environment development --context tasker-dev
```

Choose either the verified page ID or its path. A targeted read has no change
cursor. Obtain one from a complete collection inventory when watching updates.
Preserve block IDs and sources when editing. Keep proposals distinct from verified facts.
Commands `memory.create`, `memory.update`, `memory.page.create` and
`memory.page.update` require `memory:write`. Use `memory.page.delete`
only to retire one non-folder page. Manage folders and whole-space
removal in the app. For a new space, choose one UUID v4 for its root ID, scope
suffix and initial epoch, then use the returned epoch/revision for later writes.
All edits use the same local command journal and optimistic revision checks as
project commands. Never copy private source files into this npm package.

## Page access

A memory can define `contentRoles` (stable IDs and display names). Membership
assignments are managed in the application. Page `visibility` is `inherit`,
`restricted`, or `private`; `readRoles` selects defined roles for a restricted
page. Restrictions apply through parent folders and to attached files. Content
roles never grant editing rights. Only memory administrators can change page
restrictions or move existing pages between parents. Never change sharing as a
workaround for denied reads.

Resources, search, references and media reads enforce current page access.
After permission changes, discard cached results and restart incremental reads
when `reset_required` is returned. An offline copy cannot establish current
access. A link can become unavailable if permissions change. Preserve unrelated
references and use the exact current revision for each authorized edit.

For project-owned reusable task selections, see [Shared project filters](PROJECT_FILTERS.md).

## Check the running version

Run `geniustasker --version` or `geniustasker --version --json` without signing in. The plugin and the global CLI can be installed separately. Compare the MCP server's reported version with the pinned version in the plugin. If they differ, refresh the plugin and restart its server. The first launch needs the npm registry. Subsequent launches prefer the pinned package in the local cache.

## Updates

```sh
geniustasker update check --json
geniustasker update check --channel stable --json
# Close local MCP servers and let other CLI commands finish before installing.
geniustasker update install --json
```

The default channel follows the installed version: a `-beta.N` release checks
`beta`; a stable release checks `latest` and rejects prereleases on that tag.
`--channel beta|stable` selects a channel for that invocation. The updater pins the
checked version and never downgrades. Switching from beta to stable therefore
waits for a stable version newer than the installed beta. The returned
`installedVersion`, `availableVersion`, `channel` and `updateAvailable` explain
that comparison.

After a successful interactive command, automatic discovery makes at most one
anonymous registry attempt per UTC day and installed version, even across
concurrent terminals or a failed check. Its deadline is 900 ms. The notice goes
to stderr; the command result is unchanged. MCP, `--json`, redirected output,
CI, help and local-only inspection/preparation commands never check automatically.
Set `GENIUSTASKER_NO_UPDATE_CHECK=1` to disable terminal discovery. Explicit checks
remain available and have a 1.5-second deadline. No account credentials are sent
to npm, and no GeniusTasker API quota is used.

`update install` supports only the active global npm installation. It checks
`npm root --global` against the actual package path; source checkouts, npm links,
project dependencies, npx copies and other managed installations require their
own update workflow. An npx pin in an MCP configuration does not change when a
global installation is updated. The installer fixes both npm registry settings to
`https://registry.npmjs.org`, disables lifecycle scripts, enforces Node engines,
and verifies the installed package name/version. It never elevates privileges.
The npm log is not copied into CLI output.

An installation barrier prevents replacement while another command or local MCP
process from this installation is active. Ordinary commands still run in
parallel. A running MCP process must be closed, even if currently idle; restart
it after the update. Stop older clients that predate this activity guard as well.
Credentials and pending immutable command journals are neither read nor modified
by the updater. An update does not replay any saved operation.

The small disposable discovery markers live in
`~/.cache/geniustasker/cli-updates`; normal checks retain only the current and
previous UTC day, inspecting at most 64 entries per pass. Runtime activity lives
separately under `~/.cache/geniustasker/cli-runtime/<installation-hash>/active`.
Only records belonging to positively dead processes are reclaimed during an
installation. Unknown files and possibly reused PIDs conservatively block it.
Do not clear runtime activity while clients are running.

If an installer is interrupted, its empty `install.lock` directory in that same
installation-specific runtime directory remains. First confirm that every local
GeniusTasker client and npm installer has stopped, then remove only that empty
lock directory with `rmdir`. Do not delete credentials, journals, or active-process
records. After `update_install_unconfirmed`, inspect the global installed version
and package integrity before retrying; an interrupted npm operation may already
have changed files. A successful result uses `state: installed`; an already
current or newer installation uses `state: up_to_date`.

Protocol command schemas are available offline with
`geniustasker commands describe --kind protocol.publish --json` (also
`protocol.start`, `protocol.apply`, `protocol.cancel`). `tasker_command_help`
provides the same local MCP guidance. Use the required fields and nested limits;
current authorization and semantic validation remain server-side.

## Agent runs

Task create/update, manual lock and explicit pause input schemas are available
through `commands describe --kind task.create` (or `task.update`, `task.lock`,
`task.unlock`, `run.lock`, `run.unlock`, `task.pause`, `task.resume`, `run.pause`,
`run.resume`). Read [task locks](TASK_LOCKS.md) and [pause/resume](TASK_PAUSES.md)
before use. Check the connected service for pause commands and v2 support.
Use `--task-state v2` on task resource/change/watch reads only after the tasks
collection advertises v2 in `taskStateVersions`. Otherwise select v1 only when
`taskState: "v1"` is advertised. V1 omits the snapshot for Paused tasks; an absent
snapshot never establishes availability. Omission preserves the legacy response
shape; the client does not silently request a projection or discover capabilities.

Discover the `agentRuns` collection and `run.claim`, `run.checkpoint`, `run.patch`,
`run.finish` commands before using them. Inspect each schema with
`geniustasker commands describe --kind run.claim --json`, then use the normal
immutable command journal. [The run workflow](../skills/geniustasker/references/agent-runs.md)
explains separate run/task revisions, real checkpoints, stale leases, human
takeover and recovery. Finishing a run does not mark its task Done; no background
agent execution or monitoring is implied.

For an explicitly instrumented host, `geniustasker runs event --file event.json
--environment development --context tasker-dev --json` maps one saved real event to those same run commands.
Add `--prepare` to journal it without sending. Keep its stable `eventId` and
`occurredAt`; retries use the normal command journal. Local MCP exposes
`tasker_run_event`. A `process_exited` event only requests review, with explicit
next steps. See [host event fields, examples and recovery](../skills/geniustasker/references/host-events.md)
before connecting a host callback; no host hook is installed automatically.

### Personal focus and temporary deferral

`intents read --scope project:ID` returns the connected owner's bounded
instructions. `intents preview --file selection.json` checks exact tasks, time
window and overlapping instructions without writing. Follow
[the planning guide](PLANNING.md#temporary-personal-focus-and-deferral) and
`workflow show --topic intents`, then use the ordinary immutable
`intent.change` command flow. Availability is determined by service capabilities.

## Feedback

Use [the feedback guide](FEEDBACK.md) for authorized bug reports, feature suggestions, screenshots and final decisions. Availability follows current server capabilities, grants and plan. Preparing a report does not send it; submit after the user’s reporting instruction or agreement.

## Task checklists

Read [checklist commands and recovery](TASK_CHECKLISTS.md). Discover the
checklist collection and its commands on the connected service first. Read
one task with `resources list --scope project:ID --collection
checklist --task-id TASK_ID`, or one item with `--id ITEM_ID`. Preserve taskId,
epoch and checkpoint during pagination; filtered lists have no changeCursor.
The same taskId field is available through local MCP tasker_resources and hosted
MCP tasker_resources/tasker_read_tasks.
Inspect exact schemas with `commands describe --kind checklist.create` (also
update/move/remove or run.checklist under a live claim). Checking is an explicit
boolean, never a toggle or automatic task completion.

## Search archived tasks

Use `archive query --file query.json` or `tasker_archive_query` to retrieve
one page for a project. Both `tasks:read` and `history:read` must be granted
on that project. Existing connections keep their prior grants until the owner
consents to the additional permission.

```json
{
  "scope": "project:example",
  "query": "release",
  "importance": ["Important", "Critical"],
  "archivedFrom": "2026-10-01T00:00:00Z",
  "limit": 20
}
```

Also supported are `archivedUntil`, `statuses`, `assignees`, `sort`
and `sharedFilterId`. Read the next page by supplying the returned
`next` as `continuation` together with the unchanged query. A page can be
empty while a continuation remains. Fetch an item with
`archive detail --scope project:ID --id TASK` and load comments separately
with `archive comments --scope project:ID --id TASK`. The connector offers
`tasker_archive_detail` and `tasker_archive_comments`. A restored, expired or
inaccessible task may be absent from the archive. Reconnect with explicit
historical access when needed.

## Ticket files and storage

For project diagnostics, distinct permissions, resumable file uploads and per-item receipts, follow the [ticket attachment workflow](STORAGE.md).

### Linked Documentation components

```sh
geniustasker guides components --file selected-components.json --environment development --context tasker-dev
```

This reads a bounded selection of links, task cards or table rows.
See [live components](MEMORY.md#live-components-in-documentation).

### Illustrate a chapter

Use `geniustasker commands describe --kind memory.page.create --json` for the
visitor guide example. Its second chapter explains where to collect a badge.
Use your actual parent, sibling order and evidence. The image’s `alt` describes
the route. Its `caption` explains when the route helps and cites the map.

Read the chapter by ID first if it exists. With `memory:read` and `media:read`,
compare an approved local image with a possible match in the same space before uploading.

```sh
geniustasker media compare --scope memory:ID --id ASSET_ID --file map.webp --json --environment development --context tasker-dev
```

If `identical` is true, reuse the published `assetId`. When the intended block,
placement, wording and source already match, skip the page write as well.
If a new image is needed, check `memory:read`, `media:write`, permission to edit
that space and `mediaUploadAvailable`. Prepare only the approved file. Keep its
operation ID for the upload and any retry.

```sh
geniustasker media prepare --scope memory:ID --epoch EPOCH --file map.webp --content-type image/webp --json --environment development --context tasker-dev
geniustasker media upload --operation OPERATION_ID --json --environment development --context tasker-dev
```

Wait for `published: true`. Placing the image requires a separate authorized
page edit with `memory:write`. Use the returned `assetId` and keep `text` empty on the image block.
For an existing page use `memory.page.update` with its current revision and the
complete ordered block list. Preserve untouched blocks. Keep drafts private.
After publication, reread the saved page and select its **page revision** and
**block ID**. With `memory:read` and `media:read`, inspect a preview in a new file.

```sh
geniustasker memory view-image --scope memory:ID --page PAGE_ID --block BLOCK_ID --revision PAGE_REVISION --file preview.webp --json --environment development --context tasker-dev
```

Check the returned asset ID and the actual preview against the approved image.
If the page changed, reread it before deciding whether any edit remains.
