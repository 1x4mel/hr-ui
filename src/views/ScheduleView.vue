<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🗓️"
      title="Lịch làm việc"
      subtitle="Ca làm việc của bạn"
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
            <span class="font-semibold text-app-text-primary">{{ schedule.length }} ca</span>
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
              v-if="filterFrom || filterTo"
              variant="ghost"
              size="sm"
              @click="clearFilter"
            >
              <span class="mr-1">✕</span>Xoá lọc
            </AppButton>
          </div>
        </div>

        <!-- Summary tiles -->
        <div
          v-if="schedule.length"
          class="grid grid-cols-3 gap-2"
        >
          <StatTile
            icon="🗓️"
            label="Tổng ca"
            :value="formatQty(summary.total)"
          />
          <StatTile
            icon="⏳"
            label="Sắp tới"
            :value="formatQty(summary.upcoming)"
          />
          <StatTile
            icon="✅"
            label="Đã xong"
            :value="formatQty(summary.done)"
          />
        </div>

        <!-- Date range filter -->
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-app-text-primary">
            Lịch ca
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

        <!-- States -->
        <div
          v-if="loading"
          class="flex justify-center py-10"
        >
          <LoadingSpinner />
        </div>

        <p
          v-else-if="lastError && !schedule.length"
          class="text-xs text-amber-500 text-center px-4 py-2"
        >
          {{ lastError }}
        </p>

        <EmptyState
          v-else-if="!schedule.length"
          icon="📭"
          text="Chưa có ca làm việc"
          subtext="Không có ca nào trong khoảng thời gian đã chọn."
        />

        <!-- Schedule grouped by work_date -->
        <div
          v-else
          class="space-y-5"
        >
          <div
            v-for="group in grouped"
            :key="group.workDate"
          >
            <!-- Day header -->
            <div class="flex items-baseline gap-2 px-1">
              <span class="text-sm font-semibold text-app-text-primary">
                {{ weekdayLabel(group.workDate) }}
              </span>
              <span class="text-xs text-app-text-muted">· {{ formatDate(group.workDate) }}</span>
              <span
                v-if="group.isToday"
                class="ml-1 text-[10px] font-semibold uppercase rounded-full px-2 py-0.5 bg-indigo-500/20 text-indigo-500"
              >
                Hôm nay
              </span>
              <span class="ml-auto text-[11px] text-app-text-muted">{{ group.rows.length }} ca</span>
            </div>

            <!-- Shift cards for the day -->
            <ul class="mt-2 space-y-2">
              <li
                v-for="row in group.rows"
                :key="row.name"
                class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
              >
                <div class="flex items-start gap-3">
                  <div class="flex flex-col items-center justify-center w-12 shrink-0">
                    <span class="text-xl">{{ shiftStatusIcon(row) }}</span>
                  </div>

                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="font-semibold text-app-text-primary text-sm truncate">
                        {{ row.shift_type_name || row.shift_type || 'Ca làm việc' }}
                      </span>
                      <StatusBadge
                        v-if="shiftStatusLabel(row) !== '—'"
                        :status="shiftStatusLabel(row)"
                      />
                      <span
                        v-if="isOvernightShift(row)"
                        class="text-[10px] font-semibold uppercase rounded-full px-2 py-0.5 bg-sky-500/20 text-sky-500"
                      >
                        Qua đêm
                      </span>
                    </div>

                    <p class="mt-1 text-xs text-app-text-secondary">
                      {{ timeRangeLabel(row) }}
                      <span
                        v-if="durationLabel(row)"
                        class="text-app-text-muted"
                      >
                        · {{ durationLabel(row) }}
                      </span>
                    </p>

                    <p
                      v-if="row.work_location_name || row.work_location"
                      class="mt-1 text-[11px] text-app-text-muted"
                    >
                      📍 {{ row.work_location_name || row.work_location }}
                    </p>
                  </div>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
