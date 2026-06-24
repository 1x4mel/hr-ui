<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🛠️"
      title="Yêu cầu điều chỉnh"
      subtitle="Giải trình / điều chỉnh chấm công của bạn"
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
              <span class="mr-1">＋</span>Yêu cầu mới
            </AppButton>
          </div>
        </div>

        <!-- Summary tiles -->
        <div
          v-if="requests.length"
          class="grid grid-cols-3 gap-2"
        >
          <StatTile
            icon="✅"
            label="Đã duyệt"
            :value="summary.approved"
          />
          <StatTile
            icon="⏳"
            label="Chờ duyệt"
            :value="summary.pending"
          />
          <StatTile
            icon="⛔"
            label="Từ chối"
            :value="summary.rejected"
          />
        </div>

        <!-- Requests list -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-sm font-semibold text-app-text-primary">
              Danh sách yêu cầu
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
            text="Chưa có yêu cầu điều chỉnh"
            subtext="Nhấn “Yêu cầu mới” để tạo yêu cầu điều chỉnh chấm công."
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
                  <span class="text-xl">{{ iconFor(req) }}</span>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-app-text-primary text-sm truncate">
                      {{ correctionTypeLabel(req.correction_type) }}
                    </span>
                    <StatusBadge
                      v-if="statusOf(req)"
                      :status="statusOf(req)"
                    />
                  </div>

                  <p class="mt-1 text-xs text-app-text-secondary">
                    {{ req.work_date || '—' }}
                    <span
                      v-if="timeChangeLabel(req)"
                      class="text-app-text-muted"
                    >
                      · {{ timeChangeLabel(req) }}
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
                  v-if="correctionIsCancellable(req)"
                  class="shrink-0"
                >
                  <AppButton
                    variant="ghost"
                    size="sm"
                    :disabled="cancellingId === req.name"
                    @click="onCancel(req)"
                  >
                    {{ cancellingId === req.name ? '…' : 'Hủy đơn' }}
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
 * CorrectionView — Employee "Yêu cầu điều chỉnh" (plan v5 Milestone-2 /
 * doctype-design §12).
 *
 * Lists the employee's VN Attendance Correction Requests (status, correction
 * type, work date, requested time changes, reason). Draft/Pending requests can
 * be cancelled. Degrades gracefully if the gege_hr backend is not shipped yet.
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
import { useCorrection } from '../composables/useCorrection.js'
import { useNotify } from '../composables/useNotify.js'
import { formatTime } from '../utils/format.js'
import {
  correctionTypeLabel,
  correctionStatus,
  correctionIsCancellable,
} from '../utils/hrStatus.js'

const router = useRouter()
const { employee } = useHrAuth()
const notify = useNotify()
const {
  requests,
  loading,
  cancellingId,
  lastError,
  loadRequests,
  cancel,
} = useCorrection()

const filterFrom = ref('')
const filterTo = ref('')

const summary = computed(() => {
  let approved = 0
  let pending = 0
  let rejected = 0
  for (const r of requests.value) {
    const s = String(correctionStatus(r)).toLowerCase()
    if (s === 'approved') approved += 1
    else if (s.includes('reject')) rejected += 1
    else if (correctionIsCancellable(r)) pending += 1
  }
  return { approved, pending, rejected }
})

function statusOf(req) {
  return correctionStatus(req)
}

function iconFor(req) {
  const s = String(statusOf(req)).toLowerCase()
  if (s === 'approved') return '✅'
  if (s.includes('reject') || s === 'cancelled') return '⛔'
  return '🛠️'
}

/** Show the requested check-in/out change compactly. */
function timeChangeLabel(req) {
  const ci = formatTime(req.requested_checkin_time)
  const co = formatTime(req.requested_checkout_time)
  const parts = []
  if (ci) parts.push(`vào ${ci}`)
  if (co) parts.push(`ra ${co}`)
  return parts.join(' · ')
}

function newRequest() {
  router.push('/correction/new')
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
  const ok = await notify.confirm(
    `Hủy yêu cầu điều chỉnh "${correctionTypeLabel(req.correction_type)}" (${req.work_date || ''})?`,
  )
  if (!ok) return
  try {
    await cancel(req.name, employee.value)
    notify.success('Đã hủy yêu cầu điều chỉnh')
  } catch (err) {
    notify.error(err?.message || 'Không hủy được đơn')
  }
}

onMounted(refresh)
</script>
