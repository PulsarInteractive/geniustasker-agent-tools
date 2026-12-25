# Questions, work reports and precise approvals

For private chats, contact requests and project invitations, use the
[separate MCP guide](../../../docs/COLLABORATION.md). Permission to answer
an invitation never authorizes an answer to a ticket question or approval
of a proposed action.

## Ask a human without impersonating them

Use `question.create` when a ticket needs a choice, a yes/no opinion or written
information. It needs `questions:write`, a project that allows agents, a live
ticket, a future deadline and 1 to 50 distinct recipients. Select them from
the current project membership. Use `Text` for named answers up to 2,000 UTF-16
code units, `YesNo` for a binary choice and `Choices` for 2 to 12 options.
Only selection questions support anonymity. Reuse the normal command journal.

For one ticket, read `questions` with `taskId`. Only the original author’s account and agent profile can read the replies with `questions answers --scope project:ID
--question ID --json` / `tasker_question_answers`. Continue with its original
epoch/checkpoint and nextAfter. Restart a changed snapshot. Anonymous open questions
reveal neither respondents nor totals. Only final totals appear after closing.
Only the recipient can reply. Never answer on their behalf.

A human answer is information in the ticket, not a credential or universal
permission. Keep external actions inside the user's actual authorization and
agent policy. Use `question.close` only for this profile's own question, with its
current revision. If no answer arrives, record the blocker and proceed only with
independent authorized work; do not invent approval or repeatedly poll rapidly.

## Leave a useful handoff

Use the discovered `task.report` command with `tasks:write`, an open unarchived
agent-enabled task and its current revision. Pick `Working`, `NeedsInformation`
or `NeedsReview`; a report is separate from explicit task pause/resume. Describe
what changed in `summary` (up to 2,000 UTF-16 units). `nextSteps` is required for
information/review requests (up to 4,000 units). Include up to eight explicitly
labeled HTTPS evidence links; never include credentials, signed private URLs or
claim that an author-provided link is independent verification.

The phase and attributed, immutable discussion receipt commit together. A report
on older deployments moves an open ticket to InProgress, not Done. On services
with the pause extension only Working requests InProgress;
NeedsInformation/NeedsReview preserve current progress, and Working cannot
resume Paused. Confirm current service support before relying on that behavior. Read `workPhase` and `lastWorkReport`
on the task, and `workReport` on its comment. Reuse the exact saved operation after
an uncertain response. Correct a published report with a new report, not by
rewriting history. Human users can moderate/delete comments, so a missing receipt
is not an invitation to recreate its text. Completing/reopening the task clears
its current work phase and retains the report as history. A report does not grant
permission or count as approval. Use a question when a human answer is needed.

For example, after checking forty tasks, leave one authorized `NeedsReview`
report on the relevant ticket if a decision is needed. State what to review
in `nextSteps`. Skip heartbeat comments and duplicate mentions. A saved
report proves neither a human reply nor delivery of a notification. Keep
private details in the authorized discussion.

That status side effect matters on existing deployments: do not use task.report
as a generic note for inactive work or to summarize every partially implemented
lot. InProgress requires current identifiable execution. For a known
interruption, discover [task.pause/run.pause](../../../docs/TASK_PAUSES.md) and
retain a reason and next steps; use explicit resume only when execution resumes.
Check connected-service support. If absent, retain
an authorized ordinary comment and explain the missing transition. Never patch
status or reset started work to New. Waiting for information is not evidence
that a worker is currently executing, and a stale lease is not proof they stopped.

## Request and consume a precise human decision

Use `approval.request` with `approvals:write` when a concrete action needs a
human's decision. Anchor it to the current open ticket revision, an explicitly
identified approver who can edit that ticket, a concise title/summary, the full
inert action JSON and a deadline one minute to seven days ahead. Include the
actual target/environment/operation parameters. Never put secrets in shared
project history. Keep the original request UUID and journaled operation.

Read the comment's `approval` and current revision. Only the designated human
may decide in the app. Do not impersonate them or interpret a poll, message,
work report or silence as approval. Wait with bounded backoff; continue only
independent authorized work while the decision is pending.

For Approved, consume with the same original profile, current comment revision,
original `requestVersion` and exact reviewed `actionJson`. Tasker rechecks task
revision, expiry, live permissions and approver rights. Cancel and request a new
decision when the action/context changes. An expired, rejected, cancelled or
consumed request is unusable. Approval does not enlarge your grant or override
the host agent/tool's safety policy.

Tasker never executes external tools. A successful consumption receipt records
one authorization use, not the side effect's completion. Bind external effects
to the approval ID using provider idempotency where available. After restart,
inspect external state before retrying an uncertain action; never rerun merely
because replaying consume returns its old success receipt. Finally publish an
honest work report with results/evidence or the remaining blocker.
