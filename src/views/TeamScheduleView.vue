<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🗓️"
      title="Lịch team"
      subtitle="Ca làm việc của team theo ngày"
    />

    <div class="mt-4 flex-1 max-w-3xl mx-auto w-full space-y-4">
      <!-- Range + refresh -->
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 text-sm text-app-text-secondary">
          <label class="flex items-center gap-1">
            <span class="text-app-text-muted">Từ</span>
            <input
              v-model="fromDate"
              type="date"
              class="bg-app-surface border border-app-border rounded-lg px-2 py-1 text-sm text-app-text-primary focus:outline-none focus:border-indigo-500"
            >
          </label>
          <label class="flex items-center gap-1">
            <span class="text-app-text-muted">đến</span>
            <input
              v-model="toDate"
              type="date"
              class="bg-app-surface border border-app-border rounded-lg px-2 py-1 text-sm text-app-text-primary focus:outline-none focus:border-indigo-500"
            >
          </label>
        </div>
        <div class="flex gap-2">
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="loading"
            @click="load"
          >
            <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
          </AppButton>
          <AppButton
            v-if="!isDefaultRange"
            variant="ghost"
            size="sm"
            @click="resetRange"
          >
            <span class="mr-1">✕</span>7 ngày
          </AppButton>
        </div>
      </div>

      <!-- Summary -->
      <div
        v-if="members.length"
        class="grid grid-cols-2 sm:grid-cols-3 gap-2"
      >
        <StatTile
          icon="👥"
          label="Nhân viên"
          :value="formatQty(members.length)"
        />
        <StatTile
          icon="🗓️"
          label="Tổng ca"
          :value="formatQty(totalShifts)"
        />
        <StatTile
          icon="🌙"
          label="Ca đêm"
          :value="formatQty(overnightCount)"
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

      <!-- No members -->
      <EmptyState
        v-else-if="!members.length"
        icon="👥"
        text="Chưa có lịch team"
        subtext="Team của bạn chưa có thành viên hoặc chưa có ca làm việc trong khoảng thời gian này."
      />

      <!-- Members -->
      <ul
        v-else
        class="space-y-3"
      >
        <li
          v-for="m in members"
          :key="m.name"
          class="bg-app-surface border border-app-border rounded-2xl p-4"
        >
          <div class="flex items-center gap-3 mb-3">
            <div class="w-8 h-8 shrink-0 rounded-full bg-indigo-600/15 text-indigo-600 grid place-items-center text-xs font-bold">
              {{ initialsOf(m) }}
            </div>
            <div class="min-w-0 flex-1">
              <p class="font-semibold text-app-text-primary text-sm truncate">
                {{ m.employee_name || m.employee || '—' }}
              </p>
              <p class="text-xs text-app-text-muted">
                {{ m.designation || '' }}
              </p>
            </div>
            <span class="text-xs font-bold text-app-text-muted">
              {{ (m.shifts || []).length }} ca
            </span>
          </div>

          <ul
            v-if="(m.shifts || []).length"
            class="space-y-1.5"
          >
            <li
              v-for="s in m.shifts"
              :key="s.work_date + (s.shift_type_name || '')"
              class="flex items-center gap-3 rounded-lg bg-app-bg px-3 py-2"
            >
              <div class="shrink-0 w-16 text-center">
                <p class="text-[11px] font-bold text-app-text-muted">
                  {{ weekdayLabel(s.work_date) }}
                </p>
                <p class="text-sm font-black text-app-text-primary">
                  {{ dayOfMonth(s.work_date) }}
                </p>
              </div>
              <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-app-text-primary truncate">
                  {{ s.shift_type_name || 'Ca làm việc' }}
                </p>
                <p class="text-xs text-app-text-secondary">
                  {{ formatTime(s.planned_start) }}–{{ formatTime(s.planned_end) }}
                  <span
                    v-if="isOvernightShift(s)"
                    class="text-violet-500"
                  >· qua đêm</span>
                  <span
                    v-if="s.work_location"
                    class="text-app-text-muted"
                  >· {{ s.work_location }}</span>
                </p>
              </div>
              <StatusBadge :status="shiftBadgeStatus(s)" />
            </li>
          </ul>
          <p
            v-else
            class="text-xs text-app-text-muted py-2 text-center"
          >
            Không có ca trong khoảng này.
          </p>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup>
/**
 * TeamScheduleView — Manager "Lịch team" (plan v5 §10.3 / §13, Milestone-2).
 *
 * Shows the Line Manager's team shift instances across a date range, grouped by
 * member. Defaults to a 7-day window starting today. Degrades gracefully if the
 * gege_hr shift.team_schedule backend is not shipped yet.
 */
import { ref, computed, onMounted, watch } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatTile from '../components/StatTile.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { fetchTeamSchedule } from '../api/index.js'
import { formatTime, formatQty } from '../utils/format.js'
import {
  shiftInstanceStatus,
  shiftStatusLabel,
  isOvernightShift,
  weekdayLabel,
} from '../utils/hrStatus.js'

const { user } = useHrAuth()

const fromDate = ref('')
const toDate = ref('')
const loading = ref(false)
const lastError = ref('')
const members = ref([])

const isDefaultRange = computed(() => fromDate.value === defaultFrom() && toDate.value === defaultTo())
const totalShifts = computed(() => members.value.reduce((n, m) => n + (m.shifts?.length || 0), 0))
const overnightCount = computed(() =>
  members.value.reduce((n, m) => n + (m.shifts || []).filter(isOvernightShift).length, 0))

function defaultFrom() {
  const d = new Date()
  return toIso(d)
}
function defaultTo() {
  const d = new Date()
  d.setDate(d.getDate() + 6)
  return toIso(d)
}
function toIso(d) {
  const pad = v => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function initialsOf(m) {
  const name = m.employee_name || m.employee || ''
  return name.trim().slice(0, 2).toUpperCase() || 'NV'
}
function dayOfMonth(workDate) {
  if (!workDate) return ''
  return String(workDate).slice(8, 10)
}
/** Map a shift instance to a StatusBadge status that renders an HR color. */
function shiftBadgeStatus(s) {
  const label = shiftStatusLabel(s)
  const st = String(shiftInstanceStatus(s)).toLowerCase()
  // on-time emerald, completed/info sky, cancelled/blocked danger, else neutral
  if (st === 'completed') return 'info'
  if (st === 'cancelled' || st === 'skipped') return 'blocked'
  if (st === 'active') return 'on-time'
  return label || 'neutral'
}

async function load() {
  loading.value = true
  lastError.value = ''
  try {
    const res = await fetchTeamSchedule(user.value, fromDate.value, toDate.value)
    members.value = Array.isArray(res?.members) ? res.members : []
  } catch (err) {
    lastError.value = err?.message || 'Không tải được lịch team (backend chưa sẵn sàng).'
    members.value = []
  } finally {
    loading.value = false
  }
}

function resetRange() {
  fromDate.value = defaultFrom()
  toDate.value = defaultTo()
  load()
}

onMounted(() => {
  fromDate.value = defaultFrom()
  toDate.value = defaultTo()
  load()
})

watch([fromDate, toDate], () => {
  if (fromDate.value && toDate.value) load()
})
</script>
