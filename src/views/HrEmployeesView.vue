<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🧑‍💼"
      title="Nhân viên"
      subtitle="Quản lý nhân viên"
    >
      <template #actions>
        <AppButton
          variant="primary"
          size="sm"
          @click="onboardingOpen = true"
        >
          ＋ Thêm nhân viên
        </AppButton>
      </template>
    </PageHeader>

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Filters -->
      <div class="flex items-center gap-2 flex-wrap">
        <input
          v-model="searchInput"
          type="search"
          placeholder="Tìm theo tên…"
          class="flex-1 min-w-[160px] bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary placeholder:text-app-text-muted"
          @keyup.enter="applySearch"
        >
        <select
          v-model="statusFilter"
          class="bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary"
          @change="reload"
        >
          <option
            v-for="opt in EMPLOYEE_STATUS_OPTIONS"
            :key="opt.value"
            :value="opt.value"
          >
            {{ opt.label }}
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
        v-if="employees.length || loading"
        class="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        <StatTile
          label="Tổng"
          :value="employees.length"
        />
        <StatTile
          label="Đang làm"
          :value="countByStatus('Active')"
        />
        <StatTile
          label="Ngừng"
          :value="countByStatus('Inactive')"
        />
        <StatTile
          label="Đã nghỉ"
          :value="countByStatus('Left')"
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
        v-else-if="error && !employees.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ error }}
      </p>

      <EmptyState
        v-else-if="!employees.length"
        icon="🧑‍💼"
        text="Không có nhân viên"
        subtext="Chưa có dữ liệu nhân viên hoặc bạn không có quyền truy cập."
      />

      <!-- Employee list -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="emp in employees"
          :key="emp.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3 cursor-pointer hover:border-indigo-500/40 transition-colors"
          @click="openDetail(emp)"
        >
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-full bg-indigo-600/15 text-indigo-400 flex items-center justify-center text-sm font-black shrink-0">
              {{ initials(emp.employee_name) }}
            </div>
            <div class="flex-1 min-w-0">
              <p class="text-sm font-semibold text-app-text-primary truncate">
                {{ emp.employee_name }}
              </p>
              <p class="text-[11px] text-app-text-muted truncate">
                {{ [emp.vn_employee_code || emp.name, emp.designation, emp.department].filter(Boolean).join(' · ') }}
              </p>
            </div>
            <span
              class="text-[9px] px-2 py-0.5 rounded-full border border-black/5"
              :class="employeeStatusBadge(emp.status)"
            >
              {{ employeeStatusLabel(emp.status) }}
            </span>
          </div>
        </li>
      </ul>
    </div>

    <!-- Detail / Edit modal -->
    <ModalWrapper
      v-model="detailOpen"
      size="lg"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3 flex items-start gap-3">
          <div class="w-12 h-12 rounded-full bg-indigo-600/15 text-indigo-400 flex items-center justify-center text-base font-black shrink-0">
            {{ active ? initials(active.employee_name) : '?' }}
          </div>
          <div class="flex-1 min-w-0">
            <h3 class="text-sm font-bold text-app-text-primary truncate">
              {{ active?.employee_name }}
            </h3>
            <p class="text-[11px] text-app-text-muted truncate">
              {{ [active?.vn_employee_code || active?.name, active?.designation].filter(Boolean).join(' · ') }}
            </p>
          </div>
          <span
            v-if="active"
            class="text-[9px] px-2 py-0.5 rounded-full border border-black/5"
            :class="employeeStatusBadge(active.status)"
          >
            {{ employeeStatusLabel(active.status) }}
          </span>
        </div>
      </template>

      <div
        v-if="detailLoading"
        class="flex justify-center py-10"
      >
        <LoadingSpinner />
      </div>

      <div
        v-else-if="active"
        class="px-6 pb-6 space-y-4"
      >
        <p
          v-if="detailError"
          class="text-xs text-amber-500"
        >
          {{ detailError }}
        </p>

        <!-- View mode -->
        <div
          v-if="!editing"
          class="grid grid-cols-2 gap-4"
        >
          <InfoRow
            label="Mã NV"
            :value="active.vn_employee_code || active.name"
          />
          <InfoRow
            label="Công ty"
            :value="active.company"
          />
          <InfoRow
            label="Phòng ban"
            :value="active.department"
          />
          <InfoRow
            label="Chi nhánh"
            :value="active.branch"
          />
          <InfoRow
            label="Chức vụ"
            :value="active.designation"
          />
          <InfoRow
            label="Loại HĐ"
            :value="active.employment_type"
          />
          <InfoRow
            label="Ngày vào làm"
            :value="formatDate(active.date_of_joining) || '—'"
          />
          <InfoRow
            label="Quản lý trực tiếp"
            :value="active.line_manager || active.reports_to"
          />
          <InfoRow
            label="Điện thoại"
            :value="active.cell_number"
          />
          <InfoRow
            label="Tài khoản"
            :value="active.user_id"
          />
        </div>

        <!-- Edit mode -->
        <div
          v-else
          class="grid grid-cols-2 gap-3"
        >
          <Field label="Trạng thái">
            <select
              v-model="form.status"
              class="hr-input"
            >
              <option value="Active">
                Đang làm việc
              </option>
              <option value="Inactive">
                Ngừng làm việc
              </option>
              <option value="Left">
                Đã nghỉ việc
              </option>
              <option value="Suspended">
                Tạm ngưng
              </option>
            </select>
          </Field>
          <Field label="Chức vụ">
            <input
              v-model="form.designation"
              class="hr-input"
            >
          </Field>
          <Field label="Phòng ban">
            <input
              v-model="form.department"
              class="hr-input"
            >
          </Field>
          <Field label="Chi nhánh">
            <input
              v-model="form.branch"
              class="hr-input"
            >
          </Field>
          <Field label="Mã NV nội bộ">
            <input
              v-model="form.vn_employee_code"
              class="hr-input"
            >
          </Field>
          <Field label="Quản lý trực tiếp">
            <input
              v-model="form.line_manager"
              class="hr-input"
            >
          </Field>
          <Field label="Địa điểm làm việc">
            <input
              v-model="form.default_work_location"
              class="hr-input"
            >
          </Field>
          <Field label="Điện thoại">
            <input
              v-model="form.cell_number"
              class="hr-input"
            >
          </Field>
          <label class="col-span-2 flex items-center gap-2 text-xs text-app-text-secondary">
            <input
              v-model="form.allow_mobile_checkin"
              type="checkbox"
              class="accent-indigo-600"
            > Cho phép chấm công qua app
          </label>
          <label class="col-span-2 flex items-center gap-2 text-xs text-app-text-secondary">
            <input
              v-model="form.allow_remote_checkin"
              type="checkbox"
              class="accent-indigo-600"
            > Cho phép chấm công ngoài văn phòng
          </label>
        </div>
      </div>

      <template #footer>
        <template v-if="active && !editing">
          <AppButton
            variant="ghost"
            @click="closeDetail"
          >
            Đóng
          </AppButton>
          <AppButton
            variant="primary"
            @click="startEdit"
          >
            ✏️ Sửa
          </AppButton>
        </template>
        <template v-else-if="active">
          <AppButton
            variant="ghost"
            :disabled="saving"
            @click="cancelEdit"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="success"
            :loading="saving"
            @click="onSave"
          >
            {{ saving ? 'Đang lưu…' : 'Lưu' }}
          </AppButton>
        </template>
      </template>
    </ModalWrapper>

    <!-- Onboarding wizard (Zero-Frappe: create employee + account + roles + shift) -->
    <OnboardingWizardView
      v-model="onboardingOpen"
      @done="onOnboardingDone"
    />
  </div>
