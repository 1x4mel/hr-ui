<template>
  <div class="flex flex-col min-h-full">
    <PageHeader icon="📊" title="Báo cáo" subtitle="Tổng quan chấm công toàn công ty" />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Period filter -->
      <div class="flex items-center gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <label class="text-xs text-app-text-muted">Tháng</label>
          <select v-model="monthFilter"
            class="bg-app-surface border border-app-border rounded-xl px-2 py-1.5 text-sm text-app-text-primary"
            @change="reload">
            <option v-for="m in months" :key="m" :value="m">{{ String(m).padStart(2, '0') }}</option>
          </select>
          <select v-model="yearFilter"
            class="bg-app-surface border border-app-border rounded-xl px-2 py-1.5 text-sm text-app-text-primary"
            @change="reload">
            <option v-for="y in yearOptions" :key="y" :value="y">{{ y }}</option>
          </select>
        </div>
        <AppButton variant="ghost" size="sm" class="ml-auto" @click="reload" :disabled="loading">
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
        <AppButton variant="ghost" size="sm" @click="exportExcel" :disabled="!hasData">
          <span class="mr-1">⬇️</span>Xuất Excel
        </AppButton>
      </div>

      <!-- States -->
      <div v-if="loading" class="flex justify-center py-10"><LoadingSpinner /></div>

      <div v-else-if="error" class="space-y-4">
        <p class="text-xs text-amber-500 text-center px-4 py-2">{{ error }}</p>
      </div>

      <template v-else>
        <!-- KPI tiles -->
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <StatTile label="Tổng nhân viên" :value="formatQty(kpi.total_employees)" />
          <StatTile label="Đi làm hôm nay" :value="formatQty(kpi.present_today)" />
          <StatTile label="Vắng mặt" :value="formatQty(kpi.absent_today)" />
          <StatTile label="Đi trễ" :value="formatQty(kpi.late_today)" />
          <StatTile label="Đang nghỉ phép" :value="formatQty(kpi.on_leave_today)" />
          <StatTile label="Tỉ lệ chuyên cần" :value="rateLabel" />
        </div>

        <!-- Open issues + locked periods -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3">
            <div class="flex items-center gap-2">
              <span class="text-lg">⚠️</span>
              <div>
                <p class="text-[11px] text-app-text-muted">Lỗi công chưa xử lý</p>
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
                <p class="text-[11px] text-app-text-muted">Kỳ đã chốt công</p>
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
          <p v-if="!periods.length" class="text-xs text-app-text-muted text-center py-4">
            Chưa có dữ liệu kỳ công cho tháng này.
          </p>
          <ul v-else class="space-y-2">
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
                    <p class="text-app-text-muted">Có mặt</p>
                    <p class="font-semibold text-app-text-primary">{{ formatQty(p.total_present_days) }} ngày</p>
                  </div>
                  <div>
                    <p class="text-app-text-muted">Vắng</p>
                    <p class="font-semibold text-app-text-primary">{{ formatQty(p.total_absent_days) }} ngày</p>
                  </div>
                  <div>
                    <p class="text-app-text-muted">OT</p>
                    <p class="font-semibold text-app-text-primary">{{ formatQty(p.total_overtime_hours) }} giờ</p>
                  </div>
                  <div>
                    <p class="text-app-text-muted">Trễ</p>
                    <p class="font-semibold text-app-text-primary">{{ formatQty(p.total_late_minutes) }} phút</p>
                  </div>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
/**
 * HrReportsView — HR "Báo cáo" (plan v5 §10.9 / §13 / §10.2).
 *
 * Company-wide attendance overview: today KPIs (from dashboard.get_employee_dashboard)
 * + the monthly period totals (present/absent/OT/late minutes). Includes an
 * Excel export of the monthly period rows. Degrades gracefully when the gege_hr
 * dashboard / attendance-closing backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import { fetchHrDashboard, fetchMonthlyPeriods } from '../api/index.js'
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

const loading = ref(false)
const error = ref('')
const kpi = ref({})
const periods = ref([])
const openExceptions = ref(0)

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
    const [dash, rows] = await Promise.all([
      fetchHrDashboard({ company, month: String(monthFilter.value).padStart(2, '0'), year: String(yearFilter.value) }),
      fetchMonthlyPeriods({ company, year: String(yearFilter.value) }),
    ])
    kpi.value = dash || {}
    openExceptions.value = Number(kpi.value.total_exceptions || 0)
    // Keep only periods matching the selected month.
    const m = String(monthFilter.value).padStart(2, '0')
    periods.value = (Array.isArray(rows) ? rows : []).filter(p =>
      String(p.payroll_month || '').padStart(2, '0') === m)
  } catch (err) {
    error.value = err?.message || 'Chưa có dữ liệu báo cáo (backend gege_hr chưa sẵn sàng).'
    kpi.value = {}
    periods.value = []
  } finally {
    loading.value = false
  }
}

async function exportExcel() {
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
      `bao-cao-cong-${monthLabel.value.replace('/', '-')}`,
    )
    notify.success('Đã xuất báo cáo ra Excel.')
  } catch (err) {
    notify.error(err?.message || 'Không xuất được Excel.')
  }
}

onMounted(reload)
</script>
