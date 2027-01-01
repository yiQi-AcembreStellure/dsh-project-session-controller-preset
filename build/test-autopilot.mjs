// Offline behavioral tests for the Controller's autonomous session tools.
// Uses a fake Host with the same summary/registry shapes as DSH; no messages
// are ever delivered to a real session by this test.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const { apply, name, inject } = await import(pathToFileURL(join(root, 'autopilot.js')).href)
assert.equal(name, 'project-session-controller-autopilot')
assert.deepEqual(inject, ['tools', 'sessionController', 'workspaceRegistry']) // receipts are optional, never a mandatory Cordis dependency
const project = 'C:\\work\\alpha'
const own = ['self','a','b','c','arch','sub','blank'].map((x) => 's-' + x)
const ws = [{ id: 'w1', path: project, sessionIds: own }]
const all = [
  { sessionId: 's-self', cwd: project, updatedAt: 100, running: true, agentAvailable: true, blank: false, projections: { values: { title: 'Controller' } } },
  { sessionId: 's-a', cwd: project, updatedAt: 500, running: true, agentAvailable: true, blank: false, projections: { values: { title: '税务申报自动化' } } },
  { sessionId: 's-b', cwd: project, updatedAt: 400, running: false, agentAvailable: false, blank: false, projections: { values: { title: '税务申报自动化 二期' } } },
  { sessionId: 's-c', cwd: project, updatedAt: 300, running: false, agentAvailable: true, blank: false, projections: { values: { title: '产品发布' } } },
  { sessionId: 's-arch', cwd: project, updatedAt: 200, running: false, agentAvailable: false, blank: false, projections: { values: { title: '旧税务' } } },
  { sessionId: 's-sub', cwd: project, origin: 'subagent', updatedAt: 200, running: false, agentAvailable: true, blank: false, projections: { values: { title: '税务子代理' } } },
  { sessionId: 's-blank', cwd: project, updatedAt: 600, running: false, agentAvailable: true, blank: true },
  { sessionId: 's-other', cwd: 'C:\\work\\beta', updatedAt: 900, running: false, agentAvailable: false, blank: false, projections: { values: { title: '税务其他项目' } } },
]
const tools = new Map()
const sent = []
const relays = []
const warnings = []
const exec = { agent: { id: 's-self' }, signal: new AbortController().signal }
let officialPresent = true
let officialError = null
let relayError = null
const createdCalls = []
let createBehavior = null
const archiveCalls = []
const archivedIds = ['s-arch']
let archiveError = null
let archiveNoRecord = false
tools.set('session_send_message', { async execute(args, ctxExec) {
  if (ctxExec === exec) {
    if (officialError) throw new Error(officialError)
    sent.push(args)
    return { message_id: 'msg-' + sent.length }
  }
  // The automatic relay executes the official primitive with the reporting
  // child as the distinct caller and the Controller as its target.
  assert.ok(ctxExec && ctxExec.agent && ctxExec.agent.id && ctxExec.signal)
  if (relayError) throw new Error(relayError)
  relays.push({ args, exec: ctxExec })
  return { message_id: 'report-wake-' + relays.length }
} })
const listeners = new Set()
let effectCleanup = null
const ctx = {
  logger: { warn(...args) { warnings.push(args) } },
  on(event, fn, options) {
    assert.equal(event, 'session/event')
    assert.deepEqual(options, { global: true })
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  emit(event, session, payload) {
    assert.equal(event, 'session/event')
    for (const fn of [...listeners]) fn(session, payload)
  },
  tools: {
    register(def) { tools.set(def.name, def); return () => tools.delete(def.name) },
    get(n) { return n === 'session_send_message' && !officialPresent ? undefined : tools.get(n) },
  },
  sessionController: {
    async list(req, signal) { assert.deepEqual(req, {}); assert.ok(signal); return { items: all } },
    async create(req) {
      createdCalls.push(req)
      if (createBehavior) return createBehavior(req)
      assert.deepEqual(req, { workspaceId: 'w1' })
      const sid = 's-new-' + createdCalls.length
      all.push({ sessionId: sid, cwd: project, updatedAt: 700 + createdCalls.length, running: false, agentAvailable: true, blank: true })
      ws[0].sessionIds.push(sid)
      return { sessionId: sid, agentPreset: 'standard' }
    },
  },
  workspaceRegistry: {
    list() { return ws },
    get archivedSessionIds() { return archivedIds },
    async archiveSession(id, options) {
      archiveCalls.push({ id, options })
      if (archiveError) throw new Error(archiveError)
      if (!archiveNoRecord && !archivedIds.includes(id)) archivedIds.push(id)
    },
  },
  effect(fn) {
    const cleanup = fn()
    if (typeof cleanup === 'function') effectCleanup = cleanup
    return cleanup ?? (() => {})
  },
}
apply(ctx)
const list = tools.get('session_list'), dispatch = tools.get('session_dispatch'), create = tools.get('session_create'), terminate = tools.get('session_terminate')
assert.ok(list && dispatch && create && terminate)
assert.equal(list.host, 'independent')
assert.equal(dispatch.host, 'independent')
assert.equal(create.host, 'independent')
assert.equal(terminate.host, 'independent')
assert.equal(dispatch.parameters.message.required, true)
assert.equal(terminate.parameters.session_id.required, true)
assert.equal(terminate.parameters.confirmed_session_id.required, true)
assert.deepEqual(terminate.output.schema.properties.status.enum, ['archived'])
assert.equal(create.parameters.message.required, true)

let r = await list.execute({}, exec)
assert.deepEqual(r.sessions.map((x) => x.session_id), ['s-a', 's-b', 's-c'])
assert.deepEqual(r.sessions.map((x) => x.status), ['running', 'offline', 'idle'])
assert.equal(r.sessions[0].title, '税务申报自动化')
assert.equal(r.sessions[0].updated_at, new Date(500).toISOString())
assert.equal(r.total, 3); assert.equal(r.truncated, false)
assert.equal(r.scope.workspace_ids[0], 'w1')
assert.equal(r.scope.paths[0], project)
r = await list.execute({ include_blank: true }, exec)
assert.deepEqual(r.sessions.map((x) => x.session_id), ['s-blank', 's-a', 's-b', 's-c'])
assert.equal(r.sessions[0].title, null); assert.equal(r.sessions[0].blank, true)
r = await list.execute({ query: '税务' }, exec)
assert.deepEqual(r.sessions.map((x) => x.session_id), ['s-a', 's-b'])
r = await list.execute({ status: 'idle' }, exec)
assert.deepEqual(r.sessions.map((x) => x.session_id), ['s-c'])
r = await list.execute({ limit: 1 }, exec)
assert.deepEqual(r.sessions.map((x) => x.session_id), ['s-a']); assert.equal(r.total, 3); assert.equal(r.truncated, true)

r = await dispatch.execute({ query: '税务', message: 'CMD-1' }, exec)
assert.equal(r.status, 'ambiguous'); assert.equal(sent.length, 0)
assert.ok(r.candidates.length >= 1)
r = await dispatch.execute({ query: '无此会话', message: 'CMD-1' }, exec)
assert.deepEqual(r, { status: 'no_match', candidates: [] }); assert.equal(sent.length, 0)
r = await dispatch.execute({ query: '产品', message: 'CMD-2' }, exec)
assert.deepEqual(r, { status: 'sent', session_id: 's-c', title: '产品发布', message_id: 'msg-1' })
assert.deepEqual(sent[0], { session_id: 's-c', message: 'CMD-2' })
r = await dispatch.execute({ session_id: 's-a', message: 'CMD-3' }, exec)
assert.equal(r.status, 'sent'); assert.equal(r.message_id, 'msg-2'); assert.equal(sent[1].session_id, 's-a')
await assert.rejects(dispatch.execute({ session_id: 's-arch', message: 'x' }, exec), /SESSION_TARGET_ARCHIVED/)
await assert.rejects(dispatch.execute({ session_id: 's-self', message: 'x' }, exec), /SESSION_TARGET_SELF/)
await assert.rejects(dispatch.execute({ session_id: 's-sub', message: 'x' }, exec), /SESSION_TARGET_SUBAGENT/)
await assert.rejects(dispatch.execute({ session_id: 's-other', message: 'x' }, exec), /SESSION_TARGET_OUTSIDE_PROJECT/)
await assert.rejects(dispatch.execute({ session_id: 'nope', message: 'x' }, exec), /SESSION_NOT_FOUND/)
await assert.rejects(dispatch.execute({ message: 'x' }, exec), /SESSION_TARGET_REQUIRED/)
await assert.rejects(dispatch.execute({ session_id: 's-a', message: '  ' }, exec), /non-whitespace/)
assert.equal(sent.length, 2)
officialPresent = false
await assert.rejects(dispatch.execute({ session_id: 's-a', message: 'x' }, exec), /MESSAGING_UNAVAILABLE/)
assert.equal(sent.length, 2)
// --- autonomous session creation (fake Host only) ---
officialPresent = true
assert.equal(createdCalls.length, 0)
assert.equal(create.output.schema.required.includes('session_id'), true)
assert.deepEqual(create.output.schema.properties.status.enum, ['dispatched', 'created_message_unconfirmed'])
await assert.rejects(create.execute({ message: '   ' }, exec), /non-whitespace/)
await assert.rejects(create.execute({}, exec), /non-whitespace/)
assert.equal(createdCalls.length, 0)

officialPresent = false
await assert.rejects(create.execute({ message: 'CMD-NEW' }, exec), /MESSAGING_UNAVAILABLE.*No session was created/)
assert.equal(createdCalls.length, 0)
officialPresent = true

// Multiple authorized workspaces: no silent guess, explicit authorized ID works.
ws.push({ id: 'w2', path: 'C:\\work\\gamma', sessionIds: ['s-self'] })
const scoped = await list.execute({}, exec)
assert.deepEqual(scoped.scope.workspace_ids, ['w1', 'w2'])
await assert.rejects(create.execute({ message: 'CMD-NEW' }, exec), /SESSION_CREATE_WORKSPACE_REQUIRED.*w1, w2/)
ws.push({ id: 'w-not-mine', path: 'C:\\work\\secret', sessionIds: ['x'] })
await assert.rejects(create.execute({ message: 'CMD-NEW', workspace_id: 'w-not-mine' }, exec), /SESSION_CREATE_WORKSPACE_FORBIDDEN/)
assert.equal(createdCalls.length, 0)

let created = await create.execute({ message: 'CMD-NEW-1', workspace_id: 'w1' }, exec)
assert.deepEqual(created, { status: 'dispatched', session_id: 's-new-1', workspace_id: 'w1', agent_preset: 'standard', message_id: 'msg-3' })
assert.deepEqual(createdCalls[0], { workspaceId: 'w1' })
assert.deepEqual(sent.at(-1), { session_id: 's-new-1', message: 'CMD-NEW-1' })
r = await list.execute({ include_blank: true }, exec)
assert.ok(r.sessions.some((x) => x.session_id === 's-new-1' && x.blank === true && x.status === 'idle'))

// With one authorized workspace omitted workspace_id selects it automatically.
ws.splice(1, 2)
created = await create.execute({ message: 'CMD-NEW-2' }, exec)
assert.equal(created.status, 'dispatched')
assert.equal(created.session_id, 's-new-2')
assert.equal(created.workspace_id, 'w1')
assert.equal(created.message_id, 'msg-4')

// A send exception preserves the verified created identity for a single retry, never a duplicate spawn.
officialError = 'simulated initial delivery failure'
created = await create.execute({ message: 'CMD-NEW-3' }, exec)
assert.deepEqual(created, { status: 'created_message_unconfirmed', session_id: 's-new-3', workspace_id: 'w1', agent_preset: 'standard', error: 'simulated initial delivery failure' })
assert.equal(createdCalls.length, 3)
officialError = null
r = await dispatch.execute({ session_id: 's-new-3', message: 'CMD-NEW-3' }, exec)
assert.equal(r.status, 'sent')
assert.equal(r.message_id, 'msg-5')
assert.equal(createdCalls.length, 3)

// No authorized workspace: refuse before calling Host create.
createBehavior = null
const savedWs = ws.splice(0, ws.length)
await assert.rejects(create.execute({ message: 'CMD-NEW' }, exec), /SESSION_CREATE_NO_WORKSPACE.*No session was created/)
assert.equal(createdCalls.length, 3)
ws.push(...savedWs)

// Host returning no identity is a failure, not a fabricated session.
ws.splice(1)
createBehavior = async () => ({})
await assert.rejects(create.execute({ message: 'CMD-NEW' }, exec), /returned no session id/)
createBehavior = null
assert.equal(createdCalls.length, 4)
// --- automatic child-turn report / Controller wakeup (fake event feed only) ---
const flush = () => new Promise((resolve) => setImmediate(resolve))
const sessionRef = (id) => ({ id })
const emit = (sessionId, event) => ctx.emit('session/event', sessionRef(sessionId), event)
const userMessage = (sessionId, messageId, text, sender = 's-self') => emit(sessionId, {
  type: 'user/message',
  data: {
    id: messageId,
    role: 'user',
    content: [{ type: 'text', text: 'Session ' + sender + ' sent a message: ' }, { type: 'text', text }],
    source: { kind: 'agent-message', form: 'relay', senderSessionId: sender },
  },
})
const assistantMessage = (sessionId, turn, content) => emit(sessionId, {
  type: 'assistant/message', data: { turn, step: 1, message: { role: 'assistant', content } },
})
const turnEnd = (sessionId, turn, reason) => emit(sessionId, { type: 'turn/end', data: { turn, reason } })
assert.equal(listeners.size, 1)

// (1) A turn ending before the directive was consumed proves nothing; another
// sender's message is never tracked. The saved message_id is insufficient by itself.
let reportDispatch = await dispatch.execute({ session_id: 's-b', message: 'CMD-REPORT' }, exec)
assert.equal(reportDispatch.status, 'sent')
turnEnd('s-b', 1, { kind: 'completed' })
userMessage('s-b', reportDispatch.message_id, 'CMD-REPORT', 's-other')
turnEnd('s-b', 2, { kind: 'completed' })
await flush()
assert.equal(relays.length, 0)

// (2) Consumption + completed turn => exactly one official wakeup, addressed to
// the Controller and sent as the child's relay. Only text blocks of the final
// non-empty assistant message are reported verbatim.
userMessage('s-b', reportDispatch.message_id, 'CMD-REPORT')
assistantMessage('s-b', 3, [{ type: 'reasoning', text: 'PRIVATE_REASONING' }, { type: 'text', text: 'interim note' }])
assistantMessage('s-b', 3, [{ type: 'reasoning', text: 'PRIVATE_REASONING' }, { type: 'text', text: '已完成：' }, { type: 'text', text: '结果 A' }])
turnEnd('s-b', 3, { kind: 'completed' })
await flush()
assert.equal(relays.length, 1)
let relay = relays.at(-1)
assert.equal(relay.args.session_id, 's-self')
assert.equal(relay.exec.agent.id, 's-b')
assert.ok(relay.exec.signal instanceof AbortSignal)
assert.ok(relay.args.message.startsWith('[[PSC-AUTO-REPORT:') && relay.args.message.includes(']]\n'))
assert.match(relay.args.message, /^\[\[PSC-AUTO-REPORT:[0-9a-f-]+\]\]\n/)
assert.ok(relay.args.message.includes('event: child_turn_finished'))
assert.ok(relay.args.message.includes('controller_session_id: s-self'))
assert.ok(relay.args.message.includes('child_session_id: s-b'))
assert.ok(relay.args.message.includes('directive_message_ids: ' + reportDispatch.message_id + '\n'))
assert.ok(relay.args.message.includes('turn: 3\n'))
assert.ok(relay.args.message.includes('turn_end: completed\n'))
assert.ok(relay.args.message.includes('已完成：结果 A'))
assert.ok(relay.args.message.includes('does NOT prove'))
assert.ok(!relay.args.message.includes('PRIVATE_REASONING'))
assert.ok(!relay.args.message.includes('interim note'))
// A repeated end event or a later untracked turn must not wake again.
turnEnd('s-b', 3, { kind: 'completed' })
turnEnd('s-b', 4, { kind: 'completed' })
await flush()
assert.equal(relays.length, 1)

// (3) Two dispatched directives consumed in the same child turn produce one
// combined report (one wakeup) naming both message_ids.
const multiA = await dispatch.execute({ session_id: 's-a', message: 'CMD-MULTI-A' }, exec)
const multiB = await dispatch.execute({ session_id: 's-a', message: 'CMD-MULTI-B' }, exec)
userMessage('s-a', multiA.message_id, 'CMD-MULTI-A')
userMessage('s-a', multiB.message_id, 'CMD-MULTI-B')
assistantMessage('s-a', 7, [{ type: 'text', text: '两项均完成（自报）' }])
turnEnd('s-a', 7, { kind: 'completed' })
await flush()
assert.equal(relays.length, 2)
relay = relays.at(-1)
assert.ok(relay.args.message.includes('child_session_id: s-a'))
assert.ok(relay.args.message.includes('directive_message_ids: ' + multiA.message_id + ', ' + multiB.message_id + '\n'))
assert.equal((relay.args.message.match(/\[\[PSC-AUTO-REPORT:/g) || []).length, 1)

// (4) Error / max-tokens / aborted / blocked / unknown reasons are relayed as
// non-acceptance facts; intermediate text remains the best available final text.
const errorCase = await dispatch.execute({ session_id: 's-c', message: 'CMD-ERROR' }, exec)
userMessage('s-c', errorCase.message_id, 'CMD-ERROR')
assistantMessage('s-c', 4, [{ type: 'text', text: 'partial result before failure' }])
turnEnd('s-c', 4, { kind: 'error', error: { code: 'RATE_LIMIT', message: 'too many requests' } })
await flush()
assert.equal(relays.length, 3)
relay = relays.at(-1)
assert.ok(relay.args.message.includes('turn_end: error — [RATE_LIMIT] too many requests\n'))
assert.ok(relay.args.message.includes('partial result before failure'))

const maxCase = await dispatch.execute({ session_id: 's-a', message: 'CMD-MAX' }, exec)
userMessage('s-a', maxCase.message_id, 'CMD-MAX')
assistantMessage('s-a', 8, [{ type: 'text', text: 'truncated output' }])
turnEnd('s-a', 8, { kind: 'max-tokens' })
await flush()
assert.equal(relays.length, 4)
assert.ok(relays.at(-1).args.message.includes('turn_end: max-tokens\n'))

const abortCase = await dispatch.execute({ session_id: 's-b', message: 'CMD-ABORT' }, exec)
userMessage('s-b', abortCase.message_id, 'CMD-ABORT')
turnEnd('s-b', 5, { kind: 'aborted', reason: { kind: 'hook', reason: 'manual cancellation' } })
await flush()
assert.equal(relays.length, 5)
assert.ok(relays.at(-1).args.message.includes('turn_end: aborted — cause: hook: manual cancellation\n'))
assert.ok(relays.at(-1).args.message.includes('(No non-empty assistant text was recorded for this turn.)'))

const blockCase = await dispatch.execute({ session_id: 's-c', message: 'CMD-BLOCK' }, exec)
userMessage('s-c', blockCase.message_id, 'CMD-BLOCK')
turnEnd('s-c', 5, { kind: 'blocked' })
await flush()
assert.equal(relays.length, 6)
assert.ok(relays.at(-1).args.message.includes('turn_end: blocked\n'))

// (5) Once any of our session tools ran, the Controller identity is known, so
// the low-level official session_send_message route is also observed from its
// consumed agent-message event (no wrapper-specific registration required).
userMessage('s-new-3', 'msg-low-level-direct', 'direct low-level directive')
turnEnd('s-new-3', 1, { kind: 'completed' })
await flush()
assert.equal(relays.length, 7)
assert.ok(relays.at(-1).args.message.includes('directive_message_ids: msg-low-level-direct\n'))

// (6) This plugin's own automatic report is not mistaken for a new directive
// (prevents Controller <-> Controller relay loops when presets are nested).
const priorNonceReport = relays.at(-1).args.message
userMessage('s-b', 'msg-not-a-directive', priorNonceReport)
turnEnd('s-b', 9, { kind: 'completed' })
await flush()
assert.equal(relays.length, 7)

// (7) A failed wakeup is contained and logged; it never throws into the child's
// session event dispatch. A later relay works again.
relayError = 'simulated Controller resolution failure'
const failedCase = await dispatch.execute({ session_id: 's-b', message: 'CMD-RELAY-FAIL' }, exec)
userMessage('s-b', failedCase.message_id, 'CMD-RELAY-FAIL')
turnEnd('s-b', 10, { kind: 'completed' })
await flush()
assert.equal(relays.length, 7)
assert.equal(warnings.length, 1)
assert.ok(String(warnings[0][0]).includes('automatic child-turn report for s-b could not wake s-self'))
relayError = null
const recoveredCase = await dispatch.execute({ session_id: 's-b', message: 'CMD-RELAY-RECOVER' }, exec)
userMessage('s-b', recoveredCase.message_id, 'CMD-RELAY-RECOVER')
turnEnd('s-b', 11, { kind: 'completed' })
await flush()
assert.equal(relays.length, 8)
assert.ok(relays.at(-1).args.message.includes('directive_message_ids: ' + recoveredCase.message_id + '\n'))

// (8) Terminate: only one verified project session, only with the exact
// confirmation echoed after the user's explicit approval.
assert.equal(archiveCalls.length, 0)
await list.execute({}, exec)
await assert.rejects(terminate.execute({ session_id: 's-c' }, exec), /SESSION_TERMINATE_CONFIRMATION_REQUIRED/)
await assert.rejects(terminate.execute({ session_id: 's-c', confirmed_session_id: 's-b' }, exec), /SESSION_TERMINATE_CONFIRMATION_REQUIRED/)
await assert.rejects(terminate.execute({ confirmed_session_id: 's-c' }, exec), /SESSION_TERMINATE_TARGET_REQUIRED/)
await assert.rejects(terminate.execute({ query: '产品', confirmed_session_id: '产品' }, exec), /SESSION_TERMINATE_TARGET_REQUIRED/)
await assert.rejects(terminate.execute({ session_id: 's-self', confirmed_session_id: 's-self' }, exec), /SESSION_TARGET_SELF/)
await assert.rejects(terminate.execute({ session_id: 's-sub', confirmed_session_id: 's-sub' }, exec), /SESSION_TARGET_SUBAGENT/)
await assert.rejects(terminate.execute({ session_id: 's-other', confirmed_session_id: 's-other' }, exec), /SESSION_TARGET_OUTSIDE_PROJECT/)
await assert.rejects(terminate.execute({ session_id: 's-arch', confirmed_session_id: 's-arch' }, exec), /SESSION_TARGET_ARCHIVED/)
await assert.rejects(terminate.execute({ session_id: 's-missing', confirmed_session_id: 's-missing' }, exec), /SESSION_NOT_FOUND/)
assert.equal(archiveCalls.length, 0)
const originalArchive = ctx.workspaceRegistry.archiveSession
ctx.workspaceRegistry.archiveSession = undefined
await assert.rejects(terminate.execute({ session_id: 's-c', confirmed_session_id: 's-c' }, exec), /SESSION_TERMINATE_UNAVAILABLE/)
ctx.workspaceRegistry.archiveSession = originalArchive
archiveError = 'simulated archive failure'
await assert.rejects(terminate.execute({ session_id: 's-c', confirmed_session_id: 's-c' }, exec), /SESSION_TERMINATE_FAILED: simulated archive failure/)
assert.deepEqual(archiveCalls.at(-1), { id: 's-c', options: { stopActivity: true } })
archiveError = null
archiveNoRecord = true
await assert.rejects(terminate.execute({ session_id: 's-c', confirmed_session_id: 's-c' }, exec), /SESSION_TERMINATE_UNCONFIRMED/)
archiveNoRecord = false
const archived = await terminate.execute({ session_id: 's-c', confirmed_session_id: 's-c' }, exec)
assert.deepEqual(archived, { status: 'archived', session_id: 's-c', title: '产品发布', stop_activity_requested: true, history_retained: true })
assert.deepEqual(archiveCalls.at(-1), { id: 's-c', options: { stopActivity: true } })
assert.deepEqual(archivedIds, ['s-arch', 's-c'])
await assert.rejects(terminate.execute({ session_id: 's-c', confirmed_session_id: 's-c' }, exec), /SESSION_TARGET_ARCHIVED/)
assert.equal(archiveCalls.at(-1).id, 's-c')
assert.equal(archiveCalls.length, 3) // simulated failure, missing archive record, successful archive
r = await list.execute({}, exec)
assert.deepEqual(r.sessions.map((x) => x.session_id), ['s-a', 's-b'])

// (9) Effect disposal removes all four tools and the global listener.
assert.equal(listeners.size, 1)
effectCleanup()
assert.equal(listeners.size, 0)
assert.equal(tools.has('session_list'), false)
assert.equal(tools.has('session_dispatch'), false)
assert.equal(tools.has('session_create'), false)
assert.equal(tools.has('session_terminate'), false)
console.log('PASS autopilot: inventory, dispatch, create, confirmed archive-stop, and automatic child-turn relay behavior verified with fake Host; no real messages or sessions')
