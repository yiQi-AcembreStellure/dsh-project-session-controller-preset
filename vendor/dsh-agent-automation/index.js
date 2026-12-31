import { ConditionManager, KINDS, SESSION_REASONS, GITHUB_EVENTS, PARAM_KEYS } from './engine.js'
import { createLlmJudge } from './llm-judge.js'

export const name = 'agent-automation'
/** Official Schedule supplies durable native tasks, inbox delivery and receipts; this plugin only watches conditions. */
export const inject = ['tools', 'schedule', 'llm']

function argObject(args) { if (args === undefined || args === null) return {}; if (typeof args !== 'object' || Array.isArray(args)) throw new Error('参数必须是一个对象。'); return args }
function checkArgs(args, allowed) { const a = argObject(args); const bad = Object.keys(a).filter(key => !allowed.includes(key)); if (bad.length) throw new Error(`未知或不适用于此工具的字段：${bad.join(', ')}。`); return a }
function actorOf(exec) { return exec?.agent?.session?.id ?? exec?.agent?.session?.header?.id ?? exec?.session?.id ?? exec?.agent?.id }
function errorText(error) { return `${typeof error?.code === 'string' ? `${error.code}: ` : ''}${error?.message ?? String(error)}` }
function pretty(value) { return JSON.stringify(value, null, 2) }

const KIND_KEYS = [...new Set(Object.values(PARAM_KEYS).flat())]
const CONDITION_TARGETS = ['current', 'new_once', 'new']
const JUDGE_PROPERTIES = {
  judgeEnabled: { type: 'boolean', description: '可选语义门槛，默认 false。false/省略：条件监听、去重、防抖和投递判断全程不调用任何 LLM；true：只对通过确定性检查的稳定候选调用一次指定模型，只有返回 notify:true 才投递，拒绝不调用主任务模型。启用时需提供 judgeProvider、judgeModel、judgePrompt。' },
  judgePrompt: { type: 'string', description: '启用 judge 时的判断要求：说明什么样的事件才值得打扰目标会话。会被发送给指定模型；事件内容与证据按不可信数据处理。' },
  judgeProvider: { type: 'string', description: '启用 judge 时调用的已配置 LLM provider id。' },
  judgeModel: { type: 'string', description: '启用 judge 时调用的已配置 LLM model id。' },
  judgeMaxTokens: { type: 'integer', minimum: 32, maximum: 2048, description: '可选判断的最大输出 token，默认 160。' },
}

