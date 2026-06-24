<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="💰"
      title="Cấu trúc lương"
      subtitle="Tạo bảng lương và gán cho nhân viên (G8)"
    >
      <template #actions>
        <AppButton
          variant="primary"
          size="sm"
          @click="openNewStructure"
        >
          ＋ Bảng lương
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          @click="openNewAssignment"
        >
          ＋ Gán lương
        </AppButton>
      </template>
    </PageHeader>

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-6">
      <!-- Filters -->
      <div class="flex items-center gap-2 flex-wrap">
        <input
          v-model="searchInput"
          type="search"
          placeholder="Tìm theo tên bảng lương…"
          class="flex-1 min-w-[160px] bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary placeholder:text-app-text-muted"
        >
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
        v-if="filteredStructures.length || loading"
        class="grid grid-cols-3 gap-2"
      >
        <StatTile
          label="Bảng lương"
          :value="filteredStructures.length"
        />
        <StatTile
          label="Đang hoạt động"
          :value="countActive"
        />
        <StatTile
          label="Lượt gán"
          :value="salaryAssignments.length"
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
        v-else-if="loadError"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ loadError }}
      </p>

      <!-- Structures list -->
      <section v-else>
        <h2 class="text-xs font-bold text-app-text-muted uppercase tracking-wide mb-2">
          Bảng lương
        </h2>
        <EmptyState
          v-if="!filteredStructures.length"
          icon="💰"
          text="Chưa có bảng lương nào"
          subtext="Nhấn “＋ Bảng lương” để tạo cấu trúc thu nhập/khấu trừ (cần quyền HR Manager)."
        />
        <ul
          v-else
          class="space-y-2"
        >
          <li
            v-for="s in filteredStructures"
            :key="s.name"
            class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
          >
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-full bg-indigo-600/15 text-indigo-400 flex items-center justify-center text-lg shrink-0">
                💰
              </div>
              <div class="flex-1 min-w-0">
                <p class="text-sm font-semibold text-app-text-primary truncate">
                  {{ s.name }}
                </p>
                <p class="text-[11px] text-app-text-muted truncate">
                  {{ s.company || '—' }}
                  <span class="ml-1">· {{ s.payroll_frequency || 'Monthly' }}</span>
                  <span class="ml-1">· {{ s.currency || 'VND' }}</span>
                </p>
              </div>
              <span
                class="text-[9px] px-2 py-0.5 rounded-full border border-black/5"
                :class="s.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-gray-500/15 text-gray-400'"
              >
                {{ s.is_active ? 'Hoạt động' : 'Ngừng' }}
              </span>
              <AppButton
                variant="ghost"
                size="sm"
                :loading="opening === s.name"
                @click="onEdit(s)"
              >
                Sửa
              </AppButton>
            </div>
          </li>
        </ul>
      </section>

      <!-- Assignments list -->
      <section v-if="salaryAssignments.length">
        <h2 class="text-xs font-bold text-app-text-muted uppercase tracking-wide mb-2">
          Lịch sử gán lương
        </h2>
        <ul class="space-y-2">
          <li
            v-for="a in salaryAssignments"
            :key="a.name"
            class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
          >
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-full bg-emerald-600/15 text-emerald-400 flex items-center justify-center text-xs font-black shrink-0">
                {{ initials(a.employee_name || a.employee) }}
              </div>
              <div class="flex-1 min-w-0">
                <p class="text-sm font-semibold text-app-text-primary truncate">
                  {{ a.employee_name || a.employee }}
                </p>
                <p class="text-[11px] text-app-text-muted truncate">
                  {{ a.salary_structure }}
                  <span class="ml-1">· {{ formatDate(a.from_date) }} → {{ a.to_date ? formatDate(a.to_date) : 'không giới hạn' }}</span>
                  <span
                    v-if="a.base"
                    class="ml-1"
                  >· Lương cơ bản {{ formatNumber(a.base) }}</span>
                </p>
              </div>
            </div>
          </li>
        </ul>
      </section>
    </div>

    <!-- Structure editor modal -->
    <ModalWrapper
      v-model="structOpen"
      size="lg"
      :persistent="saving"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            {{ form.name ? 'Sửa bảng lương' : 'Tạo bảng lương' }}
          </h3>
          <p class="text-[11px] text-app-text-muted mt-0.5">
            Định nghĩa khoản thu nhập (earnings) và khấu trừ (deductions)
          </p>
        </div>
      </template>

      <form
        class="px-6 pb-6 space-y-4"
        @submit.prevent="onSaveStructure"
      >
        <p
          v-if="formError"
          class="text-xs text-amber-500"
        >
          {{ formError }}
        </p>

        <div class="grid grid-cols-2 gap-3">
          <Field label="Tên bảng lương">
            <input
              v-model="form.salary_structure"
              type="text"
              required
              placeholder="VD: Lương CB 2026"
              class="hr-input"
            >
          </Field>
          <Field label="Công ty">
            <input
              v-model="form.company"
              type="text"
              placeholder="Để trống = công ty mặc định"
              class="hr-input"
            >
          </Field>
        </div>

        <div class="grid grid-cols-3 gap-3">
          <Field label="Kỳ lương">
            <select
              v-model="form.payroll_frequency"
              class="hr-input"
            >
              <option value="Monthly">
                Hàng tháng
              </option>
              <option value="Weekly">
                Hàng tuần
              </option>
              <option value="Fortnightly">
                Hai tuần
              </option>
              <option value="Daily">
                Hàng ngày
              </option>
            </select>
          </Field>
          <Field label="Tiền tệ">
            <input
              v-model="form.currency"
              type="text"
              class="hr-input"
            >
          </Field>
          <Field label="Trạng thái">
            <label class="flex items-center gap-2 h-9 text-sm text-app-text-primary">
              <input
                v-model="form.is_active"
                type="checkbox"
                class="accent-indigo-500"
              >
              Hoạt động
            </label>
          </Field>
        </div>

        <!-- Earnings -->
        <div>
          <div class="flex items-center justify-between mb-1">
            <p class="text-xs font-bold text-app-text-primary">
              Khoản thu nhập (Earnings)
            </p>
            <AppButton
              variant="ghost"
              size="sm"
              type="button"
              @click="addRow('earnings')"
            >
              ＋ Thêm
            </AppButton>
          </div>
          <div
            v-for="(row, i) in form.earnings"
            :key="'e' + i"
            class="flex items-center gap-2 mb-1"
          >
            <input
              v-model="row.salary_component"
              type="text"
              placeholder="Tên khoản"
              class="hr-input flex-1"
            >
            <input
              v-model.number="row.amount"
              type="number"
              step="any"
              min="0"
              placeholder="Số tiền"
              class="hr-input w-28"
            >
            <AppButton
              variant="ghost"
              size="sm"
              type="button"
              @click="removeRow('earnings', i)"
            >
              ✕
            </AppButton>
          </div>
        </div>

        <!-- Deductions -->
        <div>
          <div class="flex items-center justify-between mb-1">
            <p class="text-xs font-bold text-app-text-primary">
              Khấu trừ (Deductions)
            </p>
            <AppButton
              variant="ghost"
              size="sm"
              type="button"
              @click="addRow('deductions')"
            >
              ＋ Thêm
            </AppButton>
          </div>
          <div
            v-for="(row, i) in form.deductions"
            :key="'d' + i"
            class="flex items-center gap-2 mb-1"
          >
            <input
              v-model="row.salary_component"
              type="text"
              placeholder="Tên khoản"
              class="hr-input flex-1"
            >
            <input
              v-model.number="row.amount"
              type="number"
              step="any"
              min="0"
              placeholder="Số tiền"
              class="hr-input w-28"
            >
            <AppButton
              variant="ghost"
              size="sm"
              type="button"
              @click="removeRow('deductions', i)"
            >
              ✕
            </AppButton>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <AppButton
            variant="ghost"
            type="button"
            :disabled="saving"
            @click="closeStruct"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="success"
            type="submit"
            :loading="saving"
          >
            {{ saving ? 'Đang lưu…' : 'Lưu bảng lương' }}
          </AppButton>
        </div>
      </form>
    </ModalWrapper>

    <!-- Assignment modal -->
    <ModalWrapper
      v-model="assignOpen"
      size="md"
      :persistent="saving"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            Gán cấu trúc lương
          </h3>
          <p class="text-[11px] text-app-text-muted mt-0.5">
            Áp dụng bảng lương cho nhân viên theo khoảng thời gian
          </p>
        </div>
      </template>

      <form
        class="px-6 pb-6 space-y-4"
        @submit.prevent="onSaveAssignment"
      >
        <p
          v-if="assignError"
          class="text-xs text-amber-500"
        >
          {{ assignError }}
        </p>

        <Field label="Nhân viên">
          <SearchableSelect
            v-model="assign.employee"
            :options="employeeOptions"
            placeholder="Tìm nhân viên…"
            required
          />
        </Field>

        <Field label="Bảng lương">
          <select
            v-model="assign.salary_structure"
            required
            class="hr-input"
          >
            <option
              value=""
              disabled
            >
              — Chọn bảng lương —
            </option>
            <option
              v-for="s in salaryStructures"
              :key="s.name"
              :value="s.name"
            >
              {{ s.name }}
            </option>
          </select>
        </Field>

        <div class="grid grid-cols-2 gap-3">
          <Field label="Ngày áp dụng">
            <input
              v-model="assign.from_date"
              type="date"
              required
              class="hr-input"
            >
          </Field>
          <Field label="Ngày kết thúc (tuỳ chọn)">
            <input
              v-model="assign.to_date"
              type="date"
              class="hr-input"
            >
          </Field>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <Field label="Lương cơ bản (Base)">
            <input
              v-model.number="assign.base"
              type="number"
              step="any"
              min="0"
              placeholder="0"
              class="hr-input"
            >
          </Field>
          <Field label="Lương biến đổi (Variable)">
            <input
              v-model.number="assign.variable"
              type="number"
              step="any"
              min="0"
              placeholder="0"
              class="hr-input"
            >
          </Field>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <AppButton
            variant="ghost"
            type="button"
            :disabled="saving"
            @click="closeAssign"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="success"
            type="submit"
            :loading="saving"
          >
            {{ saving ? 'Đang lưu…' : 'Gán lương' }}
          </AppButton>
        </div>
      </form>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrSalaryStructureView — HR "Cấu trúc lương" (Zero-Frappe plan §2.3 / G8).
 *
 * Lets HR Manager create Salary Structures (earnings + deductions child rows)
 * and assign them to employees over a date range. Backed by
 * gege_hr.api.payroll_master (save_salary_structure / assign_salary_structure)
 * via useAdmin wrappers. Degrades gracefully on permission/backend-pending.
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
  salaryStructures, salaryAssignments, loading, saving,
  loadSalaryStructures, getSalaryStructure,
  saveSalaryStructure, assignSalaryStructure, loadSalaryAssignments,
} = useAdmin()

