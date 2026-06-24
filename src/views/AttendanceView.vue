<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="📍"
      title="Chấm công"
      subtitle="Chấm công hàng ngày"
    />

    <!-- Account not linked to an employee (plan §16 edge case) -->
    <div
      v-if="!employee"
      class="mt-4"
    >
      <EmptyState
        icon="👤"
        text="Tài khoản chưa liên kết nhân viên"
        subtext="Vui lòng liên hệ HR để được gán Employee trước khi chấm công."
      />
    </div>

    <template v-else>
      <div class="mt-4 flex-1 pb-28 max-w-md mx-auto w-full space-y-4">
        <!-- Offline / failed queue -->
        <FailedQueueBanner
          :count="pendingCount"
          :syncing="syncingQueue"
          @sync="onSyncQueue"
        />

        <!-- Today shift + times -->
        <TodayStatusCard
          :shift="shift"
          :times="times"
          :button-state="buttonState"
          :work-date="today?.work_date"
        />

        <!-- GPS inline status -->
        <GpsCheckIn
          :require-geolocation="requireGeolocation"
          :position="geo.position.value"
          :status="geo.status.value"
          :error="geo.error.value"
          :work-location="workLocation"
        />

        <!-- Quick monthly stats -->
        <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3 flex items-center gap-4 text-sm">
          <span class="text-app-text-muted font-medium">Tháng {{ monthLabel }}</span>
          <div class="flex items-center gap-4 ml-auto">
            <div class="text-center">
              <p class="font-bold text-app-text-primary leading-none">
                {{ summary?.worked_days ?? 0 }}
              </p>
              <p class="text-[10px] text-app-text-muted uppercase tracking-wide">
                công
              </p>
            </div>
            <div class="text-center">
              <p class="font-bold text-app-text-primary leading-none">
                {{ summary?.late_count ?? 0 }}
              </p>
              <p class="text-[10px] text-app-text-muted uppercase tracking-wide">
                muộn
              </p>
            </div>
            <div class="text-center">
              <p class="font-bold text-app-text-primary leading-none">
                {{ otLabel }}
              </p>
              <p class="text-[10px] text-app-text-muted uppercase tracking-wide">
                OT
              </p>
            </div>
          </div>
        </div>

        <!-- Backend not shipped yet -->
        <div
          v-if="lastError && !today"
          class="text-xs text-amber-500 text-center px-4"
        >
          {{ lastError }}
        </div>

        <div
          v-if="loading"
          class="flex justify-center py-6"
        >
          <LoadingSpinner />
        </div>
      </div>

      <!-- Sticky bottom check-in button -->
      <div
        class="fixed bottom-0 inset-x-0 z-30 px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 bg-gradient-to-t from-app-bg via-app-bg/95 to-transparent lg:max-w-md lg:left-1/2 lg:-translate-x-1/2"
      >
        <CheckInButton
          :state="buttonState"
          :submitting="submitting"
          @tap="onCheckIn"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
/**
 * AttendanceView — Employee mobile check-in screen (plan v5 §18.6), the most
 * important flow. Composes TodayStatusCard + GpsCheckIn + FailedQueueBanner
 * around the CheckInButton 12-state machine, driven by useCheckIn.
 *
 * On mount: load today_status, start a passive GPS watch, wire offline/auto
 * sync on reconnect. Wires toasts via useNotify.
 */
import { ref, computed, onMounted, onUnmounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import TodayStatusCard from '../components/TodayStatusCard.vue'
import GpsCheckIn from '../components/GpsCheckIn.vue'
import CheckInButton from '../components/CheckInButton.vue'
import FailedQueueBanner from '../components/FailedQueueBanner.vue'
import { useCheckIn } from '../composables/useCheckIn.js'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useNotify } from '../composables/useNotify.js'

const { employee } = useHrAuth()
const notify = useNotify()
const {
  today, buttonState, loading, submitting, lastError, pendingCount,
  shift, times, workLocation, requireGeolocation, geo,
  loadToday, checkIn, syncQueue, refreshPendingCount, loadMonthlySummary,
} = useCheckIn()

const summary = ref(null)
const syncingQueue = ref(false)

const monthLabel = computed(() => {
  const d = new Date()
  return `${d.getMonth() + 1}/${d.getFullYear()}`
})
const otLabel = computed(() => {
  const h = Number(summary.value?.overtime_hours ?? 0)
  return `${h}h`
})

async function refresh() {
  await loadToday(employee.value)
  // Worked duration "Đã làm" ticks live via computed when checked-in.
  summary.value = await loadMonthlySummary(employee.value, currentMonth())
  geo.startWatch()
}

function currentMonth() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

async function onCheckIn() {
  await checkIn(employee.value, (msg, type) => {
    if (type === 'success') notify.success(msg)
    else if (type === 'error') notify.error(msg)
    else notify.info(msg)
  })
  summary.value = await loadMonthlySummary(employee.value, currentMonth())
}

function onOnline() {
  onSyncQueue()
}

async function onSyncQueue() {
  syncingQueue.value = true
  await syncQueue((msg, type) => {
    if (type === 'success') notify.success(msg)
    else if (type === 'error') notify.error(msg)
  })
  syncingQueue.value = false
  await refresh()
}

onMounted(() => {
  refreshPendingCount()
  if (employee.value) refresh()
  window.addEventListener('online', onOnline)
})

onUnmounted(() => {
  geo.stopWatch()
  window.removeEventListener('online', onOnline)
})
</script>
