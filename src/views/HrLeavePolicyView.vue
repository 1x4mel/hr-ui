<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🌴"
      title="Chính sách phép"
      subtitle="Kỳ nghỉ, chính sách phép và gán cho nhân viên (G9)"
    >
      <template #actions>
        <AppButton
          variant="ghost"
          size="sm"
          @click="openNewPeriod"
        >
          ＋ Kỳ phép
        </AppButton>
        <AppButton
          variant="primary"
          size="sm"
          @click="openNewPolicy"
        >
          ＋ Chính sách
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          @click="openNewAssignment"
        >
          ＋ Gán phép
        </AppButton>
      </template>
    </PageHeader>

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-6">
      <!-- Filters -->
      <div class="flex items-center gap-2 flex-wrap">
        <input
          v-model="searchInput"
          type="search"
          placeholder="Tìm chính sách / kỳ phép…"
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
        v-if="leavePolicies.length || leavePeriods.length || loading"
        class="grid grid-cols-3 gap-2"
      >
        <StatTile
          label="Chính sách"
          :value="leavePolicies.length"
        />
        <StatTile
          label="Kỳ phép"
          :value="leavePeriods.length"
        />
        <StatTile
          label="Lượt gán"
          :value="leavePolicyAssignments.length"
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

      <div
        v-else
        class="space-y-6"
      >
        <!-- Leave Periods -->
        <section>
          <h2 class="text-xs font-bold text-app-text-muted uppercase tracking-wide mb-2">
            Kỳ nghỉ phép
          </h2>
          <EmptyState
            v-if="!filteredPeriods.length"
            icon="📅"
            text="Chưa có kỳ nghỉ phép nào"
            subtext="Nhấn “＋ Kỳ phép” để tạo kỳ nghỉ (VD: Năm 2026)."
          />
          <ul
            v-else
            class="space-y-2"
          >
            <li
              v-for="p in filteredPeriods"
              :key="p.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-full bg-sky-600/15 text-sky-400 flex items-center justify-center text-lg shrink-0">
                  📅
                </div>
                <div class="flex-1 min-w-0">
                  <p class="text-sm font-semibold text-app-text-primary truncate">
                    {{ p.name }}
                  </p>
                  <p class="text-[11px] text-app-text-muted truncate">
                    {{ formatDate(p.from_date) }} → {{ formatDate(p.to_date) }}
                    <span
                      v-if="p.company"
                      class="ml-1"
                    >· {{ p.company }}</span>
                  </p>
                </div>
                <span
                  class="text-[9px] px-2 py-0.5 rounded-full border border-black/5"
                  :class="p.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-gray-500/15 text-gray-400'"
                >
                  {{ p.is_active ? 'Hoạt động' : 'Ngừng' }}
                </span>
              </div>
            </li>
          </ul>
        </section>

        <!-- Leave Policies -->
        <section>
          <h2 class="text-xs font-bold text-app-text-muted uppercase tracking-wide mb-2">
            Chính sách phép
          </h2>
          <EmptyState
            v-if="!filteredPolicies.length"
            icon="🌴"
            text="Chưa có chính sách phép nào"
            subtext="Nhấn “＋ Chính sách” để tạo chính sách với các loại phép và số ngày năm."
          />
          <ul
            v-else
            class="space-y-2"
          >
            <li
              v-for="p in filteredPolicies"
              :key="p.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-full bg-teal-600/15 text-teal-400 flex items-center justify-center text-lg shrink-0">
                  🌴
                </div>
                <div class="flex-1 min-w-0">
                  <p class="text-sm font-semibold text-app-text-primary truncate">
                    {{ p.name }}
                  </p>
                  <p class="text-[11px] text-app-text-muted truncate">
                    {{ policySummary(p) }}
                  </p>
                </div>
                <AppButton
                  variant="ghost"
                  size="sm"
                  :loading="opening === p.name"
                  @click="onEditPolicy(p)"
                >
                  Sửa
                </AppButton>
              </div>
            </li>
          </ul>
        </section>

        <!-- Assignments -->
        <section v-if="leavePolicyAssignments.length">
          <h2 class="text-xs font-bold text-app-text-muted uppercase tracking-wide mb-2">
            Lịch sử gán chính sách
          </h2>
          <ul class="space-y-2">
            <li
              v-for="a in leavePolicyAssignments"
              :key="a.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-full bg-teal-600/15 text-teal-400 flex items-center justify-center text-xs font-black shrink-0">
                  {{ initials(a.employee_name || a.employee) }}
                </div>
                <div class="flex-1 min-w-0">
                  <p class="text-sm font-semibold text-app-text-primary truncate">
                    {{ a.employee_name || a.employee }}
                  </p>
                  <p class="text-[11px] text-app-text-muted truncate">
                    {{ a.leave_policy }}
                    <span
                      v-if="a.leave_period"
                      class="ml-1"
                    >· {{ a.leave_period }}</span>
                  </p>
                </div>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <!-- Leave Period modal -->
    <ModalWrapper
      v-model="periodOpen"
      size="md"
      :persistent="saving"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            Tạo kỳ nghỉ phép
          </h3>
          <p class="text-[11px] text-app-text-muted mt-0.5">
            Định nghĩa khoảng thời gian cho phép năm
          </p>
        </div>
      </template>
      <form
        class="px-6 pb-6 space-y-4"
        @submit.prevent="onSavePeriod"
      >
        <p
          v-if="periodError"
          class="text-xs text-amber-500"
        >
          {{ periodError }}
        </p>
        <div class="grid grid-cols-2 gap-3">
          <Field label="Ngày bắt đầu">
            <input
              v-model="period.from_date"
              type="date"
              required
              class="hr-input"
            >
          </Field>
          <Field label="Ngày kết thúc">
            <input
              v-model="period.to_date"
              type="date"
              required
              class="hr-input"
            >
          </Field>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <Field label="Tên kỳ (tuỳ chọn)">
            <input
              v-model="period.name"
              type="text"
              placeholder="VD: Năm 2026"
              class="hr-input"
            >
          </Field>
          <Field label="Công ty (tuỳ chọn)">
            <input
              v-model="period.company"
              type="text"
              placeholder="Mặc định hệ thống"
              class="hr-input"
            >
          </Field>
        </div>
        <Field label="Trạng thái">
          <label class="flex items-center gap-2 h-9 text-sm text-app-text-primary">
            <input
              v-model="period.is_active"
              type="checkbox"
              class="accent-indigo-500"
            > Hoạt động
          </label>
        </Field>
        <div class="flex justify-end gap-2 pt-1">
          <AppButton
            variant="ghost"
            type="button"
            :disabled="saving"
            @click="periodOpen = false"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="success"
            type="submit"
            :loading="saving"
          >
            {{ saving ? 'Đang lưu…' : 'Tạo kỳ phép' }}
          </AppButton>
        </div>
      </form>
    </ModalWrapper>

    <!-- Leave Policy modal -->
    <ModalWrapper
      v-model="policyOpen"
      size="lg"
      :persistent="saving"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            {{ policyForm.name ? 'Sửa chính sách phép' : 'Tạo chính sách phép' }}
          </h3>
          <p class="text-[11px] text-app-text-muted mt-0.5">
            Định nghĩa các loại phép và số ngày cấp hàng năm
          </p>
        </div>
      </template>
      <form
        class="px-6 pb-6 space-y-4"
        @submit.prevent="onSavePolicy"
      >
        <p
          v-if="policyError"
          class="text-xs text-amber-500"
        >
          {{ policyError }}
        </p>
        <Field label="Tên chính sách phép">
          <input
            v-model="policyForm.leave_policy"
            type="text"
            required
            placeholder="VD: Chính sách phép 2026"
            class="hr-input"
          >
        </Field>

        <div>
          <div class="flex items-center justify-between mb-1">
            <p class="text-xs font-bold text-app-text-primary">
              Loại phép & số ngày/năm
            </p>
            <AppButton
              variant="ghost"
              size="sm"
              type="button"
              @click="addDetail"
            >
              ＋ Thêm loại phép
            </AppButton>
          </div>
          <div
            v-for="(row, i) in policyForm.details"
            :key="i"
            class="flex items-center gap-2 mb-1"
          >
            <select
              v-model="row.leave_type"
              class="hr-input flex-1"
            >
              <option
                value=""
                disabled
              >
                — Chọn loại phép —
              </option>
              <option
                v-for="lt in leaveTypeOptions"
                :key="lt.name"
                :value="lt.name"
              >
                {{ lt.name }}
              </option>
            </select>
            <input
              v-model.number="row.annual_allocation"
              type="number"
              step="any"
              min="0"
              placeholder="Số ngày"
              class="hr-input w-28"
            >
            <AppButton
              variant="ghost"
              size="sm"
              type="button"
              @click="removeDetail(i)"
            >
              ✕
            </AppButton>
          </div>
          <p
            v-if="!leaveTypeOptions.length"
            class="text-[11px] text-app-text-muted mt-1"
          >
            Chưa có loại phép nào — nhập tên trực tiếp hoặc tạo Leave Type trước.
          </p>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <AppButton
            variant="ghost"
            type="button"
            :disabled="saving"
            @click="policyOpen = false"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="success"
            type="submit"
            :loading="saving"
          >
            {{ saving ? 'Đang lưu…' : 'Lưu chính sách' }}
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
            Gán chính sách phép
          </h3>
          <p class="text-[11px] text-app-text-muted mt-0.5">
            Cấp phép năm cho nhân viên theo kỳ hoặc ngày vào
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

        <Field label="Chính sách phép">
          <select
            v-model="assign.leave_policy"
            required
            class="hr-input"
          >
            <option
              value=""
              disabled
            >
              — Chọn chính sách —
            </option>
            <option
              v-for="p in leavePolicies"
              :key="p.name"
              :value="p.name"
            >
              {{ p.name }}
            </option>
          </select>
        </Field>

        <Field label="Cách gán">
          <select
            v-model="assign.assignment_based_on"
            class="hr-input"
            @change="onBasedOnChange"
          >
            <option value="Leave Period">
              Theo kỳ nghỉ phép
            </option>
            <option value="Joining Date">
              Theo ngày vào
            </option>
          </select>
        </Field>

        <Field
          v-if="assign.assignment_based_on === 'Leave Period'"
          label="Kỳ nghỉ phép"
        >
          <select
            v-model="assign.leave_period"
            required
            class="hr-input"
          >
            <option
              value=""
              disabled
            >
              — Chọn kỳ —
            </option>
            <option
              v-for="p in leavePeriods"
              :key="p.name"
              :value="p.name"
            >
              {{ p.name }}
            </option>
          </select>
        </Field>

        <div
          v-if="assign.assignment_based_on === 'Joining Date'"
          class="grid grid-cols-2 gap-3"
        >
          <Field label="Ngày hiệu lực">
            <input
              v-model="assign.effective_from"
              type="date"
              required
              class="hr-input"
            >
          </Field>
          <Field label="Ngày kết thúc (tuỳ chọn)">
            <input
              v-model="assign.effective_to"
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
            @click="assignOpen = false"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="success"
            type="submit"
            :loading="saving"
          >
            {{ saving ? 'Đang lưu…' : 'Gán chính sách' }}
          </AppButton>
        </div>
      </form>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrLeavePolicyView — HR "Chính sách phép" (Zero-Frappe plan §2.3 / G9).
 *
 * Three concerns: Leave Period (annual leave year), Leave Policy (leave_type +
 * annual_allocation child rows), and Leave Policy Assignment (grant leave to an
 * employee). Backed by gege_hr.api.payroll_master via useAdmin wrappers.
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
  catalogs, loadCatalogs,
  leavePeriods, leavePolicies, leavePolicyAssignments, loading, saving,
  loadLeavePeriods, createLeavePeriod,
  loadLeavePolicies, saveLeavePolicy,
  assignLeavePolicy, loadLeavePolicyAssignments,
} = useAdmin()

