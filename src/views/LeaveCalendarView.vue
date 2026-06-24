<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="📅"
      title="Lịch nghỉ phép"
      subtitle="Tổng hợp ngày nghỉ đã duyệt theo tháng"
    />

    <div class="mt-4 flex-1 max-w-5xl mx-auto w-full space-y-4 pb-10">
      <!-- Backend not shipped yet -->
      <EmptyState
        v-if="unavailable"
        icon="🚧"
        text="Tính năng lịch nghỉ phép chưa khả dụng"
        subtext="VN Leave Calendar Cache chưa được cài trên hệ thống. Vui lòng kiểm tra lại sau."
      />

      <template v-else>
        <!-- Toolbar: month navigation + scope filters -->
        <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3 space-y-3">
          <div class="flex items-center gap-2 flex-wrap">
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loading"
              @click="stepMonth(-1)"
            >
              <span class="mr-1">‹</span>Trước
            </AppButton>
            <div class="flex items-center gap-2">
              <select
                v-model.number="month"
                class="hr-input w-auto"
                @change="reload"
              >
                <option
                  v-for="m in MONTHS"
                  :key="m.value"
                  :value="m.value"
                >
                  {{ m.label }}
                </option>
              </select>
              <input
                v-model.number="year"
                type="number"
                min="2000"
                max="2100"
                class="hr-input w-24"
                @change="reload"
              >
            </div>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loading"
              @click="stepMonth(1)"
            >
              Sau<span class="ml-1">›</span>
            </AppButton>
            <AppButton
              variant="ghost"
              size="sm"
              @click="goToday"
            >
              Hôm nay
            </AppButton>
            <div class="flex items-center gap-2 ml-auto">
              <AppButton
                variant="ghost"
                size="sm"
                :disabled="loading || refreshing"
                @click="onRefresh"
              >
                <span class="mr-1">🔄</span>{{ refreshing ? 'Đang làm mới…' : 'Làm mới' }}
              </AppButton>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Field label="Chi nhánh (tuỳ chọn)">
              <input
                v-model="branch"
                type="text"
                placeholder="Để trống = tất cả"
                class="hr-input"
                @change="reload"
              >
            </Field>
            <Field label="Phòng ban (tuỳ chọn)">
              <input
                v-model="department"
                type="text"
                placeholder="Để trống = tất cả"
                class="hr-input"
                @change="reload"
              >
            </Field>
            <div class="flex items-end">
              <p class="text-[11px] text-app-text-muted leading-relaxed">
                <span v-if="generatedAt">Cập nhật: {{ formatDate(generatedAt) }}</span>
                <span v-else>Chưa có dữ liệu cho tháng này.</span>
                <span
                  v-if="fromCache"
                  class="ml-1 text-app-text-secondary"
                >(đã lưu cache)</span>
              </p>
            </div>
          </div>
        </div>

        <!-- Summary tiles -->
        <div
          v-if="rows.length || loading"
          class="grid grid-cols-2 sm:grid-cols-4 gap-2"
        >
          <StatTile
            label="Ngày nghỉ"
            :value="countLeaveDays"
          />
          <StatTile
            label="Lượt nghỉ"
            :value="rows.length"
          />
          <StatTile
            label="Nhân viên"
            :value="distinctEmployeeCount"
          />
          <StatTile
            label="Ngày đông nhất"
            :value="busiestDayLabel || '—'"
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
          v-else-if="error && !rows.length"
          class="text-xs text-amber-500 text-center px-4 py-2"
        >
          {{ error }}
        </p>

        <EmptyState
          v-else-if="!rows.length"
          icon="🗓️"
          text="Không có ngày nghỉ đã duyệt trong tháng này"
          subtext="Các đơn nghỉ phép đã được duyệt sẽ hiển thị tại đây theo ngày áp dụng."
        />

        <!-- Month grid -->
        <div
          v-else
          class="bg-app-surface border border-app-border rounded-2xl overflow-hidden"
        >
          <!-- Weekday header (Monday-first) -->
          <div class="grid grid-cols-7 border-b border-app-border bg-app-bg">
            <div
              v-for="(wd, i) in WEEKDAYS"
              :key="wd"
              class="text-[11px] font-medium text-app-text-muted text-center py-2"
              :class="{ 'text-red-400': i === 5 || i === 6 }"
            >
              {{ wd }}
            </div>
          </div>

          <!-- Day cells -->
          <div class="grid grid-cols-7">
            <div
              v-for="(cell, idx) in calendarCells"
              :key="idx"
              class="min-h-[84px] border-b border-r border-app-border p-1.5 flex flex-col gap-1"
              :class="{
                'bg-app-bg/40': !cell.inMonth,
                'bg-indigo-50/40 dark:bg-indigo-500/5': cell.inMonth && cell.isToday,
              }"
            >
              <div class="flex items-center justify-between">
                <span
                  class="text-xs font-medium"
                  :class="cell.inMonth
                    ? (cell.isToday ? 'text-indigo-600' : 'text-app-text-secondary')
                    : 'text-app-text-muted/50'"
                >{{ cell.dayLabel }}</span>
                <span
                  v-if="cell.leaveCount > 0"
                  class="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
                >{{ cell.leaveCount }}</span>
              </div>
              <!-- Compact employee chips -->
              <div
                v-if="cell.leaveCount"
                class="flex flex-col gap-0.5 overflow-hidden"
              >
                <div
                  v-for="lv in cell.leaves.slice(0, 3)"
                  :key="lv.row.name"
                  class="text-[10px] truncate px-1 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200"
                  :title="`${lv.row.employee_name} · ${lv.row.leave_type}`"
                >
                  {{ lv.row.employee_name || lv.row.employee }}
                </div>
                <button
                  v-if="cell.leaveCount > 3"
                  type="button"
                  class="text-[10px] text-indigo-500 hover:underline text-left"
                  @click="openDay(cell)"
                >
                  +{{ cell.leaveCount - 3 }} khác…
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Legend / leave-type summary -->
        <div
          v-if="leaveTypeBreakdown.length"
          class="flex flex-wrap items-center gap-2 text-[11px]"
        >
          <span class="text-app-text-muted">Loại phép:</span>
          <span
            v-for="lt in leaveTypeBreakdown"
            :key="lt.leave_type"
            class="px-2 py-0.5 rounded-full bg-app-surface border border-app-border text-app-text-secondary"
          >{{ lt.leave_type || '—' }}: {{ lt.count }}</span>
        </div>

        <!-- Day detail modal -->
        <ModalWrapper
          v-model="showDayModal"
          size="md"
        >
          <template #header>
            <div class="px-8 pt-8 pb-4">
              <h3 class="text-base font-semibold text-app-text-primary">
                Nghỉ phép ngày {{ selectedDayLabel }}
              </h3>
              <p class="text-xs text-app-text-muted mt-1">
                {{ selectedDayLeaves.length }} lượt nghỉ trong ngày.
              </p>
            </div>
          </template>
          <div class="px-8 pb-4 space-y-2">
            <div
              v-for="lv in selectedDayLeaves"
              :key="lv.row.name"
              class="flex items-center justify-between gap-3 bg-app-bg border border-app-border rounded-xl px-3 py-2"
            >
              <div class="min-w-0">
                <p class="text-sm font-medium text-app-text-primary truncate">
                  {{ lv.row.employee_name || lv.row.employee }}
                </p>
                <p class="text-[11px] text-app-text-muted">
                  {{ lv.row.leave_type || '—' }}
                  · {{ formatDate(lv.row.from_date) }} → {{ formatDate(lv.row.to_date) }}
                  <span v-if="lv.row.total_leave_days"> · {{ lv.row.total_leave_days }} ngày</span>
                </p>
              </div>
              <StatusBadge :status="lv.partial ? 'Một phần' : 'Nghỉ cả ngày'" />
            </div>
          </div>
          <template #footer>
            <AppButton
              variant="ghost"
              size="sm"
              @click="showDayModal = false"
            >
              Đóng
            </AppButton>
          </template>
        </ModalWrapper>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import AppButton from '../components/AppButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import EmptyState from '../components/EmptyState.vue'
