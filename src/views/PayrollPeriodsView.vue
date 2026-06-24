<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="📆"
      title="Kỳ lương"
      subtitle="Danh sách kỳ lương & trạng thái"
    />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Header actions -->
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <label class="text-xs text-app-text-muted">Năm</label>
          <select
            v-model="yearFilter"
            class="bg-app-surface border border-app-border rounded-xl px-2 py-1.5 text-sm text-app-text-primary"
            @change="reload"
          >
            <option
              v-for="y in yearOptions"
              :key="y"
              :value="y"
            >
              {{ y }}
            </option>
          </select>
        </div>
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="loading"
          @click="reload"
        >
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
      </div>

      <!-- Summary tiles -->
      <div
        v-if="periods.length"
        class="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        <StatTile
          label="Tổng kỳ"
          :value="periods.length"
        />
        <StatTile
          label="Đã phát hành"
          :value="countBy('Published')"
        />
        <StatTile
          label="Chờ xử lý"
          :value="periods.length - countBy('Published') - countBy('Cancelled')"
        />
        <StatTile
          label="Đã hủy"
          :value="countBy('Cancelled')"
        />
      </div>

      <!-- States -->
      <div
        v-if="loading"
        class="flex justify-center py-10"
      >
        <LoadingSpinner />
      </div>

      <p
        v-else-if="error && !periods.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ error }}
      </p>

      <EmptyState
        v-else-if="!periods.length"
        icon="📭"
        text="Chưa có kỳ lương nào"
        subtext="Khi HR chốt công tháng, kỳ lương sẽ xuất hiện tại đây."
      />

      <!-- Period cards -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="p in sortedPeriods"
          :key="p.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3 hover:border-indigo-500/40 transition-colors"
        >
          <div class="flex items-center gap-3 flex-wrap">
            <div class="flex flex-col">
              <span class="font-semibold text-app-text-primary text-sm">
                Tháng {{ periodLabel(p) }}
              </span>
              <span class="text-[11px] text-app-text-muted">
                {{ formatDate(p.from_date) }} – {{ formatDate(p.to_date) }}
              </span>
            </div>

            <StatusBadge :status="badge(p.status)" />

            <div class="ml-auto flex items-center gap-3 text-right">
              <div>
                <p class="text-[11px] text-app-text-muted">
                  Thực lĩnh
                </p>
                <p class="text-sm font-semibold text-app-text-primary">
                  {{ formatMoney(p.total_net_pay) }}
                </p>
              </div>
              <div>
                <p class="text-[11px] text-app-text-muted">
                  Nhân viên
                </p>
                <p class="text-sm font-semibold text-app-text-primary">
                  {{ formatQty(p.total_employees || 0) }}
                </p>
              </div>
            </div>
          </div>

          <div class="mt-2 flex flex-wrap gap-2">
            <AppButton
              variant="ghost"
              size="sm"
              @click="goReview(p)"
            >
              Chi tiết / Tính lương
            </AppButton>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="!canExport(p.status)"
              @click="goExport(p)"
            >
              Export ngân hàng
            </AppButton>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup>
/**
 * PayrollPeriodsView — Payroll "Kỳ lương" (plan v5 §10.8 / Milestone-3).
 *
 * Lists VN Payroll Review Period rows (status, totals, employees) for the
 * selected year, with quick links to the review detail and the bank export.
 * Degrades gracefully when the gege_hr payroll backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import { usePayroll } from '../composables/usePayroll.js'
import { formatQty, formatMoney, formatDate } from '../utils/format.js'
import {
  payrollMonthLabel,
  payrollPeriodBadgeStatus,
  canReviewAction,
} from '../utils/hrStatus.js'

const router = useRouter()
const {
  periods,
  loadingPeriods: loading,
  periodsError: error,
  loadPeriods,
} = usePayroll()

const now = new Date()
const yearFilter = ref(String(now.getFullYear()))
const yearOptions = computed(() => {
  const y = now.getFullYear()
  return [y + 1, y, y - 1, y - 2]
})

const sortedPeriods = computed(() =>
  [...periods.value].sort((a, b) => {
    const ka = `${a.payroll_year || ''}${a.payroll_month || ''}`
    const kb = `${b.payroll_year || ''}${b.payroll_month || ''}`
    return kb.localeCompare(ka)
  }),
)

function periodLabel(p) {
  return payrollMonthLabel(p) || '—'
}
function badge(status) {
  return payrollPeriodBadgeStatus(status)
}
function canExport(status) {
  return canReviewAction(status, 'export')
}
function countBy(status) {
  return periods.value.filter(p => String(p.status || '').toLowerCase().replace(/[\s_]/g, '') === status.toLowerCase().replace(/[\s_]/g, '')).length
}

function goReview(p) {
  router.push({ name: 'PayrollReviewView', query: { period: p.name } })
}
function goExport(p) {
  router.push({ name: 'PayrollExportView', query: { period: p.name } })
}

async function reload() {
  try {
    await loadPeriods({ year: yearFilter.value })
  } catch {
    /* error surfaced via periodsError */
  }
}

onMounted(reload)
</script>
