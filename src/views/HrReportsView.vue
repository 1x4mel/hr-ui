<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="📊"
      title="Báo cáo"
      subtitle="Tổng hợp công / OT / nghỉ phép theo kỳ"
    />

    <div class="mt-4 flex-1 max-w-5xl mx-auto w-full space-y-4">
      <!-- Period filter -->
      <div class="flex items-center gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <label class="text-xs text-app-text-muted">Tháng</label>
          <select
            v-model="monthFilter"
            class="bg-app-surface border border-app-border rounded-xl px-2 py-1.5 text-sm text-app-text-primary"
            @change="reload"
          >
            <option
              v-for="m in months"
              :key="m"
              :value="m"
            >
              {{ String(m).padStart(2, '0') }}
            </option>
          </select>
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
          class="ml-auto"
          :disabled="loading"
          @click="reload"
        >
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
        <AppButton
          v-if="tab === 'period'"
          variant="ghost"
          size="sm"
          :disabled="!hasData"
          @click="exportPeriodExcel"
        >
          <span class="mr-1">⬇️</span>Xuất Excel
        </AppButton>
        <AppButton
          v-else
          variant="ghost"
          size="sm"
          :disabled="!employees.length"
          @click="exportEmployeeExcel"
        >
          <span class="mr-1">⬇️</span>Xuất Excel
        </AppButton>
      </div>

      <!-- Tab toggle: period summary vs per-employee -->
      <UnderlineTab
        v-model="tab"
        :tabs="tabOptions"
        @update:model-value="onTabChange"
      />

      <!-- States -->
      <div
        v-if="loading"
        class="flex justify-center py-10"
      >
        <LoadingSpinner />
      </div>

      <div
        v-else-if="error"
        class="space-y-4"
      >
        <p class="text-xs text-amber-500 text-center px-4 py-2">
          {{ error }}
        </p>
      </div>

      <!-- ===================== Period summary tab ===================== -->
      <template v-else-if="tab === 'period'">
        <!-- KPI tiles -->
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <StatTile
            label="Tổng nhân viên"
            :value="formatQty(kpi.total_employees)"
          />
          <StatTile
            label="Đi làm hôm nay"
            :value="formatQty(kpi.present_today)"
          />
          <StatTile
            label="Vắng mặt"
            :value="formatQty(kpi.absent_today)"
          />
          <StatTile
            label="Đi trễ"
            :value="formatQty(kpi.late_today)"
          />
          <StatTile
            label="Đang nghỉ phép"
            :value="formatQty(kpi.on_leave_today)"
          />
          <StatTile
            label="Tỉ lệ chuyên cần"
            :value="rateLabel"
          />
        </div>

        <!-- Open issues + locked periods -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3">
            <div class="flex items-center gap-2">
              <span class="text-lg">⚠️</span>
              <div>
                <p class="text-[11px] text-app-text-muted">
                  Lỗi công chưa xử lý
                </p>
                <p class="text-xl font-bold text-app-text-primary">
                  {{ formatQty(kpi.total_exceptions ?? openExceptions) }}
                </p>
              </div>
            </div>
          </div>
          <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3">
            <div class="flex items-center gap-2">
              <span class="text-lg">🔒</span>
              <div>
                <p class="text-[11px] text-app-text-muted">
                  Kỳ đã chốt công
                </p>
                <p class="text-xl font-bold text-app-text-primary">
                  {{ formatQty(lockedCount) }}
                </p>
              </div>
            </div>
          </div>
        </div>

        <!-- Monthly period summary -->
        <div>
          <h3 class="text-xs font-semibold text-app-text-muted uppercase tracking-wider mb-2">
            Kỳ chấm công {{ monthLabel }}
          </h3>
          <p
            v-if="!periods.length"
            class="text-xs text-app-text-muted text-center py-4"
          >
            Chưa có dữ liệu kỳ công cho tháng này.
          </p>
          <ul
            v-else
            class="space-y-2"
          >
            <li
              v-for="p in periods"
              :key="p.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-center gap-3 flex-wrap">
                <div class="flex flex-col">
                  <span class="text-sm font-semibold text-app-text-primary">
                    {{ p.period_name || `Công ${String(p.payroll_month || '').padStart(2,'0')}/${p.payroll_year || ''}` }}
                  </span>
                  <span class="text-[11px] text-app-text-muted">
                    {{ formatDate(p.from_date) }} – {{ formatDate(p.to_date) }}
                  </span>
                </div>
                <StatusBadge :status="p.status || 'Draft'" />
                <div class="ml-auto flex items-center gap-3 text-right text-xs">
                  <div>
                    <p class="text-app-text-muted">
                      Có mặt
                    </p>
                    <p class="font-semibold text-app-text-primary">
                      {{ formatQty(p.total_present_days) }} ngày
                    </p>
                  </div>
                  <div>
                    <p class="text-app-text-muted">
                      Vắng
                    </p>
                    <p class="font-semibold text-app-text-primary">
                      {{ formatQty(p.total_absent_days) }} ngày
                    </p>
                  </div>
                  <div>
                    <p class="text-app-text-muted">
                      OT
                    </p>
                    <p class="font-semibold text-app-text-primary">
                      {{ formatQty(p.total_overtime_hours) }} giờ
                    </p>
                  </div>
                  <div>
                    <p class="text-app-text-muted">
                      Trễ
                    </p>
                    <p class="font-semibold text-app-text-primary">
                      {{ formatQty(p.total_late_minutes) }} phút
                    </p>
                  </div>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </template>

      <!-- ===================== Per-employee report tab ===================== -->
      <template v-else>
        <!-- Period totals -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <StatTile
            label="Số nhân viên"
            :value="formatQty(rptTotals.total_employees)"
          />
          <StatTile
            label="Ngày có mặt"
            :value="formatQty(rptTotals.total_present_days)"
          />
          <StatTile
            label="Ngày vắng"
            :value="formatQty(rptTotals.total_absent_days)"
          />
          <StatTile
            label="Ngày phép"
            :value="formatQty(rptTotals.total_leave_days)"
          />
          <StatTile
            label="Phép có lương"
            :value="formatQty(rptTotals.total_paid_leave_days)"
          />
          <StatTile
            label="Phép không lương"
            :value="formatQty(rptTotals.total_unpaid_leave_days)"
          />
          <StatTile
            label="Tổng giờ OT"
            :value="formatQty(rptTotals.total_overtime_hours)"
          />
          <StatTile
            label="Tổng phút trễ"
            :value="formatQty(rptTotals.total_late_minutes)"
          />
        </div>

        <p
          v-if="!employees.length"
          class="text-xs text-app-text-muted text-center py-6"
        >
          Chưa có dữ liệu công / OT / phép cho tháng {{ monthLabel }}.
        </p>

        <div
          v-else
          class="bg-app-surface border border-app-border rounded-2xl overflow-hidden"
        >
          <div class="overflow-x-auto">
            <table class="w-full text-xs">
              <thead class="bg-app-bg text-app-text-muted">
                <tr>
                  <th class="text-left font-semibold px-3 py-2 whitespace-nowrap">
                    Nhân viên
                  </th>
                  <th class="text-left font-semibold px-3 py-2 whitespace-nowrap">
                    Phòng ban
                  </th>
                  <th class="text-right font-semibold px-3 py-2 whitespace-nowrap">
                    Có mặt
                  </th>
                  <th class="text-right font-semibold px-3 py-2 whitespace-nowrap">
                    Vắng
                  </th>
                  <th class="text-right font-semibold px-3 py-2 whitespace-nowrap">
                    Phép
                  </th>
                  <th class="text-right font-semibold px-3 py-2 whitespace-nowrap">
                    OT (giờ)
                  </th>
                  <th class="text-right font-semibold px-3 py-2 whitespace-nowrap">
                    Trễ (phút)
                  </th>
                  <th class="text-right font-semibold px-3 py-2 whitespace-nowrap">
                    Công TT
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="e in employees"
                  :key="e.employee"
                  class="border-t border-app-border text-app-text-primary"
                >
                  <td class="px-3 py-2">
                    <div class="font-medium">
                      {{ e.employee_name || e.employee }}
                    </div>
                    <div class="text-[10px] text-app-text-muted">
                      {{ e.employee }}
                    </div>
                  </td>
                  <td class="px-3 py-2 whitespace-nowrap">
                    {{ e.department || '—' }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(e.present_days) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(e.absent_days) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(e.leave_days) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(e.overtime_hours) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(e.late_minutes) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(e.payable_days) }}
                  </td>
                </tr>
              </tbody>
              <tfoot class="bg-app-bg font-bold text-app-text-primary border-t-2 border-app-border">
                <tr>
                  <td
                    class="px-3 py-2"
                    colspan="2"
                  >
                    Tổng cộng
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(rptTotals.total_present_days) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(rptTotals.total_absent_days) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(rptTotals.total_leave_days) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(rptTotals.total_overtime_hours) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(rptTotals.total_late_minutes) }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    {{ formatQty(rptTotals.total_payable_days) }}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        <p class="text-[10px] text-app-text-muted text-center">
          Kỳ {{ formatDate(rptFrom) }} – {{ formatDate(rptTo) }} · Có mặt = ngày làm đủ/thực tế · Công TT = ngày trả lương.
        </p>
      </template>
    </div>
  </div>