const searchInput = ref('')
const loadError = ref('')
const structOpen = ref(false)
const formError = ref('')
const opening = ref('')
const assignOpen = ref(false)
const assignError = ref('')

const blankForm = () => ({
  name: '',
  salary_structure: '',
  company: '',
  payroll_frequency: 'Monthly',
  currency: 'VND',
  is_active: true,
  earnings: [{ salary_component: '', amount: 0 }],
  deductions: [],
})
const form = ref(blankForm())

const blankAssign = () => ({
  employee: '',
  salary_structure: '',
  from_date: '',
  to_date: '',
  base: 0,
  variable: 0,
})
const assign = ref(blankAssign())

const employeeOptions = computed(() =>
  (employees.value || [])
    .filter(e => e.status === 'Active')
    .map(e => ({ value: e.name, label: e.employee_name, description: e.vn_employee_code || e.name }))
)

const filteredStructures = computed(() => {
  const q = normalizeName(searchInput.value)
  return (salaryStructures.value || []).filter(s => !q || normalizeName(s.name).includes(q))
})

const countActive = computed(() =>
  (salaryStructures.value || []).filter(s => s.is_active).length
)

function formatNumber(v) {
  const n = Number(v || 0)
  return Number.isFinite(n) ? n.toLocaleString('vi-VN') : '0'
}

