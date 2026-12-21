<script setup>
import { ref, watch, nextTick } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { solidsApi } from '../api'
import RecordDateTimeField from './RecordDateTimeField.vue'
import RecordSheet from './RecordSheet.vue'
import { saveSuccessMessage, toLocalDate, formatRecordTimestampForApi } from '../lib/recordTimestamp'
import { useEditSession } from '../composables/useEditSession'
import { SOLID_PRESETS, SOLID_REACTIONS, SOLID_TEXTURES, SOLID_UNITS } from '../lib/solids'

const props = defineProps({
  show: Boolean,
  editId: { type: [Number, String], default: null },
  editRecord: { type: Object, default: null },
})
const emit = defineEmits(['update:show', 'saved'])

function emptyForm() {
  return {
    food: '',
    amount: '',
    unit: '勺',
    texture: 'puree',
    isNew: false,
    reaction: 'none',
    remark: '',
    timestamp: new Date(),
  }
}

const form = ref(emptyForm())
const submitting = ref(false)
const recentFoods = ref([])
const knownFoods = ref([])
const { isEditSession, captureEditSession, resolveEditId } = useEditSession(props)
const isEdit = isEditSession

function syncNewFlag() {
  if (isEdit.value) return
  const name = form.value.food.trim()
  if (!name) {
    form.value.isNew = false
    return
  }
  form.value.isNew = !knownFoods.value.includes(name)
}

function resetForm() {
  captureEditSession(props.editRecord)
  if (props.editRecord) {
    const r = props.editRecord
    form.value = {
      food: r.food || '',
      amount: r.amount != null && r.amount !== '' ? String(r.amount) : '',
      unit: r.unit || '勺',
      texture: r.texture || 'puree',
      isNew: !!r.is_new,
      reaction: r.reaction || 'none',
      remark: r.remark || '',
      timestamp: toLocalDate(r.timestamp),
    }
  } else {
    form.value = emptyForm()
  }
}

async function loadHints() {
  try {
    const [recent, known] = await Promise.all([solidsApi.recentFoods(12), solidsApi.knownFoods()])
    recentFoods.value = recent.data.foods || []
    knownFoods.value = known.data.foods || []
  } catch {
    recentFoods.value = []
    knownFoods.value = []
  }
  if (!isEdit.value) syncNewFlag()
}

watch(
  () => [props.show, props.editRecord?.id ?? null],
  ([show]) => {
    if (!show) return
    resetForm()
    loadHints()
  }
)

function pickFood(name) {
  form.value.food = name
  syncNewFlag()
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
  submitting.value = true
  const editId = resolveEditId()
  try {
    const payload = {
      timestamp: formatRecordTimestampForApi(form.value.timestamp),
      food,
      amount,
      unit: form.value.unit || null,
      texture: form.value.texture || null,
      isNew: !!form.value.isNew,
      reaction: form.value.reaction || null,
      remark: form.value.remark || null,
    }
    const { data } = editId ? await solidsApi.update(editId, payload) : await solidsApi.create(payload)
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
    :title="isEdit ? '编辑辅食' : '记录辅食'"
    :submitting="submitting"
    :submit-label="isEdit ? '保存修改' : '保存这段辅食'"
    @update:show="emit('update:show', $event)"
    @submit="submit"
  >
    <div class="space-y-4">
      <div>
        <label class="label-text record-sheet__label">吃了什么</label>
        <van-field
          v-model="form.food"
          placeholder="例如 强化铁米粉"
          class="!rounded-xl !bg-surface !border !border-border-soft"
          @update:model-value="syncNewFlag"
        />
        <div v-if="!isEdit" class="flex flex-wrap gap-2 mt-2">
          <button
            v-for="name in [...new Set([...recentFoods, ...SOLID_PRESETS])].slice(0, 12)"
            :key="name"
            type="button"
            class="px-3 py-2 rounded-full text-xs font-bold btn-chip min-h-9"
            :class="{ 'btn-chip--active': form.food === name }"
            @click="pickFood(name)"
          >
            {{ name }}
          </button>
        </div>
      </div>

      <div>
        <RecordDateTimeField v-model="form.timestamp" label="进食时间" />
      </div>

      <div>
        <label class="label-text record-sheet__label">大约多少（可选）</label>
        <van-field
          v-model="form.amount"
          type="number"
          placeholder="数字，可不填"
          class="!rounded-xl !bg-surface !border !border-border-soft"
          input-align="center"
        />
        <div class="flex flex-wrap gap-2 mt-2">
          <button
            v-for="u in SOLID_UNITS"
            :key="u"
            type="button"
            class="px-3.5 py-2 rounded-2xl text-sm font-bold btn-chip min-h-10"
            :class="{ 'btn-chip--active': form.unit === u }"
            @click="form.unit = u"
          >
            {{ u }}
          </button>
        </div>
      </div>

      <div>
        <label class="label-text record-sheet__label">质地</label>
        <div class="flex gap-2">
          <button
            v-for="t in SOLID_TEXTURES"
            :key="t.key"
            type="button"
            class="flex-1 py-2 rounded-xl text-xs font-bold btn-chip"
            :class="{ 'btn-chip--active': form.texture === t.key }"
            @click="form.texture = t.key"
          >
            {{ t.label }}
          </button>
        </div>
      </div>

      <div class="flex items-center justify-between gap-3">
        <div>
          <div class="text-sm font-bold text-cocoa">第一次吃这种</div>
          <p class="text-[11px] font-semibold text-muted mt-0.5">没吃过会自动勾上，可改</p>
        </div>
        <button
          type="button"
          class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
          :class="{ 'btn-chip--active': form.isNew }"
          @click="form.isNew = !form.isNew"
        >
          {{ form.isNew ? '新食物' : '吃过' }}
        </button>
      </div>

      <div>
        <label class="label-text record-sheet__label">之后反应</label>
        <div class="flex gap-2">
          <button
            v-for="r in SOLID_REACTIONS"
            :key="r.key"
            type="button"
            class="flex-1 py-2 rounded-xl text-xs font-bold btn-chip"
            :class="{ 'btn-chip--active': form.reaction === r.key }"
            @click="form.reaction = r.key"
          >
            {{ r.label }}
          </button>
        </div>
      </div>

      <div>
        <label class="label-text record-sheet__label">备注</label>
        <van-field
          v-model="form.remark"
          placeholder="可选，如加了母乳、没吃完"
          class="!rounded-xl !bg-surface !border !border-border-soft"
        />
      </div>
    </div>
  </RecordSheet>
</template>
