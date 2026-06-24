<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="📜"
      title="Nhật ký kiểm toán"
      subtitle="Lịch sử thao tác trên các luồng nhạy cảm"
    />

    <div class="mt-4 flex-1 max-w-5xl mx-auto w-full space-y-4">
      <!-- Filters -->
      <div class="space-y-2">
        <div class="flex items-center gap-2 flex-wrap">
          <!-- Category -->
          <select
            v-model="filter.category"
            class="bg-app-surface border border-app-border rounded-xl px-3 py-1.5 text-xs text-app-text-primary"
            @change="reload"
          >
            <option value="">
              Tất cả nhóm
            </option>
            <option
              v-for="cat in categoryNames"
              :key="cat"
              :value="cat"
            >
              {{ categoryLabel(cat) }}
            </option>
          </select>

          <!-- Type -->
          <select
            v-model="filter.audit_type"
            class="bg-app-surface border border-app-border rounded-xl px-3 py-1.5 text-xs text-app-text-primary"
            :disabled="!typeOptions.length"
            @change="reload"
          >
            <option value="">
              Tất cả loại
            </option>
            <option
              v-for="t in typeOptions"
              :key="t"
              :value="t"
            >
              {{ t }}
            </option>
          </select>

          <!-- Employee -->
          <input
            v-model.trim="filter.employee"
            placeholder="Mã nhân viên"
            class="bg-app-surface border border-app-border rounded-xl px-3 py-1.5 text-xs text-app-text-primary w-32"
            @keyup.enter="reload"
          >

          <div class="ml-auto flex items-center gap-2">
            <button
              v-if="dateRangeActive"
              type="button"
              class="text-[11px] text-app-text-muted hover:text-app-text-primary"
              @click="clearDateRange"
            >
              ✕ xóa ngày
            </button>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="!events.length || exporting"
              :title="events.length ? 'Xuất danh sách hiện tại ra Excel' : 'Không có dữ liệu để xuất'"
              @click="onExport"
            >
              <span class="mr-1">📊</span>{{ exporting ? 'Đang xuất…' : 'Xuất Excel' }}
            </AppButton>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loading"
              @click="reload"
            >
              <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
            </AppButton>
          </div>
        </div>

        <!-- Date window -->
        <div class="flex items-center gap-2 flex-wrap">
          <label class="text-[11px] text-app-text-muted">Từ</label>
          <input
            v-model="filter.from_date"
            type="date"
            class="bg-app-surface border border-app-border rounded-xl px-3 py-1.5 text-xs text-app-text-primary"
            @change="reload"
          >
          <label class="text-[11px] text-app-text-muted">Đến</label>
          <input
            v-model="filter.to_date"
            type="date"
            class="bg-app-surface border border-app-border rounded-xl px-3 py-1.5 text-xs text-app-text-primary"
            @change="reload"
          >
        </div>
      </div>

      <!-- Summary tiles -->
      <div
        v-if="events.length || loading"
        class="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        <StatTile
          label="Tổng sự kiện"
          :value="events.length"
        />
        <StatTile
          label="Diễn ra hôm nay"
          :value="countToday"
        />
        <StatTile
          label="Nhân viên"
          :value="distinctEmployees"
        />
        <StatTile
          label="Người thao tác"
          :value="distinctActors"
        />
      </div>

      <!-- States -->
      <div
        v-if="loading"
        class="flex justify-center py-10"
      >
        <LoadingSpinner />
      </div>

      <p
        v-else-if="error && !events.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ error }}
      </p>

      <EmptyState
        v-else-if="unavailable"
        icon="🔧"
        text="Tính năng chưa khả dụng"
        subtext="Nhật ký kiểm toán cần module gege_hr (VN Audit Event) được cài đặt và quyền HR."
      />

      <EmptyState
        v-else-if="!events.length"
        icon="📭"
        text="Chưa có sự kiện kiểm toán"
        subtext="Các thao tác duyệt/tạo/hủy trên leave, tăng ca, ứng lương, chốt kỳ… sẽ được ghi tại đây."
      />

      <!-- Event list -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="ev in events"
          :key="ev.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3 cursor-pointer hover:border-indigo-500/40 transition-colors"
          @click="openDetail(ev)"
        >
          <div class="flex items-start gap-3">
            <span class="mt-0.5 text-lg shrink-0">{{ typeIcon(ev.audit_type) }}</span>
            <div class="flex-1 min-w-0">
              <p class="text-sm font-semibold text-app-text-primary truncate">
                {{ ev.audit_type || 'Sự kiện' }}
              </p>
              <p class="text-[11px] text-app-text-muted">
                <span
                  v-if="ev.description"
                  class="truncate inline-block max-w-full align-bottom"
                >{{ ev.description }} · </span>
                <span>{{ ev.actor || '—' }}</span>
                <span v-if="ev.work_date"> · {{ formatDate(ev.work_date) }}</span>
              </p>
              <p class="text-[11px] text-app-text-muted">
                <span v-if="ev.employee">NV: {{ ev.employee }}</span>
                <span
                  v-if="ev.reference_name"
                  class="ml-2"
                >↪ {{ ev.reference_doctype }} {{ ev.reference_name }}</span>
              </p>
            </div>
            <span class="text-[11px] text-app-text-muted shrink-0 whitespace-nowrap">
              {{ formatTimeAgo(ev.created_at) }}
            </span>
          </div>
        </li>
      </ul>
    </div>

    <!-- Detail dialog -->
    <ModalWrapper
      v-model="detailOpen"
      size="md"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            {{ detailTarget ? detailTarget.audit_type : '' }}
          </h3>
          <p
            v-if="detailTarget"
            class="text-[11px] text-app-text-muted mt-0.5"
          >
            {{ detailTarget.description || '' }}
          </p>
        </div>
      </template>
      <div
        v-if="detailTarget"
        class="px-6 pb-6 space-y-2"
      >
        <CopyRow
          v-if="detailTarget.name"
          label="Mã"
          :value="detailTarget.name"
        />
        <CopyRow
          v-if="detailTarget.actor"
          label="Người thao tác"
          :value="detailActorLabel"
        />
        <CopyRow
          v-if="detailTarget.actor_ip"
          label="Địa chỉ IP"
          :value="detailTarget.actor_ip"
        />
        <CopyRow
          v-if="detailTarget.company"
          label="Công ty"
          :value="detailTarget.company"
        />
        <CopyRow
          v-if="detailTarget.employee"
          label="Nhân viên"
          :value="detailTarget.employee"
        />
        <CopyRow
          v-if="detailTarget.work_date"
          label="Ngày công"
          :value="formatDate(detailTarget.work_date)"
        />
        <CopyRow
          v-if="detailTarget.reference_name"
          label="Đối tượng"
          :value="`${detailTarget.reference_doctype || ''} ${detailTarget.reference_name}`.trim()"
        />
        <CopyRow
          v-if="detailTarget.created_at"
          label="Thời gian"
          :value="formatDateTime(detailTarget.created_at)"
        />
        <div v-if="hasChanges">
          <label class="block text-xs text-app-text-muted mb-1 pt-2">Giá trị thay đổi</label>
          <div class="grid grid-cols-2 gap-2">
            <div class="bg-app-bg rounded-xl border border-app-border p-2">
              <p class="text-[10px] text-app-text-muted mb-0.5">
                Cũ
              </p>
              <pre class="text-[11px] text-app-text-secondary whitespace-pre-wrap break-words">{{ formatValue(detailTarget.old_value) }}</pre>
            </div>
            <div class="bg-app-bg rounded-xl border border-app-border p-2">
              <p class="text-[10px] text-app-text-muted mb-0.5">
                Mới
              </p>
              <pre class="text-[11px] text-app-text-secondary whitespace-pre-wrap break-words">{{ formatValue(detailTarget.new_value) }}</pre>
            </div>
          </div>
        </div>
        <div class="flex justify-end pt-2">
          <AppButton
            variant="ghost"
            type="button"
            @click="closeDetail"
          >
            Đóng
          </AppButton>
        </div>
      </div>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrAuditView — HR admin "Nhật ký kiểm toán" (plan v5 §13.5 / doctype-design §26).
 *
 * Read-only browser for VN Audit Event rows, with category / type / employee /
 * date-window filters and a detail dialog showing the old/new value diff.
 * Degrades gracefully when the gege_hr audit backend is not shipped yet.
 */
