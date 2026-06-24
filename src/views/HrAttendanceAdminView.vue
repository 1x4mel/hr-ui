<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🕘"
      title="Chấm công"
      subtitle="Quản lý & xử lý chấm công"
    />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Filters -->
      <div class="flex items-center gap-2 flex-wrap">
        <input
          v-model="employeeFilter"
          type="search"
          placeholder="Mã nhân viên (Employee)…"
          class="flex-1 min-w-[140px] bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary placeholder:text-app-text-muted"
          @keyup.enter="reload"
        >
        <input
          v-model="searchInput"
          type="search"
          placeholder="Lọc theo tên…"
          class="flex-1 min-w-[120px] bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary placeholder:text-app-text-muted"
          @keyup.enter="reload"
        >
        <input
          v-model="fromDate"
          type="date"
          class="bg-app-surface border border-app-border rounded-xl px-2 py-2 text-sm text-app-text-primary"
        >
        <span class="text-app-text-muted text-xs">→</span>
        <input
          v-model="toDate"
          type="date"
          class="bg-app-surface border border-app-border rounded-xl px-2 py-2 text-sm text-app-text-primary"
        >
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="loading"
          @click="reload"
        >
          <span class="mr-1">🔍</span>{{ loading ? 'Đang tải…' : 'Tìm' }}
        </AppButton>
      </div>

      <!-- Summary tiles -->
      <div
        v-if="sessions.length || loading"
        class="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        <StatTile
          label="Phiên"
          :value="sessions.length"
        />
        <StatTile
          label="Muộn"
          :value="countLate()"
        />
        <StatTile
          label="Về sớm"
          :value="countEarly()"
        />
        <StatTile
          label="Có OT"
          :value="countOT()"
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
        v-else-if="sessionsError && !sessions.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ sessionsError }}
      </p>

      <EmptyState
        v-else-if="!sessions.length"
        icon="🕘"
        text="Không có dữ liệu chấm công"
        subtext="Nhập mã nhân viên hoặc khoảng ngày để tìm phiên làm việc (VN Work Session)."
      />

      <!-- Session list -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="s in sessions"
          :key="s.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-start gap-3">
            <div class="flex-1 min-w-0">
              <p class="text-sm font-semibold text-app-text-primary truncate">
                {{ s.employee_name || s.employee }}
              </p>
              <p class="text-[11px] text-app-text-muted">
                {{ weekdayLabel(s.work_date) }} {{ formatDate(s.work_date) }}
                <span v-if="s.shift_type">· {{ s.shift_type }}</span>
              </p>
              <div class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-app-text-secondary">
                <span>Vào: {{ formatTime(s.actual_checkin) || '—' }}</span>
                <span>Ra: {{ formatTime(s.actual_checkout) || '—' }}</span>
                <span v-if="s.late_minutes">Muộn {{ formatQty(s.late_minutes) }}'</span>
                <span v-if="s.early_leave_minutes">Sớm {{ formatQty(s.early_leave_minutes) }}'</span>
                <span v-if="s.approved_overtime_hours">OT {{ s.approved_overtime_hours }}h</span>
                <span v-if="s.payable_day != null">Công {{ s.payable_day }}</span>
              </div>
            </div>
            <StatusBadge :status="s.calculation_status" />
          </div>
          <div class="mt-2 flex justify-end">
            <AppButton
              variant="ghost"
              size="sm"
              :loading="recalcing === s.name"
              @click="onRecalc(s)"
            >
              🧮 Tính lại
            </AppButton>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup>
/**
 * HrAttendanceAdminView — HR admin "Chấm công" (plan v5 §11 /hr/attendance).
 *
 * Search VN Work Session rows by employee / date range, show per-session
 * metrics, and re-run the calculation engine for a single session via
 * attendance.recalculate_work_session. Backed by useAdmin (getList on
 * VN Work Session + recalc). Degrades gracefully when the Work Session
 * DocType / recalc endpoint is not shipped yet.
 */
import { ref, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import { useAdmin } from '../composables/useAdmin.js'
import { useNotify } from '../composables/useNotify.js'
import { formatDate, formatTime, formatQty } from '../utils/format.js'
import { weekdayLabel } from '../utils/hrStatus.js'

const notify = useNotify()
const { sessions, loading, sessionsError, loadSessions, recalc } = useAdmin()

const employeeFilter = ref('')
const searchInput = ref('')
const fromDate = ref('')
const toDate = ref('')
const recalcing = ref('')

async function reload() {
  try {
    await loadSessions({
      employee: employeeFilter.value.trim(),
      search: searchInput.value.trim(),
      fromDate: fromDate.value,
      toDate: toDate.value,
    })
  } catch { /* friendly error in `sessionsError` */ }
}

function countLate() { return sessions.value.filter(s => s.late_minutes > 0).length }
function countEarly() { return sessions.value.filter(s => s.early_leave_minutes > 0).length }
function countOT() { return sessions.value.filter(s => Number(s.approved_overtime_hours) > 0).length }

async function onRecalc(s) {
  recalcing.value = s.name
  try {
    await recalc(s.name)
    notify.success('Đã tính lại công')
    await reload()
  } catch (err) {
    notify.error(err.message)
  } finally {
    recalcing.value = ''
  }
}

onMounted(reload)
</script>
