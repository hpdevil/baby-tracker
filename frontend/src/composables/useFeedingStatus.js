import { ref, computed, onMounted, onUnmounted } from 'vue'
import dayjs from 'dayjs'
import { TYPE_LABELS, FEEDING_THRESHOLDS } from '../lib/feedingTypes'

const MESSAGES = {
  breast_milk: {
    green: '宝宝大概率不饿（母乳通常消化需2-3小时）。如果哭闹，请先检查尿布、拍嗝或尝试安抚。',
    yellow: '进入母乳喂养窗口期（已过去 {hours} 小时）。请留意宝宝是否有舔嘴唇、吃手、转头觅食等饥饿信号。',
    red: '距离上次母乳已过去 {hours} 小时！宝宝可能非常饿了。如果是高黄疸或偏轻新生儿，请务必叫醒喂奶。',
  },
  formula: {
    green: '配方奶消化较慢，宝宝目前应该处于饱腹状态。如果哭闹可以先排除其他不适。',
    yellow: '进入奶粉喂养窗口期（已过去 {hours} 小时）。可以开始准备温水冲调奶粉，按需喂养。',
    red: '警告：距离上次喂配方奶已超过 {hours} 小时！请及时喂养。',
  },
}

function getLevel(deltaHours, type) {
  if (type === 'breast_milk') {
    if (deltaHours < 2) return 'green'
    if (deltaHours <= FEEDING_THRESHOLDS.breast_milk) return 'yellow'
    return 'red'
  }
  const threshold = FEEDING_THRESHOLDS[type] ?? FEEDING_THRESHOLDS.formula
  if (deltaHours < 2.5) return 'green'
  if (deltaHours <= threshold) return 'yellow'
  return 'red'
}

function computeStatus(lastFeeding) {
  if (!lastFeeding?.timestamp) {
    return {
      level: 'neutral',
      deltaHours: null,
      deltaMinutes: null,
      message: '还没有喂奶记录，点击下方【喂奶】按钮开始记录吧。',
      typeLabel: null,
      lastTime: null,
    }
  }

  // 用整分钟算间隔；勿先把小时四舍五入到 0.1h 再还原——15 分会变成 0.3h→18m
  const deltaMinutes = Math.max(0, dayjs().diff(dayjs(lastFeeding.timestamp), 'minute'))
  const deltaHours = deltaMinutes / 60
  const hoursStr = deltaHours.toFixed(1)
  const msgKey = lastFeeding.type === 'breast_milk' ? 'breast_milk' : 'formula'
  const level = getLevel(deltaHours, lastFeeding.type)
  const message = MESSAGES[msgKey][level].replace('{hours}', hoursStr)

  return {
    level,
    deltaHours: Math.round(deltaHours * 10) / 10,
    deltaMinutes,
    message,
    typeLabel: TYPE_LABELS[lastFeeding.type],
    lastTime: dayjs(lastFeeding.timestamp).format('HH:mm'),
  }
}

export function useFeedingStatus(pollInterval = 30000) {
  const lastFeeding = ref(null)
  const status = computed(() => computeStatus(lastFeeding.value))
  let timer = null

  function setLastFeeding(record) {
    lastFeeding.value = record
  }

  function startTick() {
    timer = setInterval(() => {
      if (lastFeeding.value) {
        lastFeeding.value = { ...lastFeeding.value }
      }
    }, pollInterval)
  }

  onMounted(startTick)
  onUnmounted(() => clearInterval(timer))

  return { lastFeeding, status, setLastFeeding }
}

export { TYPE_LABELS, computeStatus }
