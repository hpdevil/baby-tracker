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
      daysSinceBirth.value = data.daysSinceBirth || 0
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
      })
    )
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

  async function login({ code, role, babyName: name, birthDate: bd, gender: g }) {
    const { default: api } = await import('../api/index.js')
    const { data } = await api.post('/auth/login', {
      code,
      role,
      babyName: name,
      birthDate: bd,
      gender: g,
    })
    familyCode.value = data.family.code
    memberId.value = data.member.id
    memberRole.value = data.member.role
    babyName.value = data.family.babyName
    birthDate.value = data.family.birthDate
    gender.value = data.family.gender === 'girl' ? 'girl' : 'boy'
    daysSinceBirth.value = data.family.daysSinceBirth
    saveToStorage()
    return data
  }

  function setGender(next) {
    gender.value = next === 'girl' ? 'girl' : 'boy'
    saveToStorage()
  }

  function applyFamilyProfile(family) {
    if (!family) return
    if (family.code) familyCode.value = family.code
    if (family.babyName) babyName.value = family.babyName
    if (family.birthDate) birthDate.value = family.birthDate
    if (family.gender) gender.value = family.gender === 'girl' ? 'girl' : 'boy'
    if (typeof family.daysSinceBirth === 'number') {
      daysSinceBirth.value = family.daysSinceBirth
    } else if (family.birthDate) {
      daysSinceBirth.value = Math.max(
        0,
        Math.floor((Date.now() - new Date(family.birthDate).getTime()) / (1000 * 60 * 60 * 24))
      )
    }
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
    isLoggedIn,
    loadFromStorage,
    getAuthHeaders,
    login,
    setGender,
    applyFamilyProfile,
    logout,
  }
})
