<template>
  <button
    type="button"
    :disabled="!canAct"
    :class="[
      'w-full h-14 sm:h-16 rounded-2xl text-base sm:text-lg font-extrabold uppercase tracking-wider',
      'flex items-center justify-center gap-2 select-none transition-all duration-200',
      canAct ? 'active:scale-[0.98] ' + activeColor : '',
      !canAct ? disabledColor + ' cursor-not-allowed' : '',
      animation === 'pulse' && canAct ? 'animate-pulse' : '',
      animation === 'spin' ? '' : '',
    ]"
    @click="$emit('tap')"
  >
    <span
      v-if="animation === 'spin'"
      class="w-5 h-5 border-2 border-current/40 border-t-current rounded-full animate-spin"
    />
    <span
      v-else-if="icon"
      class="text-xl leading-none"
    >{{ icon }}</span>
    <span>{{ label }}</span>
  </button>
</template>

<script setup>
/**
 * CheckInButton — the 12-state check-in/out button (plan v5 §8.6).
 *
 * Presentation (label / color / enabled / animation) is driven entirely by
 * CHECKIN_STATE_META keyed off the backend `button_state`. Only the two
 * actionable states (CAN_CHECK_IN, CAN_CHECK_OUT) emit a usable tap.
 */
import { computed } from 'vue'
import { CHECKIN_STATE_META } from '../utils/constants.js'

const props = defineProps({
  state: { type: String, required: true },
  submitting: { type: Boolean, default: false },
})

defineEmits(['tap'])

const meta = computed(() => CHECKIN_STATE_META[props.state] || CHECKIN_STATE_META.NO_SHIFT_TODAY)

const label = computed(() => meta.value.label)
const animation = computed(() => meta.value.animation)
const canAct = computed(() => !!meta.value.enabled && !props.submitting)

const activeColors = {
  emerald: 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-lg shadow-emerald-600/30',
  indigo: 'bg-indigo-600 text-white hover:bg-indigo-500 shadow-lg shadow-indigo-600/30',
  sky: 'bg-sky-600 text-white hover:bg-sky-500 shadow-lg shadow-sky-600/30',
}

const disabledColors = {
  emerald: 'bg-emerald-500/10 text-emerald-500',
  indigo: 'bg-indigo-500/10 text-indigo-400',
  sky: 'bg-sky-500/10 text-sky-500',
  amber: 'bg-amber-500/10 text-amber-500',
  red: 'bg-red-500/10 text-red-500',
  gray: 'bg-app-surface text-app-text-muted border border-app-border',
}

const activeColor = computed(() => activeColors[meta.value.color] || activeColors.emerald)
const disabledColor = computed(() => disabledColors[meta.value.color] || disabledColors.gray)

const icon = computed(() => {
  switch (props.state) {
    case 'CAN_CHECK_IN': return '⬇️'
    case 'CAN_CHECK_OUT': return '⬆️'
    case 'CHECKED_IN': return '✅'
    case 'CHECKED_OUT': return '✅'
    case 'MISSING_CHECKOUT': return '⚠️'
    case 'OUTSIDE_GEOFENCE': return '📍'
    case 'GPS_LOW_ACCURACY': return '📶'
    case 'LOCKED_PERIOD': return '🔒'
    case 'PENDING_SYNC': return '🔄'
    case 'NO_SHIFT_TODAY': return '🛌'
    case 'BEFORE_CHECKIN_WINDOW': return '⏳'
    default: return ''
  }
})
</script>