const searchInput = ref('')
const loadError = ref('')
const opening = ref('')

const periodOpen = ref(false)
const periodError = ref('')
const period = ref({ from_date: '', to_date: '', name: '', company: '', is_active: true })

const policyOpen = ref(false)
const policyError = ref('')
const blankPolicyForm = () => ({ name: '', leave_policy: '', details: [{ leave_type: '', annual_allocation: 0 }] })
const policyForm = ref(blankPolicyForm())

const assignOpen = ref(false)
const assignError = ref('')
const blankAssign = () => ({
  employee: '', leave_policy: '', leave_period: '',
  assignment_based_on: 'Leave Period',
  effective_from: '', effective_to: '',
})
const assign = ref(blankAssign())

const leaveTypeOptions = computed(() => (catalogs.value?.['Leave Type'] || []))

const employeeOptions = computed(() =>
  (employees.value || [])
    .filter(e => e.status === 'Active')
    .map(e => ({ value: e.name, label: e.employee_name, description: e.vn_employee_code || e.name }))
)

const q = computed(() => normalizeName(searchInput.value))
const filteredPeriods = computed(() =>
  (leavePeriods.value || []).filter(p => !q.value || normalizeName(p.name).includes(q.value))
)
const filteredPolicies = computed(() =>
  (leavePolicies.value || []).filter(p => !q.value || normalizeName(p.name).includes(q.value))
)