export function buildToolDefinitions(manager, actorOfExec = actorOf) {
  const output = { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] }
  const tool = (name, description, parameters, run) => ({ name, description, parameters, output, execute: async (args, exec) => { try { return await run(args, exec) } catch (error) { throw new Error(errorText(error)) } } })

  const createArgs = ['name', 'kind', 'scheduleId', 'title', 'prompt', 'target', ...KIND_KEYS]
  const create = tool(
    'automation_condition_create',
    '创建一个事件投递条件，把事件作为观察数据交给 DSH 原生 Schedule 中已有的（或随条件新建的）任务。kind=session_end：一轮会话执行结束后投递（outcomes 可选 completed/aborted/blocked/error/max-tokens/interrupted，sessionId 省略时为当前会话）；github_update：监控公开 GitHub 仓库动态（默认 push、release，首次只建基线）；file_changed：本地文件内容/元数据变化；web_changed：HTTP 页面内容变化（首次只建基线）。省略 scheduleId 时会新建一个原生托管任务保存 title/prompt/target；传入 scheduleId 则绑定已有原生任务，此时不要传 title/prompt/target。投递成功只代表原生 Schedule 已写入目标会话收件箱，不代表模型已处理完成。默认 judgeEnabled:false 时，条件监听、去重、防抖和投递判断不发起任何 LLM 调用；开启可选 judge 后，只有稳定候选才会调用指定模型，拒绝不投递，连续判断失败三次后抑制该候选。',
    {
      type: 'object', additionalProperties: false, required: ['name', 'kind'],
      properties: {
        name: { type: 'string', description: '条件名称，便于识别的短名称。' }, kind: { type: 'string', enum: KINDS, description: '事件类型。' },
        scheduleId: { type: 'string', description: '可选：绑定已有的原生 Schedule task id；不传则新建托管原生任务。' },
        title: { type: 'string', description: '新建原生任务时的标题（默认“[条件] name”）；绑定已有任务时不要传。' },
        prompt: { type: 'string', description: '新建原生任务时，每次收到事件后要执行的指令；绑定已有任务时不要传。' },
        target: { type: 'string', enum: CONDITION_TARGETS, description: '新建原生任务的投递目标：current（默认，当前会话）、new_once（首个事件新建一个会话）或 new（每个事件新建会话）。' },
        sessionId: { type: 'string', description: '仅 session_end：要观察的会话 id；省略为当前会话。' },
        outcomes: { type: 'array', items: { type: 'string', enum: SESSION_REASONS }, description: '仅 session_end：只在这些结束原因时投递；省略为全部。' },
        repo: { type: 'string', description: '仅 github_update：owner/repository。' },
        events: { type: 'array', items: { type: 'string', enum: GITHUB_EVENTS }, description: '仅 github_update：要监听的事件，默认 ["push","release"]；all 为全部。' },
        branch: { type: 'string', description: '仅 github_update：可选，只监听该分支的 push。' },
        tokenEnv: { type: 'string', description: '仅 github_update：可选，保存 GitHub 令牌的环境变量名（不是令牌本身）。' },
        intervalSeconds: { type: 'integer', minimum: 30, maximum: 86400, description: '仅 github_update/web_changed：轮询周期（秒）；GitHub 默认 120，网页默认 300。' },
        path: { type: 'string', description: '仅 file_changed：要观察的本地绝对路径，支持 ~/ 开头。' },
        debounceSeconds: { type: 'integer', minimum: 0, maximum: 300, description: '仅 file_changed：最后一次变化后等待多少秒稳定再投递；默认 2。' },
        url: { type: 'string', description: '仅 web_changed：要检查的 http/https 页面地址。' },
        ...JUDGE_PROPERTIES,
      },
    },
    async (raw, exec) => { const a = checkArgs(argObject(raw), createArgs); const result = await manager.create(a, actorOfExec(exec)); return `已创建条件并接入原生 Schedule。\n${pretty(result)}\n\n托管原生任务：${result.managedSchedule ? '是（删除最后一个引用它的条件时会一并删除）' : '否（绑定已有任务，删除条件不会删除该任务）'}。` },
  )
  const list = tool(
    'automation_condition_list',
    '列出投递条件，包括绑定的原生 Schedule 任务状态（存在、active/paused/ended、下次计划、最近投递回执）、已观察/待投递事件和最近错误。可按 scheduleId、kind 或 enabled 过滤。',
    { type: 'object', additionalProperties: false, properties: { scheduleId: { type: 'string', description: '只看绑定这个原生任务 id 的条件。' }, kind: { type: 'string', enum: KINDS }, enabled: { type: 'boolean' } } },
    async (raw) => { const a = checkArgs(argObject(raw), ['scheduleId', 'kind', 'enabled']); const rows = await manager.list(a); if (!rows.length) return '没有符合条件的投递条件。'; return `共 ${rows.length} 个投递条件：\n${pretty(rows)}` },
  )
  const get = tool(
    'automation_condition_get', '查看一个投递条件的配置、观察游标、待投递事件、最近错误以及绑定原生 Schedule 任务的当前状态。',
    { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', description: '条件 id（cond-…）。' } } },
    async (raw) => pretty(await manager.get(checkArgs(argObject(raw), ['id']).id)),
  )
  const update = tool(
    'automation_condition_update', '修改投递条件：name、enabled，或适用于其类型的触发参数（如 file_changed 的 path/debounceSeconds、github_update 的 repo/events/branch/intervalSeconds/tokenEnv、web_changed 的 url/intervalSeconds、session_end 的 sessionId/outcomes）。不能修改 kind 或 scheduleId。改参数会重置该条件的观察基线，避免把旧状态误判为新事件。可用 judgeEnabled 开关可选 LLM 判断（默认关，条件监听零模型调用）；启用时提供 judgeProvider/judgeModel/judgePrompt，更新时传 judgeEnabled:false 即可关闭。',
    {
      type: 'object', additionalProperties: false, required: ['id'],
      properties: {
        id: { type: 'string' }, name: { type: 'string' }, enabled: { type: 'boolean', description: 'false 暂停监听；true 恢复并重新建立观察基线。' },
        sessionId: { type: 'string' }, outcomes: { type: 'array', items: { type: 'string', enum: SESSION_REASONS } }, repo: { type: 'string' }, events: { type: 'array', items: { type: 'string', enum: GITHUB_EVENTS } }, branch: { type: 'string' }, tokenEnv: { type: 'string' }, intervalSeconds: { type: 'integer', minimum: 30, maximum: 86400 }, path: { type: 'string' }, debounceSeconds: { type: 'integer', minimum: 0, maximum: 300 }, url: { type: 'string' }, ...JUDGE_PROPERTIES,
      },
    },
    async (raw) => `已更新投递条件。\n${pretty(await manager.update(checkArgs(argObject(raw), ['id', 'name', 'enabled', ...KIND_KEYS])))}`,
  )
  const remove = tool(
    'automation_condition_delete', '删除一个投递条件。若它是条件新建的托管原生任务且没有其他条件引用，同时删除该原生任务；若绑定的是已有任务，只解除条件，不删除用户的定时任务。',
    { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string' } } },
    async (raw, exec) => { const a = checkArgs(argObject(raw), ['id']); const result = await manager.delete(a.id, actorOfExec(exec)); return `${pretty(result)}\n${result.warning ? `注意：${result.warning}` : '条件已删除。'}` },
  )
  const run = tool(
    'automation_condition_run', '手动测试：立即通过原生 Schedule.submit 向该条件绑定的任务投递一条明确的测试观察（带条件标记），用于验证原生任务、目标和收件箱链路。不会修改轮询基线或把待处理事件标记为已投递。只表示原生收件箱已持久化，不代表模型执行完成；原生任务必须 active，执行忙碌或投递间隔限制时会被拒绝，条件本身可以处于暂停状态。',
    { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string' } } },
    async (raw) => pretty(await manager.runManual(checkArgs(argObject(raw), ['id']).id)),
  )
  return [create, list, get, update, remove, run]
}

export function apply(ctx, config = {}) {
  const log = (message) => { try { ctx.logger?.warn?.(`[agent-automation] ${message}`) } catch { /* logging must never break event handling */ } }
  const stateFile = typeof config?.stateFile === 'string' && config.stateFile.trim() ? config.stateFile : undefined
  let judge
  try {
    if (ctx.llm && typeof ctx.llm.stream === 'function') judge = createLlmJudge(ctx.llm)
    else log('原生 LLM 服务当前不可用：默认确定性监听不受影响，启用 judge 的条件会判断失败并被抑制。')
  } catch (error) { log(`无法初始化可选 LLM 判断：${errorText(error)}`) }
  let manager
  try {
    manager = new ConditionManager({ schedule: ctx.schedule, ...(judge ? { judge } : {}), ...(stateFile ? { stateFile } : {}), ...(typeof config?.githubTokenEnv === 'string' ? { githubTokenEnv: config.githubTokenEnv } : {}), log })
  } catch (error) { log(`无法启动投递条件插件：${errorText(error)}`); return }
  let disposed = false
  ctx.effect(() => () => { disposed = true; void manager.dispose().catch(error => log(`停止条件监听失败：${errorText(error)}`)) })
  ctx.effect(() => { void manager.start().then(() => log('已加载：事件驱动投递条件（原生 Schedule 负责任务、目标、唤醒和回执；默认零 LLM，judge 按条件可选启用）。')).catch(error => log(`投递条件状态加载失败：${errorText(error)}`)); return () => { void manager.dispose() } })
  ctx.on('session/event', (session, event) => {
    if (disposed || !event?.type) return
    try {
      const data = event.data && typeof event.data === 'object' ? event.data : {}
      void manager.onSessionTurn({ ...data, type: event.type, sessionId: session?.id }).catch(error => log(`处理会话事件 ${event.type} 失败：${errorText(error)}`))
    } catch (error) { log(`处理会话事件失败：${errorText(error)}`) }
  }, { global: true })
  for (const definition of buildToolDefinitions(manager)) ctx.effect(() => ctx.tools.register(definition))
}

