<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="📅"
      title="Chấm công tháng"
      subtitle="Lịch sử chấm công & công của bạn"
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
        <!-- Month navigator -->
        <div class="flex items-center gap-2">
          <AppButton
            variant="secondary"
            size="sm"
            aria-label="Tháng trước"
            @click="prevMonth"
          >
            <span class="text-lg leading-none">‹</span>
          </AppButton>
          <div class="flex-1 text-center font-semibold text-app-text-primary">
            Tháng {{ monthLabel }}
          </div>
          <AppButton
            variant="secondary"
            size="sm"
            aria-label="Tháng sau"
            :disabled="isCurrentMonth"
            @click="nextMonth"
          >
            <span class="text-lg leading-none">›</span>
          </AppButton>
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="isCurrentMonth"
            @click="goCurrentMonth"
          >
            Tháng này
          </AppButton>
        </div>

        <!-- Summary stat tiles -->
        <div
          v-if="summary"
          class="grid grid-cols-3 sm:grid-cols-6 gap-2"
        >
          <StatTile
            icon="✅"
            label="Ngày làm"
            :value="summary.worked_days ?? 0"
          />
          <StatTile
            icon="💰"
            label="Công"
            :value="formatQty(summary.payable_days)"
          />
          <StatTile
            icon="⏰"
            label="Muộn"
            :value="summary.late_count ?? 0"
          />
          <StatTile
            icon="❌"
            label="Vắng"
            :value="summary.absent_count ?? 0"
          />
          <StatTile
            icon="🏖️"
            label="Phép"
            :value="formatQty(summary.leave_days)"
          />
          <StatTile
            icon="🔧"
            label="OT"
            :value="otLabel"
          />
        </div>

        <!-- Export -->
        <div
          v-if="logs.length"
          class="flex justify-end"
        >
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="exporting"
            @click="onExport"
          >
            <span class="mr-1">📥</span>{{ exporting ? 'Đang xuất…' : 'Xuất Excel' }}
          </AppButton>
        </div>

        <!-- Loading -->
        <div
          v-if="loading"
          class="flex justify-center py-10"
        >
          <LoadingSpinner />
        </div>

        <!-- Backend not shipped yet -->
        <div
          v-else-if="lastError && !logs.length"
          class="text-xs text-amber-500 text-center px-4 py-2"
        >
          {{ lastError }}
        </div>

        <!-- Empty -->
        <EmptyState
          v-else-if="!logs.length"
          icon="📭"
          text="Chưa có dữ liệu chấm công"
          :subtext="`Không có bản ghi nào trong tháng ${monthLabel}.`"
        />

        <!-- Daily log rows -->
        <ul
          v-else
          class="space-y-2"
        >
          <li
            v-for="row in logs"
            :key="row.name || row.work_date"
            class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
          >
            <div class="flex items-center gap-3">
              <!-- Date block -->
              <div class="flex flex-col items-center justify-center w-12 shrink-0">
                <span class="text-xl font-bold text-app-text-primary leading-none">{{ dayNum(row.work_date) }}</span>
                <span class="text-[10px] text-app-text-muted uppercase mt-0.5">{{ weekdayShort(row.work_date) }}</span>
              </div>

              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-semibold text-app-text-primary text-sm truncate">
                    {{ row.shift_type || 'Không ca' }}
                  </span>
                  <StatusBadge
                    v-if="rowStatus(row)"
                    :status="rowStatus(row)"
                  />
                </div>

                <!-- Times -->
                <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-app-text-secondary">
                  <span>
                    <span class="text-app-text-muted">Kế hoạch:</span>
                    {{ formatTime(row.planned_start) }}–{{ formatTime(row.planned_end) }}
                  </span>
                  <span v-if="row.actual_checkin || row.actual_checkout">
                    <span class="text-app-text-muted">Thực tế:</span>
                    {{ formatTime(row.actual_checkin) || '—' }}–{{ formatTime(row.actual_checkout) || '—' }}
                  </span>
                </div>

                <!-- Metrics -->
                <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
                  <span
                    v-if="(row.late_minutes ?? 0) > 0"
                    class="text-amber-500"
                  >
                    Muộn {{ row.late_minutes }}'
                  </span>
                  <span
                    v-if="(row.early_leave_minutes ?? 0) > 0"
                    class="text-amber-500"
                  >
                    Về sớm {{ row.early_leave_minutes }}'
                  </span>
                  <span
                    v-if="(otHours(row)) > 0"
                    class="text-sky-500"
                  >
                    OT {{ otHours(row) }}h
                  </span>
                  <span
                    v-if="row.has_leave"
                    class="text-violet-400"
                  >Có phép</span>
                  <span
                    v-if="row.need_review"
                    class="text-amber-500"
                  >Cần xem xét</span>
                </div>

                <!-- Correction request entry (plan: tap a Work-Session row → "Yêu cầu điều chỉnh") -->
                <div class="mt-1.5">
                  <button
                    type="button"
                    class="text-[11px] text-indigo-500 hover:text-indigo-400 font-medium"
                    @click="requestCorrection(row)"
                  >
                    🛠️ Yêu cầu điều chỉnh
                  </button>
                </div>
              </div>

              <!-- Payable day -->
              <div class="text-right shrink-0">
                <p class="text-lg font-bold text-app-text-primary leading-none">
                  {{ formatQty(row.payable_day) }}
                </p>
                <p class="text-[10px] text-app-text-muted uppercase">
                  công
                </p>
              </div>
            </div>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<script setup>
