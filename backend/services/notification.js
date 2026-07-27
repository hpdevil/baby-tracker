import axios from 'axios'

function getBarkKeys() {
  const raw = process.env.BARK_DEVICE_KEYS || process.env.BARK_DEVICE_KEY || ''
  return raw.split(',').map((s) => s.trim()).filter(Boolean)
}

function getBarkServer() {
  return (process.env.BARK_SERVER_URL || 'https://api.day.app').replace(/\/$/, '')
}

async function sendBarkNotification(title, content) {
  const keys = getBarkKeys()
  if (!keys.length) return []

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

/** 统一推送：Bark 优先，微信可选 */
export async function sendNotification(title, content) {
  const results = [...(await sendBarkNotification(title, content)), ...(await sendWeChatNotification(title, content))]

  if (!results.length) {
    console.warn('[通知] 未配置 BARK_DEVICE_KEYS 或微信推送，跳过')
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
  return sendNotification(title, content)
}

export async function notifyFeedingOverdue(hours, babyName) {
  const title = `喂奶提醒 — ${babyName}`
  const content = `距离上次吃奶已 ${hours.toFixed(1)} 小时，请留意宝宝是否需要喂奶。`
  return sendNotification(title, content)
}
