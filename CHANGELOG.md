# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions use [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
