export const VAULT_IN_CATEGORIES = [
  { key: 'lucky_money', label: '压岁钱' },
  { key: 'red_packet', label: '红包' },
  { key: 'gift', label: '长辈给的' },
  { key: 'other', label: '其他收入' },
]

export const VAULT_OUT_CATEGORIES = [
  { key: 'toy', label: '玩具' },
  { key: 'clothes', label: '衣服' },
  { key: 'outing', label: '出行游玩' },
  { key: 'medical', label: '医疗自费' },
  { key: 'other', label: '其他支出' },
]

export const VAULT_PARTY_CHIPS = ['爷爷', '奶奶', '外公', '外婆', '亲戚', '爸爸', '妈妈']

export function vaultCategoryLabel(direction, key) {
  const list = direction === 'out' ? VAULT_OUT_CATEGORIES : VAULT_IN_CATEGORIES
  return list.find((c) => c.key === key)?.label || key || ''
}

export function formatYuan(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0.00'
  return v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 罐子里看到的硬币数：钱越多越满 */
export function vaultFillCount(yuan) {
  const v = Number(yuan)
  if (!Number.isFinite(v) || v <= 0) return 0
  return Math.min(VAULT_COIN_SPOTS.length, Math.max(4, Math.round(v / 22)))
}

/** 透明猪身体内坐标：铺满肚皮，而不是堆成尖塔 */
export const VAULT_COIN_SPOTS = [
  { x: 132, y: 196, s: 1.02, metal: 'gold' },
  { x: 154, y: 202, s: 1.0, metal: 'silver' },
  { x: 176, y: 200, s: 1.04, metal: 'gold' },
  { x: 198, y: 204, s: 0.98, metal: 'gold' },
  { x: 220, y: 201, s: 1.02, metal: 'silver' },
  { x: 242, y: 204, s: 0.97, metal: 'gold' },
  { x: 264, y: 199, s: 1.0, metal: 'silver' },
  { x: 286, y: 194, s: 0.96, metal: 'gold' },
  { x: 308, y: 184, s: 0.9, metal: 'silver' },
  { x: 124, y: 176, s: 0.95, metal: 'silver' },
  { x: 146, y: 184, s: 1.0, metal: 'gold' },
  { x: 168, y: 186, s: 0.97, metal: 'silver' },
  { x: 190, y: 188, s: 1.03, metal: 'gold' },
  { x: 212, y: 186, s: 0.98, metal: 'silver' },
  { x: 234, y: 188, s: 1.0, metal: 'gold' },
  { x: 256, y: 185, s: 0.96, metal: 'silver' },
  { x: 278, y: 180, s: 0.95, metal: 'gold' },
  { x: 300, y: 170, s: 0.9, metal: 'gold' },
  { x: 138, y: 166, s: 0.94, metal: 'gold' },
  { x: 160, y: 170, s: 0.98, metal: 'silver' },
  { x: 182, y: 172, s: 1.0, metal: 'gold' },
  { x: 204, y: 174, s: 0.96, metal: 'silver' },
  { x: 226, y: 172, s: 1.02, metal: 'gold' },
  { x: 248, y: 170, s: 0.95, metal: 'silver' },
  { x: 270, y: 166, s: 0.94, metal: 'gold' },
  { x: 292, y: 156, s: 0.88, metal: 'silver' },
  { x: 152, y: 152, s: 0.92, metal: 'silver' },
  { x: 174, y: 156, s: 0.96, metal: 'gold' },
  { x: 196, y: 158, s: 0.98, metal: 'gold' },
  { x: 218, y: 158, s: 0.94, metal: 'silver' },
  { x: 240, y: 156, s: 0.96, metal: 'gold' },
  { x: 262, y: 150, s: 0.9, metal: 'silver' },
  { x: 166, y: 140, s: 0.9, metal: 'gold' },
  { x: 188, y: 144, s: 0.93, metal: 'silver' },
  { x: 210, y: 144, s: 0.95, metal: 'gold' },
  { x: 232, y: 142, s: 0.9, metal: 'silver' },
  { x: 254, y: 136, s: 0.86, metal: 'gold' },
  { x: 192, y: 128, s: 0.86, metal: 'gold' },
  { x: 214, y: 130, s: 0.88, metal: 'silver' },
  { x: 236, y: 126, s: 0.84, metal: 'gold' },
]
