/** 长辈记录者：打开 App 默认进简易首页 */
export const ELDER_SIMPLE_ROLES = new Set(['爷爷', '奶奶', '外公', '外婆'])

export function prefersSimpleHomeByRole(role) {
  return ELDER_SIMPLE_ROLES.has(String(role || '').trim())
}

/**
 * @param {string} [role]
 * @param {{ familySimpleDefault?: boolean }} [opts]
 * @returns {'night' | 'home'}
 */
export function defaultHomeRouteName(role, opts = {}) {
  if (opts.familySimpleDefault || prefersSimpleHomeByRole(role)) return 'night'
  return 'home'
}
