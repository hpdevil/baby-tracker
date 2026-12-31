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

function dayHead(date) {
  const d = dayjs(date)
  const weekdays = ['日', '一', '二', '三', '四', '五', '六']
  return {
    day: d.date(),
    month: `${d.month() + 1}月`,
    weekday: `周${weekdays[d.day()]}`,
  }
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
  <div class="tl-page pb-24">
    <header class="tl-hero">
      <p class="tl-hero__eyebrow">成长相册</p>
      <h1 class="tl-hero__title">{{ auth.babyName }}</h1>
      <p class="tl-hero__sub">一天最多两张 · 全家可看可评</p>
    </header>

    <div class="tl-body">
      <div v-if="monthOptions.length" class="tl-filter">
        <span class="tl-filter__label">月份</span>
        <div class="tl-filter__control">
          <select v-model="filterMonth" class="tl-filter__select" aria-label="按月查看">
            <option value="">最近</option>
            <option v-for="m in monthOptions" :key="m" :value="m">{{ formatMonth(m) }}</option>
          </select>
        </div>
      </div>

      <p v-if="loading" class="tl-status">加载中…</p>
      <div v-else-if="empty" class="tl-empty">
        <p class="tl-empty__title">还没有照片</p>
        <p class="tl-empty__text">点右下角添加，会按拍摄日期自动排进时光轴。</p>
      </div>
      <p v-else-if="filterMonth && !days.length" class="tl-status">
        {{ formatMonth(filterMonth) }} 还没有照片
      </p>

      <article v-for="day in visibleDays" :key="day.date" class="tl-day">
        <header class="tl-day__head">
          <div class="tl-day__date">
            <span class="tl-day__num">{{ dayHead(day.date).day }}</span>
            <div class="tl-day__meta">
              <span class="tl-day__month">{{ dayHead(day.date).month }} · {{ dayHead(day.date).weekday }}</span>
              <span class="tl-day__age">出生第 {{ day.dayNumber ?? '?' }} 天</span>
            </div>
          </div>
        </header>

        <div class="tl-card">
          <div class="tl-card__media">
            <van-swipe
              :loop="false"
              :touchable="day.photos.length > 1"
              :show-indicators="day.photos.length > 1"
              lazy-render
            >
              <van-swipe-item v-for="photo in day.photos" :key="photo.id">
                <button type="button" class="tl-photo" @click="openPreview(photo)">
                  <PhotoBlobImg :photo-id="photo.id" size="full" :alt="photo.caption || '时光'" />
                </button>
              </van-swipe-item>
            </van-swipe>
            <span v-if="day.photos.length > 1" class="tl-card__hint">左右滑</span>
          </div>
          <div class="tl-card__bar">
            <button
              type="button"
              class="tl-action"
              :class="{ 'is-on': day.liked }"
              @click="toggleLike(day)"
            >
              <span class="tl-action__icon">{{ day.liked ? '♥' : '♡' }}</span>
              <span>{{ day.likeCount || 0 }}</span>
            </button>
            <button type="button" class="tl-action" @click="openComments(day)">
              评论
              <span class="tl-action__count">{{ day.comments?.length || 0 }}</span>
            </button>
          </div>
        </div>
      </article>

      <div v-if="showExpandMore" class="tl-more-wrap">
        <button type="button" class="tl-more" @click="expandOlderDays">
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

    <button type="button" class="tl-fab" :disabled="uploading" aria-label="添加照片" @click="pickFiles">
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
          <button type="button" class="timeline-preview__back" aria-label="返回时光轴" @click="previewPhoto = null">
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
        <div class="timeline-preview__bottom">
          <button type="button" class="timeline-preview__close" @click="previewPhoto = null">
            关闭照片
          </button>
        </div>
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
.tl-page { min-height: 100%; }
:global(:root:not(.theme-black):not(.theme-dora)) .tl-hero {
  padding: 1.6rem 1.25rem 1.15rem;
  border-radius: 0;
  background: var(--app-bg);
}
:global(:root:not(.theme-black):not(.theme-dora)) .tl-hero__eyebrow {
  font-weight: 600;
  letter-spacing: 0.12em;
  color: var(--app-muted);
}
:global(:root:not(.theme-black):not(.theme-dora)) .tl-hero__title {
  font-weight: 700;
  letter-spacing: -0.035em;
}
:global(:root:not(.theme-black):not(.theme-dora)) .tl-card {
  border-radius: 1.25rem;
  border-color: color-mix(in srgb, var(--app-border) 70%, transparent);
  box-shadow: 0 10px 28px var(--app-shadow);
}
.tl-hero {
  padding: 1.5rem 1.25rem 1.15rem;
  border-radius: 0 0 1.75rem 1.75rem;
  background:
    radial-gradient(120% 80% at 100% 0%, color-mix(in srgb, var(--app-btn-sleep) 35%, transparent), transparent 55%),
    linear-gradient(160deg, var(--app-tea) 0%, color-mix(in srgb, var(--app-tea-dark) 55%, var(--app-tea)) 100%);
}
.tl-hero__eyebrow {
  margin: 0;
  font-size: 0.6875rem;
  font-weight: 800;
  letter-spacing: 0.16em;
  color: color-mix(in srgb, var(--app-cocoa) 55%, transparent);
}
.tl-hero__title {
  margin: 0.35rem 0 0;
  font-family: var(--font-display);
  font-size: clamp(1.75rem, 7vw, 2.125rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  color: var(--app-cocoa);
  line-height: 1.1;
}
.tl-hero__sub {
  margin: 0.4rem 0 0;
  font-size: 0.75rem;
  font-weight: 600;
  color: color-mix(in srgb, var(--app-cocoa) 58%, transparent);
}
.tl-body { padding: 1rem 1rem 0; }
.tl-filter {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin-bottom: 1.1rem;
  padding: 0.35rem 0.45rem 0.35rem 0.85rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--app-surface) 92%, var(--app-tea));
  border: 1px solid color-mix(in srgb, var(--app-border) 85%, transparent);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--app-shadow) 35%, transparent);
}
.tl-filter__label {
  font-size: 0.6875rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--app-muted);
  flex-shrink: 0;
}
.tl-filter__control { flex: 1; min-width: 0; }
.tl-filter__select {
  width: 100%;
  border: none;
  background: transparent;
  font-size: 0.8125rem;
  font-weight: 700;
  color: var(--app-cocoa);
  padding: 0.35rem 0.35rem 0.35rem 0;
  outline: none;
}
.tl-status {
  text-align: center;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--app-muted);
  padding: 2.5rem 1rem;
}
.tl-empty {
  text-align: center;
  padding: 2.75rem 1.5rem;
  border-radius: 1.25rem;
  background: color-mix(in srgb, var(--app-surface) 88%, var(--app-tea));
  border: 1px solid color-mix(in srgb, var(--app-border) 80%, transparent);
}
.tl-empty__title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: var(--app-cocoa);
}
.tl-empty__text {
  margin: 0.45rem 0 0;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--app-muted);
  line-height: 1.5;
}
.tl-day { margin-bottom: 1.65rem; }
.tl-day__head { margin-bottom: 0.65rem; padding: 0 0.15rem; }
.tl-day__date { display: flex; align-items: flex-end; gap: 0.55rem; }
.tl-day__num {
  font-family: var(--font-display);
  font-size: 2.35rem;
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 0.85;
  color: var(--app-cocoa);
  font-variant-numeric: tabular-nums;
}
.tl-day__meta {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  padding-bottom: 0.12rem;
}
.tl-day__month {
  font-size: 0.75rem;
  font-weight: 800;
  color: var(--app-cocoa-secondary);
  letter-spacing: 0.02em;
}
.tl-day__age {
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--app-muted);
}
.tl-card {
  border-radius: 1.35rem;
  overflow: hidden;
  background: var(--app-surface);
  border: 1px solid color-mix(in srgb, var(--app-border) 88%, transparent);
  box-shadow:
    0 1px 0 color-mix(in srgb, var(--app-surface) 80%, transparent),
    0 10px 28px color-mix(in srgb, var(--app-shadow) 55%, transparent);
}
.tl-card__media {
  position: relative;
  background: color-mix(in srgb, var(--app-tea) 55%, var(--app-surface));
}
/* 照片是 button，全局 touch-action:manipulation 会让浏览器跟着横滑，轮播位移就会叠上去 */
.tl-card__media :deep(.van-swipe),
.tl-photo {
  touch-action: pan-y;
}
.tl-card__media :deep(.van-swipe-item) {
  min-width: 0;
  overflow: hidden;
}
.tl-card__media :deep(.van-swipe__indicators) {
  bottom: 0.7rem;
  right: 0.75rem;
  left: auto;
  transform: none;
}
.tl-card__media :deep(.van-swipe__indicator) {
  width: 0.35rem;
  height: 0.35rem;
  background: rgba(255, 255, 255, 0.5);
  opacity: 1;
}
.tl-card__media :deep(.van-swipe__indicator--active) {
  width: 0.75rem;
  border-radius: 999px;
  background: #fff;
}
.tl-card__hint {
  position: absolute;
  left: 0.7rem;
  top: 0.7rem;
  z-index: 2;
  pointer-events: none;
  font-size: 0.625rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: rgba(255, 255, 255, 0.92);
  background: rgba(26, 24, 22, 0.42);
  padding: 0.2rem 0.45rem;
  border-radius: 999px;
  backdrop-filter: blur(6px);
}
.tl-photo {
  display: block;
  width: 100%;
  max-width: 100%;
  height: 17.5rem;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  overflow: hidden;
}
.tl-photo :deep(.photo-blob-img),
.tl-photo :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.tl-card__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.7rem 0.95rem 0.8rem;
}
.tl-action {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 1.75rem;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--app-muted);
  background: transparent;
  border: none;
  letter-spacing: 0.02em;
}
.tl-action__icon { font-size: 0.95rem; line-height: 1; }
.tl-action.is-on { color: var(--app-btn-diaper-text, #a86543); }
.tl-action__count {
  font-variant-numeric: tabular-nums;
  color: var(--app-cocoa-secondary);
}
.tl-more-wrap { padding: 0.25rem 0 0.5rem; }
.tl-more {
  width: 100%;
  min-height: 2.6rem;
  border-radius: 999px;
  font-size: 0.8125rem;
  font-weight: 800;
  color: var(--app-cocoa);
  background: color-mix(in srgb, var(--app-tea) 50%, var(--app-surface));
  border: 1px solid color-mix(in srgb, var(--app-border) 85%, transparent);
}
.tl-fab {
  position: fixed;
  right: max(1.1rem, calc((100vw - var(--app-shell-max)) / 2 + 1.1rem));
  bottom: calc(5.4rem + env(safe-area-inset-bottom, 0px));
  width: 3.35rem;
  height: 3.35rem;
  border-radius: 999px;
  background: var(--app-cocoa);
  color: var(--app-on-primary);
  font-size: 1.65rem;
  line-height: 1;
  font-weight: 600;
  box-shadow: 0 10px 24px color-mix(in srgb, var(--app-shadow) 80%, transparent);
  z-index: 20;
  border: none;
}
.tl-fab:disabled { opacity: 0.6; }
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
  padding: 0.75rem 0.85rem 0.85rem;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.72) 0%, rgba(0, 0, 0, 0.35) 70%, transparent 100%);
}
.timeline-preview__back {
  min-height: 2.75rem;
  padding: 0.5rem 1.15rem;
  border-radius: 999px;
  font-size: 0.9375rem;
  font-weight: 800;
  color: #1a1816;
  background: #f5f2ed;
  border: none;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
}
.timeline-preview__back:active {
  filter: brightness(0.96);
}
.timeline-preview__del {
  min-height: 2.5rem;
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  font-size: 0.8125rem;
  font-weight: 700;
  color: #ffd4d4;
  background: rgba(80, 20, 20, 0.55);
  border: 1px solid rgba(255, 160, 160, 0.45);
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
  max-height: calc(100vh - 10.5rem);
  object-fit: contain;
}
.timeline-preview__bottom {
  flex-shrink: 0;
  padding: 0.65rem 1rem calc(0.85rem + env(safe-area-inset-bottom, 0));
  background: linear-gradient(0deg, rgba(0, 0, 0, 0.75) 0%, rgba(0, 0, 0, 0.4) 65%, transparent 100%);
}
.timeline-preview__close {
  display: block;
  width: 100%;
  min-height: 3rem;
  border: none;
  border-radius: 0.95rem;
  font-size: 1rem;
  font-weight: 800;
  color: #1a1816;
  background: #f5f2ed;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.35);
}
.timeline-preview__close:active {
  filter: brightness(0.96);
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
.timeline-quick__phrases,
.timeline-quick__emojis {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.timeline-quick__emojis { margin-top: 0.45rem; }
.timeline-quick__phrase {
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--app-btn-milk-text);
  background: color-mix(in srgb, var(--app-tea) 55%, var(--app-surface));
  border: 1px solid var(--app-border);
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
.timeline-quick__emoji:disabled { opacity: 0.55; }
</style>
