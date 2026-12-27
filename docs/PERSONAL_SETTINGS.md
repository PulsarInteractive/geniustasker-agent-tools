# Personal preferences and ticket following

Check identity and `capabilities` or `tasker_capabilities` first. The examples
use TestFlight. For development keep `--environment development --context tasker-dev`
throughout. Use your existing session name if you chose a different one.
Only make a change the connected person requested. Coach and notification
settings use the current account and accept no project scope or user ID.

On the GeniusTasker consent screen choose the relevant permissions and
**My personal space**. The connection and active profile must explicitly
include your personal space. **All** does not grant these preferences.
Check the matching flag before each action. If it is false or missing, the
current connection cannot confirm that action. A general write permission
does not establish access to a particular setting.

| Action               | Required capability         | Required permissions                           |
| -------------------- | --------------------------- | ---------------------------------------------- |
| Read Coach           | `coachSettingsRead`         | `coach:read`                                   |
| Change Coach         | `coachSettingsWrite`        | `coach:read` and `coach:write`                 |
| Read notifications   | `notificationSettingsRead`  | `notifications:read`                           |
| Change notifications | `notificationSettingsWrite` | `notifications:read` and `notifications:write` |

## Adjust one Coach preference

With `coach:read`, run `geniustasker coach settings --environment production --context tasker-beta --json` or call
`tasker_coach_settings` with no arguments. A missing section is unavailable.
For an existing setting, `geniustasker coach update --file change.json --environment production --context tasker-beta --json`
or `tasker_coach_update` requires both `coach:read` and `coach:write`.

Send one object with the returned `epoch`, a new UUID `operationId`, the
current Unix time in milliseconds as `issuedAt` and the following fields.
Keep revisions in their returned types.

| `setting`             | `value`                       | `expectedRevision`     | Other fields                                                                                          |
| --------------------- | ----------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------- |
| `tone`                | `gentle`, `direct` or `firm`  | `preferences.revision` | `id` from `preferences.id` and `expectedToneRevision` from `preferences.toneRevision`, including zero |
| `showPositiveMoments` | `true` or `false`             | `preferences.revision` | `id` from `preferences.id`                                                                            |
| `portrait`            | `defaut`, `sobre` or `nature` | `portrait.revision`    | Omit `id` and `expectedToneRevision`                                                                  |

After an uncertain reply, use `commands retry --operation UUID` or
`tasker_retry_command` locally. In hosted MCP repeat the exact original
`tasker_coach_update` arguments. After a conflict read again and reconcile
the current choice before preparing anything new. Verify the saved setting.
Enrollment, paid AI activation, subscription changes and confirmation of
Extreme stay in the app.

## Change one notification category

Use `geniustasker notifications settings --environment production --context tasker-beta --json` or
`tasker_notification_settings` with `notifications:read`. Each choice has a
`purpose`, `enabled` and `generation`. An unset choice has `enabled: null`
and generation `none`. An explicit choice has a boolean and a generation UUID.

If an older service returns an incomplete list, stop and check your choices
in the app. A failed verification after a write can mean the change already
took effect. Never retry blindly or substitute a broader category.

Match the request to one choice. Each choice applies across the account.

| Category            | Alerts                                                    |
| ------------------- | --------------------------------------------------------- |
| `deadlines`         | Due date reminders                                        |
| `conversations`     | Private chat messages                                     |
| `invitations`       | Contact requests and project invitations                  |
| `projects`          | Ticket assignments only                                   |
| `feedback`          | Product feedback updates                                  |
| `coach`             | Coach alerts                                              |
| `goals`             | Goal alerts                                               |
| `levels`            | Level alerts                                              |
| `tasks`             | Task completion summaries                                 |
| `mentions`          | Direct mentions                                           |
| `project_questions` | New and closed questions addressed to you                 |
| `ticket_comments`   | Ordinary comments on followed tickets                     |
| `ticket_updates`    | Meaningful changes on followed tickets, such as reopening |
| `agent_activity`    | Additional permission for alerts from delegated work      |

If you want to hear when a question opens, also enable `agent_activity`.
An agent opens the question and both choices apply. Individual answers
never trigger alerts. If you asked for the results, use the account and
agent profile that opened the question. Anonymous questions show only
final counts after closure.

Clarify whether “messages” means chat or comments on a ticket. To mute
one contact, open that conversation’s settings in the app. Leave the
account-wide `conversations` choice unchanged. These settings never grant
[access to messages or invitations](COLLABORATION.md), send an invitation
or answer one.

To turn off deadline alerts when that choice was previously unset, save
this request in `change.json`.

```json
{ "purpose": "deadlines", "enabled": false, "expectedGeneration": "none" }
```

