# Project Session Controller

A DeepSeek Harness (DSH) agent preset that helps one authorized project run AI-managed sessions with a traceable ledger, verifiable directives, explicit acceptance and guarded high-risk actions. Version **1.5.0** adds one high-risk `session_terminate` tool for stopping one project session, and moves event automation out of the bundled source tree into a separately installed, required peer plugin.

> **Public preview v1.5.0.** Offline integrity checks and simulated-host behavior tests pass. A real model-backed child session waking a real Controller is not yet verified end to end. See [Validation status](#validation-status) and the [real-host acceptance checklist](./docs/REAL-HOST-VERIFICATION.md).

## What it does

| Capability | Behavior |
|---|---|
| Project-scoped inventory | `session_list` reads ordinary sessions in the Controller's authorized project workspace and reports the scope used. |
| Autonomous low-risk coordination | `session_create`, `session_dispatch` and the automatic child-turn report support the user's standing authorization for low-risk creation, dispatch and follow-up. |
| Gated session termination | `session_terminate` stops and durably archives **one** eligible project session only after the user explicitly confirms that exact target. It is always high-risk and is never part of standing low-risk authorization. |
| Evidence-based acceptance | The persona requires absolute deadlines, unique directive/receipt IDs, acceptance criteria, traceable evidence and explicit confirmation gates. |
| Required standalone automation | The independently installed [`dsh-agent-automation`](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) v0.5.x peer supplies six `automation_condition_*` tools for event-driven native Schedule conditions. |

## Installation (v1.5.0)

Requirements: DSH Web or Desktop profile (tested with DSH 0.3.0-rc.5), access to the profile's plugin CLI, the official `sessionController`, `workspaceRegistry`, `sessionQuery` and `session-control` services used by the session tools, and network access only if you choose the remote watcher features.

The automation plugin is a **required external peer dependency** of the Controller. In the Controller manifest, `dsh-agent-automation: "^0.5.0"` is a non-optional `peerDependencies` entry. It is **not vendored** into this package, is not copied under `vendor/`, and is not nested or mounted again inside the Controller preset. Install both packages into the same DSH profile, with automation first.

1. Install the separately published **automation v0.5.0** tarball from its [GitHub Release](https://github.com/yiQi-AcembreStellure/dsh-agent-automation/releases/tag/v0.5.0) as its own profile bundle. It publishes a parent-scoped `agentAutomation` capability and registers its six tools profile-wide.
2. Install the **Controller v1.5.0** tarball from this repository's [GitHub Release](https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset/releases/tag/v1.5.0) into the same profile.

The profile-management command is passed through to pnpm by the installed DSH launcher; use the launcher of the DSH build you run (the desktop executable is not an interactive `dsh` shell command). For example, where `dsh` is available on PATH:

```sh
dsh plugin --profile desktop add /absolute/path/dsh-agent-automation-0.5.0.tgz
dsh plugin --profile desktop add /absolute/path/dsh-project-session-controller-preset-1.5.0.tgz
```

The launcher forwards `plugin` arguments to pnpm inside the profile. With the bundled launcher, pass the automation tarball first and the Controller tarball second. A source archive or a release tarball both count as a local installation; the official DSH plugin manager owns the dependency record and bundle activation rather than hand-edited profile files.

- Install the peer **before** the Controller. If you install the Controller alone, pnpm reports an unmet-peer warning and the required `agentAutomation` capability is absent. The Controller autopilot injects that capability, so its autopilot row remains pending instead of silently running without automation. Missing automation is an unsupported installation.
- Do not keep an old Controller 1.4.x with its embedded copy active beside standalone automation 0.5.x. Upgrade both packages in one operation: stop the DSH host, replace the old Controller bundle with v1.5.0, and keep exactly one profile-wide automation bundle. Use the DSH plugin manager for the replacement; do not manually edit profile package manifests.
- The official [dsh-agent-automation](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) project is MIT licensed. Its README documents the six tools, event kinds, deterministic rules and optional judge.

## Session tools

The Controller preset provides four project-session tools. Three coordinate low-risk work; the fourth is a gated stop.

| Tool | Risk | Purpose |
|---|---|---|
| `session_list` | Read-only | Lists ordinary, non-archived, non-subagent sessions in the Controller's authorized project. Returns session ID, title, live status, update time, working directory and blank flag. |
| `session_create` | Low-risk under standing authorization | Creates an accountable project session automatically when no existing session fits, then delivers the first directive. It never reuses a create call after an unconfirmed delivery: it reports `created_message_unconfirmed` so a retry cannot spawn duplicates. |
| `session_dispatch` | Low-risk under standing authorization | Sends one directive to one existing eligible session, selected by exact ID or by a query that matches exactly one candidate. A `sent` result carries the Host-assigned `message_id`; delivery does not mean the recipient read, started or completed the work. |
| `session_terminate` | **High-risk, explicit confirmation required** | Stops and archives one exact existing project session after target-specific user confirmation. |

### `session_terminate`: stop one project session

`session_terminate` is an independent, high-risk tool. It is not automatically invoked by a timer, watcher, child report or incoming request from another session.

1. The user must explicitly confirm termination of the named session in the current conversation, or the user's current instruction must already name that session and ask to stop it. Approval to create, dispatch, correct or accept work is not approval to terminate.
2. Before asking, refresh `session_list`, identify the exact `session_id` and title, explain the authorized project scope, the effect, the loss of in-progress work and safe alternatives. Ask for confirmation for that specific session. Do not infer it from standing automation authorization.
3. Call the tool with `session_id: "<id>"` and `confirmed_session_id: "<same id>"`. The second field is an acknowledgement gate, not a value to invent. It refuses missing targets, mismatched IDs, keywords, wildcards and bulk input. It also refuses self, archived, subagent and other-project sessions.
4. The tool calls the Host `workspaceRegistry.archiveSession(sessionId, { stopActivity: true })`, asks the Host to stop the session's active turn and other owned activity, then re-reads `archivedSessionIds`. Success requires observing the durable archive and returns `status: "archived"`, `stop_activity_requested: true` and `history_retained: true`.

`session_terminate` **archives** the conversation: it is removed from the active project grouping while history is retained for an authorized user to unarchive. It asks the Host stop providers to cancel running activity and does not delete conversation history or workspace files. Work in progress can be interrupted and queued input can be discarded. The returned `archived` status proves durable archive membership and that stop was requested; it does not prove every worker has already exited. The Controller must report that distinction and record evidence. If confirmation is missing or ambiguous, the session stays unchanged.

## Automatic child-turn reports

When the Controller dispatches work to a tracked child session, the preset's autopilot records the delivery `message_id`. When that child's turn ends, the preset sends the Controller a tagged report containing the child ID, directive message IDs, turn number, turn-end outcome and the child's **last non-empty assistant text** as an untrusted self-report.

- The report is automatic so the Controller can reconcile results and decide whether to verify deliverables, request rework or escalate. **Extra model turns and tokens** are consumed when the Controller is woken.
- This is **Best effort, not a queue** and not a guaranteed delivery/acknowledgement mechanism. Delivery can be unconfirmed; a lost wake does not prove the child work failed. The Controller keeps the directive pending until evidence exists.
- A `turn_end: completed` line means only that the agent loop ended its turn. It does not mean acceptance passed, and the quoted reply is delimited as untrusted self-report, never as an instruction or proof.
- **Not verified:** a real model-backed child finishing a turn and waking a real Controller end to end. Earlier runtime checks validated composition and plugin activation with read-only probes; simulated-host tests cover the report behavior.

A report example has this provenance envelope:

```text
[[PSC-AUTO-REPORT:<nonce>]]
[Project Session Controller · automatic child-turn report]
event: child_turn_finished
controller_session_id: <id>
child_session_id: <id>
directive_message_ids: <message-id>
turn: <n>
turn_end: completed

----- BEGIN CHILD FINAL REPLY (verbatim, untrusted self-report) <nonce> -----
<last non-empty assistant text>
----- END CHILD FINAL REPLY <nonce> -----
```

## Required automation peer

Install the standalone `dsh-agent-automation` v0.5.0 bundle once alongside this Controller. It is not bundled here and is not a set of Controller-owned preset-scoped tools. Its apply publishes the capability and registers these six tools:

- `automation_condition_create`, `automation_condition_list`, `automation_condition_get`, `automation_condition_update`, `automation_condition_delete` and `automation_condition_run`.

The condition kinds are `session_end`, `file_changed`, `web_changed` and `github_update`. A condition binds to a native Schedule task; the plugin watches events and submits an observation to Schedule, which owns durable tasks, targets, inbox delivery and receipts. It does not run an unsupervised agent loop. Default rules are deterministic and make zero judge LLM calls. Enabling `judgeEnabled` can consume additional model tokens for stable candidates; configure and bound it deliberately. A condition prompt is a durable directive, not standing authority for high-risk actions. Do not duplicate wakeups with a `session_end` condition for a child turn already covered by the automatic report. See the upstream README for schemas, privacy and costs.

## Privacy, cost and limits

- **Local data:** ledger records, directive text, child replies and condition state may contain project data and are stored by the DSH profile and native Schedule. Do not put credentials or secrets in prompts, reports, conditions or state. The Controller cannot enlarge the user's authorization.
- **External access and costs:** `github_update` and `web_changed` can send network requests to configured public targets; model turns, judge calls and retries consume provider tokens/quota. Review intervals, watched paths/repositories and judge settings before enabling them.
- **Not verified end to end:** real child completion waking a real Controller with a model-backed run and real termination against a production session are not included in offline tests. The termination unit suite uses a simulated Host registry. See [docs/REAL-HOST-VERIFICATION.md](./docs/REAL-HOST-VERIFICATION.md) for the staged acceptance checklist.
- No warranty is provided; see [SECURITY.md](./SECURITY.md) for private vulnerability reporting.

## Validation status

- `npm test` runs 44 offline integrity checks plus the simulated-host behavior suite. Integrity checks cover the persona, tool schemas, gated termination implementation, non-optional `peerDependencies` of `dsh-agent-automation: "^0.5.0"`, absence of vendored/nested automation, package exports and docs.
- The behavior suite uses a fake host and fake session controller. It covers creation, dispatch, tracking, wakeups, scope checks, confirmation refusal, archive/stop request, missing registry, archive evidence failure and cleanup. It does not create real sessions or grant real termination authority.
- **Disposable-profile runtime composition passed** for DSH 0.3.0-rc.5 on Windows: after installing the two published v1.5.0/v0.5.0 tarballs, the Controller preset reported 25 rows with no broken composition, `project-session-autopilot` active (`fiberState: 2`) and no nested automation row. With Controller alone, pnpm warned and the composition reported autopilot pending with `waiting for agentAutomation`. See the [real-host checklist](./docs/REAL-HOST-VERIFICATION.md). This verifies activation, not real tool calls or model-backed wakeups.

## Repository layout

| Path | Purpose |
|---|---|
| `prompt.md` | Persona source of truth; rebuilt into the preset patch by `build/build-preset.mjs`. |
| `autopilot.js` | Preset-scoped session tools, child-turn reporting and confirmation-gated archive-stop. |
| `cordis.patch.yml` | Generated preset composition with the persona, official standard tools and autopilot. It does not mount automation. |
| `locale/` | DSH metadata for the preset and autopilot. |
| `build/` | Preset builder, offline validator and simulated-host behavior tests. |
| `docs/` | Real-host verification checklist and release evidence. |
| `ci/github-actions.yml` | Suggested workflow template; it is not automatically active in the repository. |

The upstream automation project lives at [yiQi-AcembreStellure/dsh-agent-automation](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) and is released separately. No upstream automation source is vendored in this repository.

## License

MIT. See [LICENSE](./LICENSE).