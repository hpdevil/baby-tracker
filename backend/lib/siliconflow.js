/**
 * 硅基流动 OpenAI 兼容 Chat Completions
 * @see https://docs.siliconflow.cn
 */

const DEFAULT_BASE = 'https://api.siliconflow.cn/v1'
const DEFAULT_MODEL = 'Qwen/Qwen2.5-7B-Instruct'

export function siliconflowConfigured() {
  return !!(process.env.SILICONFLOW_API_KEY || '').trim()
}

export function siliconflowModel() {
  return (process.env.SILICONFLOW_MODEL || DEFAULT_MODEL).trim()
}

export function siliconflowBaseUrl() {
  return (process.env.SILICONFLOW_BASE_URL || DEFAULT_BASE).replace(/\/$/, '')
}

/**
 * @param {{ messages: Array<{role:string,content:string}>, maxTokens?: number, temperature?: number }} opts
 * @returns {Promise<string>}
 */
export async function siliconflowChat({ messages, maxTokens = 600, temperature = 0.4 }) {
  const key = (process.env.SILICONFLOW_API_KEY || '').trim()
  if (!key) {
    const err = new Error('未配置 SILICONFLOW_API_KEY')
    err.status = 503
    throw err
  }

  const url = `${siliconflowBaseUrl()}/chat/completions`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45000)

  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: siliconflowModel(),
        messages,
        max_tokens: maxTokens,
        temperature,
        stream: false,
      }),
      signal: controller.signal,
    })
  } catch (e) {
    clearTimeout(timer)
    if (e.name === 'AbortError') {
      const err = new Error('AI 请求超时，请稍后重试')
      err.status = 504
      throw err
    }
    const err = new Error(e.message || '无法连接硅基流动')
    err.status = 502
    throw err
  } finally {
    clearTimeout(timer)
  }

  const raw = await res.text()
  let data
  try {
    data = raw ? JSON.parse(raw) : {}
  } catch {
    data = {}
  }

  if (!res.ok) {
    const msg = data?.error?.message || data?.message || raw?.slice(0, 200) || `HTTP ${res.status}`
    const err = new Error(`硅基流动：${msg}`)
    err.status = res.status >= 400 && res.status < 600 ? res.status : 502
    throw err
  }

  const text = data?.choices?.[0]?.message?.content
  if (!text || typeof text !== 'string') {
    const err = new Error('AI 未返回有效内容')
    err.status = 502
    throw err
  }
  return text.trim()
}
