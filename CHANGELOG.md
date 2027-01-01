# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions use [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.5.0] - 2027-01-01

Termination gate and standalone required automation peer.

### Added

- `session_terminate`, a separate high-risk session tool for stopping one exact existing session in the Controller's authorized project. It requires target-specific user confirmation, the same ID in `session_id` and `confirmed_session_id`, and a fresh project-scoped inventory. It refuses blank/self/archived/subagent/other-project targets and keyword or bulk requests.
- Termination delegates to the installed Host `workspaceRegistry.archiveSession(sessionId, { stopActivity: true })` and verifies durable `archivedSessionIds` membership before reporting `archived`. It requests cancellation of active work, retains history, and does not claim every worker has exited or delete workspace files.
- Simulated-host coverage for confirmation refusal, missing/unsafe targets, archive-stop request and evidence, registry absence, failure isolation and cleanup.

### Changed

- The preset autopilot now declares `agentAutomation` in its Cordis `inject`. The standalone `dsh-agent-automation` v0.5.0 plugin provides that capability; its absence leaves the autopilot row pending instead of silently degrading.
- Controller declares `dsh-agent-automation: "^0.5.0"` as a non-optional `peerDependencies` entry. Automation is no longer vendored, exported by `./automation`, or nested in `cordis.patch.yml`. Install the two separately published tarballs into the same profile, automation first.
- Persona and bilingual documentation clarify the required peer contract, standalone profile-wide automation tools, best-effort child report wakeups, exact termination gates and validation limits. Package version advances to 1.5.0.

### Security and limitations

- `session_terminate` is not enabled by standing low-risk automation authorization. A conditional instruction, watcher or child report cannot authorize terminating a named target without explicit user confirmation.
- Real model-backed report wakeups and termination against a real Host workspace are not verified by offline tests. Disposable-profile runtime composition is recorded in `docs/REAL-HOST-VERIFICATION.md`; production acceptance still requires the staged checklist.
- Upgrading from v1.4.0: do not keep its embedded automation active beside standalone automation v0.5.0. Replace the Controller bundle using the plugin manager and retain one profile-wide automation bundle.
## [1.4.0] - 2027-01-01

Second public release: bundled event-condition automation.

### Added

- Preset-scoped `project-session-automation` row and public `./automation` export, backed by the public MIT `dsh-agent-automation` v0.4.0 release copied under `vendor/` with pinned source hashes.
- Six `automation_condition_*` tools for bounded `session_end`, `file_changed`, `web_changed` and `github_update` watchers that submit observations to native Schedule; deterministic rules by default, optional per-condition LLM judge, persistent cursors/pending events and delivery retries owned by the upstream runtime.
- Persona rules for automatic low-risk watcher setup, durable condition prompts, judge token awareness, untrusted event data and keeping the high-risk confirmation gate.
- Fake-host bundle integration test through the public export and expanded offline distribution/privacy validation.

### Changed

- Public package version and release installation links advance to 1.4.0. Child-turn reporting remains the primary best-effort report for tracked directives; native conditions are separate triggers and must not duplicate that wakeup.
- Documentation covers automation tools, event kinds, cost/privacy, state limits and the standalone-versus-bundled activation choice.

### Security and limitations

- Do not install standalone `dsh-agent-automation` v0.4.0 alongside this preset: duplicate tool names and shared default state can conflict.
- Event observations can forward readable session/file/web/GitHub excerpts and start model turns. Optional judge mode sends bounded evidence to a configured provider and appends sensitive request/reply audit JSONL. Native delivery is not proof of execution or acceptance.
- Runtime verification confirms mount and active plugin rows in a disposable profile; real-provider judge behavior and end-to-end real-model Schedule delivery remain unverified.

## [1.3.0] - 2026-12-31

First public source release.

### Added

- `Project Session Controller` DSH agent preset with a complete, self-contained persona prompt.
- Preset-scoped `session_list`, `session_dispatch`, and `session_create` tools.
- Best-effort child-turn reports: a tracked child's last non-empty assistant text is sent back to the Controller through the host session-message channel and can wake a new Controller turn.
- Chinese and English plugin metadata, original icon, MIT license, offline validation and behavior tests.
- Public-release verification: release tarball installed into an isolated DSH 0.3.0-rc.5 profile; composed preset and runtime-active rows (`persona`, `tool-session-control`, `project-session-autopilot`) confirmed by a read-only in-process probe.

### Security and limitations

- Automatic reporting forwards model-generated text and may start additional model turns. Token usage and the privacy of forwarded content remain the user's responsibility.
- Directive tracking, wake and report delivery are in memory and best-effort. Reports are executor self-reports, not acceptance evidence or a delivery guarantee.
- Live end-to-end wake behavior has not been verified against a real model-backed child session. See the README and `docs/REAL-HOST-VERIFICATION.md`.
