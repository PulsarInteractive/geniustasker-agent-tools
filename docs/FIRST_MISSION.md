# Your first agent mission

In ChatGPT or Claude, start from a real ticket with one observable result. A ticket link, an exact ID or a trusted project binding can identify the work. For a planning or progress question the agent checks the matching tickets and relevant Documentation first. Questions and proposals stay read-only.

To record work, include that instruction. For example, “Verify the install command in this project’s README in an empty directory. Record the check in the matching ticket. Create one if this outcome is missing.” The agent runs the check in its own environment. Your project permissions and the agent’s grant still apply. You can choose a different source or keep a discussion outside GeniusTasker.

## Find the right connection and ticket

If you want to choose the ticket yourself before work begins, ask in ChatGPT or another MCP client:

> Show my connected GeniusTasker account, environment and agent profile. Find the project I named. Tell me whether you can read its tickets and report work there. Help me choose one ticket and wait for my choice before starting.

The agent reads identity, capabilities and the matching project. It reads the project's saved instructions and contribution switch, then the selected ticket. A selected project can be readable even when agent contributions are paused. If the account or project differs from the one you intended, stop before writing. In the app, check **Account → Agents** for the connection and the project's agent settings for contribution status. The connection and profile both limit the available permissions. Membership and the ticket rules still apply.

You can inspect the same facts from the CLI after [signing in](INTEGRATIONS.md#choose-the-environment). This example uses TestFlight’s production session. For an existing development session use `--environment development --context tasker-dev` throughout. Keep your own context name if you chose a different one. Replace PROJECT_ID and TASK_ID with the IDs of your project and ticket.

```sh
geniustasker whoami --environment production --context tasker-beta --json
geniustasker capabilities --environment production --context tasker-beta --json
geniustasker projects list --environment production --context tasker-beta --json
geniustasker resources list --scope project:PROJECT_ID --collection project --id PROJECT_ID --environment production --context tasker-beta --json
geniustasker resources list --scope project:PROJECT_ID --collection tasks --id TASK_ID --environment production --context tasker-beta --json
```

Check the `project` and `tasks` entries in `capabilities.collections` before reading. Add `--task-state v2` only if the tasks entry lists `v2` in `taskStateVersions`. Otherwise use `--task-state v1` only if it advertises `taskState: "v1"`. If neither is available, omit the option and leave readiness unconfirmed.

Follow a returned project cursor only as far as necessary to identify your project. Missing results on a partial page do not establish that a project is absent. For read-only access, the agent can describe the selected ticket and its acceptance criteria.

For recurring work, ask “Fix the launch regression in this project, test the offline path and record the results on the existing ticket.” The agent looks for that outcome in the project, records the failing and passing checks under the same ticket and verifies its saved state. Review the full guidance with `geniustasker workflow show --topic project-work --json` or the connector’s `tasker_workflow`.

## Resume a discussion

Ask “Where did we leave off on this ticket?” The agent rereads the ticket and checks recent decisions, dependencies and blockers. A useful answer gives the verified result, any blocker and one next action with a verified link or the exact ticket ID. It leaves the ticket and the run unchanged. If a link is unavailable, the returned project and ticket IDs work across chats.

## Follow the work

| What you see     | What the agent does                                                                                                          | What it establishes                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Request prepared | Names the selected project and ticket, objective and check. A prompt can be copied into your agent.                          | You have a request. Handing it to the agent authorizes only the work you described.                                                  |
| In progress      | Claims the ticket when work begins, saves the operation receipt, patches the ticket to InProgress and reads it back.         | The current worker has acknowledged this ticket. Progress updates describe what that worker actually observed.                       |
| Interrupted      | Sends run.pause with the actual reason and next step, then reads back Paused and Waiting. Uses run.resume when work resumes. | Another person can see where to continue. An expired signal alone cannot tell you why work stopped.                                  |
| Awaiting review  | Supplies evidence and names the remaining check or decision.                                                                 | The result still needs review. A link or a completion report only establishes what its author submitted.                             |
| Verified result  | Runs the agreed check, records the observed result and verifier, then confirms the saved ticket and run states.              | You can inspect the evidence, repeat the check and see any limits. If human review was required, its decision must exist separately. |

In the app, open the ticket's agent activity to read its report and evidence. Open the project's agent reports to move between tickets. For the README example, evidence can be the actual commit plus the specific command, exit status and installed version. Keep secrets, private signed links, full logs and unrelated account data outside the report.

For a lost response, retry the same prepared operation. For a revision conflict or expired claim, read the task and its run again. A new command requires the latest revision and a current, authorized claim. [Run commands, recovery and handoff](../skills/geniustasker/references/agent-runs.md)
