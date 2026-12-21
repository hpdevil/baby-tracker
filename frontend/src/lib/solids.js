export const SOLID_TEXTURES = [
  { key: 'puree', label: '泥' },
  { key: 'mash', label: '碎' },
  { key: 'finger', label: '手指食物' },
]

export const SOLID_REACTIONS = [
  { key: 'none', label: '无异常' },
  { key: 'mild', label: '轻微' },
  { key: 'watch', label: '需留意' },
]

export const SOLID_UNITS = ['g', 'ml', '勺', '口']

export const SOLID_PRESETS = ['强化铁米粉', '南瓜泥', '土豆泥', '胡萝卜泥', '苹果泥', '香蕉', '蛋黄', '肉泥']

export const SOLID_TEXTURE_LABELS = Object.fromEntries(SOLID_TEXTURES.map((t) => [t.key, t.label]))
export const SOLID_REACTION_LABELS = Object.fromEntries(SOLID_REACTIONS.map((t) => [t.key, t.label]))
