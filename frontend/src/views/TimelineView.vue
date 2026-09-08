<script setup>
import { ref, computed, watch } from 'vue'
import dayjs from 'dayjs'
import { showFailToast, showSuccessToast, showConfirmDialog } from 'vant'
import { useAuthStore } from '../stores/auth'
import { photosApi } from '../api'
import { compressPhoto, detectPhotoDate } from '../lib/photoCompress'
import PhotoBlobImg from '../components/PhotoBlobImg.vue'

const auth = useAuthStore()
const days = ref([])
const loading = ref(true)
const uploading = ref(false)
const showComments = ref(false)
const commentDay = ref(null)
const commentText = ref('')
const sendingComment = ref(false)
const fileInput = ref(null)
/** 老人友好：一点即发 */
const QUICK_PHRASES = ['真可爱', '想抱抱']
const QUICK_EMOJIS = ['🥰', '👍', '👏', '😘', '💪']
const previewPhoto = ref(null)
/** 每天轮播当前页，key = date */
const swipeIndex = ref({})
/** 是否已展开全部有照片的天 */
const daysExpanded = ref(false)
const INITIAL_VISIBLE_DAYS = 10

const empty = computed(() => !loading.value && days.value.length === 0)

const filterMonth = ref('')

const monthOptions = computed(() => {
  const set = new Set(days.value.map((d) => d.date.slice(0, 7)))
  return [...set].sort().reverse()
})

const filteredDays = computed(() => {
  if (!filterMonth.value) return days.value
  return days.value.filter((d) => d.date.startsWith(filterMonth.value))
})

const visibleDays = computed(() => {
  const list = filteredDays.value
  if (daysExpanded.value || list.length <= INITIAL_VISIBLE_DAYS) return list
  return list.slice(0, INITIAL_VISIBLE_DAYS)
})

const hiddenDayCount = computed(() =>
  Math.max(0, filteredDays.value.length - INITIAL_VISIBLE_DAYS)
)

const showExpandMore = computed(
  () => !daysExpanded.value && filteredDays.value.length > INITIAL_VISIBLE_DAYS
)

function formatMonth(ym) {
  const [y, mo] = ym.split('-')
  return `${y}年${Number(mo)}月`
}

function setSwipeIndex(date, index) {
  swipeIndex.value = { ...swipeIndex.value, [date]: index }
}

function swipeLabel(day) {
  const total = day.photos?.length || 0
  if (total < 2) return ''
  const cur = (swipeIndex.value[day.date] || 0) + 1
  return `${cur} / ${total}`
}

function expandOlderDays() {
  daysExpanded.value = true
}

watch(filterMonth, () => {
  daysExpanded.value = false
})

async function load() {
  loading.value = true
  try {
    const { data } = await photosApi.list()
    days.value = data.days || []
    daysExpanded.value = false
    swipeIndex.value = {}
  } catch (err) {
    showFailToast(err.message || '加载失败')
  } finally {
    loading.value = false
  }
}

function formatDay(date) {
  return dayjs(date).format('YYYY年M月D日')
}

function existingCount(date) {
  const day = days.value.find((d) => d.date === date)
  return day?.photos?.length || 0
}

function openPreview(photo) {
  previewPhoto.value = photo
}

function pickFiles() {
  fileInput.value?.click()
}

async function onFiles(e) {
  const files = [...(e.target.files || [])].filter((f) => f.type.startsWith('image/'))
  e.target.value = ''
  if (!files.length) return

  const today = dayjs().format('YYYY-MM-DD')
  const birth = auth.birthDate ? dayjs(auth.birthDate).format('YYYY-MM-DD') : null
  const planned = []
  const used = {}

  for (const file of files) {
    const detected = await detectPhotoDate(file)
    let date = detected.date
    if (date > today) date = today
    if (birth && date < birth) date = birth
    const already = existingCount(date) + (used[date] || 0)
    if (already >= 2) continue
    used[date] = (used[date] || 0) + 1
    planned.push({ file, date, source: detected.source })
  }

  if (!planned.length) {
    showFailToast('所选照片对应的日期已满 2 张，或没有可用图片')
    return
  }
  if (planned.length < files.length) {
    showFailToast(`一天最多 2 张，已跳过 ${files.length - planned.length} 张`)
  }

  uploading.value = true
  let ok = 0
  try {
    for (const item of planned) {
      try {
        const { image, thumb } = await compressPhoto(item.file)
        await photosApi.create({
          photoDate: item.date,
          image,
          thumb,
        })
        ok += 1
      } catch (inner) {
        showFailToast(inner.message || `${item.file.name || '照片'} 处理失败`)
      }
    }
    showSuccessToast(ok === 1 ? '已加入时光轴' : `已加入 ${ok} 张`)
    await load()
  } catch (err) {
    showFailToast(err.message || '上传失败')
    await load()
  } finally {
    uploading.value = false
  }
}

