<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🛠️"
      title="Yêu cầu điều chỉnh"
      subtitle="Tạo yêu cầu điều chỉnh chấm công"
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

        <!-- Correction type -->
        <div>
          <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Loại điều chỉnh <span class="text-red-500">*</span></label>
          <SearchableSelect
            v-model="form.correction_type"
            :options="CORRECTION_TYPE_OPTIONS"
            placeholder="Chọn loại điều chỉnh"
          />
        </div>

        <!-- Current times (prefilled from the Work-Session row, read-only) -->
        <div
          v-if="currentTimesLabel"
          class="flex items-center justify-between bg-app-bg border border-app-border rounded-xl px-3 py-2"
        >
          <span class="text-xs text-app-text-muted">Giờ ghi nhận hiện tại</span>
          <span class="text-sm font-semibold text-app-text-secondary font-mono">{{ currentTimesLabel }}</span>
        </div>

        <!-- Requested time range -->
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Giờ vào đề xuất</label>
            <input
              v-model="form.requested_checkin_time"
              type="datetime-local"
              class="input-field w-full px-3 py-2 text-sm rounded-xl"
            >
          </div>
          <div>
            <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Giờ ra đề xuất</label>
            <input
              v-model="form.requested_checkout_time"
              type="datetime-local"
              class="input-field w-full px-3 py-2 text-sm rounded-xl"
            >
          </div>
        </div>

        <!-- Reason (min 10 chars per doctype-design §12) -->
        <div>
          <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">
            Lý do giải trình <span class="text-red-500">*</span>
            <span class="text-app-text-muted font-normal">(tối thiểu 10 ký tự)</span>
          </label>
          <textarea
            v-model="form.reason"
            rows="3"
            placeholder="Mô tả lý do cần điều chỉnh…"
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
 * CorrectionFormView — Employee submit-correction-request form
 * (plan v5 Milestone-2 / doctype-design §12).
 *
 * Flow: work_date → correction type (7 options) → optional requested check-in/out
 * → reason (min 10 chars) → "Gửi yêu cầu" (attendance.submit_correction_request).
 *
 * Entry point: reachable standalone (/correction/new) OR pre-filled from a
 * Work-Session row in MonthlyAttendanceView via query params:
 *   work_date, shift_instance, work_session,
 *   current_checkin_time, current_checkout_time.
 *
 * Validation mirrors doctype-design §12: reason ≥ 10 chars. Requested times are
 * optional (Remote Work / Business Trip / Device Error may not need one) but at
 * least one must differ from the current value when provided — the backend
 * enforces the hard rule. Degrades gracefully if the gege_hr backend is absent.
 *
 * Time Zone: datetime-local values are portal-local strings; sent as-is and the
 * backend converts to UTC per plan §2.7.
 */
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import AppButton from '../components/AppButton.vue'
import SearchableSelect from '../components/SearchableSelect.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useCorrection } from '../composables/useCorrection.js'
import { useNotify } from '../composables/useNotify.js'
import { formatTime } from '../utils/format.js'
import { CORRECTION_TYPE_OPTIONS } from '../utils/hrStatus.js'

const route = useRoute()
const router = useRouter()
const { employee } = useHrAuth()
const notify = useNotify()
const { submitting, submit } = useCorrection()

const form = ref({
  work_date: '',
  correction_type: '',
  requested_checkin_time: '',
  requested_checkout_time: '',
  reason: '',
})

// Context carried over from the chosen Work-Session row (read-only display).
const ctx = ref({
  shift_instance: '',
  work_session: '',
  current_checkin_time: '',
  current_checkout_time: '',
})

function applyQuery() {
  const q = route.query || {}
  form.value.work_date = q.work_date ? String(q.work_date).slice(0, 10) : ''
  ctx.value.shift_instance = q.shift_instance ? String(q.shift_instance) : ''
  ctx.value.work_session = q.work_session ? String(q.work_session) : ''
  ctx.value.current_checkin_time = q.current_checkin_time ? String(q.current_checkin_time) : ''
  ctx.value.current_checkout_time = q.current_checkout_time ? String(q.current_checkout_time) : ''
}

const currentTimesLabel = computed(() => {
  const ci = formatTime(ctx.value.current_checkin_time)
  const co = formatTime(ctx.value.current_checkout_time)
  if (!ci && !co) return ''
  return `${ci || '—'} → ${co || '—'}`
})

const reasonLen = computed(() => form.value.reason.trim().length)

const validationHint = computed(() => {
  if (!form.value.work_date) return ''
  if (!form.value.correction_type) return ''
  if (reasonLen.value > 0 && reasonLen.value < 10) {
    return `Lý do cần ít nhất 10 ký tự (hiện ${reasonLen.value}).`
  }
  return ''
})

const canSubmit = computed(() => {
  return !!employee.value
    && !!form.value.work_date
    && !!form.value.correction_type
    && reasonLen.value >= 10
})

function buildPayload() {
  const payload = {
    employee: employee.value,
    work_date: form.value.work_date,
    correction_type: form.value.correction_type,
    reason: form.value.reason.trim(),
  }
  if (ctx.value.shift_instance) payload.shift_instance = ctx.value.shift_instance
  if (ctx.value.work_session) payload.work_session = ctx.value.work_session
  if (ctx.value.current_checkin_time) payload.current_checkin_time = ctx.value.current_checkin_time
  if (ctx.value.current_checkout_time) payload.current_checkout_time = ctx.value.current_checkout_time
  // datetime-local → 'YYYY-MM-DD HH:mm' (backend treats as portal-local).
  if (form.value.requested_checkin_time) {
    payload.requested_checkin_time = form.value.requested_checkin_time.replace('T', ' ')
  }
  if (form.value.requested_checkout_time) {
    payload.requested_checkout_time = form.value.requested_checkout_time.replace('T', ' ')
  }
  return payload
}

async function onSubmit() {
  try {
    const res = await submit(buildPayload())
    notify.success(res?.message || 'Đã gửi yêu cầu điều chỉnh')
    router.push('/correction')
  } catch (err) {
    notify.error(err?.message || 'Gửi yêu cầu thất bại')
  }
}

function goBack() {
  router.push('/correction')
}

onMounted(applyQuery)
</script>
