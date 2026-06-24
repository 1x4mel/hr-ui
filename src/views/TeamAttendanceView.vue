<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="📋"
      title="Chấm công team"
      subtitle="Tổng hợp công của team theo tháng"
    />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Month navigator + refresh -->
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="loading"
            @click="prevMonth"
          >
            ‹
          </AppButton>
          <span class="text-sm font-bold text-app-text-primary tabular-nums w-28 text-center">
            {{ monthLabel }}
          </span>
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="loading"
            @click="nextMonth"
          >
            ›
          </AppButton>
          <AppButton
            v-if="!isCurrentMonth"
            variant="ghost"
            size="sm"
            @click="goCurrent"
          >
            Tháng này
          </AppButton>
        </div>
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="loading"
          @click="load"
        >
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
      </div>

      <!-- Legend -->
      <div
        v-if="members.length"
        class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-app-text-secondary"
      >
        <span
          v-for="leg in legend"
          :key="leg.token"
          class="flex items-center gap-1"
        >
          <span>{{ leg.icon }}</span>{{ leg.label }}
        </span>
      </div>

      <!-- Summary -->
      <div
        v-if="members.length"
        class="grid grid-cols-3 sm:grid-cols-5 gap-2"
      >
        <StatTile
          icon="👥"
          label="Nhân viên"
          :value="formatQty(members.length)"
        />
        <StatTile
          icon="🟢"
          label="Đi làm"
          :value="formatQty(summary.present)"
        />
        <StatTile
          icon="⏰"
          label="Muộn"
          :value="formatQty(summary.late)"
        />
        <StatTile
          icon="🔴"
          label="Vắng"
          :value="formatQty(summary.absent)"
        />
        <StatTile
          icon="🏖️"
          label="Nghỉ"
          :value="formatQty(summary.onLeave)"
        />
      </div>

      <!-- Loading -->
      <div
        v-if="loading"
        class="flex justify-center py-12"
      >
        <LoadingSpinner />
      </div>

      <!-- Backend not shipped -->
      <p
        v-else-if="lastError && !members.length"
        class="text-xs text-amber-500 text-center px-4 py-3"
      >
        {{ lastError }}
      </p>

      <!-- No data -->
      <EmptyState
        v-else-if="!members.length"
        icon="📋"
        text="Chưa có dữ liệu chấm công team"
        subtext="Team của bạn chưa có thành viên hoặc chưa có dữ liệu trong tháng này."
      />

      <!-- Grid -->
      <div
        v-else
        class="bg-app-surface border border-app-border rounded-2xl overflow-hidden"
      >
        <div class="overflow-x-auto">
          <table class="w-full text-sm border-collapse">
            <thead>
              <tr class="text-app-text-muted">
                <th class="sticky left-0 z-10 bg-app-surface text-left font-bold text-xs uppercase tracking-wide px-3 py-2 min-w-[120px]">
                  Nhân viên
                </th>
                <th
                  v-for="d in days"
                  :key="d.iso"
                  class="px-1 py-2 text-center font-bold text-[11px]"
                >
                  <div>{{ d.day }}</div>
                  <div class="opacity-50">
                    {{ d.wd }}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="m in members"
                :key="m.name"
                class="border-t border-app-border"
              >
                <td class="sticky left-0 z-10 bg-app-surface px-3 py-2">
                  <div class="flex items-center gap-2">
                    <div class="w-7 h-7 shrink-0 rounded-full bg-indigo-600/15 text-indigo-600 grid place-items-center text-[10px] font-bold">
                      {{ initialsOf(m) }}
                    </div>
                    <span class="text-xs font-semibold text-app-text-primary truncate max-w-[90px]">
                      {{ m.employee_name || m.employee || '—' }}
                    </span>
                  </div>
                </td>
                <td
                  v-for="d in days"
                  :key="d.iso"
                  class="px-1 py-2 text-center"
                >
                  <span
                    v-if="cellOf(m, d.iso)"
                    class="text-base"
                    :title="cellTitle(cellOf(m, d.iso))"
                  >
                    {{ cellIcon(cellOf(m, d.iso)) }}
                  </span>
                  <span
                    v-else
                    class="text-app-text-muted/40"
                  >·</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * TeamAttendanceView — Manager "Chấm công team" (plan v5 §10.2 / §13, Milestone-2).
 *
 * Shows the Line Manager's team attendance across a calendar month as a
 * per-member × per-day grid (each cell is a status icon). Defaults to the
 * current month; a month navigator moves back/forward. Degrades gracefully if
 * the gege_hr attendance.team_attendance backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import { useHrRealtime } from '../composables/useHrRealtime.js'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatTile from '../components/StatTile.vue'
