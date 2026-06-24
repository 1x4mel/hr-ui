<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="💵"
      title="Ứng lương"
      subtitle="Yêu cầu ứng lương của bạn"
    />

    <!-- Manager panel: Mark Paid / Reverse (HR/Payroll Manager only) -->
    <div
      v-if="showManagerPanel"
      class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4"
    >
      <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-4 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <h2 class="text-sm font-semibold text-app-text-primary">
            <span class="mr-1">🧾</span>Quản lý ứng lương (HR/Payroll Manager)
          </h2>
          <div class="flex items-center gap-2">
            <select
              v-model="managerStatus"
              class="input-field !w-auto"
              @change="refreshAll"
            >
              <option value="">
                Tất cả trạng thái
              </option>
              <option value="Approved">
                Đã duyệt — chờ thanh toán
              </option>
              <option value="Paid">
                Đã thanh toán
              </option>
              <option value="Pending HR">
                Chờ HR duyệt
              </option>
              <option value="Pending Manager">
                Chờ quản lý duyệt
              </option>
            </select>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loadingAll"
              @click="refreshAll"
            >
              <span class="mr-1">🔄</span>{{ loadingAll ? '…' : 'Tải' }}
            </AppButton>
          </div>
        </div>

        <div
          v-if="loadingAll"
          class="flex justify-center py-6"
        >
          <LoadingSpinner />
        </div>
        <p
          v-else-if="allError"
          class="text-xs text-amber-500 text-center px-4 py-2"
        >
          {{ allError }}
        </p>
        <EmptyState
          v-else-if="!allRequests.length"
          icon="📭"
          text="Không có đơn ứng lương"
          subtext="Chưa có yêu cầu ứng lương nào phù hợp bộ lọc."
        />
        <ul
          v-else
          class="space-y-2"
        >
          <li
            v-for="req in allRequests"
            :key="req.name"
            class="border border-app-border rounded-xl px-3 py-3"
            :class="isActionable(req) ? 'bg-app-surface' : 'bg-app-surface/50'"
          >
            <div class="flex items-start gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-semibold text-app-text-primary text-sm">
                    {{ formatMoney(req.requested_amount) }}
                  </span>
                  <StatusBadge
                    v-if="statusOf(req)"
                    :status="statusOf(req)"
                  />
                </div>
                <p class="mt-1 text-xs text-app-text-secondary">
                  <span class="font-medium">{{ req.employee_name || req.employee || '—' }}</span>
                  <span class="text-app-text-muted"> · {{ req.posting_date || '—' }}</span>
                  <span
                    v-if="req.repayment_plan"
                    class="text-app-text-muted"
                  >
                    · {{ repaymentLabel(req.repayment_plan) }}
                  </span>
                </p>
                <p
                  v-if="req.reason"
                  class="mt-1 text-xs text-app-text-muted line-clamp-2"
                >
                  {{ req.reason }}
                </p>
                <p
                  v-if="Number(req.approved_amount) > 0"
                  class="mt-1 text-xs text-app-text-muted"
                >
                  Duyệt: {{ formatMoney(req.approved_amount) }}
                </p>
              </div>

              <div class="shrink-0 flex flex-col items-end gap-1">
                <AppButton
                  v-if="statusOf(req) === 'Approved'"
                  variant="primary"
                  size="sm"
                  :disabled="payingId === req.name"
                  @click="onMarkPaid(req)"
                >
                  {{ payingId === req.name ? '…' : 'Đã thanh toán' }}
                </AppButton>
                <AppButton
                  v-else-if="statusOf(req) === 'Paid'"
                  variant="ghost"
                  size="sm"
                  :disabled="reversingId === req.name"
                  @click="onReverse(req)"
                >
                  {{ reversingId === req.name ? '…' : 'Hoàn trả' }}
                </AppButton>
              </div>
            </div>
          </li>
        </ul>
      </div>
    </div>

    <!-- Account not linked to an employee (plan §16 edge case) -->
    <div
      v-if="!employee && !showManagerPanel"
      class="mt-4"
    >
      <EmptyState
        icon="👤"
        text="Tài khoản chưa liên kết nhân viên"
        subtext="Vui lòng liên hệ HR để được gán Employee."
      />
    </div>

    <template v-else>
      <div class="mt-4 flex-1 max-w-3xl mx-auto w-full space-y-4">
        <!-- Header actions -->
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-sm text-app-text-secondary">
            <span class="text-app-text-muted">Tổng cộng:</span>
            <span class="font-semibold text-app-text-primary">{{ requests.length }} đơn</span>
          </div>
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="loading"
            @click="refresh"
          >
            <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
          </AppButton>
        </div>

        <!-- Submit form -->
        <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-4 space-y-3">
          <h2 class="text-sm font-semibold text-app-text-primary">
            Xin ứng lương
          </h2>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs text-app-text-muted mb-1">Ngày yêu cầu</label>
              <input
                v-model="form.posting_date"
                type="date"
                class="input-field"
              >
            </div>
            <div>
              <label class="block text-xs text-app-text-muted mb-1">Số tiền (VND)</label>
              <input
                v-model.number="form.requested_amount"
                type="number"
                min="0"
                inputmode="numeric"
                class="input-field"
                @blur="onAmountBlur"
                @input="onAmountInput"
              >
            </div>
          </div>

          <div>
            <label class="block text-xs text-app-text-muted mb-1">Kế hoạch trả</label>
            <select
              v-model="form.repayment_plan"
              class="input-field"
            >
              <option value="Next Month">
                Trừ tháng sau
              </option>
              <option value="Installment">
                Trả góp
              </option>
              <option value="Custom">
                Khác
              </option>
            </select>
          </div>

          <div>
            <label class="block text-xs text-app-text-muted mb-1">Lý do</label>
            <textarea
              v-model="form.reason"
              rows="2"
              maxlength="500"
              class="input-field"
              placeholder="Nhập lý do ứng lương (tối thiểu 10 ký tự)"
            />
          </div>

          <!-- Eligibility preview -->
          <div
            v-if="eligibility.eligible_amount > 0 || previewing"
            class="text-xs text-app-text-secondary"
          >
            <span v-if="previewing">Đang tính hạn mức…</span>
            <span v-else>
              Hạn mức được phép: <b class="text-app-text-primary">{{ formatMoney(eligibility.eligible_amount) }}</b>
              <span
                v-if="!eligibility.within_limit"
                class="text-amber-500 ml-1"
              >· vượt hạn mức</span>
            </span>
          </div>
          <p
            v-if="formError"
            class="text-xs text-rose-500"
          >
            {{ formError }}
          </p>

          <div class="flex justify-end">
            <AppButton
              variant="primary"
              size="sm"
              :disabled="submitting"
              @click="onSubmit"
            >
              <span class="mr-1">＋</span>{{ submitting ? 'Đang gửi…' : 'Gửi yêu cầu' }}
            </AppButton>
          </div>
        </div>

        <!-- Summary tiles -->
        <div
          v-if="requests.length"
          class="grid grid-cols-3 gap-2"
        >
          <StatTile
            icon="💵"
            label="Tổng xin"
            :value="formatMoney(summary.requested)"
          />
          <StatTile
            icon="✅"
            label="Đã duyệt"
            :value="formatMoney(summary.approved)"
          />
          <StatTile
            icon="⏳"
            label="Chờ duyệt"
            :value="String(summary.pending)"
          />
        </div>

        <!-- Requests list -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-sm font-semibold text-app-text-primary">
              Lịch sử ứng lương
            </h2>
            <div class="w-full max-w-[260px]">
              <DateRangeFilter
                :date-from="filterFrom"
                :date-to="filterTo"
                @update:date-from="onFrom"
                @update:date-to="onTo"
              />
            </div>
          </div>

          <div
            v-if="loading"
            class="flex justify-center py-10"
          >
            <LoadingSpinner />
          </div>

          <p
            v-else-if="lastError && !requests.length"
            class="text-xs text-amber-500 text-center px-4 py-2"
          >
            {{ lastError }}
          </p>

          <EmptyState
            v-else-if="!requests.length"
            icon="📭"
            text="Chưa có đơn ứng lương"
            subtext="Điền form bên trên để tạo yêu cầu ứng lương mới."
          />

          <ul
            v-else
            class="space-y-2"
          >
            <li
              v-for="req in requests"
              :key="req.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-start gap-3">
                <div class="flex flex-col items-center justify-center w-12 shrink-0">
                  <span class="text-xl">{{ advanceIcon(req) }}</span>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-app-text-primary text-sm">
                      {{ formatMoney(req.requested_amount) }}
                    </span>
                    <StatusBadge
                      v-if="statusOf(req)"
                      :status="statusOf(req)"
                    />
                  </div>

                  <p class="mt-1 text-xs text-app-text-secondary">
                    {{ req.posting_date || '—' }}
                    <span
                      v-if="req.repayment_plan"
                      class="text-app-text-muted"
                    >
                      · {{ repaymentLabel(req.repayment_plan) }}
                    </span>
                  </p>

                  <p
                    v-if="req.reason"
                    class="mt-1 text-xs text-app-text-muted line-clamp-2"
                  >
                    {{ req.reason }}
                  </p>

                  <p
                    v-if="Number(req.eligible_amount) > 0"
                    class="mt-1 text-xs text-app-text-muted"
                  >
                    Hạn mức: {{ formatMoney(req.eligible_amount) }}
                    <span v-if="Number(req.approved_amount) > 0">· Duyệt: {{ formatMoney(req.approved_amount) }}</span>
                  </p>
                </div>

                <div
                  v-if="isCancellable(req)"
                  class="shrink-0"
                >
                  <AppButton
                    variant="ghost"
                    size="sm"
                    :disabled="cancellingId === req.name"
                    @click="onCancel(req)"
                  >
                    {{ cancellingId === req.name ? '…' : 'Hủy' }}
                  </AppButton>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