</template>

<script setup>
/**
 * HrReportsView — HR "Báo cáo" (plan v5 §10.9 / §13 / §10.2).
 *
 * Two tabs:
 *  * **Theo kỳ** — company-wide today KPIs (dashboard.get_employee_dashboard) +
 *    the monthly period totals (present/absent/OT/late minutes) + Excel export.
 *  * **Theo nhân viên** — per-employee attendance / OT / leave report for the
 *    selected month (dashboard.get_attendance_report), aggregating VN
 *    Attendance Work Session + approved Leave Application rows.
 *
 * Degrades gracefully when the gege_hr backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import UnderlineTab from '../components/UnderlineTab.vue'
import {
  fetchHrDashboard,
  fetchMonthlyPeriods,
  fetchAttendanceReport,
} from '../api/index.js'
import { useNotify } from '../composables/useNotify.js'
import { useHrAuth } from '../composables/useHrAuth.js'
import { formatQty, formatDate } from '../utils/format.js'

const notify = useNotify()
const { employee } = useHrAuth()

const now = new Date()
const monthFilter = ref(now.getMonth() + 1)
const yearFilter = ref(now.getFullYear())
const yearOptions = [now.getFullYear() + 1, now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2]
const months = Array.from({ length: 12 }, (_, i) => i + 1)

const tab = ref('period')
const tabOptions = [
  { key: 'period', label: 'Theo kỳ', icon: '🗓️' },
  { key: 'employee', label: 'Theo nhân viên', icon: '👥' },
]

const loading = ref(false)
const error = ref('')
// Period-tab state
const kpi = ref({})
const periods = ref([])
const openExceptions = ref(0)
// Employee-tab state
const employees = ref([])
const rptTotals = ref({})
const rptFrom = ref('')
const rptTo = ref('')

const monthLabel = computed(() => `${String(monthFilter.value).padStart(2, '0')}/${yearFilter.value}`)
const rateLabel = computed(() => {
  const r = Number(kpi.value.company_attendance_rate)
  if (!isFinite(r)) return '—'
  return `${r.toFixed(1)}%`
})
const lockedCount = computed(() => periods.value.filter(p =>
  String(p.status || '').toLowerCase() === 'locked').length)
const hasData = computed(() => periods.value.length > 0)

async function reload() {
  loading.value = true
  error.value = ''
  const company = (employee.value && employee.value.company) || ''
  try {
    if (tab.value === 'employee') {
      await loadEmployeeReport(company)
    } else {
      await loadPeriodSummary(company)
    }
  } catch (err) {
    error.value = err?.message || 'Chưa có dữ liệu báo cáo (backend gege_hr chưa sẵn sàng).'
    kpi.value = {}
    periods.value = []
    employees.value = []
    rptTotals.value = {}
  } finally {
    loading.value = false
  }
}

async function loadPeriodSummary(company) {
  const [dash, rows] = await Promise.all([
    fetchHrDashboard({ company, month: String(monthFilter.value).padStart(2, '0'), year: String(yearFilter.value) }),
    fetchMonthlyPeriods({ company, year: String(yearFilter.value) }),
  ])
  kpi.value = dash || {}
  openExceptions.value = Number(kpi.value.total_exceptions || 0)
  const m = String(monthFilter.value).padStart(2, '0')
  periods.value = (Array.isArray(rows) ? rows : []).filter(p =>
    String(p.payroll_month || '').padStart(2, '0') === m)
}

async function loadEmployeeReport(company) {
  const rpt = await fetchAttendanceReport({
    company,
    month: String(monthFilter.value).padStart(2, '0'),
    year: String(yearFilter.value),
  })
  employees.value = Array.isArray(rpt?.employees) ? rpt.employees : []
  rptTotals.value = rpt?.totals || {}
  rptFrom.value = rpt?.from_date || ''
  rptTo.value = rpt?.to_date || ''
}

async function onTabChange() {
  // Switching tabs always re-derives from the backend (data differs per tab).
  await reload()
}

async function exportPeriodExcel() {
  if (!periods.value.length) return
  try {
    const { exportToExcel } = await import('../utils/excelExport.js')
    const keys = [
      'Kỳ công', 'Từ ngày', 'Đến ngày', 'Trạng thái', 'Số NV',
      'Ngày có mặt', 'Ngày vắng', 'Giờ OT', 'Phút trễ', 'Cần xem',
    ]
    exportToExcel(
      periods.value.map(p => ({
        'Kỳ công': p.period_name || '',
        'Từ ngày': p.from_date || '',
        'Đến ngày': p.to_date || '',
        'Trạng thái': p.status || '',
        'Số NV': p.total_employees || 0,
        'Ngày có mặt': p.total_present_days || 0,
        'Ngày vắng': p.total_absent_days || 0,
        'Giờ OT': p.total_overtime_hours || 0,
        'Phút trễ': p.total_late_minutes || 0,
        'Cần xem': p.total_need_review || 0,
      })),
      keys.map(k => ({ header: k, key: k })),
      `bao-cao-cong-ky-${monthLabel.value.replace('/', '-')}`,
    )
    notify.success('Đã xuất báo cáo ra Excel.')
  } catch (err) {
    notify.error(err?.message || 'Không xuất được Excel.')
  }
}

async function exportEmployeeExcel() {
  if (!employees.value.length) return
  try {
    const { exportToExcel } = await import('../utils/excelExport.js')
    const keys = [
      'Mã NV', 'Nhân viên', 'Phòng ban', 'Chi nhánh',
      'Ngày có mặt', 'Ngày vắng', 'Phép có lương', 'Phép không lương', 'Tổng phép',
      'Giờ làm thường', 'Giờ OT', 'OT đêm', 'Lần trễ', 'Phút trễ', 'Về sớm (phút)',
      'Công trả lương', 'Cần xem',
    ]
    exportToExcel(
      employees.value.map(e => ({
        'Mã NV': e.employee || '',
        'Nhân viên': e.employee_name || '',
        'Phòng ban': e.department || '',
        'Chi nhánh': e.branch || '',
        'Ngày có mặt': e.present_days || 0,
        'Ngày vắng': e.absent_days || 0,
        'Phép có lương': e.paid_leave_days || 0,
        'Phép không lương': e.unpaid_leave_days || 0,
        'Tổng phép': e.leave_days || 0,
        'Giờ làm thường': e.regular_hours || 0,
        'Giờ OT': e.overtime_hours || 0,
        'OT đêm': e.overtime_night_hours || 0,
        'Lần trễ': e.late_count || 0,
        'Phút trễ': e.late_minutes || 0,
        'Về sớm (phút)': e.early_leave_minutes || 0,
        'Công trả lương': e.payable_days || 0,
        'Cần xem': e.need_review_count || 0,
      })),
      keys.map(k => ({ header: k, key: k })),
      `bao-cao-cong-nhan-vien-${monthLabel.value.replace('/', '-')}`,
    )
    notify.success('Đã xuất báo cáo ra Excel.')
  } catch (err) {
    notify.error(err?.message || 'Không xuất được Excel.')
  }
}

onMounted(reload)
</script>
