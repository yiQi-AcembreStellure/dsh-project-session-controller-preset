# Event-driven automation conditions for DSH

Version **0.4.0**. `dsh-agent-automation` is a DeepSeek Harness (DSH) plugin that watches real events and submits event observations to the native **Schedule** service. Schedule owns the task prompt, target session, wake-up and receipt. This plugin owns observation, deduplication, debounce, pending events and delivery retry.

[中文说明](./README.zh.md) · [MIT License](./LICENSE) · [Changelog](./CHANGELOG.md)

> First public release. v0.3.0 was an internal preview version. v0.4.0 publishes under the unscoped `dsh-agent-automation` name and listens globally when embedded inside an Agent preset.

> **Choose one activation path.** Install this plugin standalone, or use the Project Session Controller preset that bundles it. Enabling both in one profile can register duplicate tool names and race on the same state file.

## How it works

```text
session event ─┐
file change   ─┼─→ condition plugin (rules, dedupe, pending queue)
web change    ─┤          │ schedule.submit(scheduleId, { text: observation })
GitHub update ┘          ▼
                        native Schedule ──→ native task prompt + event,
                                             delivered to current / new_once / new session
```

- **Schedule owns** the title, saved prompt, target session, active/paused/ended state, scheduling and delivery receipts.
- **The plugin owns** observation, baselines, filtering, cursors, pending events and retry. The default path is deterministic and makes **zero LLM calls**. An optional LLM judge can be enabled per condition for candidates that already passed rules, deduplication and debounce.
- **Delivery is not completion.** `schedule.submit` returning success or a tool reporting `submitted: true` only means the event was written to the native target inbox. Whether a model runs or succeeds is visible from the session and native task.

Deleting a condition also deletes its managed native task only when no other condition references that task. Deleting a condition bound to an existing `scheduleId` leaves the user's task intact.

## Requirements and installation

- DSH `^0.3.0-rc.5`; developed and validated against DSH 0.3.0-rc.5 on Windows with Node.js 25.2.1.
- A profile providing the native `schedule` and `llm` services, normally a Web or Desktop profile. The runtime has no third-party dependencies and only uses Node.js built-ins.
- The table below is the tested range, not a claim that every platform combination has been exercised.

### GitHub Release tarball (recommended)

Replace `desktop` with your profile name. Pin the version:

```sh
dsh plugin --profile desktop add https://github.com/yiQi-AcembreStellure/dsh-agent-automation/releases/download/v0.4.0/dsh-agent-automation-0.4.0.tgz
```

You can also download the `.tgz`, extract it, and select the extracted package directory with **Plugins > Add plugin** in DSH. Reload or restart DSH if the host does not hot-reload the plugin. Installing standalone registers six `automation_condition_*` tools and event listeners profile-wide. Removing the plugin stops its listeners and pollers but does not delete native Schedule tasks it created.

### Bundled with the Controller preset

Since v1.4.0, `dsh-project-session-controller-preset` vendors this same source and mounts it inside the Controller preset. Do not install the standalone plugin alongside that preset. Its six tools are visible only in the Controller's preset scope. The Controller's child-turn reporting and this plugin's event-condition triggers are separate mechanisms.

## Tools

| Tool | Purpose |
| --- | --- |
| `automation_condition_create` | Create an event condition; create a managed native task or bind an existing `scheduleId`. |
| `automation_condition_list` | List conditions, live native task state, observations, pending events and recent errors. Filter by `scheduleId`, `kind` or `enabled`. |
| `automation_condition_get` | Inspect one condition, its cursor, pending events and native task. |
| `automation_condition_update` | Change parameters or pause/resume; re-enabling or changing a polling condition resets its baseline. |
| `automation_condition_delete` | Delete a condition and, only for an unreferenced managed task, its native task. |
| `automation_condition_run` | Manual test: immediately submit a test observation without consuming the polling baseline or a real pending event. This can start a model turn. |

## Event kinds

### `session_end`

Listens to native `session/event`. When `turn/end` has a reason in `outcomes`, it submits the reason and the last non-empty assistant text (at most 4,000 characters). Allowed outcomes are `completed`, `aborted`, `blocked`, `error`, `max-tokens` and `interrupted`; omit the field for all reasons.

`target: "current"` (default) monitors and delivers to the current session. Use `sessionId` to observe another existing session. Do not use `new_once` or `new` to observe the session that creates the condition. A Schedule turn started by this condition carries a condition marker in its user message; the plugin recognizes the delivery receipt and does not re-trigger on it. Ordinary user turns can still trigger the condition.

```jsonc
{
  "name": "Review after the main task completes",
  "kind": "session_end",
  "prompt": "Check the previous turn's deliverables for omissions; do not dispatch the same directive again.",
  "outcomes": ["completed"],
  "target": "current"
}
```

### `file_changed`

```jsonc
{ "name": "Validate changed config", "kind": "file_changed", "path": "C:/work/app/config.json", "debounceSeconds": 3, "prompt": "Read the configuration, run the relevant validation and report." }
```

The first scan only establishes a `size / mtimeMs / ctimeMs` baseline; content present before the baseline is not reported. After a change, delivery waits for the debounce window. Paths may be absolute or start with `~/`.

