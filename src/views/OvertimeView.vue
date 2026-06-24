<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="⏰"
      title="Tăng ca"
      subtitle="Yêu cầu tăng ca của bạn"
    />

    <!-- Account not linked to an employee (plan §16 edge case) -->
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

    <template v-else>
      <div class="mt-4 flex-1 max-w-3xl mx-auto w-full space-y-4">
        <!-- Header actions -->
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-sm text-app-text-secondary">
            <span class="text-app-text-muted">Tổng cộng:</span>
            <span class="font-semibold text-app-text-primary">{{ requests.length }} đơn</span>
          </div>
          <div class="flex gap-2">
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loading"
              @click="refresh"
            >
              <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
            </AppButton>
            <AppButton
              variant="primary"
              size="sm"
              @click="newRequest"
            >
              <span class="mr-1">＋</span>Xin tăng ca
            </AppButton>
          </div>
        </div>

        <!-- Summary tiles -->
        <div
          v-if="requests.length"
          class="grid grid-cols-3 gap-2"
        >
          <StatTile
            icon="⏰"
            label="Giờ xin"
            :value="`${formatQty(summary.requested)}h`"
          />
          <StatTile
            icon="✅"
            label="Giờ duyệt"
            :value="`${formatQty(summary.approved)}h`"
          />
          <StatTile
            icon="⏳"
            label="Chờ duyệt"
            :value="formatQty(summary.pending)"
          />
        </div>

        <!-- Requests list -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-sm font-semibold text-app-text-primary">
              Đơn tăng ca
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
            text="Chưa có đơn tăng ca"
            subtext="Nhấn “Xin tăng ca” để tạo yêu cầu tăng ca mới."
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
                  <span class="text-xl">{{ otIcon(req) }}</span>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-app-text-primary text-sm truncate">
                      {{ otTypeLabel(req.overtime_type) }}
                    </span>
                    <StatusBadge
                      v-if="statusOf(req)"
                      :status="statusOf(req)"
                    />
                  </div>

                  <p class="mt-1 text-xs text-app-text-secondary">
                    {{ req.work_date || '—' }}
                    <span
                      v-if="timeRangeLabel(req)"
                      class="text-app-text-muted"
                    >
                      · {{ timeRangeLabel(req) }}
                    </span>
                  </p>

                  <p class="mt-1 text-xs text-app-text-muted">
                    Xin: <span class="font-semibold text-app-text-secondary">{{ formatQty(req.requested_hours) }}h</span>
                    <span
                      v-if="(req.approved_hours ?? 0) > 0"
                      class="ml-2"
                    >
                      · Duyệt: <span class="font-semibold text-emerald-500">{{ formatQty(req.approved_hours) }}h</span>
                    </span>
                  </p>

                  <p
                    v-if="req.reason"
                    class="mt-1 text-[11px] text-app-text-muted line-clamp-2"
                  >
                    {{ req.reason }}
                  </p>
                </div>

                <!-- Actions -->
                <div
                  v-if="otIsCancellable(req)"
                  class="shrink-0"
                >
                  <AppButton
                    variant="ghost"
                    size="sm"
                    @click="onCancel(req)"
                  >
                    Hủy đơn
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
 * OvertimeView — Employee "Tăng ca" (plan v5 Milestone-2).
 *
 * Lists the employee's VN Overtime Requests (status, OT type, work date, time
 * range, requested/approved hours). Draft/Pending requests can be cancelled.
 * Degrades gracefully if the gege_hr overtime backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import DateRangeFilter from '../components/DateRangeFilter.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useOvertime } from '../composables/useOvertime.js'
import { useNotify } from '../composables/useNotify.js'
import { formatQty, formatTime } from '../utils/format.js'
import { otTypeLabel, otRequestStatus, otIsCancellable } from '../utils/hrStatus.js'
import { setValue } from '../api/index.js'

const router = useRouter()
const { employee } = useHrAuth()
const notify = useNotify()
const {
  requests,
  loading,
  lastError,
  loadRequests,
} = useOvertime()

const OT_DOCTYPE = 'VN Overtime Request'

const filterFrom = ref('')
const filterTo = ref('')

const summary = computed(() => {
  let requested = 0
  let approved = 0
  let pending = 0
  for (const r of requests.value) {
    requested += Number(r.requested_hours || 0)
    approved += Number(r.approved_hours || 0)
    if (otIsCancellable(r)) pending += 1
  }
  return { requested, approved, pending }
})

function statusOf(req) {
  return otRequestStatus(req)
}

function otIcon(req) {
  const s = String(statusOf(req)).toLowerCase()
  if (s === 'approved') return '✅'
  if (s.includes('reject') || s === 'cancelled') return '⛔'
  return '⏰'
}

function timeRangeLabel(req) {
  const f = formatTime(req.from_datetime)
  const t = formatTime(req.to_datetime)
  if (!f && !t) return ''
  return `${f} → ${t}`
}

function newRequest() {
  router.push('/overtime/new')
}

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
  await refreshList()
}

async function onCancel(req) {
  const ok = await notify.confirm(`Hủy đơn tăng ca "${otTypeLabel(req.overtime_type)}" (${req.work_date || ''})?`)
  if (!ok) return
  try {
    // No dedicated cancel endpoint yet (plan §10.4) — flip the workflow state.
    await setValue(OT_DOCTYPE, req.name, 'workflow_state', 'Cancelled')
    notify.success('Đã hủy đơn tăng ca')
    await refreshList()
  } catch (err) {
    notify.error(err?.message || 'Không hủy được đơn')
  }
}

onMounted(refresh)
</script>