async function reload() {
  loadError.value = ''
  try {
    await Promise.all([
      loadSalaryStructures().catch(e => { loadError.value = e?.message || '' }),
      loadSalaryAssignments().catch(() => {}),
      loadEmployees().catch(() => {}),
    ])
  } catch (err) {
    loadError.value = err?.message || 'Không tải được dữ liệu lương.'
  }
}

function initials(name) {
  return (name || '?').trim().split(/\s+/).slice(-2).map(w => w[0]).join('').toUpperCase()
}

function addRow(kind) {
  form.value[kind].push({ salary_component: '', amount: 0 })
}
function removeRow(kind, i) {
  form.value[kind].splice(i, 1)
}

function openNewStructure() {
  form.value = blankForm()
  formError.value = ''
  structOpen.value = true
}

function closeStruct() {
  structOpen.value = false
  formError.value = ''
}

async function onEdit(s) {
  opening.value = s.name
  try {
    const detail = await getSalaryStructure(s.name)
    form.value = {
      name: detail.name || s.name,
      salary_structure: s.name,
      company: detail.company || '',
      payroll_frequency: detail.payroll_frequency || 'Monthly',
      currency: detail.currency || 'VND',
      is_active: !!detail.is_active,
      earnings: (detail.earnings && detail.earnings.length)
        ? detail.earnings.map(r => ({ salary_component: r.salary_component || '', amount: Number(r.amount || 0) }))
        : [{ salary_component: '', amount: 0 }],
      deductions: (detail.deductions || []).map(r => ({ salary_component: r.salary_component || '', amount: Number(r.amount || 0) })),
    }
    formError.value = ''
    structOpen.value = true
  } catch (err) {
    notify.error(err?.message || 'Không tải được chi tiết bảng lương.')
  } finally {
    opening.value = ''
  }
}