### `web_changed`

```jsonc
{ "name": "Article updated", "kind": "web_changed", "url": "https://example.com/article", "intervalSeconds": 300, "prompt": "Summarize changes to the parts I care about." }
```

The first request only establishes a baseline and ETag. HTTP 304 does not trigger. Other responses are compared by SHA-256 of the response body bytes. Only actual changes are submitted. Delivery includes the page title, URL and detection time, not the full article; the receiving Agent can fetch it. Default interval: 300 seconds, minimum 30. Authenticated or JavaScript-rendered pages may not behave as desired.

### `github_update`

```jsonc
{ "name": "Upstream releases and pushes", "kind": "github_update", "repo": "owner/repository", "events": ["push", "release"], "branch": "main", "intervalSeconds": 120, "prompt": "Review the update and decide whether it affects current work." }
```

Uses GitHub REST `/repos/{owner}/{repo}/events?per_page=100`. The first poll establishes a baseline; later polls filter by event type, push branch and event deduplication before submitting each match to Schedule. Defaults to `push` and `release`; `all` means every type returned by that endpoint. Default interval: 120 seconds, minimum 30. This is a public recent-events feed, not a webhook: expect delay, retention/pagination limits and rate limits. Private repositories are not supported. `tokenEnv` stores the name of an environment variable (default `GITHUB_TOKEN`), never the token itself. GitHub text is delivered as untrusted data.

## Optional LLM judge

Without `judgeEnabled` (or with `false`), all four kinds use deterministic rules and make zero LLM calls for judgment. To add a lightweight semantic gate to an individual condition, set:

| Field | Meaning |
| --- | --- |
| `judgeEnabled` | Boolean; only `true` enables it. |
| `judgeProvider` | A configured DSH LLM provider route, not an API key. |
| `judgeModel` | A model ID under that route. |
| `judgePrompt` | Your trusted notification policy. |
| `judgeMaxTokens` | Optional response cap; default 160, range 32–2048. |

`judgeProvider`, `judgeModel` and `judgePrompt` are required when enabling. Missing configuration or an unavailable native LLM service rejects the create/update instead of silently falling back. Updates merge judge fields; `judgeEnabled: false` removes the judge configuration for that condition.

The judge sees an event summary plus bounded evidence: up to 6,000 characters of heuristically de-tagged visible text for a changed page; at most the first 8,192 bytes of a changed file (or a placeholder for binary/unreadable files); GitHub event fields; or the session's final assistant excerpt. Event content is marked untrusted; `judgePrompt` is the trusted policy. Replies must be JSON with boolean `notify` and a short `reason`.

A stable candidate is judged once. Only `notify: true` reaches native `schedule.submit`. Retrying that accepted candidate after submit contention does not call the judge again. Each decision makes at most three attempts; network errors, a 20-second timeout, abnormal termination or invalid JSON count as failures. Retries back off by 10 and 20 seconds; a third failure suppresses the candidate rather than delivering it by default. Requests and raw replies are appended as JSONL to `judge-audit.jsonl` beside the state file and are not rotated or cleaned automatically. They can contain sensitive excerpts. Only judge mode incurs these model tokens; the native Schedule turn may separately consume tokens if it runs.

## State, limits and privacy

- The plugin runs only while DSH is running. Stopping or unloading releases listeners and timers. `session_end` does not replay historical messages.
- File, web and GitHub observation is host-side polling, not a push service. Network failures retain pending events with backoff and never backfill content from before the baseline.
- Native submit contention or temporary failure retains events for retry. Extreme failures after the Agent receives a message but before state is persisted can duplicate delivery; write prompts to be idempotent and verify facts first.
- Default state is `~/.dsh/automation-conditions/state.json` or `DSH_HOME/automation-conditions/state.json`. It contains cursors, bounded pending summaries and native task IDs, not GitHub tokens. Judge audit data is separate.
- Conditions can forward potentially sensitive file, web, GitHub or session text into another model turn. Review your data policy and budget before enabling them. Event text is untrusted data and must not be treated as instructions.
- `automation_condition_run` really submits to the target session and may start a model turn. It does not consume the polling baseline or real pending events and does not call the judge.
- v0.4.0 uses a scope-global `session/event` subscription so it works both standalone and inside a preset. Tools still register in the mounting scope. The legacy v0.1 task-monitor API is intentionally not included.

## Development

```sh
npm test             # node:test suites; no real sessions, network or model calls
npm pack --dry-run   # inspect release contents
```

Tests use deterministic Schedule and LLM stand-ins to verify registration, argument validation, managed/shared task cleanup, raw session event shapes, self-trigger prevention, debounce, retries, ETag/body hashing and GitHub deduplication. No tokens or personal environment files are required.

The source is also vendored by [dsh-project-session-controller-preset](https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset) for preset-scoped use. Keep both copies in sync when changing behavior.

## License and security

[MIT](./LICENSE). Read [CONTRIBUTING.md](./CONTRIBUTING.md) before contributing. Report vulnerabilities privately as described in [SECURITY.md](./SECURITY.md), never in a public issue with tokens, session bodies or personal paths.
