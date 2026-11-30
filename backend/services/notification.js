import axios from 'axios'

function parseKeys(raw) {
  if (!raw) return []
  return String(raw)
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function getServerBarkKeys() {
  return parseKeys(process.env.BARK_DEVICE_KEYS || process.env.BARK_DEVICE_KEY || '')
}

function getBarkServer() {
  return (process.env.BARK_SERVER_URL || 'https://api.day.app').replace(/\/$/, '')
}

/**
 * 解析某家庭该用哪些 Bark Key。
 * - 家庭自填 key → 只用自己的
 * - 勾选「使用服务器 Bark」→ 用环境变量全局 key（仅适合机主自己的家庭）
 * - 否则不推送（避免新家庭超时刷到机主手机）
 */
export function resolveBarkKeys(family = null) {
  if (family) {
    const own = parseKeys(family.bark_device_keys)
    if (own.length) return own
    if (family.use_server_bark) return getServerBarkKeys()
    return []
  }
  return getServerBarkKeys()
}

export function familyBarkConfigured(family) {
  return resolveBarkKeys(family).length > 0
}

export function serverBarkConfigured() {
  return getServerBarkKeys().length > 0
}

async function sendBarkNotification(title, content, keys) {
  if (!keys?.length) return []

  const server = getBarkServer()
  const results = []

  for (const deviceKey of keys) {
    if (deviceKey.length > 32) {
      console.warn(
        `[Bark] Key 长度 ${deviceKey.length} 位，可能不是设备 Key（一般为 20 位左右）。请在 Bark App 首页复制「设备 Key」，不是 APNs Token。`
      )
    }

    try {
      const res = await axios.post(
        `${server}/push`,
        {
          device_key: deviceKey,
          title,
          body: content,
          badge: 1,
          group: 'baby-tracker',
        },
        { timeout: 10000 }
      )
      const ok = res.data?.code === 200
      results.push({ provider: 'bark', deviceKey: `${deviceKey.slice(0, 8)}…`, success: ok, data: res.data })
      if (ok) console.log(`[Bark] 推送成功 → ${title}`)
      else console.warn(`[Bark] 推送异常:`, res.data?.message || res.data)
    } catch (err) {
      const detail = err.response?.data?.message || err.message
      console.error(`[Bark] 推送失败: ${detail}`)
      if (detail?.includes('device token')) {
        console.error('[Bark] 设备 Key 无效，请打开 Bark App 首页重新复制 Key（约 20 位字母数字）')
      }
      results.push({ provider: 'bark', success: false, error: detail })
    }
  }
  return results
}

async function sendWeChatNotification(title, content) {
  const results = []

  const sendKey = process.env.SERVER_CHAN_SENDKEY
  if (sendKey) {
    try {
      const url = `https://sctapi.ftqq.com/${sendKey}.send`
      const res = await axios.post(url, { title, desp: content }, { timeout: 10000 })
      results.push({ provider: 'serverchan', success: res.data?.code === 0, data: res.data })
    } catch (err) {
      console.error('[Server酱] 推送失败:', err.message)
      results.push({ provider: 'serverchan', success: false, error: err.message })
    }
  }

  const wxToken = process.env.WXPUSHER_APP_TOKEN
  const wxUids = process.env.WXPUSHER_UIDS
  if (wxToken && wxUids) {
    try {
      const res = await axios.post(
        'https://wxpusher.zjiecode.com/api/send/message',
        {
          appToken: wxToken,
          content: `${title}\n\n${content}`,
          contentType: 1,
          uids: wxUids.split(',').map((s) => s.trim()),
        },
        { timeout: 10000 }
      )
      results.push({ provider: 'wxpusher', success: res.data?.code === 1000, data: res.data })
    } catch (err) {
      console.error('[WxPusher] 推送失败:', err.message)
      results.push({ provider: 'wxpusher', success: false, error: err.message })
    }
  }

  return results
}

/**
 * 统一推送。传入 family 时只推到该家庭的 Bark（或该家庭启用的服务器 Key）。
 * 不传 family 时仅走微信可选通道，不再默认广播全局 Bark（防串台）。
 */
export async function sendNotification(title, content, family = null) {
  const barkKeys = resolveBarkKeys(family)
  const results = [
    ...(await sendBarkNotification(title, content, barkKeys)),
    // 微信通道仍是服务器级，仅在有 family 且该家庭允许用服务器推送时带上，避免新家庭触发机主微信
    ...((!family || family.use_server_bark) ? await sendWeChatNotification(title, content) : []),
  ]

  if (!results.length) {
    if (family) {
      console.warn(`[通知] 家庭 ${family.id}（${family.baby_name}）未配置 Bark，跳过：${title}`)
    } else {
      console.warn('[通知] 未配置推送目标，跳过')
    }
    return { sent: false, reason: 'no_config' }
  }

  return { sent: results.some((r) => r.success), results }
}

export async function notifyNewRecord(familyName, role, recordType, summary, family = null) {
  // 默认关闭「每条新记录」推送，只保留喂奶超时；家庭可在设置中打开
  if (family && !family.notify_new_record) {
    return { sent: false, reason: 'notify_new_record_off' }
  }
  const title = `${familyName} — 新记录`
  const content = `${role} 记录了【${recordType}】\n${summary}\n时间：${new Date().toLocaleString('zh-CN')}`
  return sendNotification(title, content, family)
}

export async function notifyFeedingOverdue(hours, babyName, family = null) {
  if (family && !family.notify_feeding_overdue) {
    return { sent: false, reason: 'notify_feeding_overdue_off' }
  }
  const title = `喂奶提醒 — ${babyName}`
  const content = `距离上次吃奶已 ${hours.toFixed(1)} 小时，请留意宝宝是否需要喂奶。`
  return sendNotification(title, content, family)
}
