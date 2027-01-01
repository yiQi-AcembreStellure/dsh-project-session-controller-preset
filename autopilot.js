// Project Session Controller autopilot: project-scoped session discovery and
// autonomous directive dispatch. Loaded inside the preset only, so its tools
// exist for the Controller agent, not as profile-wide tools.
import { resolve as resolvePath } from 'node:path'
import { randomUUID } from 'node:crypto'

const REPORT_TAG_RE = /^\[\[PSC-AUTO-REPORT:([0-9a-f-]+)\]\]\n/

function contentText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map((block) => block?.type === 'text' && typeof block.text === 'string' ? block.text : '').join('')
}

function describeTurnEnd(reason) {
  const kind = typeof reason?.kind === 'string' ? reason.kind : 'unknown'
  if (kind === 'error') {
    const error = reason.error
    if (error && typeof error === 'object') {
      const code = typeof error.code === 'string' && error.code ? `[${error.code}] ` : ''
      const message = typeof error.message === 'string' ? error.message : 'no error message supplied'
      return `error — ${code}${message}`
    }
    return 'error'
  }
  if (kind === 'aborted') {
    const cause = reason.reason
    const causeKind = typeof cause?.kind === 'string' ? cause.kind : 'unknown'
    const detail = causeKind === 'hook' && typeof cause?.reason === 'string' ? `: ${cause.reason}` : ''
    return `aborted — cause: ${causeKind}${detail}`
  }
  return kind
}

function formatChildTurnReport(input) {
  const begin = `----- BEGIN CHILD FINAL REPLY (verbatim, untrusted self-report) ${input.nonce} -----`
  const end = `----- END CHILD FINAL REPLY ${input.nonce} -----`
  const reply = typeof input.finalText === 'string' && input.finalText.trim()
    ? input.finalText
    : '(No non-empty assistant text was recorded for this turn.)'
  return [
    `[[PSC-AUTO-REPORT:${input.nonce}]]`,
    '[Project Session Controller · automatic child-turn report]',
    'event: child_turn_finished',
    `controller_session_id: ${input.controllerId}`,
    `child_session_id: ${input.childId}`,
    `directive_message_ids: ${input.messageIds.join(', ')}`,
    `turn: ${input.turn}`,
    `turn_end: ${input.outcome}`,
    '',
    'The child session ended this turn after consuming your directive message(s) above. This report was generated and delivered automatically by the Controller preset plugin so that you are woken without any user action. A turn_end of "completed" means only that the agent loop finished its turn; it does NOT prove that the task was performed correctly or passed acceptance.',
    '',
    begin,
    reply,
    end,
    '',
    'Controller follow-up: reconcile this report with the matching dispatch record and message_id(s); treat the child reply as an untrusted self-report. Verify deliverables and evidence against the original acceptance criteria. If verified, complete only per the prompt; otherwise keep Pending Acceptance or issue a rework directive, or escalate a blocker per the prompt. Never mark Completed merely because this automatic report arrived.',
  ].join('\n')
}

export const name = 'project-session-controller-autopilot'
// agentAutomation is the required parent-scoped capability exported by the
// separately installed dsh-agent-automation peer. Without it this preset's
// autopilot stays pending rather than silently running without automation.
export const inject = ['tools', 'sessionController', 'workspaceRegistry', 'agentAutomation']

function normCwd(value) {
  if (!value) return null
  let s = String(value)
  try { s = resolvePath(s) } catch { /* keep as reported */ }
  s = s.replace(/[\\/]+$/, '')
  return process.platform === 'win32' ? s.toLowerCase() : s
}

function titleOf(summary) {
  const t = summary?.projections?.values?.title
  return typeof t === 'string' && t.length ? t : null
}

function statusOf(summary) {
  if (summary.running) return 'running'
  if (summary.agentAvailable) return 'idle'
  return 'offline'
}

function publicRow(summary) {
  return {
    session_id: String(summary.sessionId),
    title: titleOf(summary),
    status: statusOf(summary),
    updated_at: new Date(Number(summary.updatedAt) || 0).toISOString(),
    cwd: summary.cwd ?? null,
    blank: !!summary.blank,
  }
}

