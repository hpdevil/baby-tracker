import axios from 'axios'
import { useAuthStore } from '../stores/auth'

/** 开发走 Vite 代理；生产（Docker/同源）统一 /api */
function resolveApiBase() {
  if (import.meta.env.VITE_API_BASE) return import.meta.env.VITE_API_BASE
  if (typeof window === 'undefined') return '/api'
  if (import.meta.env.DEV && window.location.port === '5173') return '/api'
  if (!import.meta.env.DEV) return '/api'
  return `http://${window.location.hostname}:5252/api`
}

const api = axios.create({
  baseURL: resolveApiBase(),
  timeout: 15000,
})

api.interceptors.request.use((config) => {
  const headers = useAuthStore().getAuthHeaders()
  if (headers) {
    Object.assign(config.headers, headers)
  }
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const msg = err.response?.data?.error
    if (msg) {
      err.message = msg
    } else if (err.code === 'ERR_NETWORK' || !err.response) {
      err.message = import.meta.env.DEV
        ? '无法连接服务器，请确认 backend 已启动 (nvm use 22 && npm run dev)'
        : '暂时连不上服务器，请检查网络后下拉刷新'
    } else if (err.response?.status === 404) {
      err.message = import.meta.env.DEV
        ? '接口不存在，请重启 backend 服务后再试'
        : '服务暂时异常，请稍后重试或强刷页面'
    } else if (err.response?.status === 401) {
      const url = String(err.config?.url || '')
      err.message = url.includes('/admin') ? '管理员登录已过期' : '登录已失效，请重新输入家庭暗号'
    }
    return Promise.reject(err)
  }
)

export async function checkApiHealth() {
  try {
    await api.get('/health', { timeout: 5000 })
    return true
  } catch {
    return false
  }
}

export default api

export const authApi = {
  login: (data) => api.post('/auth/login', data),
}

export const feedingApi = {
  getLast: () => api.get('/feeding/last'),
  getToday: () => api.get('/feeding/today'),
  create: (data) => api.post('/feeding', data),
  update: (id, data) => api.put(`/feeding/${id}`, data),
  remove: (id) => api.delete(`/feeding/${id}`),
}

export const diaperApi = {
  create: (data) => api.post('/diaper', data),
  update: (id, data) => api.put(`/diaper/${id}`, data),
  remove: (id) => api.delete(`/diaper/${id}`),
}

export const sleepApi = {
  getActive: () => api.get('/sleep/active'),
  start: () => api.post('/sleep/start'),
  end: (id, data) => api.post(`/sleep/${id}/end`, data),
  reopen: (id) => api.post(`/sleep/${id}/reopen`),
  create: (data) => api.post('/sleep', data),
  update: (id, data) => api.put(`/sleep/${id}`, data),
  remove: (id) => api.delete(`/sleep/${id}`),
}

export const spitApi = {
  create: (data) => api.post('/spit', data),
  update: (id, data) => api.put(`/spit/${id}`, data),
  remove: (id) => api.delete(`/spit/${id}`),
}

export const solidsApi = {
  recentFoods: (limit = 16) => api.get('/solids/foods/recent', { params: { limit } }),
  knownFoods: () => api.get('/solids/foods/known'),
  create: (data) => api.post('/solids', data),
  update: (id, data) => api.put(`/solids/${id}`, data),
  remove: (id) => api.delete(`/solids/${id}`),
}

export const dietApi = {
  listByDate: (date) => api.get('/diet', { params: { date } }),
  recentFoods: (limit = 20) => api.get('/diet/foods/recent', { params: { limit } }),
  byFood: (q, days = 90) => api.get('/diet/by-food', { params: { q, days } }),
  create: (data) => api.post('/diet', data),
  update: (id, data) => api.put(`/diet/${id}`, data),
  remove: (id) => api.delete(`/diet/${id}`),
}