/**
 * ScheduleView — Employee "Lịch làm việc" (plan v5 Milestone-2 / §10.3).
 *
 * Lists the employee's VN Employee Shift Instances ("my schedule"), grouped by
 * work_date. Each shift shows its type, planned start→end time, duration,
 * status badge, an overnight indicator, and optional work location.
 *
 * Defaults to a 14-day window centred on today (7 days back → 7 days ahead) so
 * the employee lands on a meaningful upcoming rota. A date-range filter lets
 * them widen it.
 *
 * Degrades gracefully if the gege_hr shift backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import DateRangeFilter from '../components/DateRangeFilter.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useShift } from '../composables/useShift.js'
import { formatQty, formatTime, formatDate } from '../utils/format.js'
import {
  shiftInstanceStatus,
  shiftStatusLabel,
  shiftStatusIcon,
  isOvernightShift,
  weekdayLabel,
} from '../utils/hrStatus.js'

const { employee } = useHrAuth()
const {
  schedule,
  loading,
  lastError,
  loadSchedule,
} = useShift()

const filterFrom = ref('')
const filterTo = ref('')

const todayStr = computed(() => new Date().toISOString().slice(0, 10))

const summary = computed(() => {
  let upcoming = 0
  let done = 0
  for (const r of schedule.value) {
    const s = String(shiftInstanceStatus(r)).toLowerCase()
    if (s === 'completed' || s === 'cancelled' || s === 'skipped') {
      done += 1
      continue
    }
    // Upcoming = planned_end in the future.
    const end = r.planned_end ? Date.parse(r.planned_end) : NaN
    if (!isNaN(end) && end >= Date.now()) upcoming += 1
  }
  return { total: schedule.value.length, upcoming, done }
})

// Group rows by work_date, sorted ascending; each group sorted by planned_start.
const grouped = computed(() => {
  const map = new Map()
  for (const r of schedule.value) {
    const key = r.work_date || ''
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(r)
  }
  const groups = [...map.entries()].map(([workDate, rows]) => {
    rows.sort((a, b) => {
      const ta = a.planned_start ? Date.parse(a.planned_start) : 0
      const tb = b.planned_start ? Date.parse(b.planned_start) : 0
      return ta - tb
    })
    return { workDate, rows, isToday: workDate === todayStr.value }
  })
  groups.sort((a, b) => (a.workDate < b.workDate ? -1 : a.workDate > b.workDate ? 1 : 0))
  return groups
})

function timeRangeLabel(row) {
  const f = formatTime(row.planned_start)
  const t = formatTime(row.planned_end)
  if (!f && !t) return '—'
  return `${f} → ${t}`
}

function durationLabel(row) {
  const hours = Number(row.vn_shift_duration_hours || 0)
  if (!hours && row.planned_start && row.planned_end) {
    const ms = Date.parse(row.planned_end) - Date.parse(row.planned_start)
    if (!isNaN(ms) && ms > 0) return `${formatQty(ms / 3600000)}h`
    return ''
  }
  return hours > 0 ? `${formatQty(hours)}h` : ''
}

function defaultRange() {
  const d = new Date()
  const fmt = (date) => date.toISOString().slice(0, 10)
  const back = new Date(d)
  back.setDate(d.getDate() - 7)
  const ahead = new Date(d)
  ahead.setDate(d.getDate() + 7)
  return { from: fmt(back), to: fmt(ahead) }
}

async function refresh() {
  if (!employee.value) return
  const from = filterFrom.value
  const to = filterTo.value
  try {
    await loadSchedule(employee.value, from, to)
  } catch {
    // lastError already set in the composable; no toast spam.
  }
}

function onFrom(v) {
  filterFrom.value = v
  refresh()
}
function onTo(v) {
  filterTo.value = v
  refresh()
}
function clearFilter() {
  const { from, to } = defaultRange()
  filterFrom.value = from
  filterTo.value = to
  refresh()
}

onMounted(() => {
  const { from, to } = defaultRange()
  filterFrom.value = from
  filterTo.value = to
  refresh()
})
</script>
