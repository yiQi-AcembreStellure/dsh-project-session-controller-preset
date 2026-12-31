# Contributing

Thank you for considering a contribution.

1. Open an issue first for behavior changes or new tools so the scope can be discussed.
2. Fork the repository, create a topic branch, and keep the change focused.
3. Edit `prompt.md` or `autopilot.js`; if you change the preset composition or package name, also update `build/build-preset.mjs`.
4. Run `npm test`. Regenerate `cordis.patch.yml` with `npm run build` after changing `prompt.md` or the builder, then run `npm test` again.
5. If you change reporting, session messages, or the host API contract, update `build/test-autopilot.mjs`, `build/validate-preset.mjs`, and the real-host checklist. State clearly which checks were offline-only.
6. GitHub Actions is optional. The workflow is kept as `ci/github-actions.yml` because publishing it under `.github/workflows` requires a GitHub token with the `workflow` scope. Copy it to `.github/workflows/ci.yml` from an appropriately authorized checkout to enable CI.
7. Keep user data out of commits. Never include API keys, real session transcripts, personal paths, or provider credentials in issues or pull requests.

By contributing you agree that your contribution is licensed under the MIT License.

