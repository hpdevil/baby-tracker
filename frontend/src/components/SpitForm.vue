<script setup>
import { ref, watch, nextTick } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { spitApi } from '../api'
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

function emptyForm() {
  return {
    amount: '',
    overflow: true,
    projectile: false,
    nose: false,
    calmAfter: true,
    materialNormal: true,
    remark: '',
    timestamp: new Date(),
  }
}

const form = ref(emptyForm())
const submitting = ref(false)
const { isEditSession, captureEditSession, resolveEditId } = useEditSession(props)
const isEdit = isEditSession

const amountPresets = [5, 10, 20, 30, 50]

function resetForm() {
  captureEditSession(props.editRecord)
  if (props.editRecord) {
    const r = props.editRecord
    const overflow = !!r.overflow
    const projectile = !!r.projectile
    form.value = {
      amount: r.amount != null ? String(r.amount) : '',
      // 旧数据可能两种都没选：编辑时默认涌出，避免第一次保存被校验挡住
      overflow: overflow || !projectile,
      projectile,
      nose: !!r.nose,
      calmAfter: r.calm_after !== false && r.calmAfter !== false,
      materialNormal: r.material_normal !== false && r.materialNormal !== false,
      remark: r.remark || '',
      timestamp: toLocalDate(r.timestamp),
    }
  } else {
    form.value = emptyForm()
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
  const amount = Number(form.value.amount)
  if (!Number.isFinite(amount) || amount <= 0) {
    showFailToast('请填写吐奶量')
    return
  }
  if (!form.value.overflow && !form.value.projectile) {
    showFailToast('请选择涌出或喷射')
    return
  }
  submitting.value = true
  const editId = resolveEditId()
  try {
    const payload = {
      timestamp: formatRecordTimestampForApi(form.value.timestamp),
      amount,
      overflow: form.value.overflow,
      projectile: form.value.projectile,
      nose: form.value.nose,
      calm_after: form.value.calmAfter,
      material_normal: form.value.materialNormal,
      remark: form.value.remark || null,
    }
    const { data } = editId
      ? await spitApi.update(editId, payload)
      : await spitApi.create(payload)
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
    :title="isEdit ? '编辑吐奶' : '记录吐奶'"
    :submitting="submitting"
    :submit-label="isEdit ? '保存修改' : '保存记录'"
    @update:show="emit('update:show', $event)"
    @submit="submit"
  >
    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">吐出量 (ml)</label>
      <van-field
        v-model="form.amount"
        type="number"
        placeholder="例如 10"
        class="record-sheet__field"
        input-align="center"
      />
      <div class="flex gap-2 mt-2 flex-wrap">
        <button
          v-for="ml in amountPresets"
          :key="ml"
          type="button"
          class="flex-1 min-w-[18%] py-3 rounded-xl text-sm font-bold btn-action btn-action--spit min-h-12"
          @click="form.amount = String(ml)"
        >
          {{ ml }}ml
        </button>
      </div>
    </div>

    <div class="record-sheet__section">
      <RecordDateTimeField v-model="form.timestamp" label="吐奶时间" />
    </div>

    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">方式（可多选）</label>
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="py-4 rounded-xl text-base font-bold btn-chip text-btn-spit-text min-h-14"
          :class="{ 'btn-chip--active': form.overflow }"
          @click="form.overflow = !form.overflow"
        >
          涌出
        </button>
        <button
          type="button"
          class="py-4 rounded-xl text-base font-bold btn-chip text-btn-spit-text min-h-14"
          :class="{ 'btn-chip--active': form.projectile }"
          @click="form.projectile = !form.projectile"
        >
          喷射
        </button>
      </div>
    </div>

    <div class="record-sheet__section space-y-2">
      <button
        type="button"
        class="w-full py-3.5 px-4 rounded-xl text-sm font-bold btn-chip text-left flex justify-between items-center"
        :class="{ 'btn-chip--active': form.nose }"
        @click="form.nose = !form.nose"
      >
        <span>鼻子是否涌出</span>
        <span class="text-xs">{{ form.nose ? '是' : '否' }}</span>
      </button>
      <button
        type="button"
        class="w-full py-3.5 px-4 rounded-xl text-sm font-bold btn-chip text-left flex justify-between items-center"
        :class="{ 'btn-chip--active': form.calmAfter }"
        @click="form.calmAfter = !form.calmAfter"
      >
        <span>吐完后是否平静</span>
        <span class="text-xs">{{ form.calmAfter ? '是' : '否' }}</span>
      </button>
      <button
        type="button"
        class="w-full py-3.5 px-4 rounded-xl text-sm font-bold btn-chip text-left flex justify-between items-center"
        :class="{ 'btn-chip--active': form.materialNormal }"
        @click="form.materialNormal = !form.materialNormal"
      >
        <span>吐出物是否正常</span>
        <span class="text-xs">{{ form.materialNormal ? '正常' : '异常' }}</span>
      </button>
    </div>

    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">备注</label>
      <van-field v-model="form.remark" placeholder="可选" class="record-sheet__field" />
    </div>
  </RecordSheet>
</template>
