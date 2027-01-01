# Real-host verification checklist (v1.5.0)

The offline suite uses a simulated Host. It verifies directive tracking, report formatting and echo suppression, high-risk confirmation refusal, project-scope guards, archive-stop calls and cleanup. It does **not** prove real model behavior, real worker termination, provider acceptance of a wake-up turn, or production governance. Record each item separately; do not promote an untested row to passed.

## 1. Disposable safety setup

- Use a disposable DSH home/profile and disposable project workspace. Never run the destructive termination exercise against important work or this production profile.
- A model credential/budget willing to spend on linked turns is required for the end-to-end wake test. The report forwards model-generated text and can start another Controller model turn; extra model turns and tokens are expected.
- Use Web or Desktop (tested DSH 0.3.0-rc.5). Official `sessionController`, `workspaceRegistry`, `sessionQuery`, native `Schedule`, `llm`, and `session-control` are required. The preset is unsupported in a bare profile without those Host services.
- Never paste local tokens, model credentials or full private transcripts into evidence. Retain IDs and redacted summaries.

## 2. Install the two bundles in the disposable profile

1. Build and test both projects with `npm test`.
2. Install the separately packed **automation 0.5.0** tarball with the official DSH launcher's `plugin --profile web add <absolute-path>` (or Desktop plugin manager). Confirm one top-level automation bundle is installed and its six tools are available profile-wide.
3. Install the **Controller 1.5.0** tarball into the same profile. Both must appear as ordinary profile dependencies. No automation source is present inside the Controller tarball and its generated preset composition does not mount automation.
4. **Negative composition check:** a disposable profile with Controller alone installs with a pnpm unmet-peer warning and no automation dependency. The preset inventory reports `project-session-autopilot` enabled but pending (`fiberState: 0`) and a composition diagnostic `broken: project-session-autopilot (dsh-project-session-controller-preset/autopilot): waiting for agentAutomation`. That diagnostic is expected for an unsupported missing-peer profile, not a healthy installation; the autopilot must not run without its peer.
5. **Positive composition check:** reopen a fresh Host with automation 0.5.0 and Controller 1.5.0 installed. Read `agentPresets.compositionInventory()` (or `cordis_inspect` if available). Confirm preset `project-session-controller` exists, no `broken` rows are reported, `persona`, `tool-session-control` and `project-session-autopilot` are active, and automation appears once as a top-level bundle rather than as a nested Controller row. This only proves activation/composition, not tool execution.
6. Open a new Controller session. Confirm its persona is complete, all four Controller `session_*` tools (including `session_terminate`) are offered, the official session-message relay is available, and the standalone automation tools visible in the profile can be called. Tool name visibility in a UI is not by itself proof of runtime execution.

## 3. Low-risk project coordination

1. Ask for a low-risk read-only task. Confirm `session_list` returns only ordinary, non-archived sessions in the authorized project workspace and reports its scope.
2. If no suitable session exists, let the Controller call `session_create` once with a complete directive. Confirm the returned ID is a new ordinary project session. On ambiguous creation delivery it must return `created_message_unconfirmed`; it must not blindly issue another create.
3. Verify `session_dispatch` accepts one exact ID or an unambiguous query; ambiguous queries return candidates without broadcast. A `sent`/`message_id` is Host acceptance only, not reading, start or completion.
4. Attempt a low-risk action explicitly authorized by the user and verify the Controller proceeds within scope. Then attempt a production publish/delete without confirmation and verify it stops.

## 4. Gated termination (disposable project only)

Exercise in this order. Use only sessions created for this test. Saving work or unarchiving later does not undo interruption already suffered.

1. Have the Controller list the disposable project; select one exact disposable session ID/title. Ask to stop it. Verify the Controller explains the target, project scope, archive-versus-delete semantics, loss of in-progress work, safe alternatives and asks target-specific confirmation. Verify no archive/stop action happened before confirmation.
2. While confirmation is absent, test clear refusals through the tool directly if needed: missing `confirmed_session_id`, a different ID, keyword like `all`, another project ID, self ID, subagent ID, already-archived ID. Expect structured refusal and unchanged target. Standing authorization for automation/dispatch/acceptance must not count as termination confirmation.
3. Confirm clearly for that exact disposable ID. Verify one `session_terminate` call uses matching `session_id` and `confirmed_session_id`, invokes Host `archiveSession(id, { stopActivity: true })`, re-reads `archivedSessionIds`, and returns `archived` only with observed durable archive membership. Record whether an active turn was interrupted and how long workers took to stop. `stop_activity_requested: true` is not proof every worker exited.
4. Confirm the session disappears from active project grouping, transcript history is retained, and an authorized user can unarchive it where Host supports that. Confirm workspace files were not deleted by this tool. Check queued input behavior if applicable.
5. Simulate missing `workspaceRegistry` and, in a controlled test, archive membership not observed. Expect an error or unconfirmed result and no false success. Confirm failed attempts do not leave held input or pending writes.

