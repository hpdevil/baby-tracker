<script setup>
import { ref, watch, computed } from 'vue'
import dayjs from 'dayjs'
import { showSuccessToast, showFailToast } from 'vant'
import { pumpingApi } from '../api'
import GuidanceHint from './GuidanceHint.vue'

const props = defineProps({
  show: Boolean,
  editRecord: { type: Object, default: null },
})
const emit = defineEmits(['update:show', 'saved'])

const form = ref({ amountLeft: '', amountRight: '', amountTotal: '', duration: '', remark: '', timestamp: new Date() })
const showTimePicker = ref(false)
const pickerValue = ref(['08', '00'])
const submitting = ref(false)

const isEdit = computed(() => !!props.editRecord?.id)
const totalPreview = computed(() => {
  if (form.value.amountTotal) return Number(form.value.amountTotal) || 0
  return (Number(form.value.amountLeft) || 0) + (Number(form.value.amountRight) || 0)
})

watch(() => props.show, (v) => {
  if (!v) return
  if (props.editRecord) {
    const r = props.editRecord
    const ts = dayjs(r.timestamp)
    form.value = {
      amountLeft: r.amount_left != null ? String(r.amount_left) : '',
      amountRight: r.amount_right != null ? String(r.amount_right) : '',
      amountTotal: r.amount_total != null ? String(r.amount_total) : '',
      duration: r.duration != null ? String(r.duration) : '',
      remark: r.remark || '',
      timestamp: ts.toDate(),
    }
    pickerValue.value = [ts.format('HH'), ts.format('mm')]
  } else {
    const now = new Date()
    form.value = { amountLeft: '', amountRight: '', amountTotal: '', duration: '', remark: '', timestamp: now }
    pickerValue.value = [String(now.getHours()).padStart(2, '0'), String(now.getMinutes()).padStart(2, '0')]
  }
})

function onTimeConfirm({ selectedValues }) {
  const [h, m] = selectedValues
  form.value.timestamp = dayjs(form.value.timestamp).hour(+h).minute(+m).second(0).toDate()
  showTimePicker.value = false
}

async function submit() {
  if (!totalPreview.value) {
    showFailToast('请填写泵奶量')
    return
  }
  submitting.value = true
  try {
    const payload = {
      timestamp: dayjs(form.value.timestamp).format('YYYY-MM-DD HH:mm:ss'),
      amountLeft: form.value.amountLeft ? Number(form.value.amountLeft) : null,
      amountRight: form.value.amountRight ? Number(form.value.amountRight) : null,
      amountTotal: form.value.amountTotal ? Number(form.value.amountTotal) : totalPreview.value,
      duration: form.value.duration ? Number(form.value.duration) : null,
      remark: form.value.remark || null,
    }
    const { data } = isEdit.value
      ? await pumpingApi.update(props.editRecord.id, payload)
      : await pumpingApi.create(payload)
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
      <h2 class="text-lg font-bold text-center mb-2 text-cocoa">{{ isEdit ? '编辑泵奶' : '泵奶记录' }}</h2>
      <GuidanceHint text="左右分别记录，或只填总量。泵出的奶可冷藏后瓶喂。" source="新生儿期实用" class="mb-4" />

      <div class="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label class="label-text mb-1 block">左侧 ml</label>
          <van-field v-model="form.amountLeft" type="digit" placeholder="可选" class="!rounded-xl overflow-hidden" />
        </div>
        <div>
          <label class="label-text mb-1 block">右侧 ml</label>
          <van-field v-model="form.amountRight" type="digit" placeholder="可选" class="!rounded-xl overflow-hidden" />
        </div>
      </div>

      <div class="mb-3">
        <label class="label-text mb-1 block">总量 ml（可不填，自动相加）</label>
        <van-field v-model="form.amountTotal" type="digit" :placeholder="`当前合计 ${totalPreview || 0}`" class="!rounded-xl overflow-hidden" />
      </div>

      <div class="mb-3">
        <label class="label-text mb-1 block">时长（分钟，可选）</label>
        <van-field v-model="form.duration" type="digit" placeholder="如 15" class="!rounded-xl overflow-hidden" />
        <div class="flex gap-2 mt-2 flex-wrap">
          <button
            v-for="m in [10, 15, 20, 25, 30]"
            :key="m"
            type="button"
            class="flex-1 min-w-[18%] py-3 rounded-2xl text-sm font-bold btn-action btn-action--pump min-h-12"
            @click="form.duration = String(m)"
          >
            {{ m }}分
          </button>
        </div>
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
