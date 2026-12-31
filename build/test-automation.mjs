// Integration checks for the vendored dsh-agent-automation runtime. They use
// only deterministic fake host services; no model, real session or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apply, name, inject } from 'dsh-project-session-controller-preset/automation';

class FakeSchedule {
  constructor() { this.tasks = new Map(); this.submissions = []; this.seq = 0; }
  async create(request, actor) { const id = `schedule-tool-${++this.seq}`; const task = { id, ...structuredClone(request), status: 'active', scheduledAt: request.timing.at, involved: actor }; this.tasks.set(id, task); return structuredClone(task); }
  async view({ id }) { return this.tasks.has(id) ? structuredClone(this.tasks.get(id)) : { id, code: 'schedule_not_found' }; }
  async edit(request) { if (!this.tasks.has(request.id)) return { id: request.id, code: 'schedule_not_found' }; if (request.action === 'delete') { this.tasks.delete(request.id); return { id: request.id, deleted: true }; } throw new Error('unexpected edit'); }
  async submit(id, candidate) { this.submissions.push({ id, text: candidate.text }); }
}

test('vendored automation registers six preset-scoped tools and observes session events globally', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-psc-automation-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const schedule = new FakeSchedule();
  const tools = [];
  const handlers = new Map();
  const handlerOptions = new Map();
  const disposers = [];
  const warnings = [];
  const ctx = {
    schedule,
    llm: { async *stream() { yield { type: 'finish', reason: { kind: 'stop' } }; } },
    tools: { register(def) { tools.push(def); return () => { tools.splice(tools.indexOf(def), 1); }; } },
    effect(fn) { const disposer = fn(); if (typeof disposer === 'function') disposers.push(disposer); },
    on(event, handler, options) { handlers.set(event, handler); handlerOptions.set(event, options); },
    logger: { warn(message) { warnings.push(message); } },
  };
  assert.equal(name, 'agent-automation');
  assert.deepEqual(inject, ['tools', 'schedule', 'llm']);
  apply(ctx, { stateFile: path.join(dir, 'state.json') });
  assert.deepEqual(tools.map((item) => item.name), [
    'automation_condition_create', 'automation_condition_list', 'automation_condition_get',
    'automation_condition_update', 'automation_condition_delete', 'automation_condition_run',
  ]);
  assert.deepEqual(handlerOptions.get('session/event'), { global: true });
  const exec = { agent: { session: { id: 'sess-controller' } } };
  const createdText = await tools[0].execute({ name: 'Review completed work', kind: 'session_end', outcomes: ['completed'], prompt: 'Check the final result.' }, exec);
  const condId = /"id": "(cond-[a-f0-9]+)"/.exec(createdText)[1];
  assert.equal([...schedule.tasks.values()][0].involved, 'sess-controller');
  const handler = handlers.get('session/event');
  handler({ id: 'sess-controller' }, { type: 'turn/start', data: { turn: 1 } });
  handler({ id: 'sess-controller' }, { type: 'user/message', data: { turn: 1, source: { kind: 'user' }, content: [{ type: 'text', text: 'Execute once.' }] } });
  handler({ id: 'sess-controller' }, { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: 'Final result from the managed session.' }] } } });
  handler({ id: 'child-session' }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  handler({ id: 'sess-controller' }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  for (let index = 0; index < 100 && schedule.submissions.length === 0; index++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(schedule.submissions.length, 1);
  assert.match(schedule.submissions[0].text, new RegExp(`\\[dsh-condition:${condId}\\]`));
  assert.match(schedule.submissions[0].text, /Final result from the managed session/);
  assert.equal(warnings.some((item) => item.includes('失败')), false, warnings.join('\n'));
  for (const dispose of disposers.reverse()) { try { await dispose(); } catch { /* disposal order */ } }
  console.log('PASS automation: six tools registered; scoped preset uses global session observation; native Schedule delivery verified with fakes');
});
