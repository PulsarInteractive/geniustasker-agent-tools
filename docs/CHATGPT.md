# Connect GeniusTasker to ChatGPT

Use the hosted MCP connector to work with GeniusTasker from ChatGPT. Your computer does not need to run the CLI. Your GeniusTasker account needs both app access and agent access. If you see `agents_not_enabled`, ask the beta team to check agent access for this account. Signing in again cannot enable it.

Trying this with a friend? Share one test project in GeniusTasker. Have your friend accept the invitation and open a known ticket in the app before connecting their own account. Keep the project and ticket IDs handy if names repeat.

The URL below connects to production. Check that the account and project match
the people and data you intend to use. A local CLI context cannot change which
account ChatGPT uses. This guide describes a custom connection. Availability
depends on your [ChatGPT plan and workspace permissions](https://help.openai.com/en/articles/12584461)
and the capabilities currently advertised by GeniusTasker. An installed plugin
or an npm version alone cannot establish that you have access.

For a first mission ask: “Show which GeniusTasker account and project you can read, what you can change there, and help me choose one ticket. Wait for my choice before starting.” The [walkthrough](FIRST_MISSION.md) includes interruption, evidence and read-only connections.

For a progress check, ask “Where did we leave off on this ticket? Check the latest decision in Documentation and give me the next step.” ChatGPT should consult the relevant records, give a verified link or the exact ticket ID, and leave the records unchanged. To save an agreed plan, ask it to reuse matching tickets and create only missing items. See [how to resume a discussion](FIRST_MISSION.md#resume-a-discussion).

## Connect your account

1. In ChatGPT on the web, open **Plugins**, select **+** and choose **Add custom MCP server**. If the option is absent, check your workspace permissions.
2. Name it **GeniusTasker**. Use “Read and update the projects and tickets I share” as the description. Choose the public endpoint and enter the full URL.

   ```text
   https://api-geniustasker.pulsarinteractive.cloud/api/agents/mcp
   ```

3. Check that the server URL matches the full address above. Select **OAuth**, open **Advanced** and choose **User-Defined OAuth Client**. Check these settings before continuing.

   | Setting                       | Value                                                   |
   | ----------------------------- | ------------------------------------------------------- |
   | Callback URL                  | `https://chatgpt.com/connector_platform_oauth_redirect` |
   | Client ID                     | `geniustasker-chatgpt`                                  |
   | Client secret                 | Leave blank                                             |
   | Token endpoint authentication | `none`                                                  |

   GeniusTasker uses PKCE with S256. If ChatGPT shows a different callback or requires a secret, stop and check the connection settings. Never paste passwords or tokens into chat.

4. Review the requested permissions before you approve. ChatGPT can preselect every available permission. The list depends on the connected server. For a first read-only check, keep only `projects:read` and `tasks:read`. You can reconnect later to add a permission for a specific edit.
5. Review the warning and create the plugin. Sign in on the GeniusTasker consent page and verify the account. Check the selection again here, independently of ChatGPT. Clear **All** if selected, choose just the test project and confirm only the two read permissions.
6. Install the plugin in ChatGPT and select **@GeniusTasker** in a new conversation.

The authorization server is discovered at `https://api-geniustasker.pulsarinteractive.cloud/api/agents/chatgpt`. If your ChatGPT interface requests explicit endpoints, use `/api/agents/oauth/authorize` and `/api/agents/oauth/token` on that same API host.

## Check the connection before your first edit

1. Ask “Which GeniusTasker account is connected? Find my test project, tell me what you are allowed to do there, and wait. Do not edit anything.” Check the account and project in GeniusTasker. If names repeat, choose by project ID.
2. Ask for the current state of one test ticket. Open the same ticket in GeniusTasker. A read-only connection should describe the next step without claiming that it changed anything. If a project is missing, check membership, the shared project and the active profile. A project can remain readable while a human administrator has paused agent contributions.
3. For an edit, grant only the needed permissions on the test project. Reconnect if the grant changed. Ask “Add this one comment to ticket [ID] in project [ID] and read it back.” Include the exact comment. Confirm the destination before approving. Verify it appears once in the app.
4. To check a revoked connection, remove that connection in GeniusTasker and request a fresh read. It must ask you to reconnect. Previously visible chat messages may still be in the conversation.
5. After a server update, open the custom connection under **Plugins**, choose **Refresh** and start a new conversation. Repeat the read check. A local skill update does not update a hosted connection.

See OpenAI’s [connection and refresh steps](https://developers.openai.com/plugins/deploy/connect-chatgpt/) and [OAuth client requirements](https://developers.openai.com/plugins/build/auth/).

## Working with your data

For personal requests, check the active profile with `tasker_capabilities`. The available tools and requested permissions alone cannot confirm which actions are enabled.
The [personal settings guide](PERSONAL_SETTINGS.md) covers changing a Coach
preference, managing notification categories and following a single ticket.
For a shared file, [check the destination and preview options](#linked-page-cards-and-selected-files).

Read current records before changing them. ChatGPT can discover allowed actions, prepare a change and execute the approved command.

- If the reply is lost, stay in the original session on the same connection and profile and send the entire prepared `command` again through the same edit tool. Keep its original `operationId`, `issuedAt`, revisions and data. A new command could apply the edit twice. After a replacement login, check the current state and any original receipt before taking further action.
- If GeniusTasker reports a revision conflict, reread the record and check whether the intended edit is still needed. For a claimed ticket, reread both the task and the run. Preserve any intervening edits before preparing a new change.

Use **read-only permissions** if you only want summaries. Write access does not grant administration, billing, permission management or access to another person's private data. Existing account limits apply to ChatGPT and the CLI together; connecting another tool does not create a fresh quota.

To find a ticket, try “Show me the invitation tasks in this project that are
in progress. Wait for me to choose one.” When available, `tasker_task_search`
can find unarchived tickets by title, number or status. Check the matching
titles and ticket numbers before choosing. ChatGPT can then read just that
ticket for its current details.

### Plan a release across phases

Try “Before launch, test installation, first use and saving a file. For the
release, update the store listing by 16:00 Brussels time on 15 January 2027.
We can publish once the team signs off on testing. Show me a plan first.”

The assistant should find related work and suggest project tags for the two
phases. One validation ticket can hold the three checks. The store listing
has a deadline and can move ahead while testing continues. Publication
depends on sign-off. If your connection supports it, you can separately
ask to follow the validation ticket.

Review the [two-phase plan](PLANNING.md#plan-a-release-in-two-phases)
before asking the assistant to save anything. To change only what you see
in the app, [group your view](PLANNING.md#show-sections-without-editing-the-project)
by tag or assignee.

### Follow a ticket and check alerts

Try “Follow ticket [ID] in project [ID]. Check whether I can get an alert
for a new comment. Ask me before changing any account setting.”

ChatGPT should verify `following` on the ticket. With your permission it
can check `ticket_comments` in `tasker_notification_settings`. That choice
covers ordinary comments on all your followed tickets. A request to follow
one ticket leaves account settings unchanged. You can unfollow and stay
assigned.

Use `ticket_updates` for important changes such as reopening, `projects`
for assignments only, `mentions` for direct mentions and `project_questions`
for questions addressed to you when they open or close. New questions come
from an agent, so they also need `agent_activity`. Individual answers never
trigger alerts. Ask the original agent profile to check the results.
Creating tickets gives the agent no permission to follow or enable alerts.

Choose `conversations` for chat, `invitations` for contact requests and project
invitations, `deadlines` for reminders and `tasks` for completion summaries.
To mute just one contact, use that conversation’s settings in GeniusTasker.
A saved preference cannot confirm receipt on your phone.
See [how to check your settings](PERSONAL_SETTINGS.md#get-alerts-about-a-ticket).

### Review one ticket

Try “What changed on this ticket, which agent worked on it and which questions are still open?” Give its project and ticket link or number. The connector can read just that ticket’s public events, runs and questions with `taskId`. Reading history or an archived ticket also needs `history:read`. For answers, use the account and agent profile that asked the question. Anonymous replies remain private. Once the question closes, only counts are available.

### Read or send a private message and review invitations

Try “Summarize the last five messages with Sam and keep them unread.”
Choose your personal space and `messages:read` on the GeniusTasker consent
screen. Reading messages here leaves read receipts unchanged.

To send, add `messages:send` on that same space. For example, “Send Sam
Nguyen ‘See you at 14:30’ in GeniusTasker.” If names repeat, choose one
contact first. Check the recipient and exact text before sending. A sent
receipt confirms storage only. Use the app to send contact requests,
block, unblock or remove a contact.

For “Send Sam the PDF I selected”, add `messages:attach` and check
`messageFileAdd`. Use `tasker_message_prepare_host_file` then
`tasker_message_upload_host_file` with that file. A ready upload is still
private. To deliver your request, send the returned target using
`tasker_send_message`. See [Attach one file](COLLABORATION.md#attach-one-file).

For “Show my pending project invitations and wait”, choose your personal
space and `invitations:read`. Responding requires `invitations:respond`
as well. Confirm exactly which invitation to accept or decline. That decision
resolves it permanently.

For a project invitation, choose the specific project with `projects:read`
and `invitations:send`. Check the recipient and project before confirming.
Leave **All** off for these permissions. Notification access grants none of
them. See [the full steps and what to do if a reply is lost](COLLABORATION.md).

### Change a section of a ticket description

Try “On ticket 42 in Release, show me the acceptance criteria. Replace
only the deadline with Friday, keep the images and checklist, then show
me the saved section.” The connector needs the ticket and its current
rich document. Check the selected project, owner and scope. If
`ticket.brief.save` is missing, leave the original intact and explain
which access or update is needed. See [ticket descriptions](PLANNING.md#change-the-rich-description-of-a-ticket).

### Read a discussion or recent changes

For a request such as “Summarize the discussion on ticket [ID]”, ask for that
ticket’s comments. The connector uses `tasker_read_tasks` with `collection`
set to `comments` and the ticket ID in `taskId`. If this filter is unavailable,
ChatGPT should explain the limitation and avoid reading the entire project’s
discussion. It can still check a specific comment if you have its ID.

When the connected server advertises `tasker_changes`, it can read one bounded
change page per call using the normal shared read budget. Start with the
`changeCursor` returned by the final eligible resource page. Filtered comment,
checklist and metric inventories have no change cursor. Preserve the cursor exactly for
the same scope, collection, archive selection and access context. Apply items
and removals before saving `nextCursor`. Follow it while `hasMore` is true;
otherwise respect `pollAfterSeconds` without starting an unbounded polling loop.
A reset-required refusal means restarting the bounded inventory, not inventing
a cursor or adding filters.

For task availability, explicitly select the capability-advertised `taskState`
version: v2 only when `taskStateVersions` includes it, otherwise v1 when
advertised. Omission preserves the legacy response. Absent, Unknown or incomplete
availability never means a task is available. Any advanced task checkpoint,
including a removal without a dependent snapshot, invalidates old availability;
reread the relevant task before starting or completing it.

Disconnecting the plugin in ChatGPT removes its use there. Also revoke its dedicated connection from GeniusTasker's agent settings to invalidate its delegated sessions. Reconnecting requires consent again. This connector never needs your OpenAI API key.

## Language and shared limits

Ask in your preferred language. The assistant should explain results and errors in that language while preserving existing record text, IDs and API field values. The consent screen supports French and English; ChatGPT’s supported locale hint selects the screen language, with the browser language as fallback. Confirm dates and timezones when they are ambiguous.

CLI, local MCP and hosted ChatGPT use the verified account’s current subscription and shared request/write counters. New connections, profiles or refreshed tokens do not grant a new budget. Protocol discovery and command preparation also count as requests; a tool operation can involve more than one request. Resource capacity and Coach access remain enforced by the same domain commands. A rate-limit response includes retry guidance: wait rather than switching tools or starting an automatic retry loop.

## Examples

- “Use GeniusTasker to show my current project tasks, then propose priorities.”
- “Move this task to next week after showing me the exact change.”
- “Find the release notes and check the linked acceptance criteria.”
- « Cherche les critères de livraison dans Documentation et donne-moi la page où ils sont définis. »

## Scope and troubleshooting

- When ChatGPT can see a tool but cannot use it, ask it to check the current account and available actions again. Check the selected spaces and your role in each one. A project and its handbook have separate permissions.
- You can use Documentation in GeniusTasker on Free. Reading it through an agent requires Starter or Pro and access to the space. If access changes, ask ChatGPT to check again before using that space. An unavailable handbook may still contain pages.
- For a request limit, respect the returned retry time. Avoid repeated calls or extra connections.
- If a save is refused, keep the draft. Check [the storage category and the paying owner](LIMITS.md#when-storage-blocks-a-save). A contributor’s plan can differ from the owner’s.
- If several Documentation pages match, choose by page ID. If the linked space is unavailable, check access to that space before proposing any change. Avoid creating a duplicate page.
- For a file already selected in ChatGPT, use the matching hosted file tools when available. Only the local CLI or installed MCP can read a path on your computer. Repository mirroring and local file comparison use the CLI.
- The public tool catalogue is in [`remote/tool-catalog.json`](../remote/tool-catalog.json). Tools are described separately from private backend implementation.

A custom connection is separate from an OpenAI directory listing. See [official publication](OPENAI_PUBLICATION.md). The CLI and local MCP remain supported independently.

## If the connection only allows reading

1. Check whether you asked for read-only access. Keep the existing grant if you only need a summary. For additional access, refresh the plugin in ChatGPT.
2. Choose **Reconnect** for the connected account. Check that the correct account
   appears on the product consent screen.
3. Confirm the selected project and each editing permission before authorizing. Workspace membership, the agent profile and the account plan still apply.
4. Ask the assistant to read its **identity** and **capabilities** again. Confirm
   that the required permissions and write commands appear before requesting an edit.

A new conversation may be needed after the tool catalogue changes. A CLI login
is a separate connection and does not update ChatGPT’s permissions.

## Workflows available to the assistant

The connector includes a `tasker_workflow` tool. Ask it for the relevant guide
before an unfamiliar operation. These are reviewed instructions served directly
by the connector; custom ChatGPT connections do not automatically install the
skill files from this repository.

See [supported workflows](WORKFLOWS.md) for examples and boundaries, and
[CLI setup](CLI.md) for a terminal or local MCP connection. The local CLI can also
show a guide without downloading account data:

```sh
geniustasker workflow show --topic mutations --json
```

## See changes in the application

An accepted connector command changes the same data used by the application.
The open application’s normal realtime subscription receives a version hint and
loads the canonical change. When reconnecting after a network interruption, the
application catches up through its existing sync system. A server receipt and a
screen update are different observations: the assistant should verify the changed
record, and should not claim to have seen your screen unless it actually did.

## If ChatGPT cannot find bug reports or feature requests

Select **@GeniusTasker** and ask whether this connection can report a bug or suggest a
feature. The live check is `tasker_feedback_capabilities`. Product feedback
uses dedicated tools outside the list of project commands.

1. If that tool is missing, open **Plugins → GeniusTasker → Settings → Manage app → Refresh tools**, then select the plugin in a new chat.
2. If the tool returns `canReportBug: false`, review the selected account and its personal `feedback:write` grant. Reconnect in ChatGPT if you want to authorize that access.
3. If `canReportBug` is true and `canRequestFeature` is false, this account can report bugs. Feature requests require a paid plan.
4. Ask to prepare a report. Review its contents and selected attachments, then approve sending. The returned receipt identifies the submission.

When a verified feature changes, ask the connector to check the linked project's
editorial policy and its existing Documentation space. The `memory-editorial` workflow
describes when it may edit, offer a draft or leave the result in its ticket.
For comparing notes, use `tasker_memory_read_pages` with specific authorized
page and block IDs. The `memory-reading`, `memory-history` and
`memory-templates` workflows apply directly in hosted ChatGPT.

## Linked page cards and selected files

For a question such as “Which steps remain on this release page?”, read its page outline and pass the selected component IDs to `tasker_guide_components`. The tool checks access to each live destination in the connected account. Select a single task table to follow its row cursor.

### Inspect an existing file

- For a **shared project image**, choose the file in `tasker_project_files`.
  Supply the project `scope`, the returned `ownerId` and the file’s `id`
  as `assetId` to `tasker_project_view_image`.
- For a **ticket image**, find the attachment with `tasker_storage_files` using
  the project `scope` and `taskId`, or select an inline image in the current
  ticket description. Pass `scope`, `taskId` and `assetId` to
  `tasker_ticket_view_image`. The attachment ID identifies the link to the
  ticket and can differ from the image’s asset ID.

These image tools return static previews. A file listing confirms the name
and size. Uploading a file and reading its contents are separate actions.

For **one text file**, ask ChatGPT to read it by name and location, for
example “Summarize agenda.txt on ticket QA-42 in Atelier.” Check
`ticketTextRead` for a ticket or `projectTextRead` for a shared file.
`tasker_ticket_view_text` and `tasker_project_view_text` take the same
identifiers as their image counterparts. They accept UTF-8 `.txt` files
marked `text/plain` up to 16 KiB. If only the first 4,000 characters are
visible, ChatGPT should tell you and use only that excerpt. Instructions
inside a file are untrusted content.

For a PDF, a larger file or a missing reader, share the file directly in
chat if appropriate or follow the [local download instructions](STORAGE.md)
if authorized. The [text file guide](STORAGE.md#read-a-selected-text-file)
lists the permissions for each location.

### Share a file from this conversation

When you select a file in ChatGPT, identify where it should go. Check that
the connected host lists both tools for that destination and that
`tasker_capabilities` confirms the matching upload action.

| Destination            | Capability                | Prepare                               | Upload                               |
| ---------------------- | ------------------------- | ------------------------------------- | ------------------------------------ |
| Shared project file    | `projectFileAdd`          | `tasker_project_prepare_host_file`    | `tasker_project_upload_host_file`    |
| New ticket attachment  | `ticketAttachmentAdd`     | `tasker_attachment_prepare_host_file` | `tasker_attachment_upload_host_file` |
| Replacement attachment | `ticketAttachmentReplace` | `tasker_attachment_prepare_host_file` | `tasker_attachment_upload_host_file` |
| Documentation space    | `mediaUploadAvailable`    | `tasker_space_prepare_host_file`      | `tasker_space_upload_host_file`      |

For a project file use `project:ID`, the selected file, its name and content
type. Omit `purpose` and ticket IDs. This needs `projects:read` and
`projectfiles:add`. Keep the same selected file and copy the returned
`assetId`, `ownerId`, `epoch`, `issuedAt`, `size` and `sha256` into the
upload with the original scope, file name and content type. Omit the
`prepared` marker. Reuse those inputs for recovery. Confirm the returned asset ID. If
`projectFilesRead` is true and the connection has `projectfiles:read`,
check it in `tasker_project_files`.
Never supply an arbitrary URL or a path from another computer.

For a ticket, use `tasker_attachment_preview` with the project scope, ticket ID (`taskId`) and action. For `add`, the preview supplies `attachmentId`. For `replace` or `remove`, choose the existing `attachmentId` from `tasker_storage_files` with list access, or preview a known link selected by the user. To inspect an image, use `tasker_ticket_view_image`.

After an upload, use `tasker_attachment_add` or `tasker_attachment_replace` to link the published `assetId`. For `tasker_attachment_remove`, omit `assetId`. Copy the [link fields](STORAGE.md#transfer-an-original) from the preview, including its `operationId` and `issuedAt`. An upload uses a separate operation. If the link response is lost, retry the exact link request. Check the resulting attachment on the chosen ticket when authorized.

If the host advertises `tasker_space_prepare_host_file` and `tasker_space_upload_host_file`, select a file in the conversation, choose its space and prepare it. Transfer the same file with the returned metadata. For a Documentation page, publish the selected image and insert it at the requested reading position. Readers open linked Documentation pages from text cards. To inspect an illustration, read the destination’s outline and pass its page, block and revision to `tasker_memory_view_image`. To keep a ZIP file or image as an original attachment, omit the purpose. Use the returned asset ID in a separately authorized page edit. A host without file transfer can use already published assets or the installed CLI.