export const allergyPlanApi = {
  get: () => api.get('/allergy-plan'),
  today: () => api.get('/allergy-plan/today'),
  activate: (data) => api.post('/allergy-plan/activate', data || {}),
  update: (data) => api.put('/allergy-plan', data),
  symptom: (key) => api.post('/allergy-plan/symptom', { key }),
  symptomDetail: (data) => api.post('/allergy-plan/symptom-detail', data),
  resume: () => api.post('/allergy-plan/resume'),
  p4Advance: (data) => api.post('/allergy-plan/p4/advance', data || {}),
  addP4Food: (name) => api.post('/allergy-plan/p4/foods', { name }),
  breastDay: (data) => api.post('/allergy-plan/breast-day', data),
  reset: () => api.post('/allergy-plan/reset'),
  events: (limit = 30) => api.get('/allergy-plan/events', { params: { limit } }),
  symptomPhotoBlob: (filename) =>
    api.get(`/allergy-plan/symptom-photo/${encodeURIComponent(filename)}`, {
      responseType: 'blob',
    }),
}

export const temperatureApi = {
  create: (data) => api.post('/temperature', data),
  update: (id, data) => api.put(`/temperature/${id}`, data),
  remove: (id) => api.delete(`/temperature/${id}`),
}

export const pumpingApi = {
  create: (data) => api.post('/pumping', data),
  update: (id, data) => api.put(`/pumping/${id}`, data),
  remove: (id) => api.delete(`/pumping/${id}`),
}

export const medicineApi = {
  presets: () => api.get('/medicine/presets'),
  create: (data) => api.post('/medicine', data),
  update: (id, data) => api.put(`/medicine/${id}`, data),
  remove: (id) => api.delete(`/medicine/${id}`),
  plans: () => api.get('/medicine/plans'),
  createPlan: (data) => api.post('/medicine/plans', data),
  updatePlan: (id, data) => api.patch(`/medicine/plans/${id}`, data),
  removePlan: (id) => api.delete(`/medicine/plans/${id}`),
  plansToday: () => api.get('/medicine/plans/today'),
  checkin: (data) => api.post('/medicine/plans/checkin', data),
}

export const awakeApi = {
  today: () => api.get('/awake/today'),
  create: (data) => api.post('/awake', data || {}),
  remove: (id) => api.delete(`/awake/${id}`),
}

export const insightsApi = {
  alerts: () => api.get('/insights/alerts'),
}

export const vaultApi = {
  list: () => api.get('/vault'),
  create: (data) => api.post('/vault', data),
  update: (id, data) => api.put(`/vault/${id}`, data),
  remove: (id) => api.delete(`/vault/${id}`),
}

export const settingsApi = {
  get: () => api.get('/settings'),
  update: (data) => api.patch('/settings', data),
  testNotify: () => api.post('/settings/test-notify'),
}

export const quickApi = {
  meta: (token) => api.get(`/quick/meta/${encodeURIComponent(token)}`),
  feeding: (data) => api.post('/quick/feeding', data),
  diaper: (data) => api.post('/quick/diaper', data),
}

export const familyApi = {
  get: () => api.get('/family'),
  update: (data) => api.patch('/family', data),
  removeMember: (id) => api.delete(`/family/members/${id}`),
  purge: (types) => api.post('/family/purge', { types }),
  export: () => api.get('/family/export', { responseType: 'blob' }),
  doctorExport: (from, to) => api.get('/family/doctor-export', { params: { from, to } }),
}

function adminHeaders() {
  const token = sessionStorage.getItem('baby_tracker_admin_token')
  return token ? { 'x-admin-token': token } : {}
}