async function onSaveStructure() {
  formError.value = ''
  if (!form.value.salary_structure.trim()) { formError.value = 'Nhập tên bảng lương.'; return }
  const earnings = form.value.earnings.filter(r => (r.salary_component || '').trim())
  if (!earnings.length) { formError.value = 'Bảng lương phải có ít nhất một khoản thu nhập.'; return }
  try {
    await saveSalaryStructure({
      name: form.value.name || '',
      salary_structure: form.value.salary_structure.trim(),
      company: form.value.company || '',
      payroll_frequency: form.value.payroll_frequency || 'Monthly',
      currency: form.value.currency || 'VND',
      is_active: form.value.is_active ? 1 : 0,
      earnings: earnings.map(r => ({ salary_component: r.salary_component.trim(), amount: Number(r.amount || 0) })),
      deductions: form.value.deductions
        .filter(r => (r.salary_component || '').trim())
        .map(r => ({ salary_component: r.salary_component.trim(), amount: Number(r.amount || 0) })),
    })
    notify.success('Đã lưu bảng lương')
    closeStruct()
  } catch (err) {
    formError.value = err?.message || 'Không lưu được bảng lương.'
  }
}

function openNewAssignment() {
  assign.value = blankAssign()
  assignError.value = ''
  assignOpen.value = true
}
function closeAssign() {
  assignOpen.value = false
  assignError.value = ''
}

async function onSaveAssignment() {
  assignError.value = ''
  if (!assign.value.employee) { assignError.value = 'Chọn nhân viên.'; return }
  if (!assign.value.salary_structure) { assignError.value = 'Chọn bảng lương.'; return }
  if (!assign.value.from_date) { assignError.value = 'Chọn ngày áp dụng.'; return }
  if (assign.value.to_date && assign.value.to_date < assign.value.from_date) {
    assignError.value = 'Ngày kết thúc phải sau ngày áp dụng.'
    return
  }
  try {
    await assignSalaryStructure({
      employee: assign.value.employee,
      salary_structure: assign.value.salary_structure,
      from_date: assign.value.from_date,
      to_date: assign.value.to_date || '',
      base: Number(assign.value.base || 0),
      variable: Number(assign.value.variable || 0),
    })
    notify.success('Đã gán cấu trúc lương')
    closeAssign()
  } catch (err) {
    assignError.value = err?.message || 'Không gán được cấu trúc lương.'
  }
}

onMounted(reload)
</script>