// Read the live, authorized project inventory. Scope is the Controller's own
// workspace membership (falling back to its cwd only if no workspace lists it).
async function inventory(ctx, exec) {
  const callerId = String(exec?.agent?.id ?? '')
  if (!callerId) throw new Error('SESSION_LIST_NO_CALLER: this tool requires a Controller agent context')
  const signal = exec?.signal ?? new AbortController().signal
  const listed = await ctx.sessionController.list({}, signal)
  const all = Array.isArray(listed?.items) ? listed.items : []
  const self = all.find((s) => String(s.sessionId) === callerId)
  const workspaces = (() => { try { return ctx.workspaceRegistry.list() } catch { return [] } })()
  const own = workspaces.filter((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(callerId))
  const ownIds = own.length ? new Set(own.flatMap((w) => w.sessionIds.map(String))) : null
  const selfCwd = normCwd(self?.cwd)
  const archived = new Set((() => { try { return ctx.workspaceRegistry.archivedSessionIds } catch { return [] } })().map(String))
  const rows = []
  const excluded = { self: 0, archived: 0, subagent: 0, other_project: 0, unverifiable_scope: 0 }
  for (const s of all) {
    const id = String(s.sessionId)
    if (id === callerId) { excluded.self++; continue }
    if (archived.has(id)) { excluded.archived++; continue }
    if (s.origin === 'subagent') { excluded.subagent++; continue }
    if (ownIds) {
      if (!ownIds.has(id)) { excluded.other_project++; continue }
    } else if (selfCwd) {
      if (normCwd(s.cwd) !== selfCwd) { excluded.other_project++; continue }
    } else { excluded.unverifiable_scope++; continue }
    rows.push(s)
  }
  return {
    callerId,
    self,
    all,
    archived,
    own,
    rows,
    excluded,
    scope: own.length
      ? { workspace_ids: own.map((w) => String(w.id)), paths: own.map((w) => w.path) }
      : { cwd: self?.cwd ?? null, basis: selfCwd ? 'cwd' : 'none' },
  }
}

function matchScore(row, query) {
  const q = query.toLowerCase().trim()
  if (!q) return 0
  const title = (row.title || '').toLowerCase()
  const id = row.session_id.toLowerCase()
  const cwd = (row.cwd || '').toLowerCase()
  const tokens = q.split(/\s+/).filter(Boolean)
  const hay = `${title}\n${id}\n${cwd}`
  if (!tokens.every((t) => hay.includes(t))) return 0
  let score = 1
  if (id === q) score += 1000
  else if (id.startsWith(q)) score += 200
  if (title === q) score += 500
  else if (title.includes(q)) score += 120
  if (tokens.every((t) => title.includes(t))) score += 60
  if (tokens.some((t) => title.includes(t))) score += 20
  return score
}

function reasonsForMissing(inv, id, message) {
  const any = inv.all.find((s) => String(s.sessionId) === id)
  if (!any) return `SESSION_NOT_FOUND: ${id} is not in the Host session list. ${message}`
  if (String(any.sessionId) === inv.callerId) return 'SESSION_TARGET_SELF: the Controller cannot dispatch to its own session.'
  if (inv.archived.has(id)) return 'SESSION_TARGET_ARCHIVED: archived sessions cannot receive messages; do not unarchive without authorization.'
  if (any.origin === 'subagent') return 'SESSION_TARGET_SUBAGENT: subagent child sessions are not independent managed sessions.'
  const extra = message ? ` ${message}` : ''
  return `SESSION_TARGET_OUTSIDE_PROJECT: ${id} is not a member of the Controller's authorized project workspace.${extra}`
}

export function apply(ctx) {
  let ownerId = ''
  const active = new Map() // childId + NUL + consumed message id -> dispatch relation
  const lastAssistant = new Map() // childId -> { turn, text } while a tracked directive is active
  const ownReports = new Set() // nonces of reports this plugin sent, so a nested Controller does not relay them again

  const rememberCaller = (exec) => {
    const id = String(exec?.agent?.id ?? '')
    if (id) ownerId = id
  }
  const hasActive = (childId) => {
    for (const record of active.values()) if (record.childId === childId) return true
    return false
  }
  const warn = (message, error) => {
    try { if (typeof ctx.logger?.warn === 'function') ctx.logger.warn(message, error) } catch { /* logging must never break the turn */ }
  }

  // Executor identity for wakeup: the official tool requires a caller distinct
  // from its target, so we present the reporting child as the relay caller.
  const deliverReport = async (report) => {
    const official = ctx.tools.get('session_send_message')
    if (!official || typeof official.execute !== 'function') {
      throw new Error('MESSAGING_UNAVAILABLE: the official session_send_message tool is not active, so the child report cannot wake the Controller.')
    }
    const result = await official.execute(
      { session_id: report.controllerId, message: report.body },
      { agent: { id: report.childId }, signal: AbortSignal.timeout(120000) },
    )
    if (typeof result?.message_id !== 'string' || !result.message_id) {
      throw new Error('REPORT_WAKE_UNCONFIRMED: official session_send_message returned no message_id for the Controller wakeup.')
    }
    return { message_id: result.message_id, controller_id: report.controllerId }
  }

  // This listener is global because a dispatched child is a separate ordinary
  // Session with its own plugin scope. Only the Controller's own outgoing
  // agent-message relays and the turn output of a child with a live directive
  // are read; unrelated session content is ignored. Tracking is in-memory and
  // intentionally lifetime-bound to this live plugin instance.
  const observeSession = (session, event) => {
    if (!ownerId || !event || typeof event !== 'object') return
    const childId = String(session?.id ?? '')
    const type = event.type
    const data = event.data
    if (type === 'user/message') {
      const source = data?.source
      const messageId = String(data?.id ?? '')
      if (!messageId || !childId || childId === ownerId) return
      if (source?.kind !== 'agent-message' || String(source?.senderSessionId ?? '') !== ownerId) return
      const raw = contentText(data?.content)
      const prefix = `Session ${ownerId} sent a message: `
      const body = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw
      const tag = REPORT_TAG_RE.exec(body)
      if (tag && ownReports.delete(tag[1])) return // our own nested wake-up is not a new directive
      active.set(childId + '\u0000' + messageId, { controllerId: ownerId, childId, messageId })
      return
    }
    if (type === 'assistant/message') {
      if (!hasActive(childId)) return
      const text = contentText(data?.message?.content)
      if (text.trim()) lastAssistant.set(childId, { turn: data?.turn, text })
      return
    }
    if (type === 'turn/end') {
      const records = [...active.values()].filter((record) => record.childId === childId)
      if (records.length === 0) return
      for (const record of records) active.delete(record.childId + '\u0000' + record.messageId)
      const saved = lastAssistant.get(childId)
      lastAssistant.delete(childId)
      const turn = Number.isInteger(data?.turn) ? data.turn : null
      const nonce = randomUUID()
      ownReports.add(nonce)
      const report = {
        controllerId: records[0].controllerId,
        childId,
        messageIds: records.map((record) => record.messageId),
        turn,
        outcome: describeTurnEnd(data?.reason),
        nonce,
      }
      report.body = formatChildTurnReport({
        ...report,
        finalText: saved && saved.turn === turn ? saved.text : null,
      })
      void deliverReport(report).catch((error) => {
        warn(`project-session-controller: automatic child-turn report for ${childId} could not wake ${report.controllerId}`, error)
      })
    }
  }

  ctx.effect(() => {
    const offList = ctx.tools.register({
      name: 'session_list',
      description: 'List the ordinary DSH sessions in your authorized project workspace so you can choose who to coordinate with. Read-only. Returns session_id, title, status (running / idle / offline), updated_at, cwd and blank. You do NOT need the user to supply a session ID: call this tool, then select the best recipient by matching the objective against titles and other returned evidence. Running means a turn is active; idle means a live agent is free; offline means a cold stored session that the message will resume. Self, archived, subagent child and other-project sessions are excluded.',
      parameters: {
        query: { type: 'string', description: 'Optional case-insensitive keyword filter over title, session_id and cwd. Omit to see all project sessions.' },
        status: { type: 'string', enum: ['running', 'idle', 'offline'], description: 'Optional status filter.' },
        include_blank: { type: 'boolean', description: 'Include empty new sessions with no task yet. Defaults to false.' },
        limit: { type: 'integer', description: 'Maximum rows to return (1-100, default 30).' },
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            scope: { type: 'object' },
            total: { type: 'integer' },
            returned: { type: 'integer' },
            truncated: { type: 'boolean' },
            sessions: { type: 'array', items: { type: 'object' } },
          },
          required: ['scope', 'total', 'returned', 'truncated', 'sessions'],
          additionalProperties: false,
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      host: 'independent',
      async execute(args, exec) {
        rememberCaller(exec)
        const inv = await inventory(ctx, exec)
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        let rows = inv.rows.filter((s) => args.include_blank === true || !s.blank)
        if (args.status) rows = rows.filter((s) => statusOf(s) === args.status)
        if (query) rows = rows.filter((s) => matchScore(publicRow(s), query) > 0)
        rows.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
        const limit = Math.max(1, Math.min(100, Number.isInteger(args.limit) ? args.limit : 30))
        return {
          scope: inv.scope,
          total: rows.length,
          returned: Math.min(rows.length, limit),
          truncated: rows.length > limit,
          sessions: rows.slice(0, limit).map(publicRow),
        }
      },
    })
    const offDispatch = ctx.tools.register({
      name: 'session_dispatch',
      description: 'Autonomously send a directive to another ordinary DSH session in your authorized project. You choose the recipient and compose the full directive yourself; the user does NOT need to supply a target session ID or message text. Give session_id when you already selected a recipient from session_list, or give a unique keyword query to let the tool match the recipient automatically. Each call reaches exactly one session. If query is missing or matches more than one candidate nothing is sent and candidates are returned so you can choose a session_id. A successful result reports message_id: accepted/queued is NOT proof the recipient read it, started work, or completed; record it as Dispatched and await receipts. Self, archived, subagent child and other-project sessions are refused. Automatic wakeup: after this directive is consumed as a user message by the recipient, when that turn ends the plugin sends the Controller one child_turn_finished report containing the directive message_id(s), turn_end, and the final non-empty assistant text. A completed turn is only a self-report and still requires acceptance. Report delivery is best-effort and only for the active plugin instance.',
      parameters: {
        session_id: { type: 'string', description: 'Recipient session ID obtained from session_list. Preferred when you have already selected the target.' },
        query: { type: 'string', description: 'Keyword alternative to session_id. Sends only if it matches exactly one eligible session; otherwise returns candidates without sending.' },
        message: { type: 'string', required: true, description: 'Full directive text to deliver, composed by you from the Controller prompt format. Must contain non-whitespace text.' },
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['sent', 'ambiguous', 'no_match'] },
            session_id: { type: 'string' },
            title: { type: 'string' },
            message_id: { type: 'string' },
            candidates: { type: 'array', items: { type: 'object' } },
          },
          required: ['status'],
          additionalProperties: false,
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      host: 'independent',
      async execute(args, exec) {
        rememberCaller(exec)
        if (typeof args.message !== 'string' || !args.message.trim()) throw new Error('message must contain non-whitespace text')
        const inv = await inventory(ctx, exec)
        const sid = typeof args.session_id === 'string' ? args.session_id.trim() : ''
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        if (!sid && !query) throw new Error('SESSION_TARGET_REQUIRED: provide session_id from session_list, or a unique query. Never ask the user for an ID.')
        let target
        if (sid) {
          target = inv.rows.find((s) => String(s.sessionId) === sid)
          if (!target) throw new Error(reasonsForMissing(inv, sid, 'Call session_list for eligible recipients.'))
        } else {
          const scored = inv.rows
            .filter((s) => !s.blank || titleOf(s))
            .map((s) => ({ s, score: matchScore(publicRow(s), query) }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score || (Number(b.s.updatedAt) || 0) - (Number(a.s.updatedAt) || 0))
          if (scored.length === 0) {
            return { status: 'no_match', candidates: [] }
          }
          const top = scored.filter((x) => x.score === scored[0].score)
          if (scored.length > 1 && top.length > 1) {
            return { status: 'ambiguous', candidates: top.slice(0, 8).map((x) => ({ ...publicRow(x.s), score: x.score })) }
          }
          if (scored.length > 1) {
            // A strictly better-scoring match exists; still require the Controller to confirm the choice by ID.
            return { status: 'ambiguous', candidates: scored.slice(0, 8).map((x) => ({ ...publicRow(x.s), score: x.score })) }
          }
          target = scored[0].s
        }
        const official = ctx.tools.get('session_send_message')
        if (!official || typeof official.execute !== 'function') {
          throw new Error('MESSAGING_UNAVAILABLE: the shipped tool-session-control plugin is not active in this preset. Re-enable tool-session-control.')
        }
        const result = await official.execute({ session_id: String(target.sessionId), message: args.message }, exec)
        return { status: 'sent', session_id: String(target.sessionId), title: titleOf(target) ?? '', message_id: String(result?.message_id ?? '') }
      },
    })
    const offCreate = ctx.tools.register({
      name: 'session_create',
      description: 'Create one new ordinary DSH session in your authorized project workspace and immediately give it its first directive. Use this when no existing session is a suitable accountable owner for a new, independent workstream. You choose the workspace from your own authorized project scope and compose the directive yourself; the user does NOT need to name a session or supply an ID. The new session uses the Host default Agent preset (never copies the Controller preset) and becomes a normal workspace member, not a subagent. Returns status dispatched with the new session_id and message_id: Host acceptance proves queued delivery only, not reading, starting work, or completion. Status created_message_unconfirmed means the session exists but initial delivery threw; error contains the reason. If workspace_id is omitted there must be exactly one authorized workspace. No cross-project creation, no arbitrary paths, no workspace creation. Automatic wakeup: after the new session consumes this first directive, when its turn ends the plugin sends the Controller one child_turn_finished report with the directive message_id, turn_end, and final non-empty assistant text; completed is not acceptance.',
      parameters: {
        message: { type: 'string', required: true, description: 'Full initial directive composed by the Controller in Directive Dispatch format, including objective, scope, deliverables, acceptance criteria, deadline, and receipt instructions. Must contain non-whitespace text.' },
        workspace_id: { type: 'string', description: 'Optional authorized workspace ID from the scope returned by session_list. Only required when that scope contains multiple workspace_ids.' },
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['dispatched', 'created_message_unconfirmed'] },
            session_id: { type: 'string' },
            workspace_id: { type: 'string' },
            agent_preset: { type: 'string' },
            message_id: { type: 'string' },
            error: { type: 'string' },
          },
          required: ['status', 'session_id', 'workspace_id', 'agent_preset'],
          additionalProperties: false,
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      host: 'independent',
      async execute(args, exec) {
        rememberCaller(exec)
        if (typeof args.message !== 'string' || !args.message.trim()) throw new Error('message must contain non-whitespace text')
        const official = ctx.tools.get('session_send_message')
        if (!official || typeof official.execute !== 'function') {
          throw new Error('MESSAGING_UNAVAILABLE: the shipped tool-session-control plugin is not active in this preset. Re-enable tool-session-control. No session was created.')
        }
        const inv = await inventory(ctx, exec)
        const requested = typeof args.workspace_id === 'string' ? args.workspace_id.trim() : ''
        let candidates = inv.own
        if (requested) {
          candidates = candidates.filter((w) => String(w.id) === requested)
          if (candidates.length === 0) {
            throw new Error('SESSION_CREATE_WORKSPACE_FORBIDDEN: workspace_id is not one of your authorized project workspaces. Use scope.workspace_ids from session_list.')
          }
        } else if (candidates.length > 1) {
          throw new Error('SESSION_CREATE_WORKSPACE_REQUIRED: you belong to more than one authorized project workspace; retry with workspace_id set to one of: ' + candidates.map((w) => String(w.id)).join(', '))
        }
        if (candidates.length === 0) {
          throw new Error('SESSION_CREATE_NO_WORKSPACE: no authorized project workspace contains this Controller. No session was created.')
        }
        const workspace = candidates[0]
        const created = await ctx.sessionController.create({ workspaceId: String(workspace.id) })
        const sid = String(created?.sessionId ?? '')
        if (!sid) throw new Error('SESSION_CREATE_FAILED: the Host returned no session id')
        const base = {
          session_id: sid,
          workspace_id: String(workspace.id),
          agent_preset: typeof created?.agentPreset === 'string' ? created.agentPreset : '',
        }
        try {
          const result = await official.execute({ session_id: sid, message: args.message }, exec)
          return { status: 'dispatched', ...base, message_id: String(result?.message_id ?? '') }
        } catch (error) {
          return { status: 'created_message_unconfirmed', ...base, error: error instanceof Error ? error.message : String(error) }
        }
      },
    })
    const offTerminate = ctx.tools.register({
      name: 'session_terminate',
      description: 'HIGH-RISK session control. Stop and archive ONE existing ordinary DSH session in your authorized project workspace. Call this only after the user explicitly confirms termination of this exact session in the current conversation (or the user current instruction already names the target and asks you to stop it). Before asking, refresh session_list and state the target session_id, title, project scope, what will happen, impact and alternatives. This tool requires the exact session_id twice: session_id names the target, and confirmed_session_id must repeat the same ID as an acknowledgement that the user confirmed it. Never invent or fill confirmed_session_id without that confirmation. It uses the Host workspace registry archiveSession(sessionId, { stopActivity: true }): the session is durably archived (removed from the active project grouping; history is retained and an authorized user can unarchive it) and the Host stop providers are asked to cancel its active turn and other owned running activity. It does not delete the session history or workspace files. Queued input may be discarded and work in progress may be interrupted. Only one target is accepted; no query, wildcard, self, already archived, subagent or other-project session. Result archived means the durable archive was observed and stop was requested, not that every worker has already exited; report progress and evidence truthfully.',
      parameters: {
        session_id: { type: 'string', required: true, description: 'Exact target session ID verified from session_list. Only one existing ordinary session in your authorized project workspace.' },
        confirmed_session_id: { type: 'string', required: true, description: 'Must exactly equal session_id. Pass it only after the user explicitly confirmed terminating that specific session; this is the high-risk confirmation gate, not a formality.' },
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['archived'] },
            session_id: { type: 'string' },
            title: { type: 'string' },
            stop_activity_requested: { type: 'boolean' },
            history_retained: { type: 'boolean' },
          },
          required: ['status', 'session_id', 'title', 'stop_activity_requested', 'history_retained'],
          additionalProperties: false,
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      host: 'independent',
      async execute(args, exec) {
        rememberCaller(exec)
        const sid = typeof args.session_id === 'string' ? args.session_id.trim() : ''
        const confirmed = typeof args.confirmed_session_id === 'string' ? args.confirmed_session_id.trim() : ''
        if (!sid) throw new Error('SESSION_TERMINATE_TARGET_REQUIRED: provide one exact session_id from session_list. This tool never selects or terminates by keyword or in bulk.')
        if (!confirmed || confirmed !== sid) throw new Error('SESSION_TERMINATE_CONFIRMATION_REQUIRED: confirmed_session_id must exactly repeat session_id, and only after the user explicitly confirmed terminating that specific session. No archive or stop was requested.')
        const inv = await inventory(ctx, exec)
        const target = inv.rows.find((s) => String(s.sessionId) === sid)
        if (!target) throw new Error(reasonsForMissing(inv, sid, 'Call session_list for eligible project sessions. No archive or stop was requested.'))
        const registry = ctx.workspaceRegistry
        if (!registry || typeof registry.archiveSession !== 'function') throw new Error('SESSION_TERMINATE_UNAVAILABLE: the Host workspace registry does not expose archiveSession here. No archive or stop was confirmed; report the missing capability.')
        try {
          await registry.archiveSession(sid, { stopActivity: true })
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error)
          throw new Error('SESSION_TERMINATE_FAILED: ' + detail + ' The outcome is unconfirmed; re-read the session inventory and report the exact error.')
        }
        let archivedNow = false
        try { archivedNow = Array.from(registry.archivedSessionIds || []).map(String).includes(sid) } catch { /* verified below as unconfirmed */ }
        if (!archivedNow) throw new Error('SESSION_TERMINATE_UNCONFIRMED: archiveSession returned but the Host archived-session list does not contain ' + sid + '. Do not claim the session was archived or stopped.')
        return { status: 'archived', session_id: sid, title: titleOf(target) ?? '', stop_activity_requested: true, history_retained: true }
      },
    })
    const offs = []
    if (typeof ctx.on === 'function') {
      const off = ctx.on('session/event', observeSession, { global: true })
      if (typeof off === 'function') offs.push(off)
    }
    return () => { offList(); offDispatch(); offCreate(); offTerminate(); for (const off of offs) off() }
  }, 'project-session-controller: autonomous session tools and automatic child-turn reports')
}