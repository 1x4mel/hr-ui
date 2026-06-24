<template>
  <div class="h-full flex items-center justify-center">
    <EmptyState
      icon="🚫"
      text="404 — Không tìm thấy trang"
      subtext="Trang bạn tìm không tồn tại hoặc bạn không có quyền truy cập."
    />
  </div>
</template>

<script setup>
import EmptyState from '../components/EmptyState.vue'
</script>