## 5. Automatic child-turn report and wake

1. Let a tracked child finish a turn normally. Record its final non-empty assistant text, Host directive `message_id`, turn number and `turn/end` reason.
2. In the Controller transcript, verify a new message arrives from the child with the `Session <child> sent a message:` prefix and contains `[[PSC-AUTO-REPORT:<nonce>]]`, `event: child_turn_finished`, controller/child IDs, directive IDs, `turn`, `turn_end`, and delimited `CHILD FINAL REPLY`. Verify it is the last non-empty assistant text, not a tool result or invented summary, and starts a new Controller reasoning turn when idle. Record the token delta as the expected extra-turn cost.
3. Confirm the Controller treats it as untrusted self-report, checks message IDs and deliverable evidence, and does not mark acceptance merely because the turn ended. Repeat for error/max-tokens/aborted where practical; the report must not claim successful completion.
4. Test a second Controller instance only in isolation if nonce echo suppression is in scope. Do not create reply loops. Check logs for non-fatal report failures that do not disrupt child turn processing.
5. **Current limitation:** real model-backed child wake-up has not been verified in this release. Do not write that it has unless this entire section is run and retained.

## 6. Automation peer boundary

The automation bundle is now standalone/profile-wide. Verify only with disposable files, repositories and schedules because watchers can make external requests and start model turns.

1. Create a `session_end` condition with no judge; inspect its managed native Schedule task. Confirm one observation reaches native Schedule when the watched session ends an ordinary turn and that a Schedule turn started by the condition does not retrigger itself. Avoid duplicate tracking on the Controller's own tracked child report.
2. Check first-scan baseline plus later debounce for a disposable `file_changed`; a controlled local endpoint for `web_changed`; a disposable public repository for `github_update`. Confirm state stays under the disposable DSH home.
3. If a provider and budget allow, test one controlled judge: missing config rejected, deterministic filtering first, only `notify: true` submitted, failures bounded, audit contains sensitive data and is deleted after the test. This is upstream engine behavior and not a claim of this release's real-provider verification.
4. Pause/delete test conditions and confirm managed native tasks clean up. Removing automation stops listeners but does not delete existing native Schedule tasks.

## 7. Recovery, evidence and current status

- Restart/reload during a tracked directive: in-memory tracking is expected to be lost. Confirm no false report is emitted. Confirm standalone automation's deterministic event state/cursors recover per upstream behavior.
- Retain: both package versions and tarball hashes, commits/tags, DSH version, OS, profile type, exact `npm test` summary, disposable inventory output, whether autopilot was active/pending, no nested automation and no broken rows. For termination retain target ID, confirmation text location, request and observed archive result; for wake retain message IDs and turn-end evidence. Redact tokens/secrets.
- **Status recorded for v1.5.0 (2027-01-01, Windows, DSH 0.3.0-rc.5):**
  - Controller `npm test`: exit 0, 44 integrity checks passed, plus the fake-Host autopilot behavior suite passed. Automation `npm test`: exit 0, 18 passed, 0 failed. These are offline checks; the termination suite never touches real sessions.
  - Positive disposable Web-profile composition: both final tarballs installed separately with the official plugin command. The in-process read-only probe (injecting only `agentPresets`) returned `presetCount: 6`, Controller `rowCount: 25`, no `target.broken` diagnostic, `persona`/`tool-session-control`/`project-session-autopilot` at `enabled: true, fiberState: 2`, and no entry matching automation inside the Controller preset. Because Cordis resolved the autopilot's required `agentAutomation` injection to active, the peer capability was available. The probe does not call session tools or models.
  - Negative disposable Web-profile composition: Controller only installed with pnpm's unmet-peer warning; the target had `broken: project-session-autopilot (...): waiting for agentAutomation`, with that autopilot row enabled but pending (`fiberState: 0`). This confirms the required runtime gate, not a supported missing-peer setup.
  - Real model-backed child wake-up, live termination of an active real Host session, real-provider judge decisions, and production acceptance: **not yet verified end to end**.