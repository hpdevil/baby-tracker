<script setup>
import dayjs from 'dayjs'

defineProps({
  log: { type: Object, required: true },
  src: { type: String, default: '' },
})

function timeText(at) {
  const t = dayjs(at)
  if (!t.isValid()) return at || ''
  return t.format('M月D日 HH:mm')
}
</script>

<template>
  <article class="symptom-log">
    <div class="symptom-log__meta">
      <span class="symptom-log__tag">{{ log.label || '异常' }}</span>
      <time class="symptom-log__time">{{ timeText(log.at) }}</time>
    </div>
    <p v-if="log.note" class="symptom-log__note">{{ log.note }}</p>
    <img v-if="src" :src="src" alt="" class="symptom-log__photo" />
  </article>
</template>

<style scoped>
.symptom-log {
  border-radius: 0.85rem;
  border: 1px solid var(--app-border-soft, #e8e2d8);
  background: var(--app-surface, #f6f1ea);
  padding: 0.7rem 0.75rem 0.75rem;
  overflow: hidden;
  min-width: 0;
}
.symptom-log__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.symptom-log__tag {
  font-size: 0.75rem;
  font-weight: 800;
  color: var(--app-cocoa, #3d2e22);
}
.symptom-log__time {
  flex-shrink: 0;
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--app-muted, #6b6560);
}
.symptom-log__note {
  margin: 0.4rem 0 0;
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1.45;
  color: var(--app-cocoa, #3d2e22);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.symptom-log__photo {
  display: block;
  width: 100%;
  height: 9.5rem;
  margin-top: 0.55rem;
  border-radius: 0.65rem;
  object-fit: cover;
  background: #efe8df;
}
</style>
