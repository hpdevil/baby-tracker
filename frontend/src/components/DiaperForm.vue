<script setup>
import { ref, watch, computed } from 'vue'
import dayjs from 'dayjs'
import { showSuccessToast, showFailToast } from 'vant'
import { diaperApi } from '../api'

const props = defineProps({
  show: Boolean,
  editRecord: { type: Object, default: null },
})
const emit = defineEmits(['update:show', 'saved'])

const form = ref({ type: 'pee', color: '', texture: '', remark: '', timestamp: new Date() })
const showTimePicker = ref(false)
const pickerValue = ref(['08', '00'])
const submitting = ref(false)
const isEdit = computed(() => !!props.editRecord?.id)

const types = [
  { key: 'pee', label: '小便' },
  { key: 'poop', label: '大便' },
  { key: 'both', label: '都有' },
]

const colorHints = ['黄色', '绿色', '棕色', '黑色', '带血']
const textureHints = ['稀', '糊状', '正常', '偏硬', '水样']

watch(() => props.show, (v) => {
  if (!v) return
  if (props.editRecord) {
    const r = props.editRecord
    const ts = dayjs(r.timestamp)
    form.value = {
      type: r.type || 'pee',
      color: r.color || '',
      texture: r.texture || '',
      remark: r.remark || '',
      timestamp: ts.toDate(),
    }
    pickerValue.value = [ts.format('HH'), ts.format('mm')]
  } else {
    const now = new Date()
    form.value = { type: 'pee', color: '', texture: '', remark: '', timestamp: now }
    pickerValue.value = [String(now.getHours()).padStart(2, '0'), String(now.getMinutes()).padStart(2, '0')]
  }
})

function onTimeConfirm({ selectedValues }) {
  const [h, m] = selectedValues
  form.value.timestamp = dayjs(form.value.timestamp).hour(+h).minute(+m).second(0).toDate()
  showTimePicker.value = false
}

async function submit() {
  submitting.value = true
  try {
    const payload = {
      type: form.value.type,
      timestamp: dayjs(form.value.timestamp).format('YYYY-MM-DD HH:mm:ss'),
      color: form.value.color || null,
      texture: form.value.texture || null,
      remark: form.value.remark || null,
    }
    const { data } = isEdit.value
      ? await diaperApi.update(props.editRecord.id, payload)
      : await diaperApi.create(payload)
    showSuccessToast(isEdit.value ? '已更新' : '记录成功')
    emit('update:show', false)
    emit('saved', data)
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <van-popup :show="show" position="bottom" round :style="{ maxHeight: '85vh' }" @update:show="emit('update:show', $event)">
    <div class="p-5 pb-8 safe-bottom bg-warm">
      <h2 class="text-lg font-bold text-center mb-5 text-cocoa">{{ isEdit ? '编辑尿布' : '换尿布' }}</h2>

      <div class="mb-4">
        <label class="label-text mb-2 block">类型</label>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="t in types"
            :key="t.key"
            type="button"
            class="py-5 rounded-2xl text-base font-bold btn-chip text-btn-diaper-text min-h-14"
            :class="{ 'btn-chip--active': form.type === t.key }"
            @click="form.type = t.key"
          >
            {{ t.label }}
          </button>
        </div>
      </div>

      <div class="mb-4">
        <label class="label-text mb-2 block">时间</label>
        <button type="button" class="w-full py-3 btn-chip rounded-xl text-lg font-bold text-cocoa" @click="showTimePicker = true">
          {{ dayjs(form.timestamp).format('HH:mm') }}
        </button>
      </div>

      <div v-if="form.type !== 'pee'" class="mb-4">
        <label class="label-text mb-2 block">颜色</label>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="c in colorHints"
            :key="c"
            type="button"
            class="px-4 py-2.5 rounded-full text-sm font-bold btn-chip min-h-10"
            :class="{ 'btn-chip--active': form.color === c }"
            @click="form.color = c"
          >
            {{ c }}
          </button>
        </div>
      </div>

      <div v-if="form.type !== 'pee'" class="mb-4">
        <label class="label-text mb-2 block">性状</label>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="t in textureHints"
            :key="t"
            type="button"
            class="px-4 py-2.5 rounded-full text-sm font-bold btn-chip min-h-10"
            :class="{ 'btn-chip--active': form.texture === t }"
            @click="form.texture = t"
          >
            {{ t }}
          </button>
        </div>
      </div>

      <van-button type="primary" block round size="large" :loading="submitting" class="!h-13 !font-bold" @click="submit">
        {{ isEdit ? '保存修改' : '保存记录' }}
      </van-button>
    </div>

    <van-popup v-model:show="showTimePicker" position="bottom" round>
      <van-time-picker v-model="pickerValue" title="选择时间" @confirm="onTimeConfirm" @cancel="showTimePicker = false" />
    </van-popup>
  </van-popup>
</template>