/**
 * AdvanceView — Salary Advance Request list + submit form (plan v5 §10.5 /
 * doctype-design §23). Calls the real gege_hr advance endpoints; degrades
 * gracefully if the backend is not shipped yet.
 */
import { ref, reactive, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import DateRangeFilter from '../components/DateRangeFilter.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useAdvance } from '../composables/useAdvance.js'
import { useNotify } from '../composables/useNotify.js'
import { formatMoney } from '../utils/format.js'

const { employee, isHrManager, isPayrollManager, isAdmin } = useHrAuth()
const notify = useNotify()
const {
  requests,
  eligibility,
  loading,
  submitting,
  cancellingId,
  previewing,
  lastError,
  loadRequests,
  preview,
  submit,
  cancel,
  allRequests,
  loadingAll,
  allError,
  payingId,
  reversingId,
  loadAllRequests,
  markPaid,
  reverse,
} = useAdvance()

const showManagerPanel = computed(
  () => isHrManager.value || isPayrollManager.value || isAdmin.value,
)

const managerStatus = ref('Approved')

const filterFrom = ref('')
const filterTo = ref('')

const todayStr = () => new Date().toISOString().slice(0, 10)

const form = reactive({
  posting_date: todayStr(),
  requested_amount: null,
  repayment_plan: 'Next Month',
  reason: '',
})
const formError = ref('')

const summary = computed(() => {
  let requested = 0
  let approved = 0
  let pending = 0
  for (const r of requests.value) {
    requested += Number(r.requested_amount || 0)
    approved += Number(r.approved_amount || 0)
    if (isCancellable(r)) pending += 1
  }
  return { requested, approved, pending }
})

// ----- status helpers -------------------------------------------------------
function statusOf(req) {
  const s = String(req.workflow_state || '').toLowerCase()
  if (!s) return ''
  if (s === 'approved') return 'Approved'
  if (s === 'paid') return 'Paid'
  if (s.includes('reject')) return 'Rejected'
  if (s === 'cancelled') return 'Cancelled'
  if (s.includes('pending hr')) return 'Pending HR'
  if (s.includes('pending')) return 'Pending'
  return 'Draft'
}

function isCancellable(req) {
  const s = String(req.workflow_state || '').toLowerCase()
  return s === 'draft' || s.includes('pending')
}

function advanceIcon(req) {
  const s = String(statusOf(req)).toLowerCase()
  if (s === 'approved') return '✅'
  if (s === 'paid') return '💰'
  if (s.includes('reject') || s === 'cancelled') return '⛔'
  return '💵'
}

function repaymentLabel(plan) {
  return ({ 'Next Month': 'Trừ tháng sau', Installment: 'Trả góp', Custom: 'Khác' })[plan] || plan
}

// ----- form actions ---------------------------------------------------------
let previewTimer = null
function onAmountInput() {
  formError.value = ''
  clearTimeout(previewTimer)
  previewTimer = setTimeout(onAmountBlur, 500)
}

async function onAmountBlur() {
  if (!employee.value) return
  const amt = Number(form.requested_amount || 0)
  if (!amt) {
    eligibility.value = { policy: null, eligible_amount: 0, within_limit: true }
    return
  }
  try {
    await preview(employee.value, amt)
  } catch {
    /* preview is best-effort */
  }
}

async function onSubmit() {
  formError.value = ''
  const amt = Number(form.requested_amount || 0)
  if (!amt || amt <= 0) {
    formError.value = 'Vui lòng nhập số tiền lớn hơn 0.'
    return
  }
  if (!form.posting_date) {
    formError.value = 'Vui lòng chọn ngày yêu cầu.'
    return
  }
  if ((form.reason || '').trim().length < 10) {
    formError.value = 'Lý do phải tối thiểu 10 ký tự.'
    return
  }
  try {
    const res = await submit({
      employee: employee.value,
      posting_date: form.posting_date,
      requested_amount: amt,
      repayment_plan: form.repayment_plan,
      reason: form.reason.trim(),
    })
    notify.success(res?.message || 'Đã gửi yêu cầu ứng lương')
    // Reset the form.
    form.requested_amount = null
    form.reason = ''
    eligibility.value = { policy: null, eligible_amount: 0, within_limit: true }
  } catch (err) {
    notify.error(err?.message || 'Không gửi được yêu cầu')
  }
}

async function onCancel(req) {
  const ok = await notify.confirm(`Hủy đơn ứng lương ${formatMoney(req.requested_amount)} (${req.posting_date || ''})?`)
  if (!ok) return
  try {
    await cancel(req.name)
    notify.success('Đã hủy đơn ứng lương')
  } catch (err) {
    notify.error(err?.message || 'Không hủy được đơn')
  }
}

// ----- manager actions (Mark Paid / Reverse) --------------------------------
function isActionable(req) {
  const s = statusOf(req)
  return s === 'Approved' || s === 'Paid'
}

async function onMarkPaid(req) {
  const ok = await notify.confirm(
    `Xác nhận đã thanh toán ứng lương ${formatMoney(req.requested_amount)} cho ${req.employee_name || req.employee}?`,
  )
  if (!ok) return
  try {
    const res = await markPaid(req.name)
    notify.success(res?.message || 'Đã ghi nhận thanh toán — sinh khoản trừ Additional Salary')
    if (employee.value) await loadRequests(employee.value).catch(() => {})
  } catch (err) {
    notify.error(err?.message || 'Không ghi nhận được thanh toán')
  }
}

async function onReverse(req) {
  const ok = await notify.confirm(
    `Hoàn trả khoản ứng lương ${formatMoney(req.requested_amount)} của ${req.employee_name || req.employee}? Khoản trừ Additional Salary sẽ bị hủy.`,
  )
  if (!ok) return
  try {
    const res = await reverse(req.name)
    notify.success(res?.message || 'Đã hoàn trả — hủy khoản trừ')
    if (employee.value) await loadRequests(employee.value).catch(() => {})
  } catch (err) {
    notify.error(err?.message || 'Không hoàn trả được')
  }
}

async function refreshAll() {
  if (!showManagerPanel.value) return
  await loadAllRequests(managerStatus.value).catch(() => {})
}

// ----- list filtering -------------------------------------------------------
function onFrom(v) {
  filterFrom.value = v
  refreshList()
}
function onTo(v) {
  filterTo.value = v
  refreshList()
}

async function refreshList() {
  if (!employee.value) return
  await loadRequests(employee.value, filterFrom.value, filterTo.value).catch(() => {})
}

async function refresh() {
  await Promise.all([refreshList(), refreshAll()])
}

onMounted(() => {
  refreshAll()
  refreshList()
})
</script>

<style scoped>
.input-field {
  width: 100%;
  border: 1px solid var(--app-border, #e5e7eb);
  border-radius: 0.75rem;
  padding: 0.5rem 0.75rem;
  font-size: 0.875rem;
  background: var(--app-surface, #fff);
  color: var(--app-text-primary, #111);
  outline: none;
}
.input-field:focus {
  border-color: var(--app-primary, #6366f1);
}
</style>
