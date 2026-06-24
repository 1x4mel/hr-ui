<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🗓️"
      title="Gán ca làm việc"
      subtitle="Gán ca cho nhân viên theo khoảng thời gian"
    >
      <template #actions>
        <AppButton
          variant="primary"
          size="sm"
          @click="openNew"
        >
          ＋ Gán ca
        </AppButton>
      </template>
    </PageHeader>

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Filters -->
      <div class="flex items-center gap-2 flex-wrap">
        <input
          v-model="searchInput"
          type="search"
          placeholder="Tìm theo tên nhân viên…"
          class="flex-1 min-w-[160px] bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary placeholder:text-app-text-muted"
          @keyup.enter="applySearch"
        >
        <select
          v-model="statusFilter"
          class="bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary"
          @change="reload"
        >
          <option value="">
            Tất cả trạng thái
          </option>
          <option value="Active">
            Đang hoạt động
          </option>
          <option value="Inactive">
            Ngừng
          </option>
          <option value="Completed">
            Hoàn thành
          </option>
        </select>
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="loading"
          @click="reload"
        >
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
      </div>

      <!-- Summary tiles -->
      <div
        v-if="filtered.length || loading"
        class="grid grid-cols-3 gap-2"
      >
        <StatTile
          label="Tổng"
          :value="filtered.length"
        />
        <StatTile
          label="Đang gán"
          :value="countStatus('Active')"
        />
        <StatTile
          label="Đã kết thúc"
          :value="countStatus('Completed')"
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
        v-else-if="shiftAssignmentsError && !shiftAssignments.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ shiftAssignmentsError }}
      </p>

      <EmptyState
        v-else-if="!filtered.length"
        icon="🗓️"
        text="Chưa có ca nào được gán"
        subtext="Nhấn “Gán ca” để gán ca làm việc cho nhân viên (cần quyền HR Manager)."
      />

      <!-- Assignment list -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="a in filtered"
          :key="a.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-full bg-indigo-600/15 text-indigo-400 flex items-center justify-center text-sm font-black shrink-0">
              {{ initials(a.employee_name) }}
            </div>
            <div class="flex-1 min-w-0">
              <p class="text-sm font-semibold text-app-text-primary truncate">
                {{ a.employee_name }}
              </p>
              <p class="text-[11px] text-app-text-muted truncate">
                {{ a.shift_type }}
                <span class="ml-1">· {{ formatDate(a.start_date) }} → {{ a.end_date ? formatDate(a.end_date) : 'không giới hạn' }}</span>
              </p>
            </div>
            <span
              class="text-[9px] px-2 py-0.5 rounded-full border border-black/5"
              :class="statusBadge(a.status)"
            >
              {{ statusLabel(a.status) }}
            </span>
            <AppButton
              v-if="a.status === 'Active'"
              variant="ghost"
              size="sm"
              :loading="ending === a.name"
              @click="onEnd(a)"
            >
              Kết thúc
            </AppButton>
          </div>
        </li>
      </ul>
    </div>

    <!-- Create modal -->
    <ModalWrapper
      v-model="formOpen"
      size="md"
      :persistent="saving"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            Gán ca làm việc
          </h3>
          <p class="text-[11px] text-app-text-muted mt-0.5">
            Chọn nhân viên, ca và khoảng thời gian
          </p>
        </div>
      </template>

      <form
        class="px-6 pb-6 space-y-4"
        @submit.prevent="onSave"
      >
        <p
          v-if="formError"
          class="text-xs text-amber-500"
        >
          {{ formError }}
        </p>

        <Field label="Nhân viên">
          <SearchableSelect
            v-model="form.employee"
            :options="employeeOptions"
            placeholder="Tìm nhân viên…"
            required
          />
        </Field>

        <Field label="Ca làm việc">
          <select
            v-model="form.shift_type"
            required
            class="hr-input"
          >
            <option
              value=""
              disabled
            >
              — Chọn ca —
            </option>
            <option
              v-for="s in shiftTypes"
              :key="s.name"
              :value="s.name"
            >
              {{ s.name }}
            </option>
          </select>
        </Field>

        <div class="grid grid-cols-2 gap-3">
          <Field label="Ngày bắt đầu">
            <input
              v-model="form.start_date"
              type="date"
              required
              class="hr-input"
            >
          </Field>
          <Field label="Ngày kết thúc (tuỳ chọn)">
            <input
              v-model="form.end_date"
              type="date"
              class="hr-input"
            >
          </Field>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <AppButton
            variant="ghost"
            type="button"
            :disabled="saving"
            @click="closeForm"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="success"
            type="submit"
            :loading="saving"
          >
            {{ saving ? 'Đang lưu…' : 'Gán ca' }}
          </AppButton>
        </div>
      </form>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrShiftAssignmentView — HR "Gán ca làm việc" (Zero-Frappe plan §2.1 / G3).
 *
 * Lists Frappe Shift Assignment rows (submitted) and lets HR Manager assign a
 * shift to an employee over a date range, or end an active assignment. Backed
 * by gege_hr api.admin (list_shift_assignments / create_shift_assignment /
 * end_shift_assignment) + useAdmin employees/shiftTypes for the selectors.
 * Degrades gracefully on permission/backend-pending.
 */
