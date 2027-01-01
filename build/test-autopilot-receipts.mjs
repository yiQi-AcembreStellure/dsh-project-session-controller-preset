// Offline contract tests for Controller receipt handling and parent/child
// scoping. No Host, network, profile, or real session is touched. The fake
// agentAutomation follows the frozen interface, not a concrete DSH installer.
import assert from 'node:assert/strict'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'
import { mock } from 'node:test'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const mod = await import(pathToFileURL(join(root, 'autopilot.js')).href)
const { apply, PENDING_DISPATCH_TTL_MS, ACTIVE_TURN_TTL_MS, RECEIPT_ISSUE_TIMEOUT_MS } = mod
const flush = async (rounds = 4) => { for (let i = 0; i < rounds; i++) await new Promise((resolve) => setImmediate(resolve)) }
let scenarios = 0
const passed = []
async function scenario(name, run) {
  scenarios++
  try { await run() } catch (error) { console.error('FAIL ' + name); throw error }
  passed.push(name)
}
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function harness({ automation = null, exposeGet = true, exposeProperty = false, reportHandler, sendHandler, getThrows = false } = {}) {
  const h = {
    automationState: automation,
    tools: new Map(), listeners: new Set(), warnings: [], sent: [], relays: [], voidCalls: [], markCalls: [], issueCalls: [],
    events: [], items: [], wsIds: [], cleanup: null, sentReturned: [],
  }
  h.items.push(
    { sessionId: 's-ctrl-1', cwd: 'C:\\work', updatedAt: 1, running: false, agentAvailable: true, blank: false, projections: { values: { title: 'Controller One' } } },
    { sessionId: 's-ctrl-2', cwd: 'C:\\work', updatedAt: 1, running: false, agentAvailable: true, blank: false, projections: { values: { title: 'Controller Two' } } },
    { sessionId: 's-x', cwd: 'C:\\work', updatedAt: 2, running: false, agentAvailable: true, blank: false, projections: { values: { title: 'Child X' } } },
    { sessionId: 's-y', cwd: 'C:\\work', updatedAt: 2, running: false, agentAvailable: true, blank: false, projections: { values: { title: 'Child Y' } } },
  )
  h.wsIds.push('s-ctrl-1', 's-ctrl-2', 's-x', 's-y')
  const workspace = { id: 'w1', path: 'C:\\work', sessionIds: h.wsIds }
  let autoSequence = 0
  const auto = automation
  if (auto) {
    const issue = typeof auto.issueReportToken === 'function' ? auto.issueReportToken.bind(auto) : null
    const voidToken = typeof auto.voidReceipt === 'function' ? auto.voidReceipt.bind(auto) : null
    const mark = typeof auto.markReceiptReported === 'function' ? auto.markReceiptReported.bind(auto) : null
    if (issue) auto.issueReportToken = async (input) => {
      h.issueCalls.push({ ...input, order: ++autoSequence })
      h.events.push('issue:' + input.childSessionId)
      return issue(input)
    }
    if (voidToken) auto.voidReceipt = async (token) => { h.voidCalls.push(token); return voidToken(token) }
    if (mark) auto.markReceiptReported = async (token) => { h.markCalls.push(token); return mark(token) }
  }
  h.sendHandler = sendHandler || (async () => ({ message_id: 'm-' + h.sent.length }))
  h.reportHandler = reportHandler || (async () => ({ message_id: 'wake-' + h.relays.length }))
  h.tools.set('session_send_message', { async execute(args, exec) {
    if (String(args.message).startsWith('[[PSC-AUTO-REPORT:')) {
      h.relays.push({ args, exec })
      return h.reportHandler(args, exec, h.relays.length)
    }
    h.sent.push({ args, exec })
    h.events.push('send:' + args.session_id)
    return h.sendHandler(args, exec, h.sent.length)
  } })
  h.ctx = {
    logger: { warn(...args) { h.warnings.push(args) } },
    on(event, fn, options) { assert.equal(event, 'session/event'); assert.deepEqual(options, { global: true }); h.listeners.add(fn); return () => h.listeners.delete(fn) },
    tools: {
      register(def) { h.tools.set(def.name, def); return () => h.tools.delete(def.name) },
      get(name) { return h.tools.get(name) },
    },
    sessionController: {
      async list(req, signal) { assert.deepEqual(req, {}); assert.ok(signal); return { items: h.items } },
      async create(req) {
        assert.deepEqual(req, { workspaceId: 'w1' })
        const sessionId = 's-created-' + (h.created = (h.created || 0) + 1)
        h.items.push({ sessionId, cwd: 'C:\\work', updatedAt: 3, running: false, agentAvailable: true, blank: true })
        h.wsIds.push(sessionId)
        return { sessionId, agentPreset: 'standard' }
      },
    },
    workspaceRegistry: { list() { return [workspace] }, archivedSessionIds: [], async archiveSession() {} },
    effect(fn) { h.cleanup = fn(); return h.cleanup },
  }
  if (exposeGet) h.ctx.get = (name) => {
    if (name !== 'agentAutomation') return undefined
    if (getThrows) throw new Error('optional capability lookup unavailable')
    return automation || undefined
  }
  if (exposeProperty) h.ctx.agentAutomation = automation || undefined
  apply(h.ctx)
  h.exec = (id) => ({ agent: { id }, signal: new AbortController().signal })
  h.emit = (type, id, data) => { for (const fn of [...h.listeners]) fn({ id }, { type, data }) }
  h.echo = (childId, eventId, body, { sender = 's-ctrl-1', kind = 'agent-message' } = {}) => {
    const data = { source: { kind, senderSessionId: sender }, content: [{ type: 'text', text: `Session ${sender} sent a message: ${body}` }] }
    if (eventId !== undefined && eventId !== null) data.id = eventId
    h.emit('user/message', childId, data)
  }
  h.assistant = (childId, turn, text) => h.emit('assistant/message', childId, { turn, message: { content: [{ type: 'text', text }] } })
  h.turnEnd = (childId, turn, kind = 'completed') => h.emit('turn/end', childId, { turn, reason: { kind } })
  h.dispose = () => { if (h.cleanup) { const cleanup = h.cleanup; h.cleanup = null; cleanup() } }
  h.logs = () => h.warnings.flatMap((args) => args.map((arg) => arg instanceof Error ? `${arg.name}: ${arg.message}` : String(arg))).join('\n')
  h.noSecret = (...secrets) => {
    const logs = h.logs()
    for (const secret of secrets) { assert.ok(!logs.includes(secret), 'warning leaked a raw receipt token') }
  }
  return h
}
function fakeAutomation(overrides = {}) {
  let n = 0
  const behavior = {
    issueCallsInternal: [],
    async issue() { return 'tok-' + (++n) },
    async void() {},
    async mark() {},
    ...overrides,
  }
  return {
    async issueReportToken(input) { return this.issue(input) },
    async voidReceipt(token) { return this.void(token) },
    async markReceiptReported(token) { return this.mark(token) },
    ...behavior,
  }
}
function receiptLines(body) { return [...body.matchAll(/^\[\[DSH-TURN-RECEIPT:([^\]\r\n]+)\]\]$/gm)].map((match) => match[1]) }
function footerToken(body) { const match = /\n\[dsh-turn-receipt:([^\]]+)\]$/.exec(body); return match && match[1] }
function reportIds(body) { return /^directive_message_ids: (.*)$/m.exec(body)?.[1] }