import { ref, computed, onMounted, watch } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatTile from '../components/StatTile.vue'
import AppButton from '../components/AppButton.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import CopyRow from '../components/CopyRow.vue'
import { useAudit } from '../composables/useAudit.js'
import { useNotify } from '../composables/useNotify.js'
import { formatDate, formatTimeAgo } from '../utils/format.js'

const notify = useNotify()

const {
  events,
  loading,
  error,
  unavailable,
  categories,
  allTypes,
  categoriesUnavailable,
  loadEvents,
  loadCategories,
} = useAudit()

const filter = ref({
  category: '',
  audit_type: '',
  employee: '',
  from_date: '',
  to_date: '',
})

const CATEGORY_LABELS = {
  Attendance: 'Chấm công',
  Leave: 'Nghỉ phép',
  Overtime: 'Tăng ca',
  Correction: 'Điều chỉnh',
  Advance: 'Ứng lương',
  Payroll: 'Lương',
  Lock: 'Khóa kỳ',
  Manual: 'Thủ công',
  System: 'Hệ thống',
}

function categoryLabel(cat) {
  return CATEGORY_LABELS[cat] || cat
}

const categoryNames = computed(() => {
  const keys = categories.value && Object.keys(categories.value)
  if (keys && keys.length) return keys
  return categoriesUnavailable.value ? [] : Object.keys(CATEGORY_LABELS)
})

/** Type options follow the chosen category; empty category → all types. */
const typeOptions = computed(() => {
  const cats = categories.value || {}
  if (filter.value.category && Array.isArray(cats[filter.value.category])) {
    return cats[filter.value.category]
  }
  return allTypes.value || []
})