import AppButton from '../components/AppButton.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { fetchTeamAttendance } from '../api/index.js'
import { formatQty } from '../utils/format.js'
import {
  teamMemberStatus,
  teamMemberStatusIcon,
  teamMemberStatusLabel,
} from '../utils/hrStatus.js'

const { user, employee } = useHrAuth()
const { onTeam } = useHrRealtime()

const cursor = ref(monthOf(new Date()))   // {y, m} 1-based month
const loading = ref(false)
const lastError = ref('')
const members = ref([])
const summary = ref({ present: 0, late: 0, absent: 0, onLeave: 0 })

const MONTHS_VI = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']
const WD_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']

const monthLabel = computed(() => `Tháng ${MONTHS_VI[cursor.value.m - 1]}/${cursor.value.y}`)
const isCurrentMonth = computed(() => {
  const now = monthOf(new Date())
  return now.y === cursor.value.y && now.m === cursor.value.m
})

/** Build the list of calendar days for the cursor month (1..daysInMonth). */
const days = computed(() => {
  const { y, m } = cursor.value
  const dim = new Date(y, m, 0).getDate()
  const out = []
  for (let day = 1; day <= dim; day++) {
    const iso = `${y}-${MONTHS_VI[m - 1]}-${String(day).padStart(2, '0')}`
    out.push({ iso, day, wd: WD_SHORT[new Date(y, m - 1, day).getDay()] })
  }
  return out
})

/** Flatten each member's days into an iso→cell map for O(1) lookup. */
const cellMaps = computed(() => {
  const maps = {}
  for (const m of members.value) {
    const map = {}
    for (const d of (m.days || [])) {
      const iso = String(d.work_date || '').slice(0, 10)
      if (iso) map[iso] = d
    }
    maps[m.name] = map
  }
  return maps
})

const legend = [
  { token: 'Present', icon: '🟢', label: 'Đi làm' },
  { token: 'Late', icon: '⏰', label: 'Muộn' },
  { token: 'On Leave', icon: '🏖️', label: 'Nghỉ' },
  { token: 'Absent', icon: '🔴', label: 'Vắng' },
  { token: 'Week Off', icon: '⚪', label: 'Nghỉ tuần' },
]

function monthOf(d) {
  return { y: d.getFullYear(), m: d.getMonth() + 1 }
}
function prevMonth() {
  const { y, m } = cursor.value
  cursor.value = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 }
  load()
}
function nextMonth() {
  const { y, m } = cursor.value
  cursor.value = m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 }
  load()
}
function goCurrent() {
  cursor.value = monthOf(new Date())
  load()
}

function initialsOf(m) {
  const name = m.employee_name || m.employee || ''
  return name.trim().slice(0, 2).toUpperCase() || 'NV'
}
function cellOf(m, iso) {
  return cellMaps.value[m.name]?.[iso] || null
}
function cellIcon(cell) {
  return teamMemberStatusIcon(cell)
}
function cellTitle(cell) {
  const label = teamMemberStatusLabel(cell)
  let extra = ''
  if (Number(cell.late_minutes) > 0) extra = ` · ${Math.round(Number(cell.late_minutes))}' muộn`
  if (Number(cell.early_leave_minutes) > 0) extra += ` · về sớm ${Math.round(Number(cell.early_leave_minutes))}'`
  return label + extra
}

function countToken(token) {
  let n = 0
  for (const m of members.value) {
    for (const d of (m.days || [])) {
      if (teamMemberStatus(d) === token) n++
    }
  }
  return n
}

async function load() {
  loading.value = true
  lastError.value = ''
  const { y, m } = cursor.value
  const from = `${y}-${MONTHS_VI[m - 1]}-01`
  const to = `${y}-${MONTHS_VI[m - 1]}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
  try {
    const res = await fetchTeamAttendance(user.value, from, to)
    members.value = Array.isArray(res?.members) ? res.members : []
    const s = res?.summary || {}
    summary.value = {
      present: s.present ?? countToken('Present'),
      late: s.late ?? countToken('Late'),
      absent: s.absent ?? countToken('Absent'),
      onLeave: s.on_leave ?? (countToken('On Leave') + countToken('Half Day')),
    }
  } catch (err) {
    lastError.value = err?.message || 'Không tải được chấm công team (backend chưa sẵn sàng).'
    members.value = []
    summary.value = { present: 0, late: 0, absent: 0, onLeave: 0 }
  } finally {
    loading.value = false
  }
}

// Live refresh: team check-in/out events refresh the roster without a manual pull.
onTeam(employee.value?.name, () => load())

onMounted(load)
</script>
