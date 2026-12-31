/**
 * Optional, one-shot relevance judge. Only called for a stable candidate event.
 * Uses the installed Harness LLM service; no provider SDK, credentials or tools.
 */
export function parseJudgeVerdict(raw) {
  const text = String(raw ?? '').trim()
  const start = text.indexOf('{'), end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('LLM 判断没有返回 JSON 对象。')
  let value
  try { value = JSON.parse(text.slice(start, end + 1)) } catch { throw new Error('LLM 判断返回的 JSON 无法解析。') }
  if (!value || typeof value.notify !== 'boolean') throw new Error('LLM 判断缺少布尔字段 notify。')
  const reason = typeof value.reason === 'string' ? value.reason.trim().slice(0, 500) : ''
  return { notify: value.notify, reason }
}

/** Adapt ctx.llm.stream to the small injectable judge function used by ConditionManager. */
export function createLlmJudge(llm, { timeoutMs = 20000 } = {}) {
  if (!llm || typeof llm.stream !== 'function') throw new Error('可选 LLM 判断需要原生 llm.stream 服务。')
  return async function judge({ provider, model, system, prompt, maxTokens }) {
    let text = '', finish
    const options = { provider, model, system, maxTokens, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }], signal: AbortSignal.timeout(timeoutMs) }
    for await (const chunk of llm.stream(options)) {
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
      else if (chunk?.type === 'finish') finish = chunk.reason
    }
    if (finish && finish.kind !== 'stop') throw new Error(`LLM 判断未正常完成：${finish.kind}${finish.failure?.message ? `（${finish.failure.message}）` : ''}`)
    if (!text.trim()) throw new Error('LLM 判断没有返回文本。')
    return text
  }
}