await scenario('optional peer absent: wrapper and report work without receipt UI or footer', async () => {
  const h = harness()
  try {
    const result = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'plain directive' }, h.exec('s-ctrl-1'))
    assert.equal(result.status, 'sent')
    assert.deepEqual(h.sent[0].args, { session_id: 's-x', message: 'plain directive' })
    h.echo('s-x', result.message_id, h.sent[0].args.message)
    h.turnEnd('s-x', 1)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.equal(receiptLines(h.relays[0].args.message).length, 0)
    assert.ok(!h.relays[0].args.message.includes('DSH-TURN-RECEIPT'))
    assert.deepEqual(h.warnings, [])
  } finally { h.dispose() }
})

await scenario('optional peer via actual-context property and missing methods both degrade cleanly', async () => {
  for (const [exposeGet, exposeProperty, full] of [[false, true, true], [true, false, false]]) {
    const auto = fakeAutomation()
    if (!full) { auto.issueReportToken = undefined; auto.voidReceipt = undefined; auto.markReceiptReported = undefined }
    const h = harness({ automation: auto, exposeGet, exposeProperty })
    try {
      const result = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'D' }, h.exec('s-ctrl-1'))
      assert.equal(result.status, 'sent')
      if (full) {
        assert.equal(footerToken(h.sent[0].args.message), 'tok-1')
        assert.equal(h.issueCalls.length, 1)
      } else {
        assert.equal(h.sent[0].args.message, 'D')
        assert.equal(h.issueCalls.length, 0)
      }
      assert.ok(!JSON.stringify(result).includes('tok-'))
      h.echo('s-x', result.message_id, h.sent[0].args.message)
      h.turnEnd('s-x', 1)
      await flush()
      assert.equal(h.relays.length, 1)
      h.noSecret('tok-1')
    } finally { h.dispose() }
  }
})

