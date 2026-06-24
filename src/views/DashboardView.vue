<template>
  <div>
    <PageHeader
      icon="📊"
      title="Tổng quan"
      subtitle="Trang tổng quan theo vai trò"
    />
    <EmptyState
      icon="📊"
      text="Tổng quan"
      subtext="Sắp có — đang chờ backend gege_hr."
    />
  </div>
</template>

<script setup>
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
</script>