import StatTile from '../components/StatTile.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import Field from '../components/Field.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useLeaveCalendar } from '../composables/useLeaveCalendar.js'
import { formatDate } from '../utils/format.js'

const { employee } = useHrAuth()
const {
  rows,
  generatedAt,
  fromCache,
  loading,
  refreshing,
  error,
  unavailable,
  load,
  refresh,
} = useLeaveCalendar()

const MONTHS = [
  { value: 1, label: 'Tháng 1' }, { value: 2, label: 'Tháng 2' },
  { value: 3, label: 'Tháng 3' }, { value: 4, label: 'Tháng 4' },
  { value: 5, label: 'Tháng 5' }, { value: 6, label: 'Tháng 6' },
  { value: 7, label: 'Tháng 7' }, { value: 8, label: 'Tháng 8' },
  { value: 9, label: 'Tháng 9' }, { value: 10, label: 'Tháng 10' },
  { value: 11, label: 'Tháng 11' }, { value: 12, label: 'Tháng 12' },
]
const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

// Scope filters
const today = new Date()
const year = ref(today.getFullYear())
const month = ref(today.getMonth() + 1)
const branch = ref('')
const department = ref('')

function defaultCompany() {
  return (employee && employee.value && (employee.value.company || '')) || ''
}

function stepMonth(delta) {
  let m = month.value + delta
  let y = year.value
  if (m < 1) { m = 12; y -= 1 }
  else if (m > 12) { m = 1; y += 1 }
  month.value = m
  year.value = y
  reload()
}

function goToday() {
  year.value = today.getFullYear()
  month.value = today.getMonth() + 1
  reload()
}

