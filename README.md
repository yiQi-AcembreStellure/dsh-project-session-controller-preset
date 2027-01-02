# Project Session Controller

[中文说明](./README.zh.md) · [MIT License](./LICENSE) · [Changelog](./CHANGELOG.md)

A DeepSeek Harness (DSH) agent preset that helps one authorized project run AI-managed sessions with a traceable ledger, verifiable directives, explicit acceptance and guarded high-risk actions. Version **1.7.0** keeps the v1.6.0 runtime behavior and compacts the Controller persona from 51,426 to 37,096 characters (27.9% smaller) without removing governance, reporting, automation or high-risk safeguards. Event automation remains a separately installed **optional** peer.

> **Released v1.7.0 (2027-01-02).** This is a persona compaction release: runtime code is unchanged from v1.6.0 and offline integrity/behavior tests pass. The v1.7.0 tarball's real-host composition was not rerun. The v1.6.0 evidence covers offline integrity/simulated-host tests plus a read-only composition check of both v1.6.0/v0.6.0 tarballs in a fresh disposable DSH Web profile on Windows with DSH 0.3.0-rc.5; that check proved installation, activation and optional-peer wiring only. A real model-backed child session waking a real Controller is still not yet verified end to end. See [Validation status](#validation-status) and the [real-host acceptance checklist](./docs/REAL-HOST-VERIFICATION.md).

## Concept illustrations

Original concept illustrations for the Controller's three core ideas: many sessions under one accountable hub, the six-stage governance loop, and an evidence chain from the user's intent to acceptance. They are explanatory diagrams, not UI screenshots. The same images are declared for marketplace detail views in [`screenshots.json`](./screenshots.json).

![Project Session Controller overview: many sessions, one control hub](./assets/showcase/overview.png)

![The six-stage governance loop: receive, inventory, assess, decide, dispatch, supervise](./assets/showcase/loop.png)

![Traceability by design: from user intent and authorization to verifiable acceptance evidence](./assets/showcase/evidence.png)

## What it does

| Capability | Behavior |
|---|---|
| Project-scoped inventory | `session_list` reads ordinary sessions in the Controller's authorized project workspace and reports the scope used. |
| Autonomous low-risk coordination | `session_create`, `session_dispatch` and the automatic child-turn report support the user's standing authorization for low-risk creation, dispatch and follow-up. |
| Gated session termination | `session_terminate` stops and durably archives **one** eligible project session only after the user explicitly confirms that exact target. It is always high-risk and is never part of standing low-risk authorization. |
| Evidence-based acceptance | The persona requires absolute deadlines, unique directive/receipt IDs, acceptance criteria, traceable evidence and explicit confirmation gates. |
| Scoped child-turn reports | Reports are tied to the actual Controller parent and child, with exact Host message IDs where available and bounded TTLs. Several directives from one parent consumed in a turn become one report; different Controllers do not share a report. |
| Optional receipt acknowledgement | When a compatible, active [`dsh-agent-automation`](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) peer exposes its receipt capability, the plugin can add opaque, single-use delivery controls to a child report and report acknowledgement to the engine. Without the peer, ordinary best-effort child reports continue. |
| Optional standalone automation | The independently installed automation v0.6.x peer supplies six `automation_condition_*` tools for event-driven native Schedule conditions. The Controller and its four session tools do not depend on it. |

## Installation (v1.7.0)

Requirements: DSH Web or Desktop profile (baseline 0.3.0-rc.5), access to the profile's plugin CLI, and the official `sessionController`, `workspaceRegistry`, `sessionQuery` and `session-control` services used by the session tools. The Controller itself does not require event automation. If you install the optional automation peer for conditions or verified receipts, it may use local watchers, network access and configured models under its own documented limits.

The automation plugin is an **optional external peer**. The Controller manifest declares `dsh-agent-automation: "^0.6.0"` and marks it optional in `peerDependenciesMeta`. It is **not vendored** into this package, is not copied under `vendor/`, and is not nested or mounted again inside the Controller preset. Install it into the same profile only when you want its condition tools or engine-verified receipt acknowledgement.

