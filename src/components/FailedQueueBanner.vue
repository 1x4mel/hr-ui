<template>
  <Transition name="banner">
    <div
      v-if="visible"
      class="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3 mb-3"
    >
      <div class="flex items-start gap-3">
        <span class="text-xl leading-none mt-0.5">{{ syncing ? '🔄' : '⚠️' }}</span>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-amber-500">
            {{ syncing ? `Đang đồng bộ ${count} lượt chấm công…` : `${count} lượt chấm công đang chờ đồng bộ` }}
          </p>
          <p class="text-xs text-app-text-secondary mt-0.5">
            Sẽ tự gửi khi có mạng trở lại. Nhấn đồng bộ để thử ngay.
          </p>
        </div>
        <button
          type="button"
          :disabled="syncing"
          class="text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-xl bg-amber-500 text-white disabled:opacity-50 active:scale-95 transition"
          @click="$emit('sync')"
        >
          Đồng bộ
        </button>
      </div>
    </div>
  </Transition>
</template>

<script setup>
/**
 * FailedQueueBanner — surfaces check-in attempts stuck in the offline
 * IndexedDB queue (plan v5 §18.9). Shown only when there are pending/rejected
 * attempts; emits `sync` so the view can call useCheckIn.syncQueue().
 */
import { computed } from 'vue'

const props = defineProps({
  count: { type: Number, default: 0 },
  syncing: { type: Boolean, default: false },
})

defineEmits(['sync'])

const visible = computed(() => props.count > 0)
</script>

<style scoped>
.banner-enter-active,
.banner-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.banner-enter-from,
.banner-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