function policySummary(p) {
  const details = p.leave_policy_details || []
  if (!details.length) return 'Chưa có loại phép'
  return details
    .map(d => `${d.leave_type}: ${d.annual_allocation} ngày`)
    .join(' · ')
}

async function reload() {
  loadError.value = ''
  try {
    await Promise.all([
      loadLeavePeriods().catch(e => { loadError.value = e?.message || '' }),
      loadLeavePolicies().catch(() => {}),
      loadLeavePolicyAssignments().catch(() => {}),
      loadEmployees().catch(() => {}),
      loadCatalogs().catch(() => {}),
    ])
  } catch (err) {
    loadError.value = err?.message || 'Không tải được dữ liệu phép.'
  }
}

function initials(name) {
  return (name || '?').trim().split(/\s+/).slice(-2).map(w => w[0]).join('').toUpperCase()
}

// ---- Leave Period ----
function openNewPeriod() {
  period.value = { from_date: '', to_date: '', name: '', company: '', is_active: true }
  periodError.value = ''
  periodOpen.value = true
}

async function onSavePeriod() {
  periodError.value = ''
  if (!period.value.from_date || !period.value.to_date) { periodError.value = 'Chọn ngày bắt đầu và kết thúc.'; return }
  if (period.value.to_date < period.value.from_date) { periodError.value = 'Ngày kết thúc không được trước ngày bắt đầu.'; return }
  try {
    await createLeavePeriod({
      from_date: period.value.from_date,
      to_date: period.value.to_date,
      company: period.value.company || '',
      is_active: period.value.is_active ? 1 : 0,
      name: period.value.name || '',
    })
    notify.success('Đã tạo kỳ nghỉ phép')
    periodOpen.value = false
  } catch (err) {
    periodError.value = err?.message || 'Không tạo được kỳ nghỉ phép.'
  }
}

