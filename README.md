# Project Session Controller — DSH Agent Preset

A DeepSeek Harness (DSH) agent preset that turns a single project into a governed session team. The Controller keeps a ledger, issues verifiable directives, tracks receipts, accepts work only against evidence, and enforces risk gates. With the bundled preset-scoped runtime it can discover project sessions, create a new accountable session, dispatch a directive, and be woken by a best-effort report when a tracked child finishes a turn.

[中文说明](./README.zh.md) · [MIT License](./LICENSE) · [Changelog](./CHANGELOG.md)

> **Public preview, v1.3.0.** Offline validation and simulated-host behavior tests pass. The real-model child wake-up path is not yet verified end to end; see [Verification status](#verification-status) and the [real-host checklist](./docs/REAL-HOST-VERIFICATION.md).

## What it does

| Capability | How it works |
|---|---|
| Delegated project governance | The complete persona prompt implements the Project Session Controller: one accountable session per task, enumerated acceptance criteria, receipts, evidence grades, escalation, and a high-risk confirmation gate. |
| Autonomous recipient selection | `session_list` reads ordinary sessions in the Controller's authorized workspace(s) so the model can choose a suitable owner without asking the user for a session ID. |
| Autonomous creation | When no existing owner fits an independent low-risk workstream, `session_create` creates a new ordinary workspace session and sends its first complete directive. It never creates a workspace, chooses an arbitrary cwd, or copies the Controller preset. |
| Autonomous dispatch | `session_dispatch` sends one composed directive to one selected session. A keyword lookup only sends on a unique match; ambiguous or empty matches return candidates without sending. |
| Child-turn report and wake | The plugin observes tracked directives being consumed, then when that child turn ends reports the final non-empty assistant text and turn metadata to the Controller over the official session-message channel. An idle Controller can start a new reasoning turn. |
| Existing host tools | The preset exposes the standard DSH coding, filesystem, shell, jobs, schedules, skills, web, delegation and user-question tools alongside the official `session_send_message` primitive. |

The three additional tools are scoped to this preset instance, not registered as global DSH tools.

## Requirements

- DSH `^0.3.0-rc.5` (the manifest is currently developed and checked against DSH `0.3.0-rc.5`).
- A DSH Web or Desktop profile that provides the official session controller, workspace registry, session query and session-message relay used by the bundled runtime. A bare headless profile without those services is not supported by this preset.
- Windows is the tested development platform. The patch selects `bash` on non-Windows hosts and `pwsh` on Windows; other platforms are expected to work but are not yet release-verified.
- No third-party runtime dependencies. Development checks use Node.js built-ins only.

## Install

### From the GitHub Release tarball (recommended)

With a DSH CLI available, install the pinned release into your profile. Replace `desktop` with your profile name if it differs.

```sh
dsh plugin --profile desktop add https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset/releases/download/v1.3.0/dsh-project-session-controller-preset-1.3.0.tgz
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
3. The Controller calls `session_list`, decides whether an existing owner fits, and either dispatches to one `session_id` or creates a new session with a complete first directive.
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

## Permissions, privacy, and cost

Automatic reporting and autonomous dispatch are part of this preset's behavior once a Controller session uses it.

- **Forwarded content:** the report includes the child's last non-empty assistant text from that turn. That text can contain file contents, tool output, personal data, or secrets that the child saw. It is sent through the host's session-message channel and becomes part of the Controller's conversation. Do not use a Controller with sensitive child sessions unless that transfer is acceptable for your data policy.
- **Extra model turns and tokens:** the report is a message that can wake an idle Controller and trigger another model call. Each directive may therefore consume child tokens plus Controller wake-up tokens. Long autonomous chains can spend more. Set budget and monitoring expectations yourself; the plugin has no cost cap or approval prompt.
- **Always on in this preset:** there is no per-report approval dialog and no configuration toggle in 1.3.0. Disable or remove the bundle if automatic forwarding is not acceptable.
- **Best effort, not a queue:** directive-to-child tracking is held in memory in the active plugin instance. A host restart, plugin reload, lost subscription, or wake failure loses the mapping or report. There is no persistence, retry, dead-letter queue, or guaranteed delivery.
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

## Verification status

At v1.3.0 release preparation, on Windows with Node.js 25.2.1 and installed DSH 0.3.0-rc.5:

- `npm run build` regenerates `cordis.patch.yml` from `prompt.md` (41,487 characters).
- `node build/validate-preset.mjs` verifies the persona matches the prompt, the public package name and preset wiring are present, the enablement boundaries and risk-gate text remain in place, and package/metadata resources exist.
- `node build/test-autopilot.mjs` passes the simulated-host suite: authorization and workspace filtering, self/excluded session rejection, status/title/time presentation, blank sessions, query matching, sorting/truncation, dispatch acceptance and refusals, creation and delivery-unconfirmed paths, automatic reporting only after observed consumption, report fields/final text, duplicate events, merged directives, error/max-token/aborted/blocked/no-text outcomes, echo suppression, wake failure isolation/recovery, and disposal of tools and listeners.

- `npm test` passes 31 offline integrity checks and the simulated-host behavior suite.
- The v1.3.0 tarball was installed successfully into a new disposable profile (isolated `DSH_HOME`, DSH 0.3.0-rc.5) using the installed plugin CLI with the bundled pnpm. `--dump-config` composed the public bundle rows. On a separate isolated loopback Web boot, a temporary read-only in-process probe read `agentPresets.compositionInventory()`: 6 presets, `project-session-controller` present with no `broken` diagnostic, 25 composition rows, and `persona`, `tool-session-control`, and `project-session-autopilot` all `enabled: true`, `fiberState: 2` (active). The probe exited 0 with no stderr. This verifies installation, public subpath resolution and plugin activation; it created no real session and sent no message.

**Not verified:** a real model-backed child completing a turn and waking a real Controller. The runtime probe verifies mount and activation, not model/tool-call behavior or end-to-end delivery. The behavior tests use a fake host; they do not create real sessions or deliver real messages. Treat v1.3.0 as a reviewable public preview, not a production guarantee.

## Development

```sh
npm run build   # regenerate cordis.patch.yml from prompt.md
npm test        # validator + simulated-host behavior tests
npm pack --dry-run
```

`prompt.md` is the source of the persona. Edit it, rebuild, and rerun tests. `autopilot.js` implements the preset-scoped runtime and should be changed together with tests when tool behavior or host event handling changes. `build/build-preset.mjs` owns the preset composition and public package name; never hand-edit the generated patch.

### Repository layout

| Path | Purpose |
|---|---|
| `prompt.md` | Complete Project Session Controller persona prompt, with autonomous session rules and the long-lived authorization boundary. |
| `autopilot.js` | Preset-scoped `session_list` / `session_dispatch` / `session_create` tools and in-memory child-turn reporting/wake logic. |
| `cordis.patch.yml` | Generated bundle patch declaring the preset, prompt and tools. |
| `build/validate-preset.mjs` | Offline integrity checks for generated patch, package metadata and behavioral clauses. |
| `build/test-autopilot.mjs` | Simulated-host behavior tests; no network or real model calls. |
| `locale/` and `icon.svg` | Localized plugin metadata and original vector icon; the `autopilot` subpath has its own localized rows. |
| `docs/REAL-HOST-VERIFICATION.md` | Safety setup and acceptance checklist for real-host validation. |

## Uninstall

Disable or remove `dsh-project-session-controller-preset` in DSH's Plugins page or with the CLI's `remove` operation for your profile. Removing the plugin removes the preset and its preset-scoped tools on the next host load. Existing conversations remain stored by DSH; this project has no separate data store to delete.

## License

[MIT](./LICENSE) © 2026 yiQi-AcembreStellure.
