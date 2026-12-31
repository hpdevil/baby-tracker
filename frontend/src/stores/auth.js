import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

const STORAGE_KEY = 'baby_tracker_auth'

export const useAuthStore = defineStore('auth', () => {
  const familyCode = ref('')
  const memberId = ref(0)
  const memberRole = ref('')
  const babyName = ref('宝宝')
  const birthDate = ref('')
  const gender = ref('boy')
  const daysSinceBirth = ref(0)
  /** 过敏宝宝：深度水解 + 转奶入口 */
  const allergyBaby = ref(false)
  /** 小金库：底栏账本入口 */
  const vaultEnabled = ref(false)

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return false
      const data = JSON.parse(raw)
      familyCode.value = data.familyCode || ''
      memberId.value = Number(data.memberId) || 0
      memberRole.value = data.memberRole || data.role || ''
      babyName.value = data.babyName || '宝宝'
      birthDate.value = data.birthDate || ''
      gender.value = data.gender === 'girl' ? 'girl' : 'boy'
      allergyBaby.value = !!data.allergyBaby
      vaultEnabled.value = !!data.vaultEnabled
      refreshAgeDays()
      return !!(familyCode.value && memberId.value)
    } catch {
      return false
    }
  }

  function saveToStorage() {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        familyCode: familyCode.value,
        memberId: memberId.value,
        memberRole: memberRole.value,
        babyName: babyName.value,
        birthDate: birthDate.value,
        gender: gender.value,
        daysSinceBirth: daysSinceBirth.value,
        allergyBaby: allergyBaby.value,
        vaultEnabled: vaultEnabled.value,
      })
    )
  }

  /** 按生日实时重算天数，避免缓存过期 */
  function refreshAgeDays() {
    if (!birthDate.value) {
      daysSinceBirth.value = 0
      return 0
    }
    const birth = new Date(birthDate.value)
    if (Number.isNaN(birth.getTime())) {
      daysSinceBirth.value = 0
      return 0
    }
    const start = new Date(birth.getFullYear(), birth.getMonth(), birth.getDate())
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const days = Math.max(0, Math.floor((today - start) / (1000 * 60 * 60 * 24)))
    daysSinceBirth.value = days
    return days
  }

  /**
   * 请求头只能安全携带 ASCII。
   * 中文家庭暗号必须 encodeURIComponent，否则会被浏览器直接丢掉。
   */
  function getAuthHeaders() {
    const code = String(familyCode.value ?? '').trim()
    const id = Number(memberId.value)
    if (!code || !id) return null
    return {
      'x-family-code': encodeURIComponent(code),
      'x-member-id': String(id),
    }
  }

  const isLoggedIn = computed(() => !!familyCode.value && !!memberId.value)
  const genderLabel = computed(() => (gender.value === 'girl' ? '女孩' : '男孩'))

  async function login({ code, role, babyName: name, birthDate: bd, gender: g, inviteCode }) {
    const { default: api } = await import('../api/index.js')
    const { data } = await api.post('/auth/login', {
      code,
      role,
      babyName: name,
      birthDate: bd,
      gender: g,
      inviteCode,
    })
    familyCode.value = data.family.code
    memberId.value = data.member.id
    memberRole.value = data.member.role
    babyName.value = data.family.babyName
    birthDate.value = data.family.birthDate
    gender.value = data.family.gender === 'girl' ? 'girl' : 'boy'
    allergyBaby.value = !!data.family.allergyBaby
    vaultEnabled.value = !!data.family.vaultEnabled
    refreshAgeDays()
    saveToStorage()
    return data
  }

  function setGender(next) {
    gender.value = next === 'girl' ? 'girl' : 'boy'
    saveToStorage()
  }

  function setAllergyBaby(next) {
    allergyBaby.value = !!next
    saveToStorage()
  }

  function setVaultEnabled(next) {
    vaultEnabled.value = !!next
    saveToStorage()
  }

  function applyFamilyProfile(family) {
    if (!family) return
    if (family.code) familyCode.value = family.code
    if (family.babyName) babyName.value = family.babyName
    if (family.birthDate) birthDate.value = family.birthDate
    if (family.gender) gender.value = family.gender === 'girl' ? 'girl' : 'boy'
    if (typeof family.allergyBaby === 'boolean') allergyBaby.value = family.allergyBaby
    if (typeof family.vaultEnabled === 'boolean') vaultEnabled.value = family.vaultEnabled
    refreshAgeDays()
    saveToStorage()
  }

  function logout() {
    familyCode.value = ''
    memberId.value = 0
    memberRole.value = ''
    babyName.value = '宝宝'
    birthDate.value = ''
    gender.value = 'boy'
    daysSinceBirth.value = 0
    allergyBaby.value = false
    vaultEnabled.value = false
    localStorage.removeItem(STORAGE_KEY)
  }

  return {
    familyCode,
    memberId,
    memberRole,
    babyName,
    birthDate,
    gender,
    genderLabel,
    daysSinceBirth,
    allergyBaby,
    vaultEnabled,
    isLoggedIn,
    loadFromStorage,
    getAuthHeaders,
    login,
    setGender,
    setAllergyBaby,
    setVaultEnabled,
    applyFamilyProfile,
    refreshAgeDays,
    logout,
  }
})
