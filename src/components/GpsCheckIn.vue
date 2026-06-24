<template>
  <div
    v-if="requireGeolocation"
    class="flex items-center gap-2 text-sm"
  >
    <span :class="['inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium', badgeClass]">
      <span class="text-base leading-none">{{ icon }}</span>
      {{ text }}
    </span>
  </div>
</template>

<script setup>
/**
 * GpsCheckIn — compact inline GPS status badge + distance readout
 * (plan v5 §18.6 "📍 12m từ văn phòng" inline line).
 *
 * Reflects geolocation composable status plus, when a fix is available, the
 * live distance to the configured work-location geofence.
 */
import { computed } from 'vue'
import { evaluateGeofence } from '../utils/geo.js'

const props = defineProps({
  requireGeolocation: { type: Boolean, default: false },
  position: { type: Object, default: null },           // { latitude, longitude, accuracy }
  status: { type: String, default: 'idle' },           // idle | locating | ready | error
  error: { type: String, default: '' },
  workLocation: { type: Object, default: null },        // { name, latitude, longitude, allowed_radius_meters }
})

const evalRes = computed(() =>
  props.position ? evaluateGeofence(props.position, props.workLocation) : null
)

const icon = computed(() => {
  if (props.status === 'locating') return '📡'
  if (props.status === 'error') return '🚫'
  if (!evalRes.value) return '📍'
  if (evalRes.value.ok) return '✅'
  if (evalRes.value.reason === 'low_accuracy') return '📶'
  return '📍'
})

const text = computed(() => {
  if (props.status === 'locating') return 'Đang xác định vị trí…'
  if (props.status === 'error') return props.error || 'Không có GPS'
  if (!evalRes.value) return 'Chưa có vị trí'
  const d = evalRes.value.distance
  if (d == null) return 'GPS sẵn sàng'
  return `${Math.round(d)} m từ ${props.workLocation?.name || 'văn phòng'}`
})

const badgeClass = computed(() => {
  if (props.status === 'error') return 'bg-red-500/10 text-red-500'
  if (props.status === 'locating') return 'bg-sky-500/10 text-sky-500'
  if (!evalRes.value) return 'bg-app-surface text-app-text-muted border border-app-border'
  return evalRes.value.ok
    ? 'bg-emerald-500/10 text-emerald-500'
    : 'bg-amber-500/10 text-amber-500'
})
</script>