/**
 * MonthlyAttendanceView — "My Attendance" history (plan v5 Milestone-2).
 *
 * Lists the employee's Work Sessions for a selectable month, plus the monthly
 * summary (worked/payable days, late count, OT hours, absent, leave). Built on
 * the attendance.my_logs + attendance.my_monthly_summary APIs already wired in
 * useCheckIn. Degrades gracefully if the gege_hr backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import { useCheckIn } from '../composables/useCheckIn.js'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useNotify } from '../composables/useNotify.js'
import { formatQty, formatTime } from '../utils/format.js'
import { attendanceRowStatus } from '../utils/hrStatus.js'
import { exportToExcel } from '../utils/excelExport.js'

const router = useRouter()
const { employee } = useHrAuth()
const notify = useNotify()
const { loadMyLogs, loadMonthlySummary } = useCheckIn()

const loading = ref(false)
const exporting = ref(false)
const lastError = ref('')
const logs = ref([])
const summary = ref(null)

// Month cursor in Asia/Ho_Chi_Minh local terms: { year, month(1-12) }
const now = new Date()
const cursor = ref({ year: now.getFullYear(), month: now.getMonth() + 1 })

const monthLabel = computed(() => `${cursor.value.month}/${cursor.value.year}`)
const monthKey = computed(() => `${cursor.value.year}-${String(cursor.value.month).padStart(2, '0')}`)
const isCurrentMonth = computed(() => {
  const t = new Date()
  return cursor.value.year === t.getFullYear() && cursor.value.month === t.getMonth() + 1
})

const otLabel = computed(() => `${formatQty(summary.value?.overtime_hours ?? 0)}h`)

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate() // month is 1-based here
}

function monthRange() {
  const { year, month } = cursor.value
  const from = `${year}-${String(month).padStart(2, '0')}-01`
  const to = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth(year, month)).padStart(2, '0')}`
  return { from, to }
}

function rowStatus(row) {
  return attendanceRowStatus(row)
}

/**
 * Open the correction-request form pre-filled from this Work-Session row
 * (plan: entry from a Work-Session row → "Yêu cầu điều chỉnh"). Carries the
 * work date, shift/work-session links and current check-in/out times so the
 * employee only fills in the requested change + reason.
 */
function requestCorrection(row) {
  router.push({
    path: '/correction/new',
    query: {
      work_date: row.work_date || '',
      shift_instance: row.shift_instance || '',
      work_session: row.name || row.work_session || '',
      current_checkin_time: row.actual_checkin || '',
      current_checkout_time: row.actual_checkout || '',
    },
  })
}

function otHours(row) {
  return Number(row?.raw_overtime_hours ?? row?.approved_overtime_hours ?? 0)
}

function dayNum(d) {
  if (!d) return '–'
  const dt = new Date(String(d).includes('T') ? d : d + 'T00:00:00')
  return Number.isNaN(dt.getTime()) ? '–' : String(dt.getDate())
}

const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
function weekdayShort(d) {
  if (!d) return ''
  const dt = new Date(String(d).includes('T') ? d : d + 'T00:00:00')
  return Number.isNaN(dt.getTime()) ? '' : WD[dt.getDay()]
}

async function refresh() {
  loading.value = true
  lastError.value = ''
  try {
    const { from, to } = monthRange()
    const [rows, sum] = await Promise.all([
      loadMyLogs(employee.value, from, to),
      loadMonthlySummary(employee.value, monthKey.value),
    ])
    // Newest first.
    logs.value = (rows || []).slice().sort((a, b) => (a.work_date < b.work_date ? 1 : -1))
    summary.value = sum
  } catch (err) {
    lastError.value = err?.message || 'Không tải được dữ liệu chấm công tháng'
    logs.value = []
    summary.value = null
  } finally {
    loading.value = false
  }
}

function prevMonth() {
  let { year, month } = cursor.value
  month -= 1
  if (month < 1) { month = 12; year -= 1 }
  cursor.value = { year, month }
  refresh()
}

function nextMonth() {
  if (isCurrentMonth.value) return
  let { year, month } = cursor.value
  month += 1
  if (month > 12) { month = 1; year += 1 }
  cursor.value = { year, month }
  refresh()
}

function goCurrentMonth() {
  const t = new Date()
  cursor.value = { year: t.getFullYear(), month: t.getMonth() + 1 }
  refresh()
}

function onExport() {
  if (!logs.value.length) return
  exporting.value = true
  try {
    exportToExcel(
      logs.value,
      [
        { header: 'Ngày', key: 'work_date' },
        { header: 'Ca', key: 'shift_type' },
        { header: 'Trạng thái', key: '__status', format: (_v, row) => rowStatus(row) },
        { header: 'Vào kế hoạch', key: 'planned_start', format: formatTime },
        { header: 'Ra kế hoạch', key: 'planned_end', format: formatTime },
        { header: 'Vào thực tế', key: 'actual_checkin', format: formatTime },
        { header: 'Ra thực tế', key: 'actual_checkout', format: formatTime },
        { header: 'Muộn (phút)', key: 'late_minutes' },
        { header: 'Về sớm (phút)', key: 'early_leave_minutes' },
        { header: 'OT (giờ)', key: 'raw_overtime_hours' },
        { header: 'Công', key: 'payable_day', format: formatQty },
      ],
      `bang-cong-${monthKey.value}`,
    )
    notify.success('Đã xuất file Excel')
  } catch {
    notify.error('Xuất Excel thất bại')
  } finally {
    exporting.value = false
  }
}

onMounted(() => {
  if (employee.value) refresh()
})
</script>
