<template>
  <div class="flex flex-col min-h-full">
    <PageHeader icon="🏖️" title="Nghỉ phép" subtitle="Số dư phép & đơn nghỉ của bạn" />

    <!-- Account not linked to an employee (plan §16 edge case) -->
    <div v-if="!employee" class="mt-4">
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
            <span class="text-app-text-muted">Kỳ phép:</span>
            <span class="font-semibold text-app-text-primary">{{ periodLabel }}</span>
          </div>
          <div class="flex gap-2">
            <AppButton variant="ghost" size="sm" @click="refresh" :disabled="loading">
              <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
            </AppButton>
            <AppButton variant="primary" size="sm" @click="newLeave">
              <span class="mr-1">＋</span>Xin nghỉ
            </AppButton>
          </div>
        </div>

        <!-- Leave balances -->
        <div>
          <div v-if="loadingBalance" class="flex justify-center py-6"><LoadingSpinner /></div>
          <div v-else-if="balances.length" class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div
              v-for="b in balances"
              :key="b.leave_type"
              class="bg-app-surface border border-app-border rounded-2xl px-3 py-3"
            >
              <p class="text-xs text-app-text-muted truncate">{{ b.leave_type_name || b.leave_type }}</p>
              <p class="mt-1 text-2xl font-bold text-app-text-primary leading-none">
                {{ formatQty(b.balance_leaves) }}
              </p>
              <p class="mt-1 text-[11px] text-app-text-secondary">
                Còn lại · tổng {{ formatQty(b.total_leaves) }}
              </p>
              <p v-if="(b.leaves_pending_approval ?? 0) > 0" class="text-[11px] text-amber-500">
                Chờ duyệt {{ formatQty(b.leaves_pending_approval) }}
              </p>
            </div>
          </div>
          <p v-else-if="metaError" class="text-xs text-amber-500 text-center px-4 py-2">
            {{ metaError }}
          </p>
        </div>

        <!-- Applications -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-sm font-semibold text-app-text-primary">Đơn nghỉ phép</h2>
            <div class="w-full max-w-[260px]">
              <DateRangeFilter
                :date-from="filterFrom"
                :date-to="filterTo"
                @update:date-from="onFrom"
                @update:date-to="onTo"
              />
            </div>
          </div>

          <div v-if="loading" class="flex justify-center py-10"><LoadingSpinner /></div>

          <p v-else-if="lastError && !applications.length" class="text-xs text-amber-500 text-center px-4 py-2">
            {{ lastError }}
          </p>

          <EmptyState
            v-else-if="!applications.length"
            icon="📭"
            text="Chưa có đơn nghỉ phép"
            subtext="Nhấn “Xin nghỉ” để tạo yêu cầu nghỉ phép mới."
          />

          <ul v-else class="space-y-2">
            <li
              v-for="app in applications"
              :key="app.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-start gap-3">
                <div class="flex flex-col items-center justify-center w-12 shrink-0">
                  <span class="text-xl">{{ leaveIcon(app) }}</span>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-app-text-primary text-sm truncate">
                      {{ app.leave_type || 'Nghỉ phép' }}
                    </span>
                    <StatusBadge v-if="appStatus(app)" :status="appStatus(app)" />
                  </div>

                  <p class="mt-1 text-xs text-app-text-secondary">
                    {{ dateRangeLabel(app) }}
                    <span v-if="(app.total_leave_days ?? app.leave_days ?? 0) > 0" class="text-app-text-muted">
                      · {{ formatQty(app.total_leave_days ?? app.leave_days) }} ngày
                    </span>
                  </p>

                  <p v-if="app.description || app.reason" class="mt-1 text-[11px] text-app-text-muted line-clamp-2">
                    {{ app.description || app.reason }}
                  </p>
                </div>

                <!-- Actions -->
                <div v-if="canCancel(app)" class="shrink-0">
                  <AppButton variant="ghost" size="sm" @click="onCancel(app)">
                    {{ isCancellable(app) ? 'Hủy đơn' : 'Xin hủy' }}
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
 * LeaveView — Employee "Nghỉ phép" (plan v5 Milestone-2).
 *
 * Shows the employee's leave balances (StatTile-like cards) and the list of
 * their leave applications (status, date range, days). Draft/Pending apps can
 * be cancelled outright; Approved apps can have a cancellation requested.
 * Degrades gracefully if the gege_hr leave backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import DateRangeFilter from '../components/DateRangeFilter.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useLeave } from '../composables/useLeave.js'
import { useNotify } from '../composables/useNotify.js'
import { formatQty } from '../utils/format.js'

const router = useRouter()
const { employee } = useHrAuth()
const notify = useNotify()
const {
  balances,
  applications,
  loadingApplications: loading,
  loadingBalance,
  loadBalance,
  loadApplications,
  ensureMetadata,
  cancelDraftOrPending,
  requestCancellation,
  lastError,
} = useLeave()

const filterFrom = ref('')
const filterTo = ref('')
const metaError = ref('')

const periodLabel = computed(() => {
  const y = new Date().getFullYear()
  return `${y}`
})

function appStatus(app) {
  return app.vn_workflow_state || app.status || app.workflow_state || ''
}

// Draft / Pending → cancellable outright; Approved → request cancellation.
function isCancellable(app) {
  const s = String(appStatus(app)).toLowerCase()
  return s === 'draft' || s.includes('pending') || s === 'open'
}
function canCancel(app) {
  const s = String(appStatus(app)).toLowerCase()
  // Approved / Submitted apps may still request a cancellation.
  return isCancellable(app) || s === 'approved' || s === 'submitted'
}

function leaveIcon(app) {
  const s = String(appStatus(app)).toLowerCase()
  if (s === 'approved') return '✅'
  if (s.includes('reject') || s === 'cancelled') return '⛔'
  return '🏖️'
}

function dateRangeLabel(app) {
  const f = app.from_date
  const t = app.to_date
  if (!f && !t) return '—'
  if (f && t && f !== t) return `${f} → ${t}`
  return f || t
}

function newLeave() {
  router.push('/leave/new')
}

function onFrom(v) {
  filterFrom.value = v
  refreshApplications()
}
function onTo(v) {
  filterTo.value = v
  refreshApplications()
}

async function refreshApplications() {
  if (!employee.value) return
  await loadApplications(employee.value, filterFrom.value, filterTo.value).catch(() => {})
}

async function refresh() {
  if (!employee.value) return
  metaError.value = ''
  try {
    await ensureMetadata(employee.value)
  } catch {
    metaError.value = 'Không tải được thông tin phép (backend chưa sẵn sàng).'
  }
  await refreshApplications()
}

async function onCancel(app) {
  if (isCancellable(app)) {
    const ok = await notify.confirm(`Hủy đơn nghỉ "${app.leave_type || ''}"?`)
    if (!ok) return
    try {
      await cancelDraftOrPending(app.name, employee.value)
      notify.success('Đã hủy đơn nghỉ phép')
    } catch (err) {
      notify.error(err?.message || 'Không hủy được đơn')
    }
  } else {
    const reason = window.prompt('Lý do xin hủy đơn nghỉ đã duyệt?')
    if (!reason || !reason.trim()) return
    try {
      await requestCancellation(app.name, reason.trim(), employee.value)
      notify.success('Đã gửi yêu cầu hủy, chờ HR/Manager duyệt')
    } catch (err) {
      notify.error(err?.message || 'Không gửi được yêu cầu hủy')
    }
  }
}

onMounted(refresh)
</script>
