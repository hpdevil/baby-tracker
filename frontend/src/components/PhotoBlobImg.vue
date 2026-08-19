<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { photosApi } from '../api'

const props = defineProps({
  photoId: { type: Number, required: true },
  size: { type: String, default: 'thumb' },
  alt: { type: String, default: '' },
  fit: { type: String, default: 'cover' },
})

const src = ref('')
let objectUrl = ''

async function load() {
  revoke()
  try {
    const { data } = await photosApi.fileUrl(props.photoId, props.size)
    objectUrl = URL.createObjectURL(data)
    src.value = objectUrl
  } catch {
    src.value = ''
  }
}

function revoke() {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl)
    objectUrl = ''
  }
}

watch(() => [props.photoId, props.size], load)
onMounted(load)
onUnmounted(revoke)
</script>

<template>
  <img
    v-if="src"
    :src="src"
    :alt="alt"
    class="photo-blob-img"
    :style="{ objectFit: fit === 'contain' ? 'contain' : 'cover' }"
  />
  <div v-else class="photo-blob-img photo-blob-img--ph" />
</template>

<style scoped>
.photo-blob-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.photo-blob-img--ph {
  background: var(--app-tea);
}
</style>
