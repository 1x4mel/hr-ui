<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🏦"
      title="Export ngân hàng"
      subtitle="Xuất file lương theo kỳ"
    />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- No period selected -->
      <EmptyState
        v-if="!periodName"
        icon="🔎"
        text="Chưa chọn kỳ lương"
        subtext="Mở «Kỳ lương» và chọn một kỳ để xuất file."
      />

      <template v-else>
        <!-- Period summary -->
        <div
          v-if="period"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-center gap-3 flex-wrap">
            <div>
              <p class="font-semibold text-app-text-primary text-sm">
                Tháng {{ monthLabel }}
              </p>
              <p class="text-[11px] text-app-text-muted">
                {{ formatDate(period.from_date) }} – {{ formatDate(period.to_date) }}
              </p>
            </div>
            <StatusBadge
              :status="periodBadge(period.status)"
              class="ml-auto"
            />
          </div>

          <div class="mt-3 grid grid-cols-3 gap-2">
            <StatTile
              label="Nhân viên"
              :value="formatQty(period.total_employees || 0)"
            />
            <SummaryCard
              label="Tổng thực lĩnh"
              :value="period.total_net_pay"
              color="text-emerald-400"
            />
            <SummaryCard
              label="Tổng thu nhập"
              :value="period.total_gross_pay"
            />
          </div>

          <p
            v-if="!canExport"
            class="mt-2 text-[11px] text-amber-500"
          >
            Kỳ này chưa duyệt lương — chỉ export được kỳ đã «Duyệt bảng lương» trở đi.
          </p>
        </div>

        <div
          v-if="loadingReview"
          class="flex justify-center py-10"
        >
          <LoadingSpinner />
        </div>
        <p
          v-else-if="reviewError"
          class="text-xs text-amber-500 text-center px-4 py-2"
        >
          {{ reviewError }}
        </p>

        <!-- Export actions -->
        <div
          v-if="lines.length"
          class="flex flex-wrap gap-2"
        >
          <AppButton
            variant="primary"
            size="sm"
            :disabled="exporting || !canExport"
            @click="exportExcel"
          >
            <span class="mr-1">📊</span>{{ exporting ? 'Đang xuất…' : 'Xuất Excel' }}
          </AppButton>
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="exporting || !canExport"
            @click="exportCsv"
          >
            Xuất CSV (ngân hàng)
          </AppButton>
        </div>

        <!-- Preview table -->
        <div
          v-if="lines.length"
          class="bg-app-surface border border-app-border rounded-2xl overflow-hidden"
        >
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="bg-app-bg text-app-text-muted text-[11px] uppercase">
                <tr>
                  <th class="text-left px-3 py-2">
                    Nhân viên
                  </th>
                  <th class="text-left px-3 py-2">
                    Mã NV
                  </th>
                  <th class="text-right px-3 py-2">
                    Thực lĩnh
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="ln in lines"
                  :key="ln.name || ln.employee"
                  class="border-t border-app-border"
                >
                  <td class="px-3 py-2 text-app-text-primary truncate max-w-[200px]">
                    {{ ln.employee_name || ln.employee }}
                  </td>
                  <td class="px-3 py-2 text-app-text-secondary">
                    {{ ln.employee }}
                  </td>
                  <td class="px-3 py-2 text-right font-semibold text-app-text-primary">
                    {{ formatMoney(ln.net_pay) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
/**
 * PayrollExportView — Payroll "Export ngân hàng" (plan v5 §10.8 / Milestone-3).
 *
 * Loads a review period's detail and lets the payroll user export the net-pay
 * list to Excel / CSV (bank file) client-side via SheetJS. Falls back to a
 * friendly "not yet" state when the backend is not shipped yet. CSV mode omits
 * currency formatting so banks can parse the raw number.
 */
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import SummaryCard from '../components/SummaryCard.vue'
import { usePayroll } from '../composables/usePayroll.js'
import { useNotify } from '../composables/useNotify.js'
import { exportToExcel } from '../utils/excelExport.js'
import { formatQty, formatMoney, formatDate } from '../utils/format.js'
import { payrollMonthLabel, payrollPeriodBadgeStatus, canReviewAction } from '../utils/hrStatus.js'

const route = useRoute()
const notify = useNotify()
const {
  review,
  loadingReview,
  reviewError,
  loadReview,
} = usePayroll()

const periodName = computed(() => route.query.period || '')
const period = computed(() => review.value?.period || null)
const lines = computed(() => review.value?.lines || [])
const monthLabel = computed(() => (period.value ? payrollMonthLabel(period.value) : ''))
const canExport = computed(() => canReviewAction(period.value?.status, 'export'))
const exporting = ref(false)

function periodBadge(s) { return payrollPeriodBadgeStatus(s) }

const exportColumns = [
  { header: 'Mã nhân viên', key: 'employee' },
  { header: 'Tên nhân viên', key: 'employee_name' },
  { header: 'Phòng ban', key: 'department' },
  { header: 'Chi nhánh', key: 'branch' },
  { header: 'Công trả lương', key: 'payable_days', format: v => Number(v || 0) },
  { header: 'Giờ OT', key: 'overtime_hours', format: v => Number(v || 0) },
  { header: 'Tổng thu nhập', key: 'gross_pay', format: v => Number(v || 0) },
  { header: 'Tổng khấu trừ', key: 'total_deduction', format: v => Number(v || 0) },
  { header: 'Thực lĩnh', key: 'net_pay', format: v => Number(v || 0) },
]

function fileBase() {
  return `luong-${monthLabel.value || periodName.value}`.replace(/[\\/]/g, '-')
}

async function exportExcel() {
  exporting.value = true
  try {
    await exportToExcel(lines.value, exportColumns, fileBase(), { sheetName: `Tháng ${monthLabel.value}` })
    notify.success('Đã xuất file Excel.')
  } catch (e) {
    notify.error(e?.message || 'Xuất Excel thất bại.')
  } finally {
    exporting.value = false
  }
}

async function exportCsv() {
  exporting.value = true
  try {
    await exportToExcel(lines.value, exportColumns, fileBase(), { format: 'csv' })
    notify.success('Đã xuất file CSV.')
  } catch (e) {
    notify.error(e?.message || 'Xuất CSV thất bại.')
  } finally {
    exporting.value = false
  }
}

async function refresh() {
  if (!periodName.value) return
  try { await loadReview(periodName.value) }
  catch { /* surfaced via reviewError */ }
}

watch(periodName, refresh)
onMounted(refresh)
</script>
