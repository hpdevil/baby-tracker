<script setup>
defineProps({
  show: Boolean,
  title: { type: String, required: true },
  submitting: Boolean,
  submitLabel: { type: String, default: '保存记录' },
  /** false：表单自带主按钮（如睡眠计时） */
  showSubmit: { type: Boolean, default: true },
})

const emit = defineEmits(['update:show', 'submit'])

function close() {
  emit('update:show', false)
}
</script>

<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    class="record-sheet-popup"
    :style="{ maxHeight: '90vh' }"
    :z-index="2000"
    @update:show="emit('update:show', $event)"
  >
    <div class="record-sheet">
      <header class="record-sheet__header">
        <h2 class="record-sheet__title">{{ title }}</h2>
        <button type="button" class="record-sheet__close" aria-label="关闭" @click="close">
          关闭
        </button>
      </header>

      <div class="record-sheet__body">
        <slot />
      </div>

      <footer v-if="showSubmit || $slots.footer" class="record-sheet__footer">
        <slot name="footer">
          <van-button
            type="primary"
            block
            round
            size="large"
            class="record-sheet__submit"
            :loading="submitting"
            @click="emit('submit')"
          >
            {{ submitLabel }}
          </van-button>
        </slot>
      </footer>
    </div>
  </van-popup>
</template>
