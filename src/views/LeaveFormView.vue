<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🏖️"
      title="Xin nghỉ phép"
      subtitle="Tạo yêu cầu nghỉ phép mới"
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
      <!-- Options not loaded / backend pending -->
      <div
        v-if="metaError"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ metaError }}
      </div>

      <div class="bg-app-surface border border-app-border rounded-2xl p-4 space-y-4">
        <!-- Leave type -->
        <div>
          <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Loại nghỉ phép <span class="text-red-500">*</span></label>
          <SearchableSelect
            v-model="form.leave_type"
            :options="leaveTypeOptions()"
            placeholder="-- Chọn loại nghỉ --"
            clearable
            @change="onLeaveTypeChange"
          />
          <p
            v-if="selectedTypeMeta"
            class="mt-1 text-[11px] text-app-text-muted"
          >
            {{ selectedTypeMeta }}
          </p>
        </div>

        <!-- Date range -->
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Từ ngày <span class="text-red-500">*</span></label>
            <input
              v-model="form.from_date"
              type="date"
              class="input-field w-full px-3 py-2 text-sm rounded-xl"
            >
          </div>
          <div>
            <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Đến ngày <span class="text-red-500">*</span></label>
            <input
              v-model="form.to_date"
              type="date"
              :min="form.from_date"
              class="input-field w-full px-3 py-2 text-sm rounded-xl"
            >
          </div>
        </div>

        <!-- Half-day -->
        <label class="flex items-center gap-2 text-sm text-app-text-secondary cursor-pointer">
          <input
            v-model="form.half_day"
            type="checkbox"
            class="accent-indigo-600"
          >
          Nghỉ nửa ngày (áp dụng cho đơn 1 ngày)
        </label>
        <div
          v-if="form.half_day"
          class="grid grid-cols-2 gap-3"
        >
          <div>
            <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Ngày nghỉ nửa</label>
            <input
              v-model="form.half_day_date"
              type="date"
              class="input-field w-full px-3 py-2 text-sm rounded-xl"
            >
          </div>
          <div>
            <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Buổi</label>
            <select
              v-model="form.half_day_period"
              class="input-field w-full px-3 py-2 text-sm rounded-xl"
            >
              <option value="First Half">
                Nửa đầu
              </option>
              <option value="Second Half">
                Nửa sau
              </option>
            </select>
          </div>
        </div>

        <!-- Reason -->
        <div>
          <label class="block text-xs font-semibold text-app-text-secondary mb-1.5">Lý do / mô tả</label>
          <textarea
            v-model="form.description"
            rows="3"
            placeholder="Nhập lý do nghỉ phép…"
            class="input-field w-full px-3 py-2 text-sm rounded-xl resize-none"
          />
        </div>
      </div>

      <!-- Preview -->
      <div
        v-if="lastPreview"
        class="bg-app-surface border border-app-border rounded-2xl p-4 space-y-2"
      >
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-semibold text-app-text-primary">
            Dự tính
          </h3>
          <div class="flex items-center gap-2">
            <StatusBadge
              v-if="lastPreview.requires_blackout_approval && !previewBlocked"
              status="Pending"
            />
            <StatusBadge
              v-if="previewBlocked"
              status="Blocked"
            />
          </div>
        </div>
        <div class="grid grid-cols-3 gap-2 text-center">
          <div>
            <p class="text-[11px] text-app-text-muted">
              Số giờ
            </p>
            <p class="text-lg font-bold text-app-text-primary">
              {{ formatQty(lastPreview.leave_hours) }}h
            </p>
          </div>
          <div>
            <p class="text-[11px] text-app-text-muted">
              Số ngày
            </p>
            <p class="text-lg font-bold text-app-text-primary">
              {{ formatQty(lastPreview.leave_days) }}
            </p>
          </div>
          <div>
            <p class="text-[11px] text-app-text-muted">
              Còn lại sau nghỉ
            </p>
            <p
              class="text-lg font-bold"
              :class="previewBlocked ? 'text-red-500' : 'text-emerald-500'"
            >
              {{ formatQty(lastPreview.balance_after) }}
            </p>
          </div>
        </div>
        <ul
          v-if="(lastPreview.warnings || []).length"
          class="space-y-1 mt-1"
        >
          <li
            v-for="(w, i) in lastPreview.warnings"
            :key="i"
            class="text-[11px] flex items-start gap-1"
            :class="w.is_blocker || w.level === 'error' ? 'text-red-500' : 'text-amber-500'"
          >
            <span>{{ w.is_blocker || w.level === 'error' ? '⛔' : '⚠️' }}</span>
            <span>{{ typeof w === 'string' ? w : (w.message || w.reason) }}</span>
          </li>
        </ul>
      </div>

      <!-- Actions -->
      <div class="flex items-center justify-between gap-2 pb-4">
        <AppButton
          variant="ghost"
          @click="goBack"
        >
          ← Quay lại
        </AppButton>
        <div class="flex gap-2">
          <AppButton
            variant="secondary"
            :disabled="!canPreview || previewing"
            @click="onPreview"
          >
            {{ previewing ? 'Đang tính…' : 'Xem trước' }}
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
  </div>
