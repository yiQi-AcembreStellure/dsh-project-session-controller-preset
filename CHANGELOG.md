# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions use [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
