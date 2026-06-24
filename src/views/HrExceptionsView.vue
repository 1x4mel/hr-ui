<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="⚠️"
      title="Lỗi công"
      subtitle="Xử lý các ngoại lệ chấm công"
    />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Filters -->
      <div class="flex items-center gap-2 flex-wrap">
        <div class="flex items-center gap-1 flex-wrap">
          <button
            v-for="opt in EXCEPTION_STATUS_OPTIONS"
            :key="opt.value"
            type="button"
            class="text-[11px] px-3 py-1.5 rounded-full border transition-colors"
            :class="statusFilter === opt.value
              ? 'bg-indigo-600 text-white border-indigo-600'
              : 'bg-app-surface text-app-text-secondary border-app-border hover:border-indigo-500/40'"
            @click="setStatusFilter(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
        <AppButton
          variant="ghost"
          size="sm"
          class="ml-auto"
          :disabled="loading"
          @click="reload"
        >
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
      </div>

      <!-- Summary tiles -->
      <div
        v-if="exceptions.length || loading"
        class="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        <StatTile
          label="Tổng"
          :value="exceptions.length"
        />
        <StatTile
          label="Đang mở"
          :value="countBy('Open') + countBy('In Progress')"
        />
        <StatTile
          label="Leo thang"
          :value="countBy('Escalated')"
        />
        <StatTile
          label="Đã xử lý"
          :value="countBy('Resolved') + countBy('Ignored')"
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
        v-else-if="error && !exceptions.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ error }}
      </p>

      <EmptyState
        v-else-if="!exceptions.length"
        icon="✅"
        text="Không có lỗi công"
        subtext="Các ngoại lệ chấm công (OT quá mức, thiếu log, GPS sai…) sẽ xuất hiện tại đây."
      />

      <!-- Exception list -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="exc in sortedExceptions"
          :key="exc.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-start gap-3">
            <span
              class="mt-0.5 text-[9px] px-2 py-0.5 rounded-full shrink-0 border border-black/5"
              :class="exceptionSeverityBadge(exc.severity)"
            >{{ exc.severity || 'Medium' }}</span>
            <div class="flex-1 min-w-0">
              <p class="text-sm font-semibold text-app-text-primary truncate">
                {{ exc.employee_name || exc.employee }}
              </p>
              <p class="text-[11px] text-app-text-muted">
                {{ exceptionTypeLabel(exc.exception_type) }}
                · {{ weekdayLabel(exc.work_date) }} {{ formatDate(exc.work_date) }}
              </p>
              <p
                v-if="exc.description"
                class="text-xs text-app-text-secondary mt-1 line-clamp-2"
              >
                {{ exc.description }}
              </p>
            </div>
            <StatusBadge :status="exc.status" />
          </div>

          <div class="mt-2 flex items-center gap-2 flex-wrap">
            <span
              v-if="exc.assigned_to"
              class="text-[11px] text-app-text-muted"
            >
              Phụ trách: {{ exc.assigned_to }}
            </span>
            <div class="ml-auto flex gap-2">
              <AppButton
                v-if="exceptionIsResolvable(exc)"
                variant="primary"
                size="sm"
                :disabled="resolving"
                @click="openResolve(exc)"
              >
                {{ resolving ? 'Đang xử lý…' : '🛠️ Xử lý' }}
              </AppButton>
              <span
                v-else
                class="text-[11px] text-app-text-muted"
              >
                <span v-if="exc.resolved_by">đã xử lý bởi {{ exc.resolved_by }}</span>
              </span>
            </div>
          </div>
        </li>
      </ul>
    </div>

    <!-- Resolve dialog -->
    <ModalWrapper
      v-model="resolveOpen"
      size="md"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            Xử lý lỗi công
          </h3>
          <p
            v-if="resolveTarget"
            class="text-[11px] text-app-text-muted mt-0.5"
          >
            {{ resolveTarget.employee_name || resolveTarget.employee }} —
            {{ exceptionTypeLabel(resolveTarget.exception_type) }}
          </p>
        </div>
      </template>
      <form
        class="space-y-3 px-6 pb-6"
        @submit.prevent="onResolve"
      >
        <div>
          <label class="block text-xs text-app-text-muted mb-1">Trạng thái kết quả</label>
          <div class="flex gap-2">
            <button
              v-for="opt in resolveStatuses"
              :key="opt.value"
              type="button"
              class="flex-1 text-[11px] px-3 py-2 rounded-xl border transition-colors"
              :class="resolveForm.status === opt.value
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-app-surface text-app-text-secondary border-app-border'"
              @click="resolveForm.status = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>
        <div>
          <label class="block text-xs text-app-text-muted mb-1">Cách xử lý</label>
          <select
            v-model="resolveForm.resolution_type"
            class="w-full bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary"
          >
            <option
              v-for="opt in EXCEPTION_RESOLUTION_OPTIONS"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </option>
          </select>
        </div>
        <div>
          <label class="block text-xs text-app-text-muted mb-1">Ghi chú xử lý</label>
          <textarea
            v-model="resolveForm.resolution_note"
            rows="3"
            placeholder="Mô tả cách xử lý / lý do bỏ qua…"
            class="w-full bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary resize-none"
          />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <AppButton
            variant="ghost"
            type="button"
            @click="closeResolve"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="primary"
            type="submit"
            :disabled="resolving"
          >
            {{ resolving ? 'Đang lưu…' : 'Lưu xử lý' }}
          </AppButton>
        </div>
      </form>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrExceptionsView — HR admin "Lỗi công" (plan v5 §2.6.7 / doctype-design §11).
 *
 * Lists VN Attendance Exception rows with status filter chips, severity and
 * type. HR/Manager can resolve / ignore / advance an open exception via a
 * resolution dialog (resolution_type + note + target status). Degrades
 * gracefully when the gege_hr exception backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import { useAttendanceClosing } from '../composables/useAttendanceClosing.js'
