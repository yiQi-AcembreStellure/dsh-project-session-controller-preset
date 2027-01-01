# Contributing

Thank you for considering a contribution.

1. Open an issue first for behavior changes or new tools so the scope can be discussed.
2. Fork the repository, create a topic branch, and keep the change focused.
3. Edit `prompt.md` or `autopilot.js`; if you change the preset composition or package name, also update `build/build-preset.mjs`.
4. Run `npm test`. Regenerate `cordis.patch.yml` with `npm run build` after changing `prompt.md` or the builder, then run `npm test` again.
5. If you change reporting, session messages, or the host API contract, update `build/test-autopilot.mjs`, `build/validate-preset.mjs`, and the real-host checklist. State clearly which checks were offline-only.
6. GitHub Actions is active at `.github/workflows/ci.yml` and runs `npm test` plus `npm pack --dry-run` on Ubuntu and Windows with Node 24 and 25. Changes that add required files or alter docs checked by `build/validate-preset.mjs` must update that validator and the workflow together.
7. Keep user data out of commits. Never include API keys, real session transcripts, personal paths, or provider credentials in issues or pull requests.

By contributing you agree that your contribution is licensed under the MIT License.