await scenario('issue precedes send; token only in outbound footer; report control line and post-ack mark', async () => {
  const ack = deferred()
  const auto = fakeAutomation()
  const h = harness({ automation: auto, reportHandler: async () => ack.promise })
  try {
    const result = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'Do the task' }, h.exec('s-ctrl-1'))
    assert.deepEqual(h.issueCalls.map(({ controllerSessionId, childSessionId }) => ({ controllerSessionId, childSessionId })), [{ controllerSessionId: 's-ctrl-1', childSessionId: 's-x' }])
    assert.deepEqual(h.events, ['issue:s-x', 'send:s-x'])
    assert.equal(result.status, 'sent')
    assert.equal(result.message_id, 'm-1')
    assert.ok(!JSON.stringify(result).includes('tok-1'))
    assert.equal(h.sent[0].args.message, 'Do the task\n[dsh-turn-receipt:tok-1]')
    assert.equal(footerToken(h.sent[0].args.message), 'tok-1')
    h.echo('s-x', result.message_id, h.sent[0].args.message)
    assert.deepEqual(h.voidCalls, [])
    assert.deepEqual(h.markCalls, [])
    h.assistant('s-x', 4, 'Finished. Echo copy:\n[dsh-turn-receipt:tok-1]\n[[DSH-TURN-RECEIPT:tok-1]]\nraw-repeated tok-1')
    h.turnEnd('s-x', 4)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.deepEqual(h.markCalls, [], 'must not mark before official delivery confirms a message_id')
    const body = h.relays[0].args.message
    assert.deepEqual(h.relays[0].args, { session_id: 's-ctrl-1', message: body })
    assert.equal(h.relays[0].exec.agent.id, 's-x')
    assert.ok(h.relays[0].exec.signal instanceof AbortSignal)
    assert.deepEqual(receiptLines(body), ['tok-1'])
    assert.equal(body.split('tok-1').length - 1, 1, 'raw token appears only in the mandated control line')
    assert.match(body, /^directive_message_ids: m-1\n/m)
    assert.match(body, /^turn: 4\n/m)
    ack.resolve({ message_id: 'wake-confirmed' })
    await flush()
    assert.deepEqual(h.markCalls, ['tok-1'])
    assert.deepEqual(h.voidCalls, [])
    assert.deepEqual(h.warnings, [])
  } finally { h.dispose() }
})

await scenario('synchronous consumption during send is reconciled before the transport returns its ID', async () => {
  const auto = fakeAutomation()
  const h = harness({ automation: auto, sendHandler: async (args) => {
    // A fake transport may emit consumption synchronously before resolving.
    h.echo('s-x', 'm-sync', args.message)
    return { message_id: 'm-sync' }
  } })
  try {
    const result = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'Synchronous directive' }, h.exec('s-ctrl-1'))
    assert.equal(result.message_id, 'm-sync')
    assert.equal(footerToken(h.sent[0].args.message), 'tok-1')
    assert.deepEqual(h.voidCalls, [], 'a consumed receipt must not be voided')
    assert.equal(h.relays.length, 0)
    h.assistant('s-x', 1, 'Synchronous work finished')
    h.turnEnd('s-x', 1)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.match(h.relays[0].args.message, /^directive_message_ids: m-sync$/m)
    assert.deepEqual(receiptLines(h.relays[0].args.message), ['tok-1'])
    assert.deepEqual(h.markCalls, ['tok-1'])
    assert.deepEqual(h.voidCalls, [])
  } finally { h.dispose() }
})

await scenario('a later child reply quoting an earlier bare receipt is redacted; only its current consumed token is reported', async () => {
  const h = harness({ automation: fakeAutomation() })
  try {
    const first = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'First task' }, h.exec('s-ctrl-1'))
    h.echo('s-x', first.message_id, h.sent[0].args.message)
    h.assistant('s-x', 1, 'First task complete')
    h.turnEnd('s-x', 1)
    await flush()
    assert.deepEqual(receiptLines(h.relays[0].args.message), ['tok-1'])
    assert.deepEqual(h.markCalls, ['tok-1'])

    const second = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'Second task' }, h.exec('s-ctrl-1'))
    h.echo('s-x', second.message_id, h.sent[1].args.message)
    // A real child can retain and replay the previous turn's footer in its
    // final answer, even though that receipt is no longer active.
    h.assistant('s-x', 2, 'Replaying tok-1 and tok-2; also [dsh-turn-receipt:tok-1], [[DSH-TURN-RECEIPT:tok-2]]')
    h.turnEnd('s-x', 2)
    await flush()
    assert.equal(h.relays.length, 2)
    const secondReport = h.relays[1].args.message
    assert.ok(!secondReport.includes('tok-1'), 'an earlier bare receipt must not leak into a later report')
    assert.deepEqual(receiptLines(secondReport), ['tok-2'])
    assert.equal(secondReport.replace('\n[[DSH-TURN-RECEIPT:tok-2]]', '').includes('tok-2'), false, 'the current token is permitted only in its control line')
    assert.ok(secondReport.includes('[redacted-receipt]'))
    assert.deepEqual(h.markCalls, ['tok-1', 'tok-2'])
    assert.deepEqual(h.voidCalls, [])
    h.noSecret('tok-1', 'tok-2')
  } finally { h.dispose() }
})