// ---- Leave Policy ----
function openNewPolicy() {
  policyForm.value = blankPolicyForm()
  policyError.value = ''
  policyOpen.value = true
}

function addDetail() {
  policyForm.value.details.push({ leave_type: '', annual_allocation: 0 })
}
function removeDetail(i) {
  policyForm.value.details.splice(i, 1)
}

async function onEditPolicy(p) {
  opening.value = p.name
  try {
    const details = (p.leave_policy_details && p.leave_policy_details.length)
      ? p.leave_policy_details.map(d => ({ leave_type: d.leave_type || '', annual_allocation: Number(d.annual_allocation || 0) }))
      : [{ leave_type: '', annual_allocation: 0 }]
    policyForm.value = { name: p.name, leave_policy: p.name, details }
    policyError.value = ''
    policyOpen.value = true
  } catch (err) {
    notify.error(err?.message || 'Không tải được chi tiết chính sách.')
  } finally {
    opening.value = ''
  }
}

async function onSavePolicy() {
  policyError.value = ''
  if (!policyForm.value.leave_policy.trim()) { policyError.value = 'Nhập tên chính sách phép.'; return }
  const details = policyForm.value.details.filter(r => (r.leave_type || '').trim() && Number(r.annual_allocation || 0) > 0)
  if (!details.length) { policyError.value = 'Chính sách phải có ít nhất một loại phép với số ngày > 0.'; return }
  try {
    await saveLeavePolicy({
      name: policyForm.value.name || '',
      leave_policy: policyForm.value.leave_policy.trim(),
      details: details.map(r => ({ leave_type: r.leave_type.trim(), annual_allocation: Number(r.annual_allocation) })),
    })
    notify.success('Đã lưu chính sách phép')
    policyOpen.value = false
  } catch (err) {
    policyError.value = err?.message || 'Không lưu được chính sách phép.'
  }
}

// ---- Assignment ----
function openNewAssignment() {
  assign.value = blankAssign()
  assignError.value = ''
  assignOpen.value = true
}

function onBasedOnChange() {
  // clear cross-fields when switching mode
  if (assign.value.assignment_based_on === 'Leave Period') {
    assign.value.effective_from = ''
    assign.value.effective_to = ''
  } else {
    assign.value.leave_period = ''
  }
}

async function onSaveAssignment() {
  assignError.value = ''
  if (!assign.value.employee) { assignError.value = 'Chọn nhân viên.'; return }
  if (!assign.value.leave_policy) { assignError.value = 'Chọn chính sách phép.'; return }
  if (assign.value.assignment_based_on === 'Leave Period' && !assign.value.leave_period) {
    assignError.value = 'Chọn kỳ nghỉ phép.'; return
  }
  if (assign.value.assignment_based_on === 'Joining Date' && !assign.value.effective_from) {
    assignError.value = 'Chọn ngày hiệu lực.'; return
  }
  try {
    await assignLeavePolicy({
      employee: assign.value.employee,
      leave_policy: assign.value.leave_policy,
      leave_period: assign.value.leave_period || '',
      effective_from: assign.value.effective_from || '',
      effective_to: assign.value.effective_to || '',
      assignment_based_on: assign.value.assignment_based_on || 'Leave Period',
    })
    notify.success('Đã gán chính sách phép')
    assignOpen.value = false
  } catch (err) {
    assignError.value = err?.message || 'Không gán được chính sách phép.'
  }
}

onMounted(reload)
</script>