1. Install the **Controller v1.7.0** tarball from this repository's [GitHub Release](https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset/releases/tag/v1.7.0). It works on its own.
2. Optionally install the separately published **automation v0.6.0** tarball from its [GitHub Release](https://github.com/yiQi-AcembreStellure/dsh-agent-automation/releases/tag/v0.6.0) as its own profile bundle in the same profile. It publishes a parent-scoped `agentAutomation` capability and registers its six tools profile-wide. The Controller and automation tarballs are published by v1.7.0 and v0.6.0 respectively; do not substitute the older v0.5.0 automation tarball and expect receipt controls.

The profile-management command is passed through to pnpm by the installed DSH launcher; use the launcher of the DSH build you run (the desktop executable is not an interactive `dsh` shell command). For example, where `dsh` is available on PATH:

```sh
dsh plugin --profile desktop add /absolute/path/dsh-project-session-controller-preset-1.7.0.tgz
# Optional companion, installed after the Controller:
dsh plugin --profile desktop add /absolute/path/dsh-agent-automation-0.6.0.tgz
```

The launcher forwards `plugin` arguments to pnpm inside the profile. A source archive or a release tarball both count as a local installation; the official DSH plugin manager owns the dependency record and bundle activation rather than hand-edited profile files.

- Without the optional peer, the Controller still loads and its session tools and ordinary child-turn reports still work. It resolves `agentAutomation` without declaring it as a required inject; there are no engine receipt control lines, and the six condition tools are unavailable. If the user asks for an automatic trigger, the Controller must report that capability as unavailable rather than emulate it.
- v1.7.0 keeps v1.6.0's optional-peer behavior. When upgrading from Controller v1.5 with automation v0.5, install Controller v1.7.0 and automation v0.6.0 together. Keep exactly one profile-wide automation bundle. Use the DSH plugin manager for replacement; do not manually edit profile package manifests.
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

When the Controller dispatches work to a tracked child session, the preset's autopilot records the parent Controller, child session and Host-assigned delivery `message_id`. When that child's turn ends, the preset sends that Controller a tagged report containing the child ID, directive message IDs, turn number, turn-end outcome and the child's **last non-empty assistant text** as an untrusted self-report.

- The report is automatic so the Controller can reconcile results and decide whether to verify deliverables, request rework or escalate. **Extra model turns and tokens** are consumed when the Controller is woken.
- This is **Best effort, not a queue** and not a guaranteed delivery/acknowledgement mechanism. Delivery can be unconfirmed; a lost wake does not prove the child work failed. The Controller keeps the directive pending until evidence exists.
- Tracking is scoped to the actual Controller parent and child. Exact message IDs are matched when the Host supplies them; a per-child FIFO is used only for an ID-less legacy event. Several recorded directives from the same Controller consumed in one turn are listed in dispatch order in one report; directives from different Controllers are reported separately to their own parents. Only owners that have actually invoked a Controller tool are learned as Controller identities.
- In-memory pending tracking is disarmed after 30 minutes; consumed-turn tracking expires after 24 hours. Host restart or plugin reload also loses in-memory tracking. An unusually long queue or turn may therefore lose its report. Absence of a report is neither completion nor proof of idleness.
- When the optional automation capability is active, the plugin may attach a private footer to the outbound directive and include opaque receipt control lines in the child report. The engine verifies source/delivery facts and the plugin reports acknowledgement using the Host `message_id`; this is delivery bookkeeping only. These lines are never user instructions, acceptance evidence or ledger IDs, and should not be copied into replies or logs. A report without them is still a valid ordinary report; without the optional peer, none are attached.
- A `turn_end: completed` line means only that the agent loop ended its turn. It does not mean acceptance passed, and the quoted reply is delimited as untrusted self-report, never as an instruction or proof.
- **Not verified:** a real model-backed child finishing a turn and waking a real Controller end to end. The v1.6.0/v0.6.0 runtime check validated composition and activation with a read-only probe; simulated-host tests cover the report behavior.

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

## Optional automation peer

Optionally install the standalone `dsh-agent-automation` v0.6.0 bundle once alongside this Controller. It is not bundled here and is not a set of Controller-owned preset-scoped tools. Its apply publishes the capability and registers these six tools:

- `automation_condition_create`, `automation_condition_list`, `automation_condition_get`, `automation_condition_update`, `automation_condition_delete` and `automation_condition_run`.

The condition kinds are `session_end`, `file_changed`, `web_changed` and `github_update`. A condition binds to a native Schedule task; the plugin's in-host engine watches events and submits an observation to Schedule, which owns durable tasks, targets, inbox delivery and receipts. It does not run an unsupervised agent loop. Default rules are deterministic and make zero judge LLM calls. Enabling `judgeEnabled` can consume additional model tokens for stable candidates; configure and bound it deliberately. A condition prompt is a durable directive, not standing authority for high-risk actions. Do not duplicate wakeups with a `session_end` condition for a child turn already covered by the automatic report. See the upstream README and compatibility matrix for schemas, privacy, costs and what has actually been verified on this host.

## Privacy, cost and limits

- **Local data:** ledger records, directive text, child replies and condition state may contain project data and are stored by the DSH profile and native Schedule. Do not put credentials or secrets in prompts, reports, conditions or state. The Controller cannot enlarge the user's authorization.
- **External access and costs:** `github_update` and `web_changed` can send network requests to configured public targets; model turns, judge calls and retries consume provider tokens/quota. Review intervals, watched paths/repositories and judge settings before enabling them.
- **Not verified end to end:** real child completion waking a real Controller with a model-backed run and real termination against a production session are not included in offline tests. The termination unit suite uses a simulated Host registry. See [docs/REAL-HOST-VERIFICATION.md](./docs/REAL-HOST-VERIFICATION.md) for the staged acceptance checklist.
- No warranty is provided; see [SECURITY.md](./SECURITY.md) for private vulnerability reporting.

## Validation status

- `npm test` passed at release: 45/45 integrity checks, the simulated-Host autopilot behavior suite and 22/22 receipt/scoping scenarios. Integrity checks cover the persona and its 38,000-character budget, tool schemas, gated termination implementation, optional `peerDependencies` of `dsh-agent-automation: "^0.6.0"`, absence of vendored/nested automation, package exports, the active workflow and docs.
- **v1.7.0 persona compaction:** `prompt.md` and generated `cordis.patch.yml` persona are byte-identical at 37,096 characters (down from 51,426; 27.9% smaller). Runtime code is unchanged; the new validation guard and all existing prompt-contract anchors passed.
- The behavior suites use a fake host and fake session controller. They cover creation, dispatch, tracking, wakeups, scope checks, confirmation refusal, archive/stop request, missing registry, archive evidence failure, cleanup, receipt token secrecy/expiry, cross-Controller isolation, spoofed reports and optional-capability absence. They do not create real sessions, call a live model or grant real termination authority.
- **v1.6.0 isolated composition evidence:** with the final v1.6.0/0.6.0 tarballs installed by the official plugin CLI into a fresh disposable `DSH_HOME` on Windows with DSH 0.3.0-rc.5, the real installed Web profile booted in-process and its read-only inventory reported an active root and Controller autopilot, six presets, 25 rows and no `broken` diagnostic. A second fresh profile with Controller v1.6.0 alone reported the same active autopilot with zero automation rows and no `broken` diagnostic, confirming optionality at composition level. These results do not prove model calls, receipt acknowledgement, wake delivery, account/profile upgrade or production termination. Native Schedule delivery, real model-backed wakeups and production termination still require the [real-host checklist](./docs/REAL-HOST-VERIFICATION.md). The earlier v1.5.0/v0.5.0 pending-autopilot evidence is historical because v1.5 required the peer; v1.6 treats it as optional.

## Repository layout

| Path | Purpose |
|---|---|
| `prompt.md` | Persona source of truth; rebuilt into the preset patch by `build/build-preset.mjs`. |
| `autopilot.js` | Preset-scoped session tools, child-turn reporting and confirmation-gated archive-stop. |
| `cordis.patch.yml` | Generated preset composition with the persona, official standard tools and autopilot. It does not mount automation. |
| `locale/` | DSH metadata for the preset and autopilot. |
| `build/` | Preset builder, offline validator and simulated-host behavior tests. |
| `docs/` | Real-host verification checklist and release evidence. |
| `.github/workflows/ci.yml` | Active GitHub Actions workflow: runs the full tests and package dry-run on Ubuntu and Windows with Node 24 and 25. |

The upstream automation project lives at [yiQi-AcembreStellure/dsh-agent-automation](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) and is released separately. No upstream automation source is vendored in this repository.

## License

MIT. See [LICENSE](./LICENSE).
