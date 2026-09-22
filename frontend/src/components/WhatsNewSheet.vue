<script setup>
import { computed, ref, watch } from 'vue'
import bundled from '../../whats-new.json'

const props = defineProps({
  show: { type: Boolean, default: false },
  /** 可选：覆盖内置文案（刷新后从 version.json 带入） */
  payload: { type: Object, default: null },
})

const emit = defineEmits(['update:show'])

const remote = ref(null)

function normalize(p) {
  if (!p || !Array.isArray(p.items) || !p.items.length) return null
  return {
    version: p.version ? String(p.version) : '',
    title: String(p.title || '更新说明'),
    items: p.items.map((x) => String(x)).filter(Boolean),
  }
}

const notes = computed(() => {
  return (
    normalize(props.payload) ||
    normalize(remote.value) ||
    normalize(bundled) || {
      version: '',
      title: '更新说明',
      items: [],
    }
  )
})

const versionLabel = computed(() => (notes.value.version ? `v${notes.value.version}` : ''))

function close() {
  emit('update:show', false)
}

watch(
  () => props.show,
  async (v) => {
    if (!v || props.payload || import.meta.env.DEV) return
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
      if (!res.ok) return
      remote.value = await res.json()
    } catch {
      /* keep bundled */
    }
  }
)
</script>

<template>
  <van-popup
    :show="show"
    round
    position="center"
    :style="{ width: '86%', maxWidth: '22rem' }"
    :z-index="3000"
    teleport="body"
    @update:show="emit('update:show', $event)"
  >
    <div class="whats-new">
      <h3 class="whats-new__title">
        {{ notes.title }}
        <span v-if="versionLabel" class="whats-new__ver">{{ versionLabel }}</span>
      </h3>
      <ul v-if="notes.items.length" class="whats-new__list">
        <li v-for="(line, i) in notes.items" :key="i">{{ line }}</li>
      </ul>
      <p v-else class="whats-new__empty">暂无更新说明</p>
      <button type="button" class="whats-new__ok" @click="close">知道了</button>
    </div>
  </van-popup>
</template>

<style scoped>
.whats-new {
  padding: 1.25rem 1.15rem 1rem;
}
.whats-new__title {
  margin: 0 0 0.85rem;
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--app-cocoa);
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
}
.whats-new__ver {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--app-muted);
}
.whats-new__list {
  margin: 0 0 1.1rem;
  padding-left: 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.whats-new__list li {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--app-cocoa-secondary);
  line-height: 1.45;
}
.whats-new__empty {
  margin: 0 0 1.1rem;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--app-muted);
}
.whats-new__ok {
  width: 100%;
  min-height: 2.75rem;
  border-radius: 999px;
  font-size: 0.9375rem;
  font-weight: 800;
  color: var(--app-on-primary);
  background: var(--app-cocoa);
}
</style>
