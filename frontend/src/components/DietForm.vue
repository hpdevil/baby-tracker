<script setup>
import { ref, watch, nextTick } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { dietApi } from '../api'
import RecordDateTimeField from './RecordDateTimeField.vue'
import { saveSuccessMessage, toLocalDate, formatRecordTimestampForApi } from '../lib/recordTimestamp'
import { useEditSession } from '../composables/useEditSession'

const props = defineProps({
  show: Boolean,
  editId: { type: [Number, String], default: null },
  editRecord: { type: Object, default: null },
  /** 反查时预填食物名 */
  presetFood: { type: String, default: '' },
  recentFoods: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:show', 'saved'])

const DIET_UNITS = ['g', 'ml', '份', '个', '勺', '口', '杯']

function emptyForm() {
  return {
    food: '',
    amount: '',
    unit: 'g',
    remark: '',
    timestamp: new Date(),
  }
}

const form = ref(emptyForm())
const submitting = ref(false)
const { isEditSession, captureEditSession, resolveEditId } = useEditSession(props)
const isEdit = isEditSession

function resetForm() {
  captureEditSession(props.editRecord)
  if (props.editRecord) {
    const r = props.editRecord
    form.value = {
      food: r.food || '',
      amount: r.amount != null && r.amount !== '' ? String(r.amount) : '',
      unit: r.unit || 'g',
      remark: r.remark || '',
      timestamp: toLocalDate(r.timestamp),
    }
  } else {
    form.value = emptyForm()
    if (props.presetFood) form.value.food = props.presetFood
  }
}

watch(
  () => [props.show, props.editRecord?.id ?? null],
  ([show]) => {
    if (show) resetForm()
  }
)

function pickRecent(name) {
  form.value.food = name
}

async function submit() {
  if (submitting.value) return
  const food = form.value.food.trim()
  if (!food) {
    showFailToast('请填写食物')
    return
  }
  let amount = null
  if (form.value.amount !== '' && form.value.amount != null) {
    amount = Number(form.value.amount)
    if (!Number.isFinite(amount) || amount < 0) {
      showFailToast('量无效')
      return
    }
  }
  if (amount != null && !form.value.unit) {
    showFailToast('请选择单位')
    return
  }
  submitting.value = true
  const editId = resolveEditId()
  try {
    const payload = {
      timestamp: formatRecordTimestampForApi(form.value.timestamp),
      food,
      amount,
      unit: amount != null ? form.value.unit : form.value.unit || null,
      remark: form.value.remark || null,
    }
    if (amount == null) {
      payload.unit = form.value.unit || null
    }
    const { data } = editId
      ? await dietApi.update(editId, payload)
      : await dietApi.create(payload)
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
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ maxHeight: '90vh' }"
    @update:show="emit('update:show', $event)"
  >
    <div class="p-5 pb-8 safe-bottom bg-warm overflow-y-auto" style="max-height: 85vh">
      <h2 class="text-lg font-bold text-center mb-5 text-cocoa">
        {{ isEdit ? '编辑饮食' : '记录饮食' }}
      </h2>

      <div class="mb-4">
        <label class="label-text mb-2 block">食物</label>
        <van-field
          v-model="form.food"
          placeholder="例如 虾仁、牛奶"
          class="!rounded-xl !bg-surface !border !border-border-soft"
        />
        <div v-if="recentFoods.length && !isEdit" class="flex flex-wrap gap-2 mt-2">
          <button
            v-for="f in recentFoods.slice(0, 12)"
            :key="f.food"
            type="button"
            class="px-3 py-2 rounded-full text-xs font-bold btn-chip min-h-9"
            :class="{ 'btn-chip--active': form.food === f.food }"
            @click="pickRecent(f.food)"
          >
            {{ f.food }}
          </button>
        </div>
      </div>

      <div class="mb-4">
        <RecordDateTimeField v-model="form.timestamp" label="进食时间" />
      </div>

      <div class="mb-4">
        <label class="label-text mb-2 block">量（可选）</label>
        <van-field
          v-model="form.amount"
          type="number"
          placeholder="数字，可不填"
          class="!rounded-xl !bg-surface !border !border-border-soft"
          input-align="center"
        />
        <div class="flex flex-wrap gap-2 mt-2">
          <button
            v-for="u in DIET_UNITS"
            :key="u"
            type="button"
            class="px-3.5 py-2.5 rounded-2xl text-sm font-bold btn-chip min-h-10"
            :class="{ 'btn-chip--active': form.unit === u }"
            @click="form.unit = u"
          >
            {{ u }}
          </button>
        </div>
      </div>

      <div class="mb-6">
        <label class="label-text mb-2 block">备注</label>
        <van-field
          v-model="form.remark"
          placeholder="可选，如做法、品牌"
          class="!rounded-xl !bg-surface !border !border-border-soft"
        />
      </div>

      <van-button
        type="primary"
        block
        round
        class="!h-12 !font-bold"
        :loading="submitting"
        @click="submit"
      >
        {{ isEdit ? '保存修改' : '保存记录' }}
      </van-button>
    </div>
  </van-popup>
</template>