</template>

<script setup>
/**
 * LeaveFormView — Employee apply-for-leave wizard (plan v5 Milestone-2).
 *
 * Flow: pick leave type → date range (optional half-day) → reason → "Xem trước"
 * (preview_leave: balance impact + warnings) → "Gửi yêu cầu" (apply).
 * Blocks submit when the server flags a blocker (e.g. insufficient balance,
 * blackout period). Degrades gracefully if the gege_hr leave backend is absent.
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import AppButton from '../components/AppButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import SearchableSelect from '../components/SearchableSelect.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useLeave } from '../composables/useLeave.js'
import { useBlackout } from '../composables/useBlackout.js'
import { useNotify } from '../composables/useNotify.js'
import { formatQty } from '../utils/format.js'

const router = useRouter()
const { employee } = useHrAuth()
const notify = useNotify()
const {
  leaveTypeOptions,
  previewing,
  submitting,
  lastPreview,
  ensureMetadata,
  preview,
  apply,
  clearPreview,
} = useLeave()
const { evaluate: evaluateBlackout } = useBlackout()

const metaError = ref('')

const form = ref({
  leave_type: '',
  from_date: '',
  to_date: '',
  half_day: false,
  half_day_date: '',
  half_day_period: 'First Half',
  description: '',
})

const selectedTypeMeta = computed(() => {
  const opt = leaveTypeOptions().find(o => o.value === form.value.leave_type)
  if (!opt) return ''
  return opt.description || ''
})

const datesValid = computed(() => {
  const { from_date, to_date } = form.value
  return !!from_date && !!to_date && from_date <= to_date
})

const canPreview = computed(() => !!employee.value && !!form.value.leave_type && datesValid.value)
const canSubmit = computed(() => canPreview.value)

const previewBlocked = computed(() => {
  if (!lastPreview.value) return false
  if (lastPreview.value.is_blocker) return true
  return (lastPreview.value.warnings || []).some(w => w.is_blocker || w.level === 'error')
})

function buildPayload() {
  const p = {
    employee: employee.value,
    leave_type: form.value.leave_type,
    from_date: form.value.from_date,
    to_date: form.value.to_date,
    description: form.value.description || '',
  }
  if (form.value.half_day) {
    p.half_day = 1
    p.half_day_date = form.value.half_day_date || form.value.from_date
    p.half_day_period = form.value.half_day_period
  }
  return p
}

function onLeaveTypeChange() {
  clearPreview()
}

/**
 * Best-effort: consult the blackout decision engine and fold its verdict into
 * the balance preview. A `Block` rule flips `is_blocker` (submit is disabled);
 * `Require HR Approval` / `Warning` only append advisory messages. Any failure
 * (backend not shipped, network, permission) is swallowed — the leave preview
 * must never break because the blackout lookup failed.
 */
async function mergeBlackout() {
  const p = lastPreview.value
  if (!p) return
  try {
    const decision = await evaluateBlackout({
      fromDate: form.value.from_date,
      toDate: form.value.to_date,
      leaveType: form.value.leave_type,
      employee: employee.value,
    })
    if (!decision) return
    const base = Array.isArray(p.warnings) ? p.warnings.slice() : []
    const level = decision.blocked ? 'error' : 'warn'
    for (const w of (decision.warnings || [])) {
      base.push({ message: w, is_blocker: !!decision.blocked, level })
    }
    p.warnings = base
    if (decision.blocked) p.is_blocker = true
    p.requires_blackout_approval = !!decision.requires_approval
  } catch {
    // best-effort: leave preview stays usable even if blackout lookup fails
  }
}

async function onPreview() {
  try {
    await preview(buildPayload())
    await mergeBlackout()
    if (previewBlocked.value) {
      notify.warn('Yêu cầu có thể bị chặn — xem cảnh báo dự tính')
    } else {
      notify.success('Đã tính dự tính, kiểm tra số dư rồi gửi')
    }
  } catch (err) {
    notify.error(err?.message || 'Không xem trước được yêu cầu')
  }
}

async function onSubmit() {
  // Ensure a fresh preview exists (and surface blockers) before applying.
  if (!lastPreview.value) {
    try {
      await preview(buildPayload())
      await mergeBlackout()
    } catch (err) {
      notify.error(err?.message || 'Không kiểm tra được yêu cầu')
      return
    }
  }
  if (previewBlocked.value) {
    notify.error('Không thể gửi do có cảnh báo chặn. Vui lòng kiểm tra dự tính.')
    return
  }
  try {
    const res = await apply(buildPayload(true))
    notify.success(res?.message || 'Đã gửi yêu cầu nghỉ phép')
    router.push('/leave')
  } catch (err) {
    notify.error(err?.message || 'Gửi yêu cầu thất bại')
  }
}

function goBack() {
  router.push('/leave')
}

onMounted(async () => {
  if (!employee.value) return
  metaError.value = ''
  try {
    await ensureMetadata(employee.value)
  } catch {
    metaError.value = 'Không tải được loại nghỉ phép (backend chưa sẵn sàng).'
  }
})
</script>
