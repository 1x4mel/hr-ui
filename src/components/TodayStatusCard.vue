<template>
  <div class="bg-app-surface border border-app-border rounded-2xl p-4">
    <div
      v-if="!shift"
      class="flex items-center gap-3 text-app-text-muted"
    >
      <span class="text-2xl">🛌</span>
      <div>
        <p class="font-semibold text-app-text-primary">
          Không có ca hôm nay
        </p>
        <p class="text-xs">
          Bạn chưa được xếp ca làm việc ngày {{ workDateLabel }}
        </p>
      </div>
    </div>

    <div v-else>
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <span class="text-lg">{{ shift.is_overnight ? '🌙' : '☀️' }}</span>
          <span class="font-bold text-app-text-primary truncate">
            {{ shift.shift_type_name || 'Ca làm việc' }}
          </span>
        </div>
        <span :class="['text-[9px] px-2 py-0.5 rounded-full tracking-wider font-black border border-black/5', badgeClass]">
          {{ badgeLabel }}
        </span>
      </div>

      <div class="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div class="bg-app-bg rounded-xl px-3 py-2">
          <p class="text-[10px] uppercase tracking-wide text-app-text-muted">
            Ca dự kiến
          </p>
          <p class="font-semibold text-app-text-primary">
            {{ shiftRange }}
          </p>
        </div>
        <div class="bg-app-bg rounded-xl px-3 py-2">
          <p class="text-[10px] uppercase tracking-wide text-app-text-muted">
            Đã làm
          </p>
          <p class="font-semibold text-app-text-primary">
            {{ workedLabel }}
          </p>
        </div>
      </div>

      <div
        v-if="times && (times.actual_checkin || times.actual_checkout)"
        class="mt-3 flex items-center gap-4 text-xs text-app-text-secondary"
      >
        <span v-if="times.actual_checkin">⬇️ Vào <b class="text-app-text-primary">{{ fmtTime(times.actual_checkin) }}</b></span>
        <span v-if="times.actual_checkout">⬆️ Ra <b class="text-app-text-primary">{{ fmtTime(times.actual_checkout) }}</b></span>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * TodayStatusCard — compact shift/times/status card (plan v5 §18.6).
 * Renders planned shift window, actual check-in/out, and worked duration.
 */
import { computed } from 'vue'
import { hrStatusBadge } from '../utils/hrStatus.js'
import { CHECKIN_STATES } from '../utils/constants.js'
import { formatDate, formatTime } from '../utils/format.js'

const props = defineProps({
  shift: { type: Object, default: null },
  times: { type: Object, default: null },
  buttonState: { type: String, default: CHECKIN_STATES.NO_SHIFT_TODAY },
  workDate: { type: String, default: '' },
})

const workDateLabel = computed(() => (props.workDate ? formatDate(props.workDate) : 'hôm nay'))

const shiftRange = computed(() => {
  if (!props.shift) return '—'
  const s = formatTime(props.shift.planned_start)
  const e = formatTime(props.shift.planned_end)
  return `${s} – ${e}`
})

function fmtTime(v) {
  return v ? formatTime(v) : '—'
}

const workedLabel = computed(() => {
  if (!props.times || !props.times.actual_checkin) return '0h00'
  const start = Date.parse(props.times.actual_checkin)
  const end = props.times.actual_checkout ? Date.parse(props.times.actual_checkout) : Date.now()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '0h00'
  const mins = Math.round((end - start) / 60000)
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return `${h}h${String(m).padStart(2, '0')}`
})

// Map the check-in button state onto a Vietnamese label + HR semantic color key.
const badge = computed(() => {
  switch (props.buttonState) {
    case CHECKIN_STATES.CHECKED_OUT: return { label: 'Đã chấm ra', key: 'checked_out' }
    case CHECKIN_STATES.CHECKED_IN: return { label: 'Đã chấm vào', key: 'checked_in' }
    case CHECKIN_STATES.CAN_CHECK_OUT: return { label: 'Đang làm', key: 'present' }
    case CHECKIN_STATES.CAN_CHECK_IN: return { label: 'Chưa vào', key: 'scheduled' }
    case CHECKIN_STATES.MISSING_CHECKOUT: return { label: 'Thiếu chấm ra', key: 'missing' }
    case CHECKIN_STATES.LOCKED_PERIOD: return { label: 'Đã khóa', key: 'locked' }
    case CHECKIN_STATES.OUTSIDE_GEOFENCE: return { label: 'Ngoài phạm vi', key: 'warning' }
    case CHECKIN_STATES.GPS_LOW_ACCURACY: return { label: 'GPS yếu', key: 'warning' }
    case CHECKIN_STATES.PENDING_SYNC: return { label: 'Đang đồng bộ', key: 'syncing' }
    case CHECKIN_STATES.BEFORE_CHECKIN_WINDOW: return { label: 'Chưa đến giờ', key: 'scheduled' }
    default: return { label: 'Hôm nay', key: 'neutral' }
  }
})

const badgeLabel = computed(() => badge.value.label)
const badgeClass = computed(() => hrStatusBadge(badge.value.key))
</script>
