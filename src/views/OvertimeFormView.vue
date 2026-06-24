<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="➕"
      title="Xin tăng ca"
      subtitle="Tạo yêu cầu tăng ca mới"
    />

    <div
      v-if="!employee"
      class="mt-4"
    >
      <EmptyState
        icon="👤"
        text="Tài khoản chưa liên kết nhân viên"
        subtext="Vui lòng liên hệ HR để được gán Employee."
      />
    </div>

    <div
      v-else
      class="mt-4 flex-1 max-w-xl mx-auto w-full space-y-4"
    >
      <div class="bg-app-surface border border-app-border rounded-2xl p-4 space-y-4">
        <!-- Work date -->
        <div>
          <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Ngày làm việc <span class="text-red-500">*</span></label>
          <input
            v-model="form.work_date"
            type="date"
            class="input-field w-full px-3 py-2 text-sm rounded-xl"
          >
        </div>

        <!-- OT type -->
        <div>
          <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Loại tăng ca <span class="text-red-500">*</span></label>
          <select
            v-model="form.overtime_type"
            class="input-field w-full px-3 py-2 text-sm rounded-xl"
          >
            <option value="Pre-shift">
              Trước ca (Pre-shift)
            </option>
            <option value="Post-shift">
              Sau ca (Post-shift)
            </option>
            <option value="Holiday">
              Ngày lễ (Holiday)
            </option>
            <option value="Custom">
              Tùy chỉnh (Custom)
            </option>
          </select>
        </div>

        <!-- OT time range -->
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Bắt đầu <span class="text-red-500">*</span></label>
            <input
              v-model="form.from_datetime"
              type="datetime-local"
              class="input-field w-full px-3 py-2 text-sm rounded-xl"
            >
          </div>
          <div>
            <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Kết thúc <span class="text-red-500">*</span></label>
            <input
              v-model="form.to_datetime"
              type="datetime-local"
              :min="form.from_datetime"
              class="input-field w-full px-3 py-2 text-sm rounded-xl"
            >
          </div>
        </div>

        <!-- Auto-computed requested hours -->
        <div class="flex items-center justify-between bg-app-bg border border-app-border rounded-xl px-3 py-2">
          <span class="text-xs text-app-text-muted">Số giờ xin tăng ca (tự tính)</span>
          <span class="text-sm font-bold text-sky-400 font-mono">{{ formatQty(requestedHours) }}h</span>
        </div>

        <!-- Reason -->
        <div>
          <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Lý do / mô tả <span class="text-red-500">*</span></label>
          <textarea
            v-model="form.reason"
            rows="3"
            placeholder="Nhập lý do tăng ca…"
            class="input-field w-full px-3 py-2 text-sm rounded-xl resize-none"
          />
        </div>
      </div>

      <!-- Validation hint -->
      <p
        v-if="validationHint"
        class="text-[11px] text-amber-500 px-1"
      >
        {{ validationHint }}
      </p>

      <!-- Actions -->
      <div class="flex items-center justify-between gap-2 pb-4">
        <AppButton
          variant="ghost"
          @click="goBack"
        >
          ← Quay lại
        </AppButton>
        <AppButton
          variant="primary"
          :disabled="!canSubmit || submitting"
          @click="onSubmit"
        >
          {{ submitting ? 'Đang gửi…' : 'Gửi yêu cầu' }}
        </AppButton>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * OvertimeFormView — Employee submit-OT-request form (plan v5 Milestone-2).
 *
 * Flow: work_date → OT type → from/to datetime (auto-derives requested_hours) →
 * reason → "Gửi yêu cầu" (submit_overtime_request). requested_hours is computed
 * client-side from the time difference (TZ-agnostic for the duration). Degrades
 * gracefully if the gege_hr overtime backend is absent.
 *
 * Validation mirrors doctype-design §13: to > from, requested_hours > 0.
 */
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import AppButton from '../components/AppButton.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useOvertime } from '../composables/useOvertime.js'
import { useNotify } from '../composables/useNotify.js'
import { formatQty } from '../utils/format.js'

const router = useRouter()
const { employee } = useHrAuth()
const notify = useNotify()
const { submitting, submit } = useOvertime()

const form = ref({
  work_date: '',
  overtime_type: 'Post-shift',
  from_datetime: '',
  to_datetime: '',
  reason: '',
})

// Duration in hours derived from the datetime-local values. Both are parsed as
// local time so the TZ offset cancels out — the delta is correct regardless of
// the device timezone (plan §2.7).
const requestedHours = computed(() => {
  const { from_datetime, to_datetime } = form.value
  if (!from_datetime || !to_datetime) return 0
  const from = Date.parse(from_datetime)
  const to = Date.parse(to_datetime)
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return 0
  return Math.round(((to - from) / 3600000) * 100) / 100
})

const validationHint = computed(() => {
  if (!form.value.work_date) return ''
  if (!form.value.from_datetime || !form.value.to_datetime) return ''
  if (requestedHours.value <= 0) return 'Thời gian kết thúc phải sau thời gian bắt đầu.'
  if (!form.value.reason.trim()) return ''
  return ''
})

const canSubmit = computed(() => {
  return !!employee.value
    && !!form.value.work_date
    && !!form.value.from_datetime
    && !!form.value.to_datetime
    && requestedHours.value > 0
    && !!form.value.reason.trim()
})

function buildPayload() {
  return {
    employee: employee.value,
    work_date: form.value.work_date,
    overtime_type: form.value.overtime_type,
    // datetime-local is already a portal-local string; send as-is (backend
    // converts to UTC per plan §2.7).
    from_datetime: form.value.from_datetime.replace('T', ' '),
    to_datetime: form.value.to_datetime.replace('T', ' '),
    requested_hours: requestedHours.value,
    reason: form.value.reason.trim(),
  }
}

async function onSubmit() {
  try {
    const res = await submit(buildPayload())
    notify.success(res?.message || 'Đã gửi yêu cầu tăng ca')
    router.push('/overtime')
  } catch (err) {
    notify.error(err?.message || 'Gửi yêu cầu thất bại')
  }
}

function goBack() {
  router.push('/overtime')
}
</script>
