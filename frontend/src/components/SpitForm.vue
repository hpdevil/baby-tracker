<script setup>
import { ref, watch, computed } from 'vue'
import dayjs from 'dayjs'
import { showSuccessToast, showFailToast } from 'vant'
import { spitApi } from '../api'
import RecordDateTimeField from './RecordDateTimeField.vue'
import { saveSuccessMessage } from '../lib/recordTimestamp'

const props = defineProps({
  show: Boolean,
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
const isEdit = computed(() => !!props.editRecord?.id)

const amountPresets = [5, 10, 20, 30, 50]

watch(
  () => props.show,
  (v) => {
    if (!v) return
    if (props.editRecord) {
      const r = props.editRecord
      form.value = {
        amount: r.amount != null ? String(r.amount) : '',
        overflow: !!r.overflow,
        projectile: !!r.projectile,
        nose: !!r.nose,
        calmAfter: r.calm_after !== false && r.calmAfter !== false,
        materialNormal: r.material_normal !== false && r.materialNormal !== false,
        remark: r.remark || '',
        timestamp: dayjs(r.timestamp).toDate(),
      }
    } else {
      form.value = emptyForm()
    }
  }
)

async function submit() {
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
  try {
    const payload = {
      timestamp: dayjs(form.value.timestamp).format('YYYY-MM-DD HH:mm:ss'),
      amount,
      overflow: form.value.overflow,
      projectile: form.value.projectile,
      nose: form.value.nose,
      calm_after: form.value.calmAfter,
      material_normal: form.value.materialNormal,
      remark: form.value.remark || null,
    }
    const { data } = isEdit.value
      ? await spitApi.update(props.editRecord.id, payload)
      : await spitApi.create(payload)
    showSuccessToast(saveSuccessMessage(form.value.timestamp, isEdit.value))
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
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ maxHeight: '90vh' }"
    @update:show="emit('update:show', $event)"
  >
    <div class="p-5 pb-8 safe-bottom bg-warm overflow-y-auto" style="max-height: 85vh">
      <h2 class="text-lg font-bold text-center mb-5 text-cocoa">{{ isEdit ? '编辑吐奶' : '记录吐奶' }}</h2>

      <div class="mb-4">
        <label class="label-text mb-2 block">吐出量 (ml)</label>
        <van-field
          v-model="form.amount"
          type="number"
          placeholder="例如 10"
          class="!rounded-xl !bg-surface !border !border-border-soft"
          input-align="center"
          :style="{ fontSize: '22px' }"
        />
        <div class="flex gap-2 mt-2 flex-wrap">
          <button
            v-for="ml in amountPresets"
            :key="ml"
            type="button"
            class="flex-1 min-w-[18%] py-3 rounded-2xl text-sm font-bold btn-action btn-action--spit min-h-12"
            @click="form.amount = String(ml)"
          >
            {{ ml }}ml
          </button>
        </div>
      </div>

      <div class="mb-4">
        <RecordDateTimeField v-model="form.timestamp" label="吐奶时间" />
      </div>

      <div class="mb-4">
        <label class="label-text mb-2 block">方式（可多选）</label>
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="py-4 rounded-2xl text-base font-bold btn-chip text-btn-spit-text min-h-14"
            :class="{ 'btn-chip--active': form.overflow }"
            @click="form.overflow = !form.overflow"
          >
            涌出
          </button>
          <button
            type="button"
            class="py-4 rounded-2xl text-base font-bold btn-chip text-btn-spit-text min-h-14"
            :class="{ 'btn-chip--active': form.projectile }"
            @click="form.projectile = !form.projectile"
          >
            喷射
          </button>
        </div>
      </div>

      <div class="mb-4 space-y-2">
        <button
          type="button"
          class="w-full py-3.5 px-4 rounded-2xl text-sm font-bold btn-chip text-left flex justify-between items-center"
          :class="{ 'btn-chip--active': form.nose }"
          @click="form.nose = !form.nose"
        >
          <span>鼻子是否涌出</span>
          <span class="text-xs">{{ form.nose ? '是' : '否' }}</span>
        </button>
        <button
          type="button"
          class="w-full py-3.5 px-4 rounded-2xl text-sm font-bold btn-chip text-left flex justify-between items-center"
          :class="{ 'btn-chip--active': form.calmAfter }"
          @click="form.calmAfter = !form.calmAfter"
        >
          <span>吐完后是否平静</span>
          <span class="text-xs">{{ form.calmAfter ? '是' : '否' }}</span>
        </button>
        <button
          type="button"
          class="w-full py-3.5 px-4 rounded-2xl text-sm font-bold btn-chip text-left flex justify-between items-center"
          :class="{ 'btn-chip--active': form.materialNormal }"
          @click="form.materialNormal = !form.materialNormal"
        >
          <span>吐出物是否正常</span>
          <span class="text-xs">{{ form.materialNormal ? '正常' : '异常' }}</span>
        </button>
      </div>

      <div class="mb-6">
        <label class="label-text mb-2 block">备注</label>
        <van-field
          v-model="form.remark"
          placeholder="可选"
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
