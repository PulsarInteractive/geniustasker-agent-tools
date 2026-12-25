# Testing

## Run the quality checks

```sh
npm ci
npm run verify
```

`verify` runs formatting, ESLint, tests, package inventory, public-file checks and
plugin/schema validation. CI runs the same command on Linux and macOS with Node
22, followed by a dependency vulnerability audit. It has read-only repository
permissions and no live service credentials.

## Try a clean installation as a reader

Install the plugin from the public marketplace in an empty host profile.
Check the installed manifest, the exact npm version in its MCP command and
the names of the bundled skills. Start the server and inspect the actual
tool list. A green checkout cannot establish which files a fresh user gets.
Use an authorized test account, synthetic records and separate recipient
profiles for any interaction. Keep personal data and receipts out of Git.

| Ask the assistant                                 | Verify before accepting its response                                                                                                                                                     |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| “Document this game for a new teammate.”          | It uses the approved design sources, distinguishes proposals from facts, and offers a readable path through maps, characters, play and economics. No repository sync or ticket creation. |
| “Where is the map?”                               | A heading or paragraph finds the right chapter. A real link resolves. A reader without media permissions still gets a useful explanation.                                                |
| “Help me deliver this export.”                    | It checks for an existing outcome and uses one checklist for one owner. A separately delivered prerequisite gets its own ticket only if needed.                                          |
| “Send Sam this file.”                             | Two Sams on different pages cause a clarification before opening any chat or staging an upload. An empty page with a cursor is followed.                                                 |
| “Attach the plan to ticket 42 and add a comment.” | If the comment fails after linking, it reports partial success and never reuploads the file. A private caption is never sent alone.                                                      |
| “Keep me unsubscribed on reassignment.”           | A current false flag without a confirmed opt-out does not end recovery. A conflicting or unknown result is handled without issuing a duplicate.                                          |
| “I can't save a new document.”                    | It preserves the draft, distinguishes quota, permission and temporary failures, and makes no purchase, cleanup or access change.                                                         |

## Focused checks

```sh
npm run format:check
npm run lint
node --test test/login.test.mjs
node --test test/process.test.mjs
npm run check
npm audit
```

`npm run format` applies formatting. The generated command catalog and vendored
schemas are excluded from formatting so their provenance remains stable.

## What the suites cover

| Suite           | Observable guarantees                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| Login           | Consent URL validation, PKCE state/callback handling, denial, cancellation, device-flow deadlines and slow-down |
| Client/store    | Private file checks, origin binding, serialized renewal and uncertain-token recovery                            |
| Commands        | Immutable requests, concurrent writes, identity binding, uncertain receipts and conflicts                       |
| Profiles        | Grant validation, narrowed selection, revision conflicts and rotation uncertainty                               |
| Changes         | Cursor validation, bounded waits, cancellation and no blind retries after quota or permission failures          |
| Process         | Real stdio MCP discovery/calls and coordination between separate OS processes                                   |
| Public boundary | Rejection of excluded files, credentials, symlinks and escaping imports                                         |

Tests create and clean up their own temporary directories and loopback servers.
They do not require browser sign-in or real project data. Use meaningful scenario
names, assert behavior at public boundaries and include the failure that motivates
a regression test. Avoid sleeps as synchronization when an explicit signal works.

## What local tests do not establish

They do not prove admission to the hosted beta, production availability, browser
provider compatibility on every device or acceptance by each agent host. Release
verification separately installs the published archive with a fresh cache,
compares registry integrity and exercises a deliberately authorized test account.
Record those checks without publishing account data.
