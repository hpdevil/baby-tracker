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
const months = ref([])
const truncated = ref(false)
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
/** 是否已展开全部有照片的天 */
const daysExpanded = ref(false)
const INITIAL_VISIBLE_DAYS = 10
const DEFAULT_LIMIT_DAYS = 40

const empty = computed(() => !loading.value && days.value.length === 0 && !filterMonth.value)

const filterMonth = ref('')

const monthOptions = computed(() => months.value)

const visibleDays = computed(() => {
  const list = days.value
  if (daysExpanded.value || list.length <= INITIAL_VISIBLE_DAYS) return list
  return list.slice(0, INITIAL_VISIBLE_DAYS)
})

const hiddenDayCount = computed(() =>
  Math.max(0, days.value.length - INITIAL_VISIBLE_DAYS)
)

const showExpandMore = computed(() => {
  if (daysExpanded.value) return false
  if (days.value.length > INITIAL_VISIBLE_DAYS) return true
  return truncated.value && !filterMonth.value
})

function formatMonth(ym) {
  const [y, mo] = ym.split('-')
  return `${y}年${Number(mo)}月`
}

async function expandOlderDays() {
  if (!daysExpanded.value && days.value.length > INITIAL_VISIBLE_DAYS) {
    daysExpanded.value = true
    return
  }
  if (truncated.value && !filterMonth.value) {
    await load({ all: true })
    daysExpanded.value = true
  }
}

watch(filterMonth, () => {
  daysExpanded.value = false
  load()
})

