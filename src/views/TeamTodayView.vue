<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="👥"
      title="Team hôm nay"
      subtitle="Tình trạng chấm công của team"
    />

    <div class="mt-4 flex-1 max-w-3xl mx-auto w-full space-y-4">
      <!-- Date + refresh -->
      <div class="flex items-center justify-between gap-2">
        <label class="flex items-center gap-2 text-sm text-app-text-secondary">
          <span class="text-app-text-muted">Ngày:</span>
          <input
            v-model="date"
            type="date"
            class="bg-app-surface border border-app-border rounded-lg px-2 py-1 text-sm text-app-text-primary focus:outline-none focus:border-indigo-500"
          >
        </label>
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="loading"
          @click="refresh"
        >
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
      </div>

      <!-- Summary tiles -->
      <div
        v-if="hasData"
        class="grid grid-cols-3 sm:grid-cols-5 gap-2"
      >
        <StatTile
          icon="👥"
          label="Tổng"
          :value="summary.total"
        />
        <StatTile
          icon="🟢"
          label="Đi làm"
          :value="summary.present"
        />
        <StatTile
          icon="⏰"
          label="Muộn"
          :value="summary.late"
        />
        <StatTile
          icon="🔴"
          label="Vắng"
          :value="summary.absent"
        />
        <StatTile
          icon="🏖️"
          label="Nghỉ"
          :value="summary.onLeave"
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
        v-else-if="lastError && !hasData"
        class="text-xs text-amber-500 text-center px-4 py-3"
      >
        {{ lastError }}
      </p>

      <!-- No members -->
      <EmptyState
        v-else-if="!members.length"
        icon="👥"
        text="Chưa có nhân viên trong team"
        subtext="Team của bạn chưa có thành viên, hoặc chưa có dữ liệu chấm công cho ngày này."
      />

      <!-- Members -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="m in sortedMembers"
          :key="m.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 shrink-0 rounded-full bg-indigo-600/15 text-indigo-600 flex items-center justify-center text-xs font-bold">
              {{ initialsOf(m) }}
            </div>

            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-semibold text-app-text-primary text-sm truncate">
                  {{ m.employee_name || m.employee || '—' }}
                </span>
                <StatusBadge :status="badgeStatus(m)" />
              </div>
              <p class="mt-1 text-xs text-app-text-secondary">
                <span v-if="m.shift_type_name">{{ m.shift_type_name }} · </span>
                <span v-if="m.checkin_time">vào {{ formatTime(m.checkin_time) }}</span>
                <span v-if="m.checkout_time"> · ra {{ formatTime(m.checkout_time) }}</span>
                <span
                  v-if="lateMin(m)"
                  class="text-amber-500"
                > · {{ lateMin(m) }}' muộn</span>
                <span
                  v-if="earlyMin(m)"
                  class="text-amber-500"
                > · về sớm {{ earlyMin(m) }}'</span>
                <span
                  v-if="!m.checkin_time && !m.checkout_time"
                  class="text-app-text-muted"
                >Chưa có dữ liệu</span>
              </p>
            </div>

            <span
              class="shrink-0 text-lg"
              :title="statusLabel(m)"
            >{{ statusIcon(m) }}</span>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup>
/**
 * TeamTodayView — Manager "Team hôm nay" (plan v5 §10.2 / §13, Milestone-2).
 *
 * Shows the Line Manager's team attendance snapshot for a given work date:
 * 5 summary tiles (total / present / late / absent / on-leave) and a per-member
 * list with check-in/out times, late/early minutes and a status badge.
 * Defaults to today; the date input re-queries. Degrades gracefully if the
 * gege_hr team_daily_status backend is not shipped yet.
 */
import { ref, computed, onMounted, watch } from 'vue'
import { useHrRealtime } from '../composables/useHrRealtime.js'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatTile from '../components/StatTile.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { fetchTeamDailyStatus } from '../api/index.js'
import { formatTime } from '../utils/format.js'
import {
  teamMemberStatus,
  teamMemberStatusLabel,
  teamMemberStatusIcon,
  teamMemberBadgeStatus,
} from '../utils/hrStatus.js'

const { user, employee } = useHrAuth()
const { onTeam } = useHrRealtime()

const date = ref(todayStr())
const loading = ref(false)
const lastError = ref('')
const members = ref([])
const summary = ref({ total: 0, present: 0, late: 0, absent: 0, onLeave: 0 })

const hasData = computed(() => members.value.length > 0)

const sortedMembers = computed(() => {
  // Present first, then late, then leave/absent/not-checked — stable grouping.
  const order = { Present: 0, Late: 1, 'On Leave': 2, 'Half Day': 2, 'Week Off': 3, 'Not Checked In': 4, Absent: 5 }
  return [...members.value].sort((a, b) =>
    (order[teamMemberStatus(a)] ?? 9) - (order[teamMemberStatus(b)] ?? 9),
  )
})

function todayStr() {
  const d = new Date()
  const pad = v => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function initialsOf(m) {
  const name = m.employee_name || m.employee || ''
  return name.trim().slice(0, 2).toUpperCase() || 'NV'
}
function statusLabel(m) { return teamMemberStatusLabel(m) }
function statusIcon(m) { return teamMemberStatusIcon(m) }
function badgeStatus(m) { return teamMemberBadgeStatus(m) }
function lateMin(m) { return Number(m.late_minutes) > 0 ? Math.round(Number(m.late_minutes)) : 0 }
function earlyMin(m) { return Number(m.early_leave_minutes) > 0 ? Math.round(Number(m.early_leave_minutes)) : 0 }

async function refresh() {
  loading.value = true
  lastError.value = ''
  try {
    const res = await fetchTeamDailyStatus(user.value, date.value)
    members.value = Array.isArray(res?.members) ? res.members : []
    summary.value = {
      total: res?.total ?? members.value.length,
      present: res?.present ?? count('Present'),
      late: res?.late ?? count('Late'),
      absent: res?.absent ?? count('Absent'),
      onLeave: res?.on_leave ?? (count('On Leave') + count('Half Day')),
    }
  } catch (err) {
    lastError.value = err?.message || 'Không tải được tình trạng team (backend chưa sẵn sàng).'
    members.value = []
    summary.value = { total: 0, present: 0, late: 0, absent: 0, onLeave: 0 }
  } finally {
    loading.value = false
  }
}

function count(token) {
  return members.value.filter(m => teamMemberStatus(m) === token).length
}

// Live refresh: team check-in/out events refresh the roster without a manual pull.
onTeam(employee.value?.name, () => refresh())

watch(date, refresh)
onMounted(refresh)
</script>
