# GeniusTasker CLI & MCP

Manage projects, tasks and knowledge from your terminal or AI assistant.
Connect once in your browser, choose what your agent can access, and stay in control.

[Get started](#get-started) · [Agent setup](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/INTEGRATIONS.md) · [Commands](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/CLI.md) · [Usage limits](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/LIMITS.md)

## Get started

For ChatGPT, [connect the hosted server](docs/CHATGPT.md) and check one project before editing. The steps below are for a local CLI or MCP client.

The CLI requires **Node.js 22.13+** and a GeniusTasker account with agent access enabled. App access and agent access are approved separately. For TestFlight, use the same version and production context as the bundled plugin. Check that the exact version is available on npm. If it is unavailable, the beta tag may still point to an older version.

```sh
npm install -g @pulsarinteractive/geniustasker@0.1.0-beta.32
geniustasker auth login --environment production --context tasker-beta
geniustasker whoami --environment production --context tasker-beta --json
geniustasker capabilities --environment production --context tasker-beta --json
geniustasker projects list --environment production --context tasker-beta --json
```

Sign in using the same account as in the app. For a first check, share one project you can already open and keep only `projects:read` and `tasks:read`. Review the selected permissions before approving. Verify the account with `whoami` and check the available collections and actions with `capabilities`. Never paste a token into chat.

The standalone beta CLI defaults to development when you omit the environment. Keep the environment and context flags on every account command, including logout. [Developer setup](docs/INTEGRATIONS.md#development-with-codex) uses a separate session.

## Run your first mission

For a concrete request such as “Fix the offline launch bug and track it in GeniusTasker,” the connected agent tracks the result in the matching ticket. It creates one if needed and authorized, then verifies the saved outcome. Questions such as “Why did we choose this approach?” stay read-only. Use `geniustasker workflow show --topic project-work --json` for the tracking rules.

Ask your connected agent: “Show my GeniusTasker account, the project and what you can do there. Help me pick one ticket. Wait for my choice before starting.” In the CLI, `geniustasker workflow show --topic first-mission --json` opens the same guide. [Follow one ticket through verification](docs/FIRST_MISSION.md).

Try “Draft a guide to this project for someone joining today. Use the approved wiki, walk through one real example and show which decisions are still open.” Start in [Documentation](skills/geniustasker-memory/SKILL.md). A [repository mirror](skills/geniustasker-documentation/SKILL.md) is a separate choice.

Try “We have a preview and a final release coming up. The preview needs installation and first-launch checks. We also need a store listing update. Only publishing needs sign-off. Check existing tickets and show me a plan. Leave the project unchanged.”

The [planning skill](skills/geniustasker-planning/SKILL.md) can suggest project tags for the two phases, keep both checks on one ticket and show that only publishing needs sign-off. See [the release example](docs/PLANNING.md#plan-a-release-in-two-phases) for deadlines and follow-up.

## What you can do

| Area                | Features                                                       |
| ------------------- | -------------------------------------------------------------- |
| Projects & tasks    | Browse work, update tickets, record progress and read comments |
| Agent collaboration | Ask for decisions, track replies and keep useful handoffs      |
| Conversations       | Read private messages or send text and a file to a contact     |
| Invitations         | Review an invitation or invite someone to a selected project   |
| Documentation       | Find decisions and write illustrated project guides            |
| Files               | Upload approved attachments and download selected files        |
| Permissions         | Choose scopes, restrict agent profiles and revoke connections  |

Availability follows your account, the permissions you approve and the service's
current capabilities. [Documentation guide](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/MEMORY.md).

In ChatGPT or local MCP, try “Show my pending project invitations and wait
for my decision.” [Private conversations and invitations](docs/COLLABORATION.md)
require explicit permissions on the selected resources. Existing connections
keep their original access. Confirm the recipient and action before sending
or answering an invitation. [Notification choices](docs/PERSONAL_SETTINGS.md)
control alerts separately.

In a terminal, the CLI checks for a newer release at most once per UTC day and
installed version. It never installs automatically. Use `geniustasker update check
--json` to check explicitly, and `geniustasker update install` to update a global
npm installation after closing other CLI commands and local MCP servers.
See [updates and managed installations](docs/CLI.md#updates).

## Connect your AI assistant

After signing in, use this configuration for a stdio host. Keep the npm alias in the command. It selects the pinned package even when the host runs inside the plugin folder. Run `geniustasker --version` to check a separate global CLI.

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

See [Codex, Claude and skills setup](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/INTEGRATIONS.md).
Your AI assistant uses its own model subscription; this package does not run or
bill the model. The [OpenAI integration guide](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/OPENAI.md)
explains the available local integration and hosted integration status.

## Documentation

| Guide                                                                                                                          | Use it for                                                    |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| [CLI reference](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/CLI.md)                           | Commands, browser login, remote terminals and troubleshooting |
| [Usage limits](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/LIMITS.md)                         | Plan limits, shared account quotas and safe retries           |
| [Documentation](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/MEMORY.md)                        | Documents, links, attachments and access changes              |
| [Repository documentation](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/docs/DOCUMENTATION_SYNC.md) | Source selection, Markdown snapshots and freshness            |
| [Security](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/SECURITY.md)                                | Credential handling and reporting a vulnerability             |
| [Contributing](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/CONTRIBUTING.md)                        | Local development, tests and contribution guidelines          |
| [Changelog](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/CHANGELOG.md)                              | Changes in each release                                       |

## License

[MIT](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/LICENSE)
for this CLI, MCP server, skills and documentation.
[Third-party notices](https://github.com/PulsarInteractive/geniustasker-agent-tools/blob/main/THIRD_PARTY_NOTICES.md)
cover included components. The GeniusTasker application and backend are separate.

## ChatGPT

Connect the hosted service with OAuth: [setup and examples](docs/CHATGPT.md). Your computer does not need to run the CLI. Account permissions and quotas still apply. [Official directory publication](docs/OPENAI_PUBLICATION.md) is a separate review.

## Feedback

Use [the feedback guide](docs/FEEDBACK.md) for authorized bug reports, feature suggestions, screenshots and final decisions. Availability follows current server capabilities, grants and plan. Preparing a report does not send it; submit after the user’s reporting instruction or agreement.