async function toggleLike(day) {
  try {
    const { data } = await photosApi.likeDay(day.date)
    day.liked = data.liked
    day.likeCount = data.likeCount
    day.comments = data.comments
  } catch (err) {
    showFailToast(err.message || '操作失败')
  }
}

function openComments(day) {
  commentDay.value = day
  commentText.value = ''
  showComments.value = true
}

async function postComment(text) {
  const content = String(text || '').trim()
  if (!content || !commentDay.value || sendingComment.value) return
  sendingComment.value = true
  try {
    const { data } = await photosApi.commentDay(commentDay.value.date, content)
    commentDay.value.comments = data.comments
    commentDay.value.likeCount = data.likeCount
    commentDay.value.liked = data.liked
    commentText.value = ''
  } catch (err) {
    showFailToast(err.message || '发送失败')
  } finally {
    sendingComment.value = false
  }
}

function sendComment() {
  return postComment(commentText.value)
}

function sendQuick(text) {
  return postComment(text)
}

async function removeComment(c) {
  try {
    await photosApi.removeComment(c.id)
    if (commentDay.value) {
      commentDay.value.comments = commentDay.value.comments.filter((x) => x.id !== c.id)
    }
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

async function removePhoto(day, photo) {
  try {
    await showConfirmDialog({ title: '删除这张照片？', message: '删除后不可恢复' })
  } catch {
    return
  }
  try {
    await photosApi.remove(photo.id)
    showSuccessToast('已删除')
    await load()
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

load()
</script>

<template>
  <div class="timeline-page pb-24">
    <header class="home-header">
      <div class="home-header__badge">时光轴</div>
      <div class="home-header__name">{{ auth.babyName }}</div>
      <div class="home-header__meta">同一家庭可看 · 一天最多 2 张 · 可左右滑</div>
    </header>

    <div class="home-body mt-3">
      <div v-if="days.length" class="px-4 mb-3 flex items-center gap-2">
        <label class="text-xs font-bold text-muted shrink-0">按月查看</label>
        <select
          v-model="filterMonth"
          class="flex-1 py-2 px-3 rounded-xl border border-border-soft bg-surface text-sm font-semibold text-cocoa"
        >
          <option value="">全部</option>
          <option v-for="m in monthOptions" :key="m" :value="m">{{ formatMonth(m) }}</option>
        </select>
      </div>

      <p v-if="loading" class="text-center text-sm text-muted py-10">加载中…</p>
      <p v-else-if="empty" class="text-center text-sm text-muted py-10 leading-relaxed px-6">
        还没有照片。点右下角 +，从相册选图，会按拍摄日期自动排进时光轴。
      </p>
      <p v-else-if="filterMonth && !filteredDays.length" class="text-center text-sm text-muted py-10">
        {{ formatMonth(filterMonth) }} 还没有照片
      </p>

      <div v-for="day in visibleDays" :key="day.date" class="timeline-day">
        <div class="timeline-day__rail" />
        <div class="timeline-day__dot" />
        <div class="timeline-day__head">
          <span class="font-bold text-cocoa">第 {{ day.dayNumber ?? '?' }} 天</span>
          <span class="text-muted text-xs font-medium ml-2">{{ formatDay(day.date) }}</span>
        </div>

        <div class="timeline-card">
          <div class="timeline-swipe-wrap">
            <van-swipe
              :show-indicators="day.photos.length > 1"
              lazy-render
              @change="(i) => setSwipeIndex(day.date, i)"
            >
              <van-swipe-item v-for="photo in day.photos" :key="photo.id">
                <div class="timeline-photo" @click="openPreview(photo)">
                  <PhotoBlobImg :photo-id="photo.id" size="full" :alt="photo.caption || '时光'" />
                  <button type="button" class="timeline-del" @click.stop="removePhoto(day, photo)">删除</button>
                </div>
              </van-swipe-item>
            </van-swipe>
            <div v-if="day.photos.length > 1" class="timeline-swipe-meta">
              <span class="timeline-swipe-badge">{{ swipeLabel(day) }}</span>
              <span class="timeline-swipe-hint">左右滑</span>
            </div>
          </div>
          <div class="timeline-card__bar">
            <button type="button" class="timeline-heart" :class="{ 'is-on': day.liked }" @click="toggleLike(day)">
              {{ day.liked ? '♥' : '♡' }}
              <span>{{ day.likeCount || 0 }}</span>
            </button>
            <div class="flex items-center gap-3">
              <button type="button" class="timeline-comment-btn" @click="openComments(day)">
                评论 {{ day.comments?.length || 0 }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="showExpandMore" class="px-4 pb-2">
        <button type="button" class="timeline-expand" @click="expandOlderDays">
          展开更早 · 还有 {{ hiddenDayCount }} 天
        </button>
      </div>
    </div>

    <input
      ref="fileInput"
      type="file"
      accept="image/*"
      multiple
      class="hidden"
      @change="onFiles"
    />

    <button type="button" class="timeline-fab" :disabled="uploading" @click="pickFiles">
      {{ uploading ? '…' : '+' }}
    </button>

    <van-popup
      :show="!!previewPhoto"
      teleport="body"
      style="width: 100%; height: 100%; background: #111;"
      @click="previewPhoto = null"
      @update:show="(v) => { if (!v) previewPhoto = null }"
    >
      <div v-if="previewPhoto" class="timeline-preview">
        <PhotoBlobImg
          :photo-id="previewPhoto.id"
          size="full"
          fit="contain"
          :alt="previewPhoto.caption || '时光'"
        />
        <p class="timeline-preview__hint">点击空白处关闭</p>
      </div>
    </van-popup>

    <van-popup v-model:show="showComments" position="bottom" round :style="{ maxHeight: '70vh' }">
      <div class="p-5 pb-8 bg-warm">
        <h3 class="text-center font-bold text-cocoa mb-3">评论</h3>
        <div v-if="!commentDay?.comments?.length" class="text-sm text-muted text-center py-4">还没有评论</div>
        <div v-for="c in commentDay?.comments || []" :key="c.id" class="py-2 border-b border-border-soft">
          <div class="flex justify-between items-baseline gap-2">
            <span class="text-xs font-bold text-cocoa">{{ c.role }}</span>
            <button type="button" class="text-[11px] text-status-alert font-bold" @click="removeComment(c)">删除</button>
          </div>
          <p class="text-sm text-cocoa-secondary mt-1 leading-relaxed">{{ c.content }}</p>
        </div>
        <div class="timeline-quick mt-4">
          <div class="timeline-quick__phrases">
            <button
              v-for="phrase in QUICK_PHRASES"
              :key="phrase"
              type="button"
              class="timeline-quick__phrase"
              :disabled="sendingComment"
              @click="sendQuick(phrase)"
            >
              {{ phrase }}
            </button>
          </div>
          <div class="timeline-quick__emojis">
            <button
              v-for="emoji in QUICK_EMOJIS"
              :key="emoji"
              type="button"
              class="timeline-quick__emoji"
              :disabled="sendingComment"
              @click="sendQuick(emoji)"
            >
              {{ emoji }}
            </button>
          </div>
        </div>
        <div class="flex gap-2 mt-3">
          <van-field
            v-model="commentText"
            placeholder="写一句给宝宝…"
            class="!rounded-xl !bg-surface !border !border-border-soft flex-1"
          />
          <button
            type="button"
            class="px-4 rounded-xl btn-action btn-action--milk font-bold text-sm"
            :disabled="sendingComment"
            @click="sendComment"
          >
            发送
          </button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.timeline-day {
  position: relative;
  padding-left: 1.35rem;
  margin-bottom: 1.5rem;
}
.timeline-day__rail {
  position: absolute;
  left: 0.35rem;
  top: 0.7rem;
  bottom: -1.5rem;
  width: 2px;
  background: var(--app-border);
}
.timeline-day:last-of-type .timeline-day__rail {
  bottom: 0.5rem;
}
.timeline-day__dot {
  position: absolute;
  left: 0.1rem;
  top: 0.45rem;
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 999px;
  background: #c4a574;
  border: 2px solid var(--app-bg);
}
.timeline-day__head {
  margin-bottom: 0.6rem;
}
.timeline-card {
  background: var(--app-surface);
  border-radius: 1.1rem;
  overflow: hidden;
  border: 1px solid var(--app-border);
  box-shadow: 0 4px 16px var(--app-shadow);
}
.timeline-swipe-wrap :deep(.van-swipe__indicators) {
  bottom: 0.75rem;
  right: 0.75rem;
  left: auto;
  transform: none;
}
.timeline-swipe-wrap :deep(.van-swipe__indicator) {
  width: 0.4rem;
  height: 0.4rem;
  background: rgba(255, 255, 255, 0.55);
  opacity: 1;
}
.timeline-swipe-wrap :deep(.van-swipe__indicator--active) {
  background: #fff;
  width: 0.85rem;
  border-radius: 999px;
}
.timeline-swipe-meta {
  position: absolute;
  left: 0.7rem;
  bottom: 0.7rem;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  pointer-events: none;
}
.timeline-swipe-badge {
  font-size: 0.6875rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: #fff;
  background: rgba(26, 24, 22, 0.62);
  padding: 0.22rem 0.55rem;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}
.timeline-swipe-hint {
  font-size: 0.625rem;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.92);
  background: rgba(26, 24, 22, 0.45);
  padding: 0.2rem 0.45rem;
  border-radius: 999px;
}
.timeline-photo {
  height: 16.5rem;
  background: var(--app-tea);
  position: relative;
}
.timeline-expand {
  width: 100%;
  margin-top: 0.25rem;
  padding: 0.85rem 1rem;
  border-radius: 1rem;
  font-size: 0.8125rem;
  font-weight: 800;
  color: var(--app-btn-milk-text);
  background: color-mix(in srgb, var(--app-tea) 55%, var(--app-surface));
  border: 1px solid color-mix(in srgb, var(--app-border) 80%, transparent);
}
.timeline-del {
  position: absolute;
  right: 0.7rem;
  top: 0.7rem;
  background: rgba(26, 24, 22, 0.55);
  color: #fff;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 0.28rem 0.55rem;
  border-radius: 999px;
}
.timeline-card__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.65rem 0.9rem 0.8rem;
}
.timeline-heart {
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--app-muted);
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.timeline-heart span {
  font-size: 0.8rem;
}
.timeline-heart.is-on {
  color: #c45c5c;
}
.timeline-comment-btn {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--app-cocoa-secondary);
}
.timeline-quick {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}
.timeline-quick__phrases,
.timeline-quick__emojis {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.timeline-quick__phrase {
  min-height: 2.4rem;
  padding: 0.45rem 0.95rem;
  border-radius: 999px;
  border: 1px solid var(--app-border);
  background: var(--app-surface);
  color: var(--app-cocoa);
  font-size: 0.95rem;
  font-weight: 700;
}
.timeline-quick__emoji {
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 0.85rem;
  border: 1px solid var(--app-border);
  background: var(--app-surface);
  font-size: 1.35rem;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.timeline-quick__phrase:disabled,
.timeline-quick__emoji:disabled {
  opacity: 0.55;
}
.timeline-fab {
  position: fixed;
  right: max(1.1rem, calc((100vw - var(--app-shell-max)) / 2 + 1.1rem));
  bottom: 5.4rem;
  width: 3.4rem;
  height: 3.4rem;
  border-radius: 999px;
  background: var(--app-cocoa);
  color: var(--app-on-primary);
  font-size: 1.7rem;
  line-height: 1;
  font-weight: 600;
  box-shadow: 0 8px 20px var(--app-shadow);
  z-index: 20;
}
.timeline-fab:disabled {
  opacity: 0.6;
}
.timeline-preview {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2.5rem 0.75rem 3rem;
  box-sizing: border-box;
}
.timeline-preview :deep(.photo-blob-img) {
  width: 100%;
  height: auto;
  max-height: calc(100vh - 5.5rem);
  object-fit: contain;
}
.timeline-preview__hint {
  margin-top: 0.85rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.65);
}
</style>