await scenario('report rejection or missing ack never marks; later confirmed delivery does', async () => {
  const replies = [
    async () => { throw new Error('inbox unavailable [[DSH-TURN-RECEIPT:tok-1]] [dsh-turn-receipt:tok-1]') },
    async () => ({}),
    async () => ({ message_id: 'wake-3' }),
  ]
  const h = harness({ automation: fakeAutomation(), reportHandler: async (...args) => replies[h.relays.length - 1](...args) })
  try {
    for (let i = 0; i < 3; i++) {
      const result = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'run-' + i }, h.exec('s-ctrl-1'))
      h.echo('s-x', result.message_id, h.sent[i].args.message)
      h.turnEnd('s-x', i + 1)
      await flush()
    }
    assert.equal(h.relays.length, 3)
    assert.deepEqual(h.markCalls, ['tok-3'])
    assert.equal(h.warnings.length, 2)
    assert.match(h.logs(), /automatic child-turn report for s-x could not wake s-ctrl-1/)
    assert.ok(!h.logs().includes('tok-1'))
    assert.ok(!h.logs().includes('DSH-TURN-RECEIPT:tok-1'))
    assert.ok(!h.logs().includes('dsh-turn-receipt:tok-1'))
    h.noSecret('tok-1', 'tok-2', 'tok-3')
  } finally { h.dispose() }
})

await scenario('mark failure is contained and redacted; report still happened and no retries', async () => {
  const auto = fakeAutomation({ async mark(token) { throw new Error(`arm lookup failed for ${token} [[DSH-TURN-RECEIPT:${token}]]`) } })
  const h = harness({ automation: auto })
  try {
    const result = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'work' }, h.exec('s-ctrl-1'))
    h.echo('s-x', result.message_id, h.sent[0].args.message)
    h.turnEnd('s-x', 1)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.deepEqual(h.markCalls, ['tok-1'])
    assert.equal(h.warnings.length, 1)
    assert.match(h.logs(), /could not mark receipt reported for child s-x/)
    h.noSecret('tok-1')
  } finally { h.dispose() }
})

await scenario('official dispatch throw voids token, redacts public error, and never reports failed send', async () => {
  let calls = 0
  const h = harness({ automation: fakeAutomation(), sendHandler: async (args) => {
    calls++
    if (calls === 1) throw new Error(`transport rejected ${footerToken(args.message)} and [[DSH-TURN-RECEIPT:tok-1]]`)
    return { message_id: 'm-ok' }
  } })
  try {
    const tool = h.tools.get('session_dispatch')
    await assert.rejects(tool.execute({ session_id: 's-x', message: 'fail me' }, h.exec('s-ctrl-1')), (error) => {
      assert.match(error.message, /transport rejected/)
      assert.match(error.message, /redacted/)
      assert.ok(!error.message.includes('tok-1'))
      return true
    })
    assert.deepEqual(h.voidCalls, ['tok-1'])
    assert.deepEqual(h.markCalls, [])
    h.echo('s-x', 'm-1', h.sent[0].args.message)
    h.turnEnd('s-x', 1)
    await flush()
    assert.equal(h.relays.length, 0)
    const result = await tool.execute({ session_id: 's-x', message: 'retry' }, h.exec('s-ctrl-1'))
    assert.equal(result.status, 'sent')
    assert.equal(footerToken(h.sent[1].args.message), 'tok-2')
    assert.ok(!JSON.stringify(result).includes('tok-2'))
    assert.deepEqual(h.voidCalls, ['tok-1'])
    h.noSecret('tok-1', 'tok-2')
  } finally { h.dispose() }
})

await scenario('session_create transport failure voids, redacts returned error; success tracks normally', async () => {
  let calls = 0
  const h = harness({ automation: fakeAutomation(), sendHandler: async (args) => {
    calls++
    if (calls === 1) throw new Error(`create-send failed [dsh-turn-receipt:${footerToken(args.message)}]`)
    return { message_id: 'created-msg-1' }
  } })
  try {
    const tool = h.tools.get('session_create')
    const failed = await tool.execute({ message: 'hello created' }, h.exec('s-ctrl-1'))
    assert.equal(failed.status, 'created_message_unconfirmed')
    assert.equal(failed.session_id, 's-created-1')
    assert.ok(!JSON.stringify(failed).includes('tok-1'))
    assert.match(failed.error, /redacted/)
    assert.deepEqual(h.voidCalls, ['tok-1'])
    const ok = await tool.execute({ message: 'hello second' }, h.exec('s-ctrl-1'))
    assert.equal(ok.status, 'dispatched')
    assert.equal(ok.session_id, 's-created-2')
    assert.equal(ok.message_id, 'created-msg-1')
    assert.ok(!JSON.stringify(ok).includes('tok-2'))
    assert.equal(footerToken(h.sent[1].args.message), 'tok-2')
    h.echo('s-created-1', 'm-1', h.sent[0].args.message)
    h.turnEnd('s-created-1', 1)
    await flush()
    assert.equal(h.relays.length, 0)
    h.echo('s-created-2', 'created-msg-1', h.sent[1].args.message)
    h.turnEnd('s-created-2', 1)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.equal(h.relays[0].args.session_id, 's-ctrl-1')
    assert.deepEqual(receiptLines(h.relays[0].args.message), ['tok-2'])
    h.noSecret('tok-1', 'tok-2')
  } finally { h.dispose() }
})

