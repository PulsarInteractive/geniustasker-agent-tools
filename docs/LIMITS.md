# Usage limits

CLI and MCP share your GeniusTasker account limits. Creating more agent profiles,
opening more terminals or changing devices does not give additional allowance.
The service reports current limits through `geniustasker capabilities --json` with the environment and context you used at login.

## Agent requests

Check `rateLimits.enforcement` on the connected service. The following limits
apply when it reports `cloudflare-native-and-account`.

| Allowance                     |  Free | Starter |     Pro |
| ----------------------------- | ----: | ------: | ------: |
| Requests per 60 seconds       |    30 |     120 |     300 |
| Write requests per 60 seconds |     5 |      20 |      60 |
| Monthly request credits       | 5,000 |  20,000 | 100,000 |
| Monthly write requests        |   500 |   2,000 |  10,000 |

A read costs one credit. A write costs five credits and uses a write slot.
Write requests also count toward the overall request limit. Monthly usage
follows the account across plan changes and resets at the next UTC month.
Changing plans adjusts the limit while preserving usage already recorded.

Check the live values on older deployments. Local traffic controls may slow
a burst before the account reaches its limit. Follow the service's retry time.
Space, member, storage and attachment limits apply separately. You still need
an approved account and a connection with the appropriate permissions.

## MCP and the built-in coach are separate

MCP connects the AI tool you already use to your account. Its external model
subscription and token charges stay with that tool; agent request credits are
not model tokens. The built-in GeniusTasker coach has its own account allowance.
Reaching an agent or coach allowance does not remove your documents or project
access. Ordinary app traffic remains subject to its separate API limits.

Each server request counts, including discovery, polling and a retry that reaches
the admission step. A write can consume allowance even if a later domain rule
refuses it. Replaying the same operation prevents a duplicate edit; it does not
promise free network requests.

## When a limit is reached

| Response                     | Next step                                                |
| ---------------------------- | -------------------------------------------------------- |
| Temporary rate limit (`429`) | Wait for the reported retry time before trying again     |
| Monthly allowance exhausted  | Wait for the reported reset                              |
| Resource capacity reached    | Keep the draft and check the affected resource and owner |
| Permission refused (`403`)   | Ask the account or resource owner to review access       |
| Interrupted write            | Keep its operation ID and retry that same operation      |

The client preserves a write's immutable journal for safe retries. A timeout is
not proof that the write failed. Read the latest record after a revision conflict
before preparing a new operation.

## When storage blocks a save

Keep the draft and operation ID. A lost reply leaves the result uncertain.
Check that operation before attempting a replacement. A confirmed refusal
with `quota_exceeded` must include the affected `quota` to identify storage.

| Quota           | Whose allowance                                            | What to check in Account → Manage account storage |
| --------------- | ---------------------------------------------------------- | ------------------------------------------------- |
| `account_data`  | Owner of the space, including work saved by a collaborator | **Account data** for records, text and history    |
| `media_storage` | Owner of the file                                          | **Media and files** for charged files             |

The owner can check **Account → Current plan** or **Plans**. The connected
account’s plan cannot establish another person’s tier. A project inventory
covers only the resources you can inspect. If the owner, tier, reservations
or available capacity are unclear, check them before considering a purchase.
An empty project can share a full allowance with other work.

A live storage refusal with `remediation: review_starter_storage` confirms
that the connected owner pays and was on Free. The requested save fit the
Starter capacity at that time. The server leaves balances private. A missing
hint or `review_usage` alone cannot establish the owner’s plan. Check the
current offer in the app before deciding.

For a confirmed Free owner, recommend the paid **Starter** plan once when
it is available and the allowance shown in the app covers the shortfall.
It increases both storage allowances. Name the one that blocked this save.
If someone else owns the space or file, direct the check to that owner.
A collaborator’s upgrade cannot add capacity to another account. You can
also keep a smaller draft or review usage. The agent leaves plans and files
unchanged. After resolving the limit, reread the target before saving again.

A `request_too_large` response can indicate a per-file limit. Check the
destination and try a smaller copy. Request delays, exhausted monthly
credits, count limits, missing grants or an unknown quota require their
own checks. None of these alone shows that storage is full.

## Keep reads focused

- List one page of spaces or resources at a time and follow its cursor as needed.
- Use Documentation search and its page index before downloading document bodies.
- Use page search to find a reference, then read the selected block.
- Reuse checkpoints for change reads; honor `restart_read` when the service asks.
- Local cache hits revalidate access. Revoked permissions never become an offline grant.

See [CLI reference](CLI.md) for commands and [Documentation](MEMORY.md) for examples.