export const adminApi = {
  status: () => api.get('/admin/status'),
  login: (password) => api.post('/admin/login', { password }),
  logout: () => api.post('/admin/logout', null, { headers: adminHeaders() }),
  overview: () => api.get('/admin/overview', { headers: adminHeaders() }),
  audit: (limit = 50) =>
    api.get('/admin/audit', { params: { limit }, headers: adminHeaders() }),
  families: () => api.get('/admin/families', { headers: adminHeaders() }),
  familyDetail: (id) => api.get(`/admin/families/${id}`, { headers: adminHeaders() }),
  updateFamily: (id, body) =>
    api.patch(`/admin/families/${id}`, body, { headers: adminHeaders() }),
  regenerateCode: (id, code) =>
    api.post(
      `/admin/families/${id}/regenerate-code`,
      code ? { code } : {},
      { headers: adminHeaders() }
    ),
  importFamily: (bundle, code) =>
    api.post(
      '/admin/families/import',
      code ? { bundle, code } : { bundle },
      { headers: adminHeaders() }
    ),
  exportFamily: (id) =>
    api.get(`/admin/families/${id}/export`, {
      responseType: 'blob',
      headers: adminHeaders(),
    }),
  deleteFamily: (id, confirm) =>
    api.delete(`/admin/families/${id}`, {
      data: { confirm },
      headers: adminHeaders(),
    }),
  invites: () => api.get('/admin/invites', { headers: adminHeaders() }),
  createInvite: (body) =>
    api.post('/admin/invites', body, { headers: adminHeaders() }),
  revokeInvite: (id) =>
    api.post(`/admin/invites/${id}/revoke`, {}, { headers: adminHeaders() }),
  analytics: () => api.get('/admin/analytics', { headers: adminHeaders() }),
  extendFamily: (id, body) =>
    api.post(`/admin/families/${id}/extend`, body || {}, { headers: adminHeaders() }),
  aiSettings: () => api.get('/admin/ai-settings', { headers: adminHeaders() }),
  updateAiSettings: (body) =>
    api.patch('/admin/ai-settings', body, { headers: adminHeaders() }),
}

export const recordsApi = {
  getToday: (date) =>
    api.get('/records/today', date ? { params: { date } } : undefined),
  getHome: (date, config = {}) =>
    api.get('/records/home', {
      params: date ? { date } : undefined,
      validateStatus: (status) => (status >= 200 && status < 300) || status === 304,
      ...config,
    }),
}

export const photosApi = {
  list: (params) => api.get('/photos', { params }),
  create: (data) => api.post('/photos', data, { timeout: 60000 }),
  remove: (id) => api.delete(`/photos/${id}`),
  likeDay: (date) => api.post(`/photos/days/${date}/like`),
  commentDay: (date, content) => api.post(`/photos/days/${date}/comments`, { content }),
  removeComment: (id) => api.delete(`/photos/comments/${id}`),
  fileUrl: (id, size = 'thumb') =>
    api.get(`/photos/${id}/file`, { params: { size }, responseType: 'blob', timeout: 30000 }),
}

export const vaccinesApi = {
  get: () => api.get('/vaccines'),
  setPrefs: (data) => api.patch('/vaccines/prefs', data),
  setGiven: (key, data) => api.put(`/vaccines/${encodeURIComponent(key)}`, data),
}

export const statsApi = {
  feeding: (params) => api.get('/stats/feeding', { params: normalizeStatsParams(params) }),
  feedingTypes: (params) => api.get('/stats/feeding-types', { params: normalizeStatsParams(params) }),
  feedingIntervals: (params) =>
    api.get('/stats/feeding-intervals', { params: normalizeStatsParams(params) }),
  diaper: (params) => api.get('/stats/diaper', { params: normalizeStatsParams(params) }),
  sleep: (params) => api.get('/stats/sleep', { params: normalizeStatsParams(params) }),
  temperature: (params) => api.get('/stats/temperature', { params: normalizeStatsParams(params) }),
  pumping: (params) => api.get('/stats/pumping', { params: normalizeStatsParams(params) }),
  growth: (params) => api.get('/stats/growth', { params: normalizeStatsParams(params, 180) }),
  addGrowth: (data) => api.post('/stats/growth', data),
  removeGrowth: (id) => api.delete(`/stats/growth/${id}`),
  spit: (params) => api.get('/stats/spit', { params: normalizeStatsParams(params) }),
  solids: (params) => api.get('/stats/solids', { params: normalizeStatsParams(params) }),
  aiStatus: () => api.get('/stats/ai-status'),
  aiInterpret: (summary) => api.post('/stats/ai-interpret', { summary }, { timeout: 60000 }),
}

function normalizeStatsParams(params, defaultDays = 7) {
  if (params == null) return { days: defaultDays }
  if (typeof params === 'number') return { days: params }
  if (params.from && params.to) return { from: params.from, to: params.to }
  if (params.days) return { days: params.days }
  return { days: defaultDays }
}
