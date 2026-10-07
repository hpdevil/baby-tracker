<script setup>
import { ref, watch, computed, nextTick } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { pumpingApi } from '../api'
import RecordDateTimeField from './RecordDateTimeField.vue'
import RecordSheet from './RecordSheet.vue'
import { saveSuccessMessage, toLocalDate, formatRecordTimestampForApi } from '../lib/recordTimestamp'
import { useEditSession } from '../composables/useEditSession'

const props = defineProps({
  show: Boolean,
  editId: { type: [Number, String], default: null },
  editRecord: { type: Object, default: null },
})
const emit = defineEmits(['update:show', 'saved'])

const form = ref({ amountLeft: '', amountRight: '', amountTotal: '', duration: '', remark: '', timestamp: new Date() })
const submitting = ref(false)
const { isEditSession, captureEditSession, resolveEditId } = useEditSession(props)
const isEdit = isEditSession
const totalPreview = computed(() => {
  if (form.value.amountTotal) return Number(form.value.amountTotal) || 0
  return (Number(form.value.amountLeft) || 0) + (Number(form.value.amountRight) || 0)
})

function resetForm() {
  captureEditSession(props.editRecord)
  if (props.editRecord) {
    const r = props.editRecord
    form.value = {
      amountLeft: r.amount_left != null ? String(r.amount_left) : '',
      amountRight: r.amount_right != null ? String(r.amount_right) : '',
      amountTotal: r.amount_total != null ? String(r.amount_total) : '',
      duration: r.duration != null ? String(r.duration) : '',
      remark: r.remark || '',
      timestamp: toLocalDate(r.timestamp),
    }
  } else {
    form.value = { amountLeft: '', amountRight: '', amountTotal: '', duration: '', remark: '', timestamp: new Date() }
  }
}

watch(
  () => [props.show, props.editRecord?.id ?? null],
  ([show]) => {
    if (show) resetForm()
  }
)

async function submit() {
  if (submitting.value) return
  if (!totalPreview.value) {
    showFailToast('请填写泵奶量')
    return
  }
  submitting.value = true
  const editId = resolveEditId()
  try {
    const payload = {
      timestamp: formatRecordTimestampForApi(form.value.timestamp),
      amountLeft: form.value.amountLeft ? Number(form.value.amountLeft) : null,
      amountRight: form.value.amountRight ? Number(form.value.amountRight) : null,
      amountTotal: form.value.amountTotal ? Number(form.value.amountTotal) : totalPreview.value,
      duration: form.value.duration ? Number(form.value.duration) : null,
      remark: form.value.remark || null,
    }
    const { data } = editId
      ? await pumpingApi.update(editId, payload)
      : await pumpingApi.create(payload)
    showSuccessToast(saveSuccessMessage(form.value.timestamp, !!editId))
    emit('saved', data)
    await nextTick()
    emit('update:show', false)
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <RecordSheet
    :show="show"
    :title="isEdit ? '编辑泵奶' : '泵奶记录'"
    :submitting="submitting"
    :submit-label="isEdit ? '保存修改' : '保存记录'"
    @update:show="emit('update:show', $event)"
    @submit="submit"
  >
    <div class="grid grid-cols-2 gap-3 record-sheet__section">
      <div>
        <label class="label-text record-sheet__label">左侧 ml</label>
        <van-field v-model="form.amountLeft" type="digit" placeholder="可选" class="record-sheet__field" />
      </div>
      <div>
        <label class="label-text record-sheet__label">右侧 ml</label>
        <van-field v-model="form.amountRight" type="digit" placeholder="可选" class="record-sheet__field" />
      </div>
    </div>

    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">总量 ml（可不填，自动相加）</label>
      <van-field v-model="form.amountTotal" type="digit" :placeholder="`当前合计 ${totalPreview || 0}`" class="record-sheet__field" />
    </div>

    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">时长（分钟，可选）</label>
      <van-field v-model="form.duration" type="digit" placeholder="如 15" class="record-sheet__field" />
      <div class="flex gap-2 mt-2 flex-wrap">
        <button
          v-for="m in [10, 15, 20, 25, 30]"
          :key="m"
          type="button"
          class="flex-1 min-w-[18%] py-3 rounded-xl text-sm font-bold btn-action btn-action--pump min-h-12"
          @click="form.duration = String(m)"
        >
          {{ m }}分
        </button>
      </div>
    </div>

    <div class="record-sheet__section">
      <RecordDateTimeField v-model="form.timestamp" />
    </div>
  </RecordSheet>
</template>
