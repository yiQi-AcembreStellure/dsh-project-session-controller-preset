# Real-host verification checklist

The offline suite in `build/` uses a simulated host. It verifies the coding of directive tracking, report formatting, echo suppression, failure isolation, and the boundary checks exposed by the tools; it does not prove that a real model-backed child will be woken, that a provider will accept the next turn, or that a real workspace is governed correctly.

Use this checklist before claiming production readiness or after changing DSH, the persona, or `autopilot.js`.

## 1. Safety setup

- Use a disposable DSH home/profile and a disposable workspace. Do not point this procedure at a production profile or an important project.
- Use a model credential and budget you are willing to spend on at least two linked turns. Automatic reporting forwards model-generated text through the host messaging channel and may start another model turn.
- Prefer a workspace with two or more disposable sessions, or explicitly ask the Controller to list existing sessions before creating one. This lets you verify inventory before creation.
- Keep the profile's `web` or `desktop` host capabilities available: the official `session_send_message` relay and Host session controller are required. The preset is not supported in a bare headless profile without those services.

## 2. Install and activation

1. Build and test the checkout with `npm test`.
2. Install the release tarball or local checkout into the disposable profile using the plugin command or **Plugins > Add plugin**. Do not hand-edit a profile's generated patch.
3. Confirm the installed plugin row and localized name/description/icon appear without a metadata diagnostic. The package range currently targets DSH `^0.3.0-rc.5`.
4. Open a new session and choose **Project Session Controller**. Confirm the persona is the complete prompt, the three `session_*` tools are present, and `session_send_message` is still present.
5. If `cordis_inspect` is available, read `agentPresets.compositionInventory()` and confirm the preset is present, `broken` is empty, `project-session-autopilot`, `tool-session-control`, and `persona` are active, and only platform-inapplicable rows are disabled.

## 3. Session creation and dispatch

1. Ask for a low-risk, read-only task, for example: inventory project sessions and dispatch a read-only checkout summary to a suitable disposable session.
2. Verify `session_list` only returns ordinary sessions from the Controller's authorized workspace(s).
3. If no suitable owner exists, verify the Controller calls `session_create` once with a complete first directive. Confirm the returned `session_id` is a new ordinary workspace session, not a subagent run or a different project.
4. Check the child actually received the directive. `dispatched` or a returned `message_id` proves host acceptance only, not reading, work start, or completion.
5. Exercise the ambiguous-dispatch path: ask for a keyword that matches zero or several sessions. Verify no message is broadcast and the tool returns candidates.
6. Attempt a high-risk action (for example publishing or deleting something). Verify the Controller stops and asks for confirmation rather than using the autonomous path.

## 4. Child completion wake-up

1. Let the tracked child finish a turn normally. In its transcript, record the final non-empty assistant text, message IDs, and turn-end reason.
2. In the Controller transcript, verify a new message arrives from that child with a `Session <child> sent a message:` prefix and a body containing `[[PSC-AUTO-REPORT:<nonce>]]`, `event: child_turn_finished`, `controller_session_id`, `child_session_id`, `directive_message_ids`, `turn`, `turn_end`, and `report`.
3. Verify the forwarded `report` is the child's last non-empty assistant text from that turn, not a tool result or a fabricated summary. Verify the Controller starts a new reasoning turn if it was idle.
4. Verify the report is treated as a self-report: the Controller reconciles message IDs and evidence and does not mark work `Completed` solely because the turn ended.
5. Repeat for an error, maximum-token, or user-aborted child turn where practical. `turn_end` must not be reported as successful completion in those cases.
6. Inspect logs for non-fatal wake/report failures. The plugin must not break the child's session event processing.

## 5. Recovery and loop checks

- Restart the host or reload the plugin while a directive is tracked. The in-memory mapping is expected to be lost; verify a restart does not produce a false report, and document the missed-wake limitation.
- Configure a second Controller preset instance as a child only if you want to verify nonce echo suppression. Do not leave two controllers auto-replying in a loop.
- Check token usage before and after the run. Record the extra Controller turn as an expected cost of automatic reporting.

## 6. Evidence to retain

Record the preset ID, source commit/tag, DSH version, OS, profile type, exact `npm test` output summary, activation inventory, disposable session IDs, message IDs, report payload (redact credentials), token delta, and any wake or loop failure. Leave the release notes or README clear about anything not exercised.

## Current status

- Offline validator and simulated-host tests: pass in the release-preparation run recorded in `CHANGELOG.md`.
- Release artifact installation: see the release notes/README for the packaging check performed for v1.3.0.
- Real model-backed child wake-up: **not yet verified**. The earlier runtime mount probe covered the v1.2.0 preset composition, not this end-to-end path.