</template>

<script setup>
/**
 * HrEmployeesView — HR admin "Nhân viên" (plan v5 §11 /hr/employees).
 *
 * Employee directory: search-by-name + status filter, summary tiles, paginated
 * card list. Click a card to open a detail modal; toggle into edit mode to
 * update status / HR info / VN check-in flags. Backed by the standard Frappe
 * Employee DocType via useAdmin (getList/getDoc/updateDoc). Degrades
 * gracefully on permission/404 errors.
 */
import { ref, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import InfoRow from '../components/InfoRow.vue'
import Field from '../components/Field.vue'
import OnboardingWizardView from './OnboardingWizardView.vue'
import { useAdmin } from '../composables/useAdmin.js'
import { useNotify } from '../composables/useNotify.js'
import { formatDate, normalizeName } from '../utils/format.js'
import {
  employeeStatusBadge,
  employeeStatusLabel,
  EMPLOYEE_STATUS_OPTIONS,
} from '../utils/hrStatus.js'

const notify = useNotify()
const { employees, loading, error, loadEmployees, loadEmployee, saveEmployee } = useAdmin()

const searchInput = ref('')
const statusFilter = ref('')
const detailOpen = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const active = ref(null)
const editing = ref(false)
const saving = ref(false)
const form = ref({})
const onboardingOpen = ref(false)

function applySearch() { reload() }

async function reload() {
  try {
    await loadEmployees({ search: searchInput.value.trim(), status: statusFilter.value })
  } catch { /* friendly error already in `error` */ }
}

function countByStatus(s) { return employees.value.filter(e => e.status === s).length }

function initials(name) {
  return (normalizeName(name || '').split(/\s+/).slice(-2).map(w => w[0] || '').join('') || '?').toUpperCase()
}

async function openDetail(emp) {
  active.value = emp
  detailOpen.value = true
  editing.value = false
  detailError.value = ''
  detailLoading.value = true
  try {
    active.value = await loadEmployee(emp.name)
  } catch (err) {
    detailError.value = err.message
  } finally {
    detailLoading.value = false
  }
}

function closeDetail() {
  detailOpen.value = false
  active.value = null
}

function startEdit() {
  form.value = { ...active.value, allow_mobile_checkin: !!active.value.allow_mobile_checkin, allow_remote_checkin: !!active.value.allow_remote_checkin }
  editing.value = true
}

function cancelEdit() { editing.value = false }

async function onSave() {
  saving.value = true
  try {
    const doc = await saveEmployee(form.value, { isNew: false })
    active.value = doc
    editing.value = false
    notify.success('Đã cập nhật nhân viên')
  } catch (err) {
    notify.error(err.message)
  } finally {
    saving.value = false
  }
}

/** Onboarding wizard closed — refresh the employee list if a new one was created. */
function onOnboardingDone() {
  reload()
}

onMounted(reload)
</script>