await scenario('issue rejection/invalid token/partial capability: dispatch continues without receipt', async () => {
  const h = harness({ automation: fakeAutomation({ async issue(mode) { return mode } }) })
  try {
    let mode = 'throw'
    h.automationState.issue = async () => { if (mode === 'throw') throw new Error('engine not ready'); if (mode === 'invalid') return 'invalid token with spaces'; return 'tok-never-used' }
    const tool = h.tools.get('session_dispatch')
    const first = await tool.execute({ session_id: 's-x', message: 'first' }, h.exec('s-ctrl-1'))
    assert.equal(first.status, 'sent')
    assert.equal(h.sent[0].args.message, 'first')
    mode = 'invalid'
    const second = await tool.execute({ session_id: 's-x', message: 'second' }, h.exec('s-ctrl-1'))
    assert.equal(second.status, 'sent')
    assert.equal(h.sent[1].args.message, 'second')
    h.echo('s-x', first.message_id, h.sent[0].args.message)
    h.echo('s-x', second.message_id, h.sent[1].args.message)
    h.turnEnd('s-x', 5)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.equal(receiptLines(h.relays[0].args.message).length, 0)
    assert.deepEqual(h.markCalls, [])
    assert.deepEqual(h.voidCalls, [])
    assert.equal(h.warnings.length, 2)
    assert.match(h.logs(), /could not issue receipt/)
    assert.match(h.logs(), /invalid token/)
  } finally { h.dispose() }
})

await scenario('issue timeout: fake clock proceeds unreceipted, late token voided, no raw leak', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const late = deferred()
  const h = harness({ automation: fakeAutomation({ issue: async () => late.promise }) })
  try {
    const pending = h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'timeout work' }, h.exec('s-ctrl-1'))
    await flush()
    assert.equal(h.issueCalls.length, 1)
    assert.equal(h.sent.length, 0)
    mock.timers.tick(RECEIPT_ISSUE_TIMEOUT_MS)
    const result = await pending
    assert.equal(result.status, 'sent')
    assert.equal(h.sent[0].args.message, 'timeout work')
    assert.equal(h.warnings.length, 1)
    assert.match(h.logs(), /timed out/)
    late.resolve('tok-late-secret')
    await flush()
    assert.deepEqual(h.voidCalls, ['tok-late-secret'])
    assert.ok(!h.logs().includes('tok-late-secret'))
    h.echo('s-x', result.message_id, h.sent[0].args.message)
    h.turnEnd('s-x', 1)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.deepEqual(receiptLines(h.relays[0].args.message), [])
    h.noSecret('tok-late-secret')
  } finally { h.dispose(); mock.timers.reset() }
})

await scenario('caller abort during optional issue cancels before transport and voids a late token', async () => {
  const late = deferred()
  const h = harness({ automation: fakeAutomation({ issue: async () => late.promise }) })
  try {
    const control = new AbortController()
    const pending = h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'cancel me' }, { agent: { id: 's-ctrl-1' }, signal: control.signal })
    await flush()
    assert.equal(h.issueCalls.length, 1)
    control.abort()
    await assert.rejects(pending, /SESSION_DISPATCH_ABORTED/)
    assert.equal(h.sent.length, 0)
    late.resolve('tok-late-abort')
    await flush()
    assert.deepEqual(h.voidCalls, ['tok-late-abort'])
    h.noSecret('tok-late-abort')
    assert.match(h.logs(), /was cancelled/)
  } finally { h.dispose() }
})

await scenario('effect disposal during issue or accepted send aborts/voids pending without reporting', async () => {
  const late = deferred()
  const h = harness({ automation: fakeAutomation({ issue: async () => late.promise }) })
  try {
    const pending = h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'dispose during issue' }, h.exec('s-ctrl-1'))
    await flush()
    h.dispose()
    await assert.rejects(pending, /SESSION_DISPATCH_ABORTED/)
    assert.equal(h.sent.length, 0)
    late.resolve('tok-late-dispose')
    await flush()
    assert.deepEqual(h.voidCalls, ['tok-late-dispose'])
    h.noSecret('tok-late-dispose')
  } finally { h.dispose() }

  const gate = deferred()
  const k = harness({ automation: fakeAutomation(), sendHandler: async () => gate.promise })
  try {
    const pending = k.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'dispose while transport owns it' }, k.exec('s-ctrl-1'))
    await flush()
    assert.equal(k.sent.length, 1)
    k.dispose()
    assert.deepEqual(k.voidCalls, ['tok-1'])
    gate.resolve({ message_id: 'm-owned' })
    const result = await pending
    assert.equal(result.status, 'sent')
    assert.equal(result.message_id, 'm-owned')
    k.echo('s-x', result.message_id, k.sent[0].args.message)
    k.turnEnd('s-x', 1)
    await flush()
    assert.equal(k.relays.length, 0)
    assert.deepEqual(k.markCalls, [])
    assert.deepEqual(k.voidCalls, ['tok-1'])
    k.noSecret('tok-1')
  } finally { k.dispose() }
})

