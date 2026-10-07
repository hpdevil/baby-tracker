<script setup>
import { ref, watch, nextTick } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { medicineApi } from '../api'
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

const PRESETS = ['维生素D', '益生菌', '钙剂', '铁剂', '退烧药', '眼药水']

const form = ref({ name: '维生素D', category: 'supplement', dose: '', remark: '', timestamp: new Date() })
const submitting = ref(false)
const { isEditSession, captureEditSession, resolveEditId } = useEditSession(props)
const isEdit = isEditSession

function resetForm() {
  captureEditSession(props.editRecord)
  if (props.editRecord) {
    const r = props.editRecord
    form.value = {
      name: r.name || '',
      category: r.category || 'supplement',
      dose: r.dose || '',
      remark: r.remark || '',
      timestamp: toLocalDate(r.timestamp),
    }
  } else {
    form.value = { name: '维生素D', category: 'supplement', dose: '', remark: '', timestamp: new Date() }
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
  if (!form.value.name.trim()) {
    showFailToast('请填写名称')
    return
  }
  submitting.value = true
  const editId = resolveEditId()
  try {
    const payload = {
      timestamp: formatRecordTimestampForApi(form.value.timestamp),
      name: form.value.name.trim(),
      category: form.value.category,
      dose: form.value.dose || null,
      remark: form.value.remark || null,
    }
    const { data } = editId
      ? await medicineApi.update(editId, payload)
      : await medicineApi.create(payload)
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
    :title="isEdit ? '编辑临时用药' : '临时用药'"
    :submitting="submitting"
    :submit-label="isEdit ? '保存修改' : '保存记录'"
    @update:show="emit('update:show', $event)"
    @submit="submit"
  >
    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">类型</label>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="py-4 rounded-xl text-base font-bold btn-chip min-h-14" :class="{ 'btn-chip--active': form.category === 'supplement' }" @click="form.category = 'supplement'">补剂</button>
        <button type="button" class="py-4 rounded-xl text-base font-bold btn-chip min-h-14" :class="{ 'btn-chip--active': form.category === 'medicine' }" @click="form.category = 'medicine'">药品</button>
      </div>
    </div>

    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">常用名称</label>
      <div class="record-sheet__chips">
        <button
          v-for="p in PRESETS"
          :key="p"
          type="button"
          class="px-4 py-2.5 rounded-xl text-sm font-bold btn-chip min-h-10"
          :class="{ 'btn-chip--active': form.name === p }"
          @click="form.name = p"
        >
          {{ p }}
        </button>
      </div>
    </div>

    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">名称</label>
      <van-field v-model="form.name" placeholder="药品或补剂名称" class="record-sheet__field" />
    </div>

    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">剂量（可选）</label>
      <van-field v-model="form.dose" placeholder="如 1滴 / 0.5ml / 1袋" class="record-sheet__field" />
    </div>

    <div class="record-sheet__section">
      <RecordDateTimeField v-model="form.timestamp" />
    </div>
  </RecordSheet>
</template>