For an existing choice copy its exact generation into `expectedGeneration`.
Use `geniustasker notifications update --file change.json --environment production --context tasker-beta --json` or
`tasker_notification_update` with `notifications:read` and `notifications:write`.
Check the returned choice. If you see `notification_choice_changed` or the
reply is lost, read it again. If it already matches, stop. Confirm any newer
choice before replacing it with a new request using its current generation.

## Check progress alerts

A goal alert needs both the `goals` category and the `progress.goals` filter.
Similarly, levels use `levels` and `progress.levels`. For completed tasks read
`tasks` and `progress.taskThreshold`. A threshold of `None` blocks these
summaries. The other thresholds, from lowest to highest, are `Minor`, `Normal`,
`Important` and `Critical`. When `progress.accountEnabled` is false, progress
alerts are off for this account. Explain that limit without promising delivery.

A category change leaves all filters intact. When someone asks to change the
minimum priority for completed-task alerts, first read the settings. For example,
if the result includes `progress.epoch` equal to `example` and `progress.revision`
equal to `7`, the following request restricts summaries to critical tasks.

```json
{ "epoch": "example", "expectedRevision": "7", "setting": "taskThreshold", "value": "Critical" }
```

Use the actual values from the connected account. If either field is absent,
change the filter in the app. With both notification permissions and
`notificationSettingsWrite`, use `tasker_notification_filter` or
`geniustasker notifications filter --file filter.json --environment production --context tasker-beta --json`.
Use a boolean for `goals` or `levels`. Reread the filter and the category
afterwards. If a change conflicts with a more recent edit, ask before
replacing it. Following one ticket has no effect on these filters.

## Follow a single ticket

“Follow this ticket” changes only your own subscription. Leave account
notification categories unchanged. Select the project and check `tasks:read`
and `tasks:follow`. Confirm that `commands` includes `task.follow`. Read the
selected active ticket by ID.
In command help, check `requiredPermissions` when present. Both the
connection and the profile must allow each permission on that project.
Its `following` field is on the item and applies to the connected person.
If the field is missing, following is unknown. For a request about the
current state, skip the write when it already matches.

“Keep me unsubscribed even if I’m assigned this ticket again” is different.
A ticket you never followed and one you explicitly unfollowed both show
`following: false`. Only the latter records your choice for reassignment.
If you have no confirmed opt-out, submit `task.follow` with `data.follow`
set to false once for that ticket. Check the receipt and reread the ticket.
This does not silence direct assignments, mentions or deadlines.

Prepare `task.follow` with the project scope and epoch, the ticket ID and
its current `expectedRevision`. Use `data` of `{"follow":true}` to follow or
`{"follow":false}` to stop. Omit user IDs. Use `commands prepare` followed
by `commands retry --operation UUID` in the CLI. In MCP use
`tasker_prepare_command` and send the complete prepared request to
`tasker_edit_task_follow`. Retain the same request for recovery and verify
`following` on a fresh read.

If the result is uncertain, recover the unchanged operation in the original
session on the same connection and profile. After a lost reply in ChatGPT,
use that session again. A read in your CLI can check the current state.
It cannot replay the ChatGPT command. After signing in again, stop and
reconcile the current state with any receipt before deciding how to
proceed. If you see
`idempotency_mismatch`, check the original receipt and stop. Never invent
a new operation ID to work around it.
After a confirmed `revision_conflict`, reread the ticket and review the
changes. Stop if the request is satisfied. For an explicit opt-out on
reassignment, the current flag alone is insufficient. Use the latest
revision only if the original request still applies.
After `agent_permission_denied`, check the selected project, connection and
profile. A different notification category cannot restore a missing grant.

A human creator and a new assignee normally start following once. Check
the saved state. Creating one ticket or forty through an agent gives no
permission to follow on the owner’s behalf. Respect an unfollow across
edits and reassignment. Unfollowing leaves responsibility unchanged.

## Get alerts about a ticket

“Can I get alerts about comments on this ticket?” is a read-only check.
Your own manual edits and comments do not alert you.

1. Read `following` on this ticket. Change it only on a personal request.
2. With permission, read `ticket_comments` in `tasker_notification_settings`.
   For important changes such as reopening, check `ticket_updates` instead.
   Renaming a ticket or moving its due date alone does not qualify.
3. For delegated work, also check `agent_activity`. It cannot replace the
   relevant category or a required subscription.
4. Report each verified state and any missing access. If a choice is false
   or unset, explain its account-wide effect and ask before enabling it.
   Never change another choice to work around a refusal.

“I’m still responsible, but stop following this discussion” changes only
`following`. Direct assignments, verified mentions and deadline reminders
remain separate. Never turn a blocked mention into an ordinary comment or
add a mention to force attention.

Confirm only what was saved. Access, quiet hours and device permissions
can still prevent delivery. Never create a test comment or expose private
ticket text, names or identifiers to prove an alert works.