await scenario('exact message IDs: out-of-order echoes, duplicates and acceptance-order report', async () => {
  const h = harness({ automation: fakeAutomation() })
  try {
    const tool = h.tools.get('session_dispatch')
    const results = []
    for (const text of ['D1', 'D2', 'D3']) results.push(await tool.execute({ session_id: 's-x', message: text }, h.exec('s-ctrl-1')))
    assert.deepEqual(results.map((r) => r.message_id), ['m-1', 'm-2', 'm-3'])
    assert.deepEqual(h.sent.map(({ args }) => footerToken(args.message)), ['tok-1', 'tok-2', 'tok-3'])
    h.echo('s-x', 'm-2', h.sent[1].args.message)
    h.echo('s-x', 'm-2', h.sent[1].args.message)
    h.echo('s-x', 'm-1', h.sent[0].args.message)
    h.echo('s-x', 'm-3', h.sent[2].args.message)
    assert.equal(h.relays.length, 0)
    h.turnEnd('s-x', 7)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.equal(reportIds(h.relays[0].args.message), 'm-1, m-2, m-3')
    assert.deepEqual(receiptLines(h.relays[0].args.message), ['tok-1', 'tok-2', 'tok-3'])
    assert.deepEqual(h.markCalls, ['tok-1', 'tok-2', 'tok-3'])
    assert.deepEqual(h.voidCalls, [])
    h.noSecret('tok-1', 'tok-2', 'tok-3')
  } finally { h.dispose() }
})

await scenario('missing message IDs: legacy FIFO is per child, not global', async () => {
  const h = harness({ automation: fakeAutomation() })
  try {
    const tool = h.tools.get('session_dispatch')
    const x1 = await tool.execute({ session_id: 's-x', message: 'X1' }, h.exec('s-ctrl-1'))
    const y1 = await tool.execute({ session_id: 's-y', message: 'Y1' }, h.exec('s-ctrl-1'))
    const x2 = await tool.execute({ session_id: 's-x', message: 'X2' }, h.exec('s-ctrl-1'))
    h.echo('s-y', undefined, h.sent[1].args.message)
    h.echo('s-x', undefined, h.sent[0].args.message)
    h.echo('s-x', undefined, h.sent[2].args.message)
    h.turnEnd('s-y', 1)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.equal(h.relays[0].args.session_id, 's-ctrl-1')
    assert.equal(reportIds(h.relays[0].args.message), y1.message_id)
    assert.deepEqual(receiptLines(h.relays[0].args.message), ['tok-2'])
    h.turnEnd('s-x', 2)
    await flush()
    assert.equal(h.relays.length, 2)
    assert.equal(reportIds(h.relays[1].args.message), `${x1.message_id}, ${x2.message_id}`)
    assert.deepEqual(receiptLines(h.relays[1].args.message), ['tok-1', 'tok-3'])
    assert.deepEqual(h.markCalls, ['tok-2', 'tok-1', 'tok-3'])
  } finally { h.dispose() }
})