const dateRangeActive = computed(() => Boolean(filter.value.from_date || filter.value.to_date))

function clearDateRange() {
  filter.value.from_date = ''
  filter.value.to_date = ''
  reload()
}

const countToday = computed(() => {
  const today = new Date().toISOString().slice(0, 10)
  return events.value.filter(e => String(e.created_at || '').slice(0, 10) === today).length
})
const distinctEmployees = computed(() => new Set(events.value.map(e => e.employee).filter(Boolean)).size)
const distinctActors = computed(() => new Set(events.value.map(e => e.actor).filter(Boolean)).size)

const TYPE_ICONS = {
  Leave: '🏖️',
  OT: '⏰',
  Correction: '🛠️',
  Advance: '💵',
  Payroll: '🧾',
  Monthly: '🔒',
  Work: '🔄',
  Manual: '✏️',
}
function typeIcon(auditType) {
  const t = String(auditType || '')
  const hit = Object.keys(TYPE_ICONS).find(k => t.includes(k))
  return hit ? TYPE_ICONS[hit] : '📜'
}

async function reload() {
  await loadEvents({
    category: filter.value.category,
    audit_type: filter.value.audit_type,
    employee: filter.value.employee,
    from_date: filter.value.from_date,
    to_date: filter.value.to_date,
    limit: 200,
  })
}

// Excel export -----------------------------------------------------------------
const exporting = ref(false)

/** Flatten a JSON-ish value (old/new) into a single exportable cell string. */
function flattenValue(v) {
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'object') {
    try { return JSON.stringify(v) } catch { return String(v) }
  }
  if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) {
    try { return JSON.stringify(JSON.parse(v)) } catch { return v }
  }
  return String(v)
}

/** Resolve the coarse category label for an audit_type from the categories map. */
function categoryOf(auditType) {
  const cats = categories.value || {}
  for (const [cat, types] of Object.entries(cats)) {
    if (Array.isArray(types) && types.includes(auditType)) return categoryLabel(cat)
  }
  return ''
}

function stamp() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

async function onExport() {
  if (!events.value.length) return
  exporting.value = true
  try {
    const { exportToExcel } = await import('../utils/excelExport.js')
    await exportToExcel(
      events.value,
      [
        { header: 'Mã', key: 'name' },
        { header: 'Loại sự kiện', key: 'audit_type' },
        { header: 'Nhóm', key: 'audit_type', format: t => categoryOf(t) },
        { header: 'Công ty', key: 'company' },
        { header: 'Nhân viên', key: 'employee' },
        { header: 'Ngày công', key: 'work_date', format: formatDate },
        { header: 'Người thao tác', key: 'actor' },
        { header: 'Địa chỉ IP', key: 'actor_ip' },
        { header: 'Loại đối tượng', key: 'reference_doctype' },
        { header: 'Mã đối tượng', key: 'reference_name' },
        { header: 'Mô tả', key: 'description' },
        { header: 'Giá trị cũ', key: 'old_value', format: flattenValue },
        { header: 'Giá trị mới', key: 'new_value', format: flattenValue },
        { header: 'Thời gian', key: 'created_at', format: v => formatDateTime(v) },
        { header: 'Người tạo', key: 'owner' },
      ],
      `nhat-ky-kiem-toan-${stamp()}`,
      { sheetName: 'Kiểm toán' },
    )
    notify.success('Đã xuất file Excel.')
  } catch {
    notify.error('Xuất Excel thất bại.')
  } finally {
    exporting.value = false
  }
}

// When a category is chosen, narrow the type list and clear an invalid type.
watch(() => filter.value.category, () => {
  if (filter.value.audit_type && !typeOptions.value.includes(filter.value.audit_type)) {
    filter.value.audit_type = ''
  }
})

// Detail dialog ----------------------------------------------------------------
const detailOpen = ref(false)
const detailTarget = ref(null)

const hasChanges = computed(() => {
  const t = detailTarget.value
  if (!t) return false
  return Boolean(t.old_value || t.new_value)
})
const detailActorLabel = computed(() => {
  const t = detailTarget.value
  if (!t) return ''
  const ip = t.actor_ip ? ` (${t.actor_ip})` : ''
  return `${t.actor || ''}${ip}`.trim()
})

function openDetail(ev) {
  detailTarget.value = ev
  detailOpen.value = true
}
function closeDetail() {
  detailOpen.value = false
  detailTarget.value = null
}

function formatDateTime(d) {
  if (!d) return ''
  const dt = (typeof d === 'string' && !d.includes('Z') && !d.includes('+')) ? d + '+07:00' : d
  const date = new Date(dt)
  if (Number.isNaN(date.getTime())) return String(d)
  return date.toLocaleString('vi-VN')
}

function formatValue(v) {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'object') {
    try { return JSON.stringify(v, null, 2) } catch { return String(v) }
  }
  // Stored as a JSON string already → pretty-print when parseable.
  if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) {
    try { return JSON.stringify(JSON.parse(v), null, 2) } catch { return v }
  }
  return String(v)
}

onMounted(async () => {
  await Promise.all([loadCategories(), reload()])
})
</script>