import { useNotify } from '../composables/useNotify.js'
import { formatDate } from '../utils/format.js'
import {
  exceptionTypeLabel,
  exceptionSeverityBadge,
  exceptionIsResolvable,
  EXCEPTION_STATUS_OPTIONS,
  EXCEPTION_RESOLUTION_OPTIONS,
  weekdayLabel,
} from '../utils/hrStatus.js'

const notify = useNotify()
const {
  exceptions,
  loadingExceptions: loading,
  exceptionsError: error,
  resolving,
  loadExceptions,
  resolve,
} = useAttendanceClosing()

const statusFilter = ref('')

const resolveStatuses = [
  { value: 'Resolved', label: 'Đã xử lý' },
  { value: 'Ignored', label: 'Bỏ qua' },
  { value: 'In Progress', label: 'Đang xử lý' },
]

function countBy(status) {
  return exceptions.value.filter(e =>
    String(e.status || '').toLowerCase() === status.toLowerCase(),
  ).length
}

// Most urgent first: Open/In Progress/Escalated before Resolved/Ignored.
const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 }
const sortedExceptions = computed(() =>
  [...exceptions.value].sort((a, b) => {
    const ra = SEVERITY_RANK[String(a.severity || '').toLowerCase()] ?? 9
    const rb = SEVERITY_RANK[String(b.severity || '').toLowerCase()] ?? 9
    if (ra !== rb) return ra - rb
    return String(b.work_date || '').localeCompare(String(a.work_date || ''))
  }),
)

function setStatusFilter(value) {
  statusFilter.value = value
  reload()
}

async function reload() {
  try {
    await loadExceptions({ status: statusFilter.value })
  } catch {
    /* error surfaced via exceptionsError */
  }
}

// Resolve dialog ----------------------------------------------------------
const resolveOpen = ref(false)
const resolveTarget = ref(null)
const resolveForm = ref({ status: 'Resolved', resolution_type: 'Manual Override', resolution_note: '' })

function openResolve(exc) {
  resolveTarget.value = exc
  resolveForm.value = {
    status: 'Resolved',
    resolution_type: 'Manual Override',
    resolution_note: '',
  }
  resolveOpen.value = true
}
function closeResolve() {
  resolveOpen.value = false
  resolveTarget.value = null
}

async function onResolve() {
  const target = resolveTarget.value
  if (!target) return
  try {
    const res = await resolve({
      name: target.name,
      status: resolveForm.value.status,
      resolution_type: resolveForm.value.resolution_type,
      resolution_note: resolveForm.value.resolution_note,
    })
    notify.success((res && res.message) || 'Đã xử lý lỗi công.')
    closeResolve()
  } catch (err) {
    notify.error(err?.message || 'Không xử lý được lỗi công.')
  }
}

onMounted(reload)
</script>
