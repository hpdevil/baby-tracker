import { ref } from 'vue'
import { recordsApi, vaccinesApi } from '../api'
import { listActiveVaccineWatches } from '../data/vaccines'

const VACCINE_CACHE_MS = 5 * 60 * 1000

/**
 * 首页 / 简易模式共用：拉 /records/home + 疫苗观察窗（ETag / 304 / 疫苗缓存）。
 * @param {{ setLastFeeding: (r: any) => void, getDate?: () => string | undefined }} options
 */
export function useHomeSnapshot(options = {}) {
  const { setLastFeeding, getDate } = options

  const loading = ref(true)
  const loadError = ref(false)
  const overview = ref({})
  const timeline = ref([])
  const alerts = ref([])
  const activeSleep = ref(null)
  const vaccineWatches = ref([])
  const homeEtag = ref('')
  const medRefreshKey = ref(0)

  let lastVaccineFetchAt = 0

  function clearEtag() {
    homeEtag.value = ''
  }

  /**
   * @param {{ silent?: boolean, force?: boolean, bumpMed?: boolean }} [opts]
   * @returns {Promise<'ok'|'not-modified'|'error'>}
   */
  async function loadSnapshot({ silent = false, force = false, bumpMed = false } = {}) {
    if (!silent) loading.value = true
    try {
      const headers = {}
      if (silent && !force && homeEtag.value) {
        headers['If-None-Match'] = homeEtag.value
      }

      const day = typeof getDate === 'function' ? getDate() : undefined
      const needVaccines = force || !silent || Date.now() - lastVaccineFetchAt > VACCINE_CACHE_MS
      const homeReq = recordsApi.getHome(day, { headers })
      const vaxReq = needVaccines
        ? vaccinesApi
            .get()
            .then((res) => ({ ok: true, data: res.data }))
            .catch(() => ({ ok: false }))
        : Promise.resolve(null)

      const [homeRes, vaxOutcome] = await Promise.all([homeReq, vaxReq])

      if (homeRes.status === 304) {
        if (vaxOutcome?.ok) {
          lastVaccineFetchAt = Date.now()
          vaccineWatches.value = listActiveVaccineWatches(vaxOutcome.data.records || {})
        }
        loadError.value = false
        return 'not-modified'
      }

      const etag = homeRes.headers?.etag || homeRes.headers?.ETag
      if (etag) homeEtag.value = etag

      const data = homeRes.data
      if (typeof setLastFeeding === 'function') setLastFeeding(data.lastFeeding)
      overview.value = data.overview || {}
      timeline.value = data.timeline || []
      activeSleep.value = data.activeSleep
      alerts.value = data.alerts || []
      if (bumpMed) medRefreshKey.value++
      if (vaxOutcome?.ok) {
        lastVaccineFetchAt = Date.now()
        vaccineWatches.value = listActiveVaccineWatches(vaxOutcome.data.records || {})
      }
      loadError.value = false
      return 'ok'
    } catch (err) {
      console.error(err)
      loadError.value = true
      return 'error'
    } finally {
      loading.value = false
    }
  }

  return {
    loading,
    loadError,
    overview,
    timeline,
    alerts,
    activeSleep,
    vaccineWatches,
    homeEtag,
    medRefreshKey,
    loadSnapshot,
    clearEtag,
  }
}