async function load(opts = {}) {
  loading.value = true
  try {
    const params = {}
    if (filterMonth.value) params.month = filterMonth.value
    else if (opts.all) params.all = 1
    else params.limitDays = DEFAULT_LIMIT_DAYS
    const { data } = await photosApi.list(params)
    days.value = data.days || []
    months.value = data.months || []
    truncated.value = !!data.truncated
    if (!opts.all) daysExpanded.value = false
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
    await showConfirmDialog({ title: '删除这条评论？' })
  } catch {
    return
  }
  try {
    await photosApi.removeComment(c.id)
    if (commentDay.value) {
      commentDay.value.comments = commentDay.value.comments.filter((x) => x.id !== c.id)
    }
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

async function removePreviewPhoto() {
  const photo = previewPhoto.value
  if (!photo) return
  const day = days.value.find((d) => d.photos?.some((p) => p.id === photo.id))
  if (!day) return
  const ok = await removePhoto(day, photo)
  if (ok) previewPhoto.value = null
}

async function removePhoto(day, photo) {
  try {
    await showConfirmDialog({ title: '删除这张照片？', message: '删除后不可恢复' })
  } catch {
    return false
  }
  try {
    await photosApi.remove(photo.id)
    showSuccessToast('已删除')
    await load()
    return true
  } catch (err) {
    showFailToast(err.message || '删除失败')
    return false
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
      <div v-if="monthOptions.length" class="px-4 mb-3 flex items-center gap-2">
        <label class="text-xs font-bold text-muted shrink-0">按月查看</label>
        <select
          v-model="filterMonth"
          class="flex-1 py-2 px-3 rounded-xl border border-border-soft bg-surface text-sm font-semibold text-cocoa"
        >
          <option value="">最近</option>
          <option v-for="m in monthOptions" :key="m" :value="m">{{ formatMonth(m) }}</option>
        </select>
      </div>

      <p v-if="loading" class="text-center text-sm text-muted py-10">加载中…</p>
      <p v-else-if="empty" class="text-center text-sm text-muted py-10 leading-relaxed px-6">
        还没有照片。点右下角 +，从相册选图，会按拍摄日期自动排进时光轴。
      </p>
      <p v-else-if="filterMonth && !days.length" class="text-center text-sm text-muted py-10">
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
            <van-swipe :show-indicators="day.photos.length > 1" lazy-render>
              <van-swipe-item v-for="photo in day.photos" :key="photo.id">
                <div class="timeline-photo" @click="openPreview(photo)">
                  <PhotoBlobImg :photo-id="photo.id" size="full" :alt="photo.caption || '时光'" />
                </div>
              </van-swipe-item>
            </van-swipe>
            <span v-if="day.photos.length > 1" class="timeline-swipe-hint">左右滑</span>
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
          <template v-if="hiddenDayCount > 0">展开更早 · 还有 {{ hiddenDayCount }} 天</template>
          <template v-else>加载更早的照片</template>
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
      class="timeline-preview-popup"
      style="width: 100%; height: 100%; background: #0c0c0c;"
      :close-on-click-overlay="true"
      @update:show="(v) => { if (!v) previewPhoto = null }"
    >
      <div v-if="previewPhoto" class="timeline-preview">
        <header class="timeline-preview__top">
          <button type="button" class="timeline-preview__back" @click="previewPhoto = null">
            ← 返回
          </button>
          <button type="button" class="timeline-preview__del" @click="removePreviewPhoto">
            删除
          </button>
        </header>
        <div class="timeline-preview__stage" @click="previewPhoto = null">
          <PhotoBlobImg
            :photo-id="previewPhoto.id"
            size="full"
            fit="contain"
            :alt="previewPhoto.caption || '时光'"
            @click.stop
          />
        </div>
        <p class="timeline-preview__hint">点空白处或「返回」关闭</p>
      </div>
    </van-popup>

    <van-popup v-model:show="showComments" position="bottom" round :style="{ maxHeight: '70vh' }">
      <div class="timeline-comments">
        <header class="timeline-comments__head">
          <h3 class="timeline-comments__title">评论</h3>
          <button type="button" class="timeline-comments__close" @click="showComments = false">关闭</button>
        </header>
        <div v-if="!commentDay?.comments?.length" class="text-sm text-muted text-center py-4">还没有评论</div>
        <div v-for="c in commentDay?.comments || []" :key="c.id" class="timeline-comment">
          <div class="timeline-comment__meta">
            <span class="timeline-comment__role">{{ c.role }}</span>
            <button
              type="button"
              class="timeline-comment__del"
              aria-label="删除评论"
              @click="removeComment(c)"
            >
              删
            </button>
          </div>
          <p class="timeline-comment__body">{{ c.content }}</p>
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
.timeline-swipe-wrap {
  position: relative;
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
.timeline-swipe-hint {
  position: absolute;
  left: 0.7rem;
  top: 0.7rem;
  z-index: 2;
  pointer-events: none;
  font-size: 0.6875rem;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.95);
  background: rgba(26, 24, 22, 0.5);
  padding: 0.22rem 0.5rem;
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
  box-sizing: border-box;
  padding: env(safe-area-inset-top, 0) 0 env(safe-area-inset-bottom, 0);
}
.timeline-preview__top {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.85rem 0.5rem;
}
.timeline-preview__back {
  min-height: 2.5rem;
  padding: 0.4rem 0.95rem;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 800;
  color: #fff;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.35);
}
.timeline-preview__del {
  min-height: 2.2rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  color: rgba(255, 220, 220, 0.92);
  background: transparent;
  border: 1px solid rgba(255, 160, 160, 0.35);
}
.timeline-preview__stage {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.35rem 0.5rem;
}
.timeline-preview__stage :deep(.photo-blob-img) {
  width: 100%;
  height: auto;
  max-height: calc(100vh - 7.5rem);
  object-fit: contain;
}
.timeline-preview__hint {
  flex-shrink: 0;
  margin: 0;
  padding: 0.35rem 1rem 0.85rem;
  text-align: center;
  font-size: 0.7rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.45);
}
.timeline-comments {
  padding: 1rem 1.15rem 1.75rem;
  background: var(--app-warm, var(--app-bg));
}
.timeline-comments__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}
.timeline-comments__title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: var(--app-cocoa);
}
.timeline-comments__close {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--app-muted);
  padding: 0.25rem 0.4rem;
}
.timeline-comment {
  padding: 0.55rem 0;
  border-bottom: 1px solid var(--app-border);
}
.timeline-comment__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.timeline-comment__role {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--app-cocoa);
}
.timeline-comment__del {
  font-size: 0.625rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--app-muted);
  opacity: 0.75;
  padding: 0.1rem 0.2rem;
  line-height: 1;
}
.timeline-comment__del:active {
  color: var(--app-status-alert);
  opacity: 1;
}
.timeline-comment__body {
  margin: 0.25rem 0 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--app-cocoa-secondary);
  line-height: 1.45;
}
</style>