await scenario('parent and child scoping: same IDs do not cross children or Controllers', async () => {
  const h = harness({ automation: fakeAutomation(), sendHandler: async () => ({ message_id: 'same-id' }) })
  try {
    await h.tools.get('session_list').execute({}, h.exec('s-ctrl-2'))
    const tool = h.tools.get('session_dispatch')
    const x = await tool.execute({ session_id: 's-x', message: 'X from C1' }, h.exec('s-ctrl-1'))
    const y = await tool.execute({ session_id: 's-y', message: 'Y from C1' }, h.exec('s-ctrl-1'))
    assert.equal(x.message_id, 'same-id'); assert.equal(y.message_id, 'same-id')
    // Wrong child, wrong parent, wrong source kind and an unknown sender cannot consume X.
    h.echo('s-y', 'same-id', h.sent[0].args.message)
    h.echo('s-x', 'same-id', h.sent[0].args.message, { sender: 's-ctrl-2' })
    h.echo('s-x', 'same-id', h.sent[0].args.message, { sender: 's-ctrl-1', kind: 'user' })
    h.echo('s-x', 'same-id', h.sent[0].args.message, { sender: 's-unknown' })
    // A genuine low-level message from the other known Controller carries no
    // receipt footer and is tracked separately, even when the ID collides.
    h.echo('s-x', 'same-id', 'direct message from Controller Two', { sender: 's-ctrl-2' })
    h.turnEnd('s-x', 1)
    await flush()
    // The known Controller Two's extra agent-message is a real inferred directive
    // for C2, but it must not steal C1's pending record or its receipt.
    assert.equal(h.relays.length, 1)
    assert.equal(h.relays[0].args.session_id, 's-ctrl-2')
    assert.deepEqual(receiptLines(h.relays[0].args.message), [])
    assert.deepEqual(h.markCalls, [])
    h.echo('s-x', 'same-id', h.sent[0].args.message)
    h.turnEnd('s-x', 2)
    h.echo('s-y', 'same-id', h.sent[1].args.message)
    h.turnEnd('s-y', 1)
    await flush()
    assert.equal(h.relays.length, 3)
    const c1x = h.relays[1]
    const c1y = h.relays[2]
    assert.equal(c1x.args.session_id, 's-ctrl-1')
    assert.equal(c1y.args.session_id, 's-ctrl-1')
    assert.equal(reportIds(c1x.args.message), 'same-id')
    assert.equal(reportIds(c1y.args.message), 'same-id')
    assert.deepEqual(receiptLines(c1x.args.message), ['tok-1'])
    assert.deepEqual(receiptLines(c1y.args.message), ['tok-2'])
    assert.deepEqual(h.markCalls, ['tok-1', 'tok-2'])
    assert.deepEqual(h.voidCalls, [])
    h.noSecret('tok-1', 'tok-2')
  } finally { h.dispose() }
})

await scenario('same child, two parents in one turn: separate reports, IDs, receipts and marks', async () => {
  let id = 0
  const h = harness({ automation: fakeAutomation(), sendHandler: async () => ({ message_id: 'id-' + (++id) }) })
  try {
    const tool = h.tools.get('session_dispatch')
    const one = await tool.execute({ session_id: 's-x', message: 'from one' }, h.exec('s-ctrl-1'))
    const two = await tool.execute({ session_id: 's-x', message: 'from two' }, h.exec('s-ctrl-2'))
    h.echo('s-x', one.message_id, h.sent[0].args.message, { sender: 's-ctrl-1' })
    h.echo('s-x', two.message_id, h.sent[1].args.message, { sender: 's-ctrl-2' })
    h.assistant('s-x', 4, 'Final report. Other private footer [dsh-turn-receipt:tok-2] and token tok-2 must not reach parent one.')
    h.turnEnd('s-x', 4)
    await flush()
    assert.equal(h.relays.length, 2)
    const r1 = h.relays.find((r) => r.args.session_id === 's-ctrl-1')
    const r2 = h.relays.find((r) => r.args.session_id === 's-ctrl-2')
    assert.ok(r1 && r2)
    assert.equal(reportIds(r1.args.message), one.message_id)
    assert.equal(reportIds(r2.args.message), two.message_id)
    assert.deepEqual(receiptLines(r1.args.message), ['tok-1'])
    assert.deepEqual(receiptLines(r2.args.message), ['tok-2'])
    assert.equal(r1.args.message.split('tok-1').length - 1, 1)
    assert.equal(r2.args.message.split('tok-2').length - 1, 1)
    assert.ok(!r1.args.message.includes('tok-2'))
    assert.match(r1.args.message, /redacted-receipt/)
    assert.deepEqual(h.markCalls.sort(), ['tok-1', 'tok-2'])
    assert.deepEqual(h.voidCalls, [])
    h.noSecret('tok-1', 'tok-2')
  } finally { h.dispose() }
})

await scenario('automated report and receipt echoes cannot recurse or consume directives', async () => {
  const h = harness({ automation: fakeAutomation() })
  try {
    const tool = h.tools.get('session_dispatch')
    const result = await tool.execute({ session_id: 's-x', message: 'work' }, h.exec('s-ctrl-1'))
    h.echo('s-x', result.message_id, h.sent[0].args.message)
    h.turnEnd('s-x', 1)
    await flush()
    assert.equal(h.relays.length, 1)
    // Mark the child as a known Controller too, exercising nested presets.
    await h.tools.get('session_list').execute({}, h.exec('s-x'))
    const autoReport = h.relays[0].args.message
    h.echo('s-ctrl-1', 'auto-report-echo', autoReport, { sender: 's-x' })
    h.echo('s-ctrl-1', 'auto-report-same-owner', autoReport)
    h.echo('s-ctrl-1', 'receipt-only', '[[DSH-TURN-RECEIPT:tok-1]]\nengine control echo', { sender: 's-x' })
    h.echo('s-ctrl-1', 'generic-receipt-only', '[[DSH-ANY-RECEIPT:not-a-directive]]\nengine control echo', { sender: 's-x' })
    h.turnEnd('s-ctrl-1', 1)
    await flush()
    assert.equal(h.relays.length, 1)
    assert.deepEqual(h.markCalls, ['tok-1'])
    assert.deepEqual(h.voidCalls, [])
    h.noSecret('tok-1')
    // Ordinary directives are still tracked after automated echoes are skipped.
    const next = await tool.execute({ session_id: 's-x', message: 'real follow-up' }, h.exec('s-ctrl-1'))
    h.echo('s-x', next.message_id, h.sent[1].args.message)
    h.turnEnd('s-x', 2)
    await flush()
    assert.equal(h.relays.length, 2)
    assert.deepEqual(receiptLines(h.relays[1].args.message), ['tok-2'])
  } finally { h.dispose() }
})

