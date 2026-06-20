<template>
  <div>
    <PageHeader icon="👥" title="Team hôm nay" subtitle="Tình trạng chấm công team hôm nay" />
    <EmptyState icon="👥" text="Team hôm nay" subtext="Sắp có — đang chờ backend gege_hr." />
  </div>
</template>

<script setup>
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
</script>
