const SKIP_BODY_PATHS = ['/api/health']

function formatBody(body) {
  if (!body || typeof body !== 'object') return ''
  const keys = Object.keys(body)
  if (!keys.length) return ''
  try {
    const copy = { ...body }
    for (const k of ['image', 'thumb']) {
      if (copy[k]) copy[k] = `[base64 ${String(copy[k]).length} chars]`
    }
    const text = JSON.stringify(copy)
    return text.length > 200 ? `${text.slice(0, 200)}…` : text
  } catch {
    return '[unserializable]'
  }
}

function decodeHeader(raw) {
  if (!raw) return ''
  try {
    return decodeURIComponent(String(raw))
  } catch {
    return String(raw)
  }
}

function authLabel(req) {
  const family = decodeHeader(req.headers['x-family-code']) || '-'
  const memberId = req.headers['x-member-id']
  const role = req.headers['x-member-role']
  const who = memberId ? `#${memberId}` : role || '-'
  return `${family}/${who}`
}

export function requestLogger(req, res, next) {
  const start = Date.now()

  res.on('finish', () => {
    const ms = Date.now() - start
    const status = res.statusCode
    const mark = status >= 500 ? 'ERR' : status >= 400 ? 'WARN' : 'OK'
    const ip = req.ip || req.socket?.remoteAddress || '-'

    console.log(
      `[${mark}] ${req.method} ${req.originalUrl} → ${status} (${ms}ms) | ${authLabel(req)} | ${ip}`
    )

    if (
      status >= 400 &&
      !SKIP_BODY_PATHS.includes(req.originalUrl) &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)
    ) {
      const body = formatBody(req.body)
      if (body) console.log(`      req: ${body}`)
    }
  })

  next()
}

export function logRequestStart(req) {
  if (SKIP_BODY_PATHS.includes(req.originalUrl)) return
  if (!['POST', 'PUT', 'PATCH'].includes(req.method)) return

  const body = formatBody(req.body)
  console.log(`[→] ${req.method} ${req.originalUrl} | ${authLabel(req)}${body ? ` | ${body}` : ''}`)
}