await scenario('pending dispatch TTL disarms receipt; late echo is tombstoned', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const h = harness({ automation: fakeAutomation() })
  try {
    const result = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'queued too long' }, h.exec('s-ctrl-1'))
    assert.equal(result.status, 'sent')
    mock.timers.tick(PENDING_DISPATCH_TTL_MS)
    await flush()
    assert.deepEqual(h.voidCalls, ['tok-1'])
    assert.equal(h.warnings.length, 1)
    assert.match(h.logs(), /timed out before consumption/)
    h.echo('s-x', result.message_id, h.sent[0].args.message)
    h.turnEnd('s-x', 1)
    await flush()
    assert.equal(h.relays.length, 0)
    assert.deepEqual(h.markCalls, [])
    assert.deepEqual(h.voidCalls, ['tok-1'])
    h.noSecret('tok-1')
  } finally { h.dispose(); mock.timers.reset() }
})

await scenario('active-turn TTL: consumed receipt stays engine-owned; no void or late report', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const h = harness({ automation: fakeAutomation() })
  try {
    const result = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'long turn' }, h.exec('s-ctrl-1'))
    h.echo('s-x', result.message_id, h.sent[0].args.message)
    mock.timers.tick(ACTIVE_TURN_TTL_MS)
    await flush()
    assert.deepEqual(h.voidCalls, [])
    assert.equal(h.warnings.length, 1)
    assert.match(h.logs(), /dropped stale consumed-turn tracking/)
    h.assistant('s-x', 2, 'too late')
    h.turnEnd('s-x', 2)
    await flush()
    assert.equal(h.relays.length, 0)
    assert.deepEqual(h.markCalls, [])
    assert.deepEqual(h.voidCalls, [])
    h.noSecret('tok-1')
  } finally { h.dispose(); mock.timers.reset() }
})

await scenario('disconnect: dispose aborts in-flight report signal, does not mark or void consumed receipt', async () => {
  const sendGate = deferred()
  const h = harness({ automation: fakeAutomation(), reportHandler: async () => sendGate.promise })
  try {
    const result = await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'work' }, h.exec('s-ctrl-1'))
    h.echo('s-x', result.message_id, h.sent[0].args.message)
    h.turnEnd('s-x', 1)
    await flush()
    assert.equal(h.relays.length, 1)
    const relaySignal = h.relays[0].exec.signal
    assert.equal(relaySignal.aborted, false)
    h.dispose()
    assert.equal(relaySignal.aborted, true)
    sendGate.reject(new Error('transport closed with [[DSH-TURN-RECEIPT:tok-1]]'))
    await flush()
    assert.equal(h.markCalls.length, 0)
    assert.deepEqual(h.voidCalls, [])
    assert.deepEqual(h.warnings, [], 'disposed report rejection is contained without logging secrets')
    h.noSecret('tok-1')
  } finally { h.dispose() }
})

await scenario('expired pending void failure is contained and redacted', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const h = harness({ automation: fakeAutomation({ async void(token) { throw new Error(`void failed ${token} [[DSH-TURN-RECEIPT:${token}]]`) } }) })
  try {
    await h.tools.get('session_dispatch').execute({ session_id: 's-x', message: 'work' }, h.exec('s-ctrl-1'))
    mock.timers.tick(PENDING_DISPATCH_TTL_MS)
    await flush()
    assert.deepEqual(h.voidCalls, ['tok-1'])
    assert.equal(h.warnings.length, 2)
    assert.match(h.logs(), /could not void receipt for child s-x/)
    h.noSecret('tok-1')
  } finally { h.dispose(); mock.timers.reset() }
})

assert.equal(PENDING_DISPATCH_TTL_MS, 1800000)
assert.equal(ACTIVE_TURN_TTL_MS, 86400000)
assert.equal(RECEIPT_ISSUE_TIMEOUT_MS, 5000)
assert.deepEqual(mod.inject, ['tools', 'sessionController', 'workspaceRegistry'])
console.log(`PASS controller receipts: ${passed.length}/${scenarios} offline scenarios verified (optional peer, scoped FIFO/exact IDs, redaction, report ack/mark, timeout/abort/disposal)`)
