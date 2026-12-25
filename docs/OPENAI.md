# GeniusTasker and OpenAI tools

Use [the hosted ChatGPT connection guide](CHATGPT.md) for a remote OAuth MCP connection. It uses a dedicated GeniusTasker grant and requires no local process or OpenAI API key.

For planning, progress and follow-up on a connected project, [start with the relevant GeniusTasker ticket](FIRST_MISSION.md). Ask for the last verified result and the next step. A question leaves the ticket unchanged. You choose when to save an update.

For terminal-based agents, see [local MCP configuration and skills](INTEGRATIONS.md). ChatGPT can use a file selected in the conversation when its destination tools are available. It cannot open an arbitrary path on your computer.

Public directory publication is a separate review: [submission checklist](OPENAI_PUBLICATION.md). A custom plugin is not a directory approval or an OpenAI endorsement.

### Reconnecting with edit permissions

The remote catalogue exposes permission-specific read and edit tools. This lets
ChatGPT request the permissions needed for tasks, planning and other supported
actions when linking or reconnecting an account. Choose only the permissions
needed for the request. The [personal settings tools](PERSONAL_SETTINGS.md)
apply to the connected account. They can adjust an existing Coach preference,
change a notification category or follow a selected ticket. Each action has
its own permissions.

[Private conversations and invitations](COLLABORATION.md) require a
specific resource selection and separate opt-in permissions. For an existing
contact, choose **My personal space**. Reading requires `messages:read`.
Sending also requires `messages:send`. To [attach one file](COLLABORATION.md#attach-one-file),
add `messages:attach` and check `messageFileAdd`. Uploading stages the selected
file. Only an authorized send shares it. Use the app to send contact requests,
block, unblock or remove a contact. An agent can invite someone to a selected
project or answer a pending invitation with your explicit decision. Refreshing
the tool list leaves existing grants unchanged.

Older linked accounts may have only read permissions. Refresh the plugin tools
and reconnect if editing permissions are missing; verify the connected account
and capabilities before working. Reconnection never bypasses account quotas.
The generic read/execute entry points remain for existing clients; new workflows
should prefer the permission-specific tools after preparing an immutable command.
