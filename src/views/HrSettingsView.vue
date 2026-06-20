<template>
  <div class="flex flex-col min-h-full">
    <PageHeader icon="⚙️" title="Cài đặt" subtitle="Cài đặt hệ thống HR">
      <template #actions>
        <AppButton variant="ghost" size="sm" :loading="reloading" @click="reloadMetadata">
          <span class="mr-1">♻️</span>Tải lại metadata
        </AppButton>
      </template>
    </PageHeader>

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <p class="text-xs text-app-text-muted">
        Master catalogs định nghĩa tham số chấm công & lương. Khi tạo/sửa master trong Frappe, nhấn “Tải lại metadata” để bộ nhớ đệm portal cập nhật ngay (chu kỳ tự động: 10 phút).
      </p>

      <!-- Summary tiles -->
      <div v-if="hasCatalogs || loading" class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatTile
          v-for="dt in CATALOG_DOCTYPES"
          :key="dt"
          :label="catalogLabel(dt)"
          :value="(catalogs[dt] || []).length"
        />
      </div>

      <!-- States -->
      <div v-if="loading" class="flex justify-center py-10"><LoadingSpinner /></div>

      <p v-else-if="allEmpty && !loading" class="text-xs text-amber-500 text-center px-4 py-2">
        Không tải được master catalogs (các DocType gege_hr chưa sẵn sàng hoặc bạn không có quyền).
      </p>

      <!-- Catalog cards -->
      <section
        v-for="dt in CATALOG_DOCTYPES"
        :key="`c-${dt}`"
        class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
      >
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-app-text-primary">{{ catalogLabel(dt) }}</h3>
          <span class="text-[11px] text-app-text-muted">{{ (catalogs[dt] || []).length }} mục</span>
        </div>
        <p v-if="catalogsError[dt]" class="mt-1 text-[11px] text-amber-500">{{ catalogsError[dt] }}</p>
        <ul v-else-if="(catalogs[dt] || []).length" class="mt-2 flex flex-wrap gap-1.5">
          <li
            v-for="item in catalogs[dt]"
            :key="item.name"
            class="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
          >{{ item.name }}</li>
        </ul>
        <p v-else class="mt-2 text-[11px] text-app-text-muted">Chưa có mục nào.</p>
      </section>
    </div>
  </div>
</template>

<script setup>
/**
 * HrSettingsView — HR Manager "Cài đặt" (plan v5 §11 /hr/settings, §8.4).
 *
 * Browser for the gege_hr master catalogs (VN Work Location, VN Attendance
 * Policy, Leave Type, Holiday List) + the manual "Tải lại metadata" action
 * that force-invalidates the useHrMetadata cache (plan §8.4 — the auto TTL
 * is 10 min; HR can force a refresh after editing a master). Backed by
 * useAdmin (getList per DocType) + useHrMetadata. Degrades gracefully.
 */
import { ref, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import { useAdmin } from '../composables/useAdmin.js'
import { useHrMetadata } from '../composables/useHrMetadata.js'
import { useNotify } from '../composables/useNotify.js'

const notify = useNotify()
const { catalogs, catalogsError, CATALOG_DOCTYPES, loading, loadCatalogs } = useAdmin()
const { fetchMetadata } = useHrMetadata()

const reloading = ref(false)

const hasCatalogs = computed(() => CATALOG_DOCTYPES.some(dt => (catalogs.value[dt] || []).length))
const allEmpty = computed(() => CATALOG_DOCTYPES.every(dt => !(catalogs.value[dt] || []).length))

const LABELS = {
  'VN Work Location': 'Địa điểm làm việc',
  'VN Attendance Policy': 'Chính sách chấm công',
  'Leave Type': 'Loại nghỉ phép',
  'Holiday List': 'Danh sách ngày lễ',
}
function catalogLabel(dt) { return LABELS[dt] || dt }

async function reloadMetadata() {
  reloading.value = true
  try {
    await fetchMetadata(true)
    await loadCatalogs()
    notify.success('Đã làm mới metadata')
  } catch {
    notify.error('Không làm mới được metadata')
  } finally {
    reloading.value = false
  }
}

onMounted(loadCatalogs)
</script>
