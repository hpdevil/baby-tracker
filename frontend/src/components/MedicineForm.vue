<script setup>
import { ref, watch, computed } from 'vue'
import dayjs from 'dayjs'
import { showSuccessToast, showFailToast } from 'vant'
import { medicineApi } from '../api'
import GuidanceHint from './GuidanceHint.vue'

const props = defineProps({
  show: Boolean,
  editRecord: { type: Object, default: null },
})
const emit = defineEmits(['update:show', 'saved'])

const PRESETS = ['维生素D', '益生菌', '钙剂', '铁剂', '退烧药', '眼药水']

const form = ref({ name: '维生素D', category: 'supplement', dose: '', remark: '', timestamp: new Date() })
const showTimePicker = ref(false)
const pickerValue = ref(['08', '00'])
const submitting = ref(false)

const isEdit = computed(() => !!props.editRecord?.id)

watch(() => props.show, (v) => {
  if (!v) return
  if (props.editRecord) {
    const r = props.editRecord
    const ts = dayjs(r.timestamp)
    form.value = {
      name: r.name || '',
      category: r.category || 'supplement',
      dose: r.dose || '',
      remark: r.remark || '',
      timestamp: ts.toDate(),
    }
    pickerValue.value = [ts.format('HH'), ts.format('mm')]
  } else {
    const now = new Date()
    form.value = { name: '维生素D', category: 'supplement', dose: '', remark: '', timestamp: now }
    pickerValue.value = [String(now.getHours()).padStart(2, '0'), String(now.getMinutes()).padStart(2, '0')]
  }
})

function onTimeConfirm({ selectedValues }) {
  const [h, m] = selectedValues
  form.value.timestamp = dayjs(form.value.timestamp).hour(+h).minute(+m).second(0).toDate()
  showTimePicker.value = false
}

async function submit() {
  if (!form.value.name.trim()) {
    showFailToast('请填写名称')
    return
  }
  submitting.value = true
  try {
    const payload = {
      timestamp: dayjs(form.value.timestamp).format('YYYY-MM-DD HH:mm:ss'),
      name: form.value.name.trim(),
      category: form.value.category,
      dose: form.value.dose || null,
      remark: form.value.remark || null,
    }
    const { data } = isEdit.value
      ? await medicineApi.update(props.editRecord.id, payload)
      : await medicineApi.create(payload)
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
      <h2 class="text-lg font-bold text-center mb-2 text-cocoa">{{ isEdit ? '编辑临时用药' : '临时用药' }}</h2>
      <GuidanceHint text="单次临时记录，与「用药计划」打卡分开。维生素 D 等可快速点选；剂量请遵医嘱。" source="仅供参考" class="mb-4" />

      <div class="mb-3">
        <label class="label-text mb-2 block">类型</label>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="py-4 rounded-2xl text-base font-bold btn-chip min-h-14" :class="{ 'btn-chip--active': form.category === 'supplement' }" @click="form.category = 'supplement'">补剂</button>
          <button type="button" class="py-4 rounded-2xl text-base font-bold btn-chip min-h-14" :class="{ 'btn-chip--active': form.category === 'medicine' }" @click="form.category = 'medicine'">药品</button>
        </div>
      </div>

      <div class="mb-3">
        <label class="label-text mb-2 block">常用名称</label>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="p in PRESETS"
            :key="p"
            type="button"
            class="px-4 py-2.5 rounded-full text-sm font-bold btn-chip min-h-10"
            :class="{ 'btn-chip--active': form.name === p }"
            @click="form.name = p"
          >
            {{ p }}
          </button>
        </div>
      </div>

      <div class="mb-3">
        <label class="label-text mb-1 block">名称</label>
        <van-field v-model="form.name" placeholder="药品或补剂名称" class="!rounded-xl overflow-hidden" />
      </div>

      <div class="mb-3">
        <label class="label-text mb-1 block">剂量（可选）</label>
        <van-field v-model="form.dose" placeholder="如 1滴 / 0.5ml / 1袋" class="!rounded-xl overflow-hidden" />
      </div>

      <div class="mb-4">
        <label class="label-text mb-2 block">时间</label>
        <button type="button" class="w-full py-3 btn-chip rounded-xl text-lg font-bold text-cocoa" @click="showTimePicker = true">
          {{ dayjs(form.timestamp).format('HH:mm') }}
        </button>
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
