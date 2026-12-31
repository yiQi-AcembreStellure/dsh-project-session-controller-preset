# Changelog

All notable changes to this project are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [0.4.0] - 2027-01-01

First public release, derived from the privately developed v0.3.0 condition plugin.

### Added

- Standalone public DSH bundle named `dsh-agent-automation`, with MIT licensing, package metadata, bilingual documentation and community files.
- Scope-global `session/event` observation so the plugin also receives session events when mounted inside an Agent preset. Tools continue to register in the mounting scope.
- Regression assertion for the global subscription option.
- English and Chinese installation, activation-choice, warning and privacy documentation.

### Changed

- Renamed the package from the private `@local/dsh-agent-automation` name. The public bundle patch now uses the unscoped public package name.
- Packaged README/CHANGELOG/LICENSE metadata for standalone distribution.

### Compatibility

- Requires a DSH profile with native `schedule` and `llm` services; tested with DSH `0.3.0-rc.5`.
- State-file and judge-audit formats are unchanged from v0.3.0.
- The legacy v0.1 task-monitor API remains intentionally unsupported.