import { ref, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import Field from '../components/Field.vue'
import SearchableSelect from '../components/SearchableSelect.vue'
import { useAdmin } from '../composables/useAdmin.js'
import { useNotify } from '../composables/useNotify.js'
import { formatDate, normalizeName } from '../utils/format.js'

const notify = useNotify()
const {
  employees, loadEmployees,
  shiftTypes, loadShiftTypes,
  shiftAssignments, shiftAssignmentsError, loading, saving,
  loadShiftAssignments, createShiftAssignment, endShiftAssignment,
} = useAdmin()

const searchInput = ref('')
const statusFilter = ref('')
const formOpen = ref(false)
const formError = ref('')
const ending = ref('')
const form = ref({ employee: '', shift_type: '', start_date: '', end_date: '' })

const employeeOptions = computed(() =>
  (employees.value || [])
    .filter(e => e.status === 'Active')
    .map(e => ({ value: e.name, label: e.employee_name, description: e.vn_employee_code || e.name }))
)

const filtered = computed(() => {
  const q = normalizeName(searchInput.value)
  return (shiftAssignments.value || []).filter(a => {
    if (statusFilter.value && a.status !== statusFilter.value) return false
    if (q && !normalizeName(a.employee_name || a.employee || '').includes(q)) return false
    return true
  })
})

function applySearch() { /* reactive computed handles it */ }

async function reload() {
  await Promise.all([
    loadShiftAssignments({ status: statusFilter.value }),
    loadEmployees().catch(() => {}),
    loadShiftTypes().catch(() => {}),
  ])
}

function countStatus(s) {
  return (shiftAssignments.value || []).filter(a => a.status === s).length
}

function statusBadge(s) {
  const v = String(s || '').toLowerCase()
  if (v === 'active') return 'bg-emerald-500/15 text-emerald-400'
  if (v === 'completed') return 'bg-gray-500/15 text-gray-400'
  return 'bg-amber-500/15 text-amber-500'
}
function statusLabel(s) {
  const v = String(s || '').toLowerCase()
  if (v === 'active') return 'Đang gán'
  if (v === 'completed') return 'Đã kết thúc'
  return s || '—'
}

function initials(name) {
  return (name || '?').trim().split(/\s+/).slice(-2).map(w => w[0]).join('').toUpperCase()
}

function openNew() {
  form.value = { employee: '', shift_type: '', start_date: '', end_date: '' }
  formError.value = ''
  formOpen.value = true
}

function closeForm() {
  formOpen.value = false
  formError.value = ''
}

async function onSave() {
  formError.value = ''
  if (!form.value.employee) { formError.value = 'Chọn nhân viên.'; return }
  if (!form.value.shift_type) { formError.value = 'Chọn ca làm việc.'; return }
  if (!form.value.start_date) { formError.value = 'Chọn ngày bắt đầu.'; return }
  if (form.value.end_date && form.value.end_date < form.value.start_date) {
    formError.value = 'Ngày kết thúc phải sau ngày bắt đầu.'
    return
  }
  try {
    await createShiftAssignment(form.value)
    notify.success('Đã gán ca làm việc')
    closeForm()
  } catch (err) {
    formError.value = err?.message || 'Không gán được ca làm việc.'
  }
}

async function onEnd(a) {
  ending.value = a.name
  try {
    const today = new Date().toISOString().slice(0, 10)
    await endShiftAssignment(a.name, today)
    notify.success('Đã kết thúc ca làm việc')
  } catch (err) {
    notify.error(err?.message || 'Không kết thúc được ca làm việc.')
  } finally {
    ending.value = ''
  }
}

onMounted(reload)
</script>