async function reload() {
  await load({
    company: defaultCompany(),
    year: year.value,
    month: month.value,
    branch: branch.value,
    department: department.value,
  })
}

async function onRefresh() {
  await refresh({
    company: defaultCompany(),
    year: year.value,
    month: month.value,
    branch: branch.value,
    department: department.value,
  })
}

// ── Calendar grid math ─────────────────────────────────────────────────────
function parseDate(str) {
  if (!str) return null
  let s = String(str)
  if (s.includes(' ') && !s.includes('Z') && !s.includes('+')) s = s.replace(' ', 'T')
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

function ymd(d) {
  const pad = v => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Map each leave row to the set of in-month days it covers. */
const leavesByDay = computed(() => {
  const map = new Map() // yyyy-mm-dd -> [{row, partial}]
  if (!rows.value.length) return map
  const y = year.value
  const m = month.value
  const firstOfMonth = new Date(y, m - 1, 1)
  const lastOfMonth = new Date(y, m, 0)
  for (const row of rows.value) {
    const start = parseDate(row.from_date)
    const end = parseDate(row.to_date)
    if (!start || !end) continue
    // Clamp to month window.
    const lo = start < firstOfMonth ? firstOfMonth : start
    const hi = end > lastOfMonth ? lastOfMonth : end
    const partial = start < firstOfMonth || end > lastOfMonth
    const cursor = new Date(lo)
    while (cursor <= hi) {
      const key = ymd(cursor)
      if (!map.has(key)) map.set(key, [])
      map.get(key).push({ row, partial })
      cursor.setDate(cursor.getDate() + 1)
    }
  }
  return map
})

/** Flatten cells (Monday-first, with leading/trailing blanks) for the grid. */
const calendarCells = computed(() => {
  const y = year.value
  const m = month.value
  const first = new Date(y, m - 1, 1)
  const daysInMonth = new Date(y, m, 0).getDate()
  // JS getDay: 0=Sun..6=Sat → Monday-first offset.
  const offset = (first.getDay() + 6) % 7
  const todayKey = ymd(today)
  const cells = []

  // Leading blanks.
  for (let i = 0; i < offset; i++) {
    cells.push({ inMonth: false, dayLabel: '', leaves: [], leaveCount: 0, isToday: false })
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const key = ymd(new Date(y, m - 1, d))
    const leaves = leavesByDay.value.get(key) || []
    cells.push({
      inMonth: true,
      dayLabel: d,
      key,
      leaves,
      leaveCount: leaves.length,
      isToday: key === todayKey,
    })
  }
  // Trailing blanks to complete the last week row.
  const trailing = (7 - (cells.length % 7)) % 7
  for (let i = 0; i < trailing; i++) {
    cells.push({ inMonth: false, dayLabel: '', leaves: [], leaveCount: 0, isToday: false })
  }
  return cells
})

const countLeaveDays = computed(() => {
  let n = 0
  for (const cell of calendarCells.value) {
    if (cell.inMonth && cell.leaveCount) n += 1
  }
  return n
})

const distinctEmployeeCount = computed(() => {
  const set = new Set()
  for (const r of rows.value) set.add(r.employee)
  return set.size
})

const busiestDayLabel = computed(() => {
  let max = 0
  let label = ''
  for (const cell of calendarCells.value) {
    if (cell.inMonth && cell.leaveCount > max) {
      max = cell.leaveCount
      label = `${cell.dayLabel}/${month.value}`
    }
  }
  return label
})

const leaveTypeBreakdown = computed(() => {
  const map = new Map()
  for (const r of rows.value) {
    const k = r.leave_type || '—'
    map.set(k, (map.get(k) || 0) + 1)
  }
  return Array.from(map.entries())
    .map(([leave_type, count]) => ({ leave_type, count }))
    .sort((a, b) => b.count - a.count)
})

// ── Day detail modal ───────────────────────────────────────────────────────
const showDayModal = ref(false)
const selectedDay = ref(null)

function openDay(cell) {
  selectedDay.value = cell
  showDayModal.value = true
}

const selectedDayLeaves = computed(() => (selectedDay.value ? selectedDay.value.leaves : []))
const selectedDayLabel = computed(() => {
  if (!selectedDay.value) return ''
  const pad = v => String(v).padStart(2, '0')
  return `${pad(selectedDay.value.dayLabel)}/${pad(month.value)}/${year.value}`
})

onMounted(reload)
</script>

<style scoped>
.hr-input {
  width: 100%;
  padding: 0.5rem 0.75rem;
  font-size: 0.8125rem;
  border-radius: 0.625rem;
  border: 1px solid var(--app-border, #e5e7eb);
  background: var(--app-surface, #fff);
  color: var(--app-text-primary, #111);
  outline: none;
  transition: border-color 0.15s ease;
}
.hr-input:focus {
  border-color: var(--app-accent, #6366f1);
  box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.15);
}
</style>
