<template>
  <div class="bg-app-surface border border-app-border rounded-2xl px-2 py-2.5 text-center">
    <div class="text-base leading-none mb-1">
      {{ icon }}
    </div>
    <p class="text-base font-black text-app-text-primary leading-none font-mono">
      {{ value }}
    </p>
    <p class="text-[9px] text-app-text-muted uppercase tracking-wide mt-1">
      {{ label }}
    </p>
  </div>
</template>

<script setup>
/**
 * StatTile — compact stat tile for monthly summaries (integer counts / hour
 * labels), distinct from SummaryCard which is currency-formatted.
 */
defineProps({
  icon: { type: String, default: '' },
  label: { type: String, required: true },
  value: { type: [String, Number], default: 0 },
})
</script>
