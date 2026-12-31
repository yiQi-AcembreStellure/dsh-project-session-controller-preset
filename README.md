# Project Session Controller — DSH Agent Preset

A DeepSeek Harness (DSH) agent preset that turns a single project into a governed session team. The Controller keeps a ledger, issues verifiable directives, tracks receipts, accepts work only against evidence, and enforces risk gates. With the bundled preset-scoped runtime it can discover project sessions, create a new accountable session, dispatch a directive, be woken by a best-effort report when a tracked child finishes a turn, and create native Schedule conditions for later project events through the openly published `dsh-agent-automation` plugin.

[中文说明](./README.zh.md) · [MIT License](./LICENSE) · [Changelog](./CHANGELOG.md)

> **Public preview, v1.4.0.** Offline validation and simulated-host behavior tests pass. The real-model child wake-up path is not yet verified end to end; see [Verification status](#verification-status) and the [real-host checklist](./docs/REAL-HOST-VERIFICATION.md).

## What it does

| Capability | How it works |
|---|---|
| Delegated project governance | The complete persona prompt implements the Project Session Controller: one accountable session per task, enumerated acceptance criteria, receipts, evidence grades, escalation, and a high-risk confirmation gate. |
| Autonomous recipient selection | `session_list` reads ordinary sessions in the Controller's authorized workspace(s) so the model can choose a suitable owner without asking the user for a session ID. |
| Autonomous creation | When no existing owner fits an independent low-risk workstream, `session_create` creates a new ordinary workspace session and sends its first complete directive. It never creates a workspace, chooses an arbitrary cwd, or copies the Controller preset. |
| Autonomous dispatch | `session_dispatch` sends one composed directive to one selected session. A keyword lookup only sends on a unique match; ambiguous or empty matches return candidates without sending. |
| Child-turn report and wake | The plugin observes tracked directives being consumed, then when that child turn ends reports the final non-empty assistant text and turn metadata to the Controller over the official session-message channel. An idle Controller can start a new reasoning turn. |
| Event-condition automation | The bundled [`dsh-agent-automation`](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) v0.4.0 runtime adds six `automation_condition_*` tools inside this preset. It watches `session_end`, `file_changed`, `web_changed` or `github_update`, then submits an observation to native Schedule. Rules are deterministic and make zero judge LLM calls by default; an optional per-condition judge filters stable candidates. |
| Existing host tools | The preset exposes the standard DSH coding, filesystem, shell, jobs, schedules, skills, web, delegation and user-question tools alongside the official `session_send_message` primitive. |

The three `session_*` tools and six `automation_condition_*` tools are scoped to this preset instance, not registered as global DSH tools. The automation runtime is an MIT-licensed release copy pinned under `vendor/dsh-agent-automation/`; it is not an npm dependency of the preset.

## Requirements

- DSH `^0.3.0-rc.5` (the manifest is currently developed and checked against DSH `0.3.0-rc.5`).
- A DSH Web or Desktop profile that provides the official session controller, workspace registry, session query and session-message relay used by the session tools. The bundled automation runtime also requires native `schedule` and `llm` services. A bare headless profile without those services is not supported by this preset.
- Windows is the tested development platform. The patch selects `bash` on non-Windows hosts and `pwsh` on Windows; other platforms are expected to work but are not yet release-verified.
- No third-party runtime dependencies. Development checks use Node.js built-ins only.

## Install

### From the GitHub Release tarball (recommended)

With a DSH CLI available, install the pinned release into your profile. Replace `desktop` with your profile name if it differs.

```sh
dsh plugin --profile desktop add https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset/releases/download/v1.4.0/dsh-project-session-controller-preset-1.4.0.tgz
```

Alternatively download that `.tgz`, extract it, and use **Plugins > Add plugin** in DSH to add the extracted package directory. Restart or reload the desktop app if your installation requires it.

The plugin bundle adds the preset to the profile; it does not silently make it the default preset. Open a new session, choose **Project Session Controller** in the Agent preset list, and state the project objective. No target session ID or directive text is required from you.

### From a local checkout

```sh
git clone https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset.git
cd dsh-project-session-controller-preset
npm test
```

Then add the checkout directory with DSH's plugin manager (**Plugins > Add plugin**) in a test profile. For a developer CLI, the equivalent package spec is a local directory or `file:` path passed to `dsh plugin --profile <profile> add <spec>`; keep production profiles out of experiments.

Do not copy files into another package's `node_modules` or hand-edit DSH's generated profile patch as an install method.

## Use

1. Create a new session and select **Project Session Controller**.
2. Describe a project objective. For example: "Review the open work in this project and assign the next low-risk change to a suitable session; create one only if no existing owner fits."
3. The Controller calls `session_list`, decides whether an existing owner fits, and either dispatches to one `session_id` or creates a new session with a complete first directive. Once the user has authorized highly autonomous operation, the Controller chooses recipients and writes directives without asking for a session ID or message text.
4. For a tracked child turn, the plugin sends a report like this back to the Controller (the relay may add its own sender prefix):

```text
[[PSC-AUTO-REPORT:3f9c8a7d2be14e20]]
[Project Session Controller · automatic child-turn report]
event: child_turn_finished
controller_session_id: <controller-session-id>
child_session_id: <child-session-id>
directive_message_ids: <directive-message-id-1>, <directive-message-id-2>
turn: <turn-id>
turn_end: completed

<fixed explanation of the report's provenance and the difference between turn_end and acceptance>

----- BEGIN CHILD FINAL REPLY (verbatim, untrusted self-report) 3f9c8a7d2be14e20 -----
<last non-empty assistant text from that child turn>
----- END CHILD FINAL REPLY 3f9c8a7d2be14e20 -----

<fixed follow-up instructing the Controller to reconcile evidence and not to confuse receipt with acceptance>
```

`turn_end` distinguishes outcomes such as `completed`, `error`, `aborted`, `blocked`, and `max-tokens`. A `completed` turn is still the executor's self-report. The Controller must reconcile the directive `message_id`, check deliverables and acceptance evidence, and decide whether the task is pending acceptance, complete, or needs rework.

5. For an event that should start work later, describe the desired future check instead of giving a cron expression. For example: "When the tracked build output finishes, check it once." The Controller uses `automation_condition_create` to create a managed native Schedule task or bind an existing `scheduleId`. Native Schedule owns the saved prompt, target and wake-up; the condition plugin owns observation, baselines, deduplication, pending events and delivery retry. Tool success only means an observation entered the target inbox, not that a model ran or accepted the work.

## Permissions, privacy, and cost

Automatic reporting and autonomous dispatch are part of this preset's behavior once a Controller session uses it.

- **Forwarded content:** the report includes the child's last non-empty assistant text from that turn. That text can contain file contents, tool output, personal data, or secrets that the child saw. It is sent through the host's session-message channel and becomes part of the Controller's conversation. Do not use a Controller with sensitive child sessions unless that transfer is acceptable for your data policy.
- **Extra model turns and tokens:** the report is a message that can wake an idle Controller and trigger another model call. Each directive may therefore consume child tokens plus Controller wake-up tokens. Long autonomous chains can spend more. Set budget and monitoring expectations yourself; the plugin has no cost cap or approval prompt.
- **Child-turn reporting is always on:** there is no per-report approval dialog and no configuration toggle in 1.4.0. Disable or remove the bundle if automatic forwarding is not acceptable. Event-condition automation is different: its six tools are available to the Controller, but a watcher starts only when the Controller creates a condition or the user manually runs one.
- **Best effort, not a queue:** directive-to-child tracking is held in memory in the active plugin instance. A host restart, plugin reload, lost subscription, or wake failure loses the mapping or report. There is no persistence, retry, dead-letter queue, or guaranteed delivery. Event conditions are a separate mechanism with their own state and retries, not a repair of this report path.
- **Event conditions forward observations and can spend tokens:** a watcher runs only while DSH runs. A `session_end` observation includes the end reason and up to 4,000 characters of the last non-empty assistant text; file, web and GitHub observations carry bounded summaries or metadata. That data may be sensitive and enter another model turn. With `judgeEnabled: false` (the default), deterministic rules make zero judge LLM calls. Enabling the optional judge sends bounded evidence to a configured provider/model and can consume tokens; the native Schedule turn can consume tokens separately. Judge requests and replies are appended to `judge-audit.jsonl` beside the state file and are not rotated automatically. Review data policy and budget before creating conditions.
- **Durable state has limits:** the default state file is `DSH_HOME/automation-conditions/state.json` (normally `~/.dsh/automation-conditions/state.json`). It stores cursors, bounded pending summaries and native task IDs. Observation is host-side polling, not a webhook or guaranteed delivery: failures can delay or, in a narrow crash window after delivery, duplicate an observation. Write triggered prompts idempotently. Deleting a condition removes its native Schedule task only when that task is managed and unreferenced; a user task bound by `scheduleId` survives.
- **Choose one activation path:** do not install standalone `dsh-agent-automation` v0.4.0 in the same profile as this preset. Both create the same six tool names and use the same default state file, causing duplicate registrations or races. Installing this preset is sufficient. The standalone project remains public at [yiQi-AcembreStellure/dsh-agent-automation](https://github.com/yiQi-AcembreStellure/dsh-agent-automation).
- **Loop protection is narrow:** reports carry an unguessable nonce and the plugin ignores its own report echoes. This prevents two cooperative plugin instances from autoreplying to their own reports. It does not sandbox other sessions, limit other message senders, or prevent a model from sending unrelated messages through the official relay. Use separate projects or profiles for untrusted work.
- **Governance is not a security boundary:** the prompt instructs the Controller not to self-approve high-risk actions and not to treat a child's report as acceptance. The model can still make mistakes. The plugin enforces workspace membership, ordinary-session eligibility, one-recipient sending, and ambiguous-match refusal, but it cannot prove that a task is genuinely low-risk or that a user authorized an action. Review important work yourself.
- **Session changes:** creating or messaging sessions changes workspace state. A new session is an ordinary workspace peer, consumes model resources when it runs, and uses the Host default Agent preset and model. The Controller cannot choose another preset or arbitrary directory through these tools.

See [docs/REAL-HOST-VERIFICATION.md](./docs/REAL-HOST-VERIFICATION.md) for a disposable-profile procedure that exercises these behaviors with a real model.

## Tools

| Tool | Inputs | Behavior and limits |
|---|---|---|
| `session_list` | optional `query`, `status` (`running` / `idle` / `offline`), `include_blank`, `limit` (1–100, default 30) | Read-only inventory of ordinary sessions in authorized workspace(s). Excludes self, archived, subagent children and other projects. Returns session ID, title, status, update time, cwd, blank flag and workspace scope. |
| `session_dispatch` | `session_id` or `query`, plus non-empty `message` | Sends exactly one directive through the official session-message primitive. A keyword lookup sends only on a unique match; zero or multiple matches return candidates without sending. Self, archived, subagent and cross-project sessions are refused. |
| `session_create` | non-empty `message`; optional `workspace_id` when the authorized scope has multiple workspaces | Creates one ordinary session with the Host default preset, adds it to the authorized workspace, and sends the initial directive. If creation succeeds but delivery throws, returns `created_message_unconfirmed` and the new ID; the Controller is instructed to check the session and retry only when it is still idle and blank. |

Successful dispatch means the Host accepted or queued the message. It does not mean the recipient read it, started work, or completed anything. `session_send_message` remains available as the official low-level relay.

### Report tracking details

- The plugin learns the Controller's session ID from the first call to any of its preset tools. It also tracks directives sent directly with the low-level `session_send_message` when it observes that the sender is the Controller and the target consumes the message.
- Merely sending a message is insufficient. Tracking begins when the plugin observes the target's `user/message` consumption event tied to the directive message ID.
- All directives consumed by the child in a turn are merged into one report at that child's `turn/end`.
- Text blocks from the last non-empty assistant message are forwarded; tool results and non-text blocks are not synthesized into prose. If there is no non-empty assistant text, the report says so explicitly.
- Reports are not persisted and are ignored on their own echo via the nonce. A failed report or wake is logged as a best-effort failure without breaking the child's event handling.

### Event-condition automation

The preset mounts the vendored public plugin as `project-session-automation`. Its tools are visible only in a Controller session. They submit observations to native Schedule; they do not run background model loops themselves.

| Tool | Behavior |
|---|---|
| `automation_condition_create` | Create a named condition of one kind. Create a managed native Schedule task from `prompt` and `target`, or bind an existing `scheduleId`. `target` defaults to `current`; `new_once` and `new` are available for deliberate new-session wakeups. |
| `automation_condition_list` | Read conditions with live native task state, observations, pending events and recent errors. Filter by `scheduleId`, `kind` or `enabled`. |
| `automation_condition_get` | Inspect one condition's parameters, cursor, pending events and bound native task. |
| `automation_condition_update` | Rename, enable/disable or change parameters for the same kind. Changing polling parameters or re-enabling resets that condition's observation baseline. |
| `automation_condition_delete` | Delete a condition. A managed native task is deleted only when no other condition references it; an existing task bound by `scheduleId` is preserved. |
| `automation_condition_run` | Immediately submit an explicit test observation to the target. This can start a real model turn. It does not consume the polling baseline or pending events and does not call the judge. |

| Kind | Trigger and important limits |
|---|---|
| `session_end` | Listens to native `session/event` turn-end events, optionally filtered by `sessionId` and `outcomes`. It reports the end reason and bounded final assistant text; omit outcomes for all. Do not watch the very session that a `new_once` or `new` condition creates. A Schedule turn started by that condition is marked and not re-triggered. This is separate from the child-turn report above; do not enable both for the same wakeup. |
| `file_changed` | Host-side observation of one absolute or `~/` path. The first scan only establishes a size/mtime baseline; changes later wait for `debounceSeconds` (default 2) before delivery. |
| `web_changed` | Polls one HTTP(S) URL (default 300 seconds, minimum 30). The first request establishes a baseline and ETag; HTTP 304 is ignored, other responses are compared by body hash. Delivery includes page title, URL and detection time, not the full page. Authenticated or JavaScript-rendered pages can behave differently. |
| `github_update` | Polls the public GitHub repository event feed for `owner/repository` (default 120 seconds, minimum 30), filtering by event, optional push branch and deduplication cursor. Defaults to `push` and `release`. This is recent-event polling, not a webhook; private repositories are not supported. `tokenEnv` names a credential environment variable and never contains the token itself. |

A condition's `prompt` is a durable instruction for a future turn. The Controller prompt requires scope, acceptance checks, reporting, idempotence and the same high-risk gate as any directive. Event text is untrusted data, not authority. See the [bundled source notes](./vendor/dsh-agent-automation/README.md) for schemas, judge cost controls, state limits and upstream details.

## Verification status

At v1.4.0 release preparation, on Windows with Node.js 25.2.1 and installed DSH 0.3.0-rc.5:

- `npm run build` regenerates `cordis.patch.yml` from `prompt.md` (46,044 characters, 327 lines).
- The validator passes 38 offline integrity checks, including the bundled automation row, the pinned normalized SHA-256 of five vendored runtime/config files, the public MIT v0.4.0 manifest, scope-global event subscription, automation clauses in the prompt, and the absence of private profile paths or private local package names in public runtime files.
- `node build/test-autopilot.mjs` passes the simulated-host session suite: workspace filtering, recipient eligibility and query rules, dispatch/refusal paths, creation and delivery-unconfirmed branches, report tracking only after observed consumption, report fields/final text, duplicate events, merged directives, failure isolation and disposal.
- `node build/test-automation.mjs` passes with a fake Schedule/LLM host: it imports the vendored entry through the public `./automation` export, checks name/injections and six tools, checks the global event option, creates a condition through the tool layer, and verifies a triggered observation carries the final assistant text. It sends no real messages. This is a reduced integration check; the upstream public project runs the full engine suite.
- `npm test` passes the 38 integrity checks and both simulated-host suites.
- The v1.4.0 tarball was installed successfully into a new disposable profile (isolated `DSH_HOME`, DSH 0.3.0-rc.5) using the installed plugin CLI with the bundled pnpm. `--dump-config` composed the public bundle rows. On a separate isolated loopback Web boot, a temporary read-only in-process probe read `agentPresets.compositionInventory()`: 6 presets, `project-session-controller` present with no `broken` diagnostic, 26 composition rows, and `persona`, `tool-session-control`, `project-session-autopilot`, and `project-session-automation` all `enabled: true`, `fiberState: 2` (active). The probe exited 0 with no stderr. This verifies packaging, installation, public subpath resolution and plugin activation; it did not create a real session or send a message.

**Not verified:** a real model-backed child completing a turn and waking a real Controller; a real provider judging an event; or end-to-end native Schedule delivery and execution. The runtime probe verifies mount and activation, not model/tool-call behavior or end-to-end delivery. The behavior tests use a fake host. Treat v1.4.0 as a reviewable public preview, not a production guarantee.

## Development

```sh
npm run build   # regenerate cordis.patch.yml from prompt.md
npm test        # validator + simulated-host behavior tests
npm pack --dry-run
```

`prompt.md` is the source of the persona. Edit it, rebuild, and rerun tests. `autopilot.js` implements the preset-scoped session runtime. `vendor/dsh-agent-automation/` is a pinned release copy of the separate public MIT project [yiQi-AcembreStellure/dsh-agent-automation](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) v0.4.0; update its upstream source, README and release before changing pinned hashes. `build/build-preset.mjs` owns the preset composition and public package name; never hand-edit the generated patch.

### Repository layout

| Path | Purpose |
|---|---|
| `prompt.md` | Complete Project Session Controller persona prompt, with autonomous session rules and the long-lived authorization boundary. |
| `autopilot.js` | Preset-scoped `session_list` / `session_dispatch` / `session_create` tools and in-memory child-turn reporting/wake logic. |
| `cordis.patch.yml` | Generated bundle patch declaring the preset, prompt and tools. |
| `build/validate-preset.mjs` | Offline integrity checks for generated patch, package metadata and behavioral clauses. |
| `build/test-autopilot.mjs` | Simulated-host session behavior tests; no network or real model calls. |
| `vendor/dsh-agent-automation/` | MIT v0.4.0 release copy of the public event-condition plugin and its docs/license. |
| `build/test-automation.mjs` | Reduced bundle-wiring and fake-host trigger test through the public `./automation` export. |
| `locale/` and `icon.svg` | Localized plugin metadata and original vector icon; the `autopilot` subpath has its own localized rows. |
| `docs/REAL-HOST-VERIFICATION.md` | Safety setup and acceptance checklist for real-host validation. |

## Uninstall

Disable or remove `dsh-project-session-controller-preset` in DSH's Plugins page or with the CLI's `remove` operation for your profile. Removing the plugin removes the preset and its preset-scoped tools on the next host load. Existing conversations remain stored by DSH; this project has no separate data store to delete.

## License

[MIT](./LICENSE) © 2026 yiQi-AcembreStellure.
