# Connect your agent

Choose either direct MCP configuration or the plugin bundle, to avoid registering
the same server twice. Authenticate once per chosen local context. Permissions
are selected in the browser and enforced by the service on every request.

For ChatGPT and Claude, [start with the connected project](FIRST_MISSION.md)
for related planning and progress questions. Ask for the last verified result
and next action. The agent checks the current ticket and relevant Documentation.
You choose what to save, which source to use or when to work outside GeniusTasker.

## ChatGPT on the web

Use the [hosted connection](CHATGPT.md) and its read-only first check. ChatGPT gets the tools and instructions from the running server over OAuth. Installing a local CLI, updating an npm tag or copying a skill does not update that connection.

## Choose the environment

TestFlight, the bundled plugin and the public MCP examples use production with the `tasker-beta` context. A bare beta CLI command defaults to development. Keep the same environment and context on login, every account command and the MCP server. A context name alone cannot select an environment. A development session stays in development. Never change accounts or environments to get around a refusal.

For example, to connect a production context to a direct Codex MCP server:

```sh
npx -y --prefer-offline --ignore-scripts geniustasker-plugin@npm:@pulsarinteractive/geniustasker@0.1.0-beta.33 auth login --environment production --context tasker-beta
npx -y --prefer-offline --ignore-scripts geniustasker-plugin@npm:@pulsarinteractive/geniustasker@0.1.0-beta.33 whoami --environment production --context tasker-beta --json
npx -y --prefer-offline --ignore-scripts geniustasker-plugin@npm:@pulsarinteractive/geniustasker@0.1.0-beta.33 capabilities --environment production --context tasker-beta --json
codex mcp add geniustasker-production -- npx -y --prefer-offline --ignore-scripts geniustasker-plugin@npm:@pulsarinteractive/geniustasker@0.1.0-beta.33 mcp --environment production --context tasker-beta
```

If you use the bundled plugin, run only the first three commands. Check the account and active profile before working. Confirm the relevant collections, commands and feature flags in `capabilities`. If the service returns `agents_not_enabled`, agent access still needs to be enabled for that account.

## Development with Codex

Use these commands only for an app connected to development.

```sh
npx -y --prefer-offline --ignore-scripts geniustasker-plugin@npm:@pulsarinteractive/geniustasker@0.1.0-beta.33 auth login --environment development --context tasker-dev
npx -y --prefer-offline --ignore-scripts geniustasker-plugin@npm:@pulsarinteractive/geniustasker@0.1.0-beta.33 whoami --environment development --context tasker-dev --json
npx -y --prefer-offline --ignore-scripts geniustasker-plugin@npm:@pulsarinteractive/geniustasker@0.1.0-beta.33 capabilities --environment development --context tasker-dev --json
codex mcp add geniustasker-development -- npx -y --prefer-offline --ignore-scripts geniustasker-plugin@npm:@pulsarinteractive/geniustasker@0.1.0-beta.33 mcp --environment development --context tasker-dev
```

Restart the host as needed, then inspect its MCP list. Ask the agent to read its
GeniusTasker identity and list available projects. Configure a different context
when a separate terminal needs an independent session.

## Claude and other stdio hosts

Merge the `mcpServers.geniustasker` entry from [the example](../examples/mcp.json)
into the host's documented configuration. Don't replace unrelated servers.
No token, API key or password belongs in that configuration. Host-specific paths
and plugin formats vary; use the host's current documentation.

## Install skills separately

Clone the public repository. From its root, run this command with Node.js 22.13 or later.

```sh
node bin/export-skills.mjs ./tasker-skills
```

Choose a new directory. The command works offline and leaves your agent settings alone.
It gathers all six skills, their menu entries and the guides they link to. Copying
the original `skills/` folders alone leaves links to the guides behind.

Copy all six folders **inside** `tasker-skills/` together into your host’s skills
directory, such as `~/.agents/skills/` for Codex or `~/.claude/skills/` for Claude Code.
Review any existing folders before replacing them. Restart the agent.

Try “We have a preview and a final release. Suggest a plan and wait for my approval.”
If your host supports named skills, try `$geniustasker-planning` for the plan or
`$geniustasker` for general project work.

Skills guide workflows; the MCP provides executable tools. The CLI remains useful
without skills, and skills can use the CLI when an MCP host is not configured.

## Portable plugin bundle

The root `plugin.json` and `mcp.json` follow Agent Plugins 1.0.0. The bundled MCP
runs locally over stdio. It requires Node.js and npm. Check that the pinned version is available on npm and authenticate with `--environment production --context tasker-beta` first. Earlier plugins may target development. Check the actual server arguments before deciding which account to use. Never copy credentials between contexts.

The repository also has `.agents/plugins/marketplace.json` for local distribution:

```sh
codex plugin marketplace add PulsarInteractive/geniustasker-agent-tools
```

Use the host's Plugins interface to select and enable GeniusTasker. This local
marketplace is distinct from OpenAI's public directory. Packaging/schema checks
and SDK transport tests are automated; real host installation is recorded
separately in the release notes and must not be inferred from those tests.

## Revoke

```sh
geniustasker auth logout --environment production --context tasker-beta
```

This revokes the server session before removing its credentials. A failed revoke
keeps local evidence so it can be retried. Uninstalling a package alone does not
revoke a remote session.

## Ticket files and storage

For project diagnostics, distinct permissions, resumable file uploads and per-item receipts, follow the [ticket attachment workflow](STORAGE.md).
