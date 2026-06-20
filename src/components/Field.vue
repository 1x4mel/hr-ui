<template>
  <div class="min-w-0">
    <label class="block text-[11px] text-app-text-muted mb-1">{{ label }}</label>
    <slot />
  </div>
</template>

<script setup>
/**
 * Field — minimal labelled wrapper used by the HR admin CRUD forms
 * (Employees / Shifts). Keeps the admin form markup consistent without a
 * form library (plan v5 §2.2 "custom form validation, no library").
 */
defineProps({
  label: { type: String, required: true },
})
</script>
