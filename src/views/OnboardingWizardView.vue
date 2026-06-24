<template>
  <ModalWrapper
    v-model="open"
    size="lg"
    :persistent="busy"
    @update:model-value="onClose"
  >
    <template #header>
      <div class="px-6 pt-6 pb-3">
        <h3 class="text-sm font-bold text-app-text-primary">
          Onboarding nhân viên mới
        </h3>
        <div class="flex gap-1 mt-3">
          <div
            v-for="i in 4"
            :key="i"
            class="h-1 flex-1 rounded-full transition-colors"
            :class="step >= i ? 'bg-indigo-600' : 'bg-app-border'"
          />
        </div>
        <p class="text-[11px] text-app-text-muted mt-1.5">
          Bước {{ step }}/4 — {{ stepLabels[step - 1] }}
        </p>
      </div>
    </template>

    <div class="px-6 pb-6 space-y-4">
      <p
        v-if="stepError"
        class="text-xs text-amber-500 bg-amber-500/10 rounded-lg px-3 py-2"
      >
        {{ stepError }}
      </p>

      <!-- STEP 1: Employee info -->
      <div
        v-if="step === 1"
        class="space-y-3"
      >
        <div class="grid grid-cols-2 gap-3">
          <Field label="Họ và tên *">
            <input
              v-model="form.employee_name"
              class="hr-input"
              placeholder="Nguyễn Văn A"
            >
          </Field>
          <Field label="Mã nhân viên">
            <input
              v-model="form.vn_employee_code"
              class="hr-input"
              placeholder="NV001"
            >
          </Field>
          <Field label="Công ty">
            <select
              v-model="form.company"
              class="hr-input"
            >
              <option value="">
                — Chọn —
              </option>
              <option
                v-for="c in companies"
                :key="c"
                :value="c"
              >
                {{ c }}
              </option>
            </select>
          </Field>
          <Field label="Phòng ban">
            <select
              v-model="form.department"
              class="hr-input"
            >
              <option value="">
                —
              </option>
              <option
                v-for="d in catalogs['Department'] || []"
                :key="d.name"
                :value="d.name"
              >
                {{ d.name }}
              </option>
            </select>
          </Field>
          <Field label="Chức danh">
            <select
              v-model="form.designation"
              class="hr-input"
            >
              <option value="">
                —
              </option>
              <option
                v-for="d in catalogs['Designation'] || []"
                :key="d.name"
                :value="d.name"
              >
                {{ d.name }}
              </option>
            </select>
          </Field>
          <Field label="Loại hình">
            <select
              v-model="form.employment_type"
              class="hr-input"
            >
              <option value="">
                —
              </option>
              <option
                v-for="t in catalogs['Employment Type'] || []"
                :key="t.name"
                :value="t.name"
              >
                {{ t.name }}
              </option>
            </select>
          </Field>
          <Field label="Giới tính">
            <select
              v-model="form.gender"
              class="hr-input"
            >
              <option value="">
                —
              </option>
              <option value="Male">
                Nam
              </option>
              <option value="Female">
                Nữ
              </option>
              <option value="Other">
                Khác
              </option>
            </select>
          </Field>
          <Field label="Ngày sinh">
            <input
              v-model="form.date_of_birth"
              type="date"
              class="hr-input"
            >
          </Field>
          <Field label="Ngày vào làm *">
            <input
              v-model="form.date_of_joining"
              type="date"
              class="hr-input"
            >
          </Field>
          <Field label="Số điện thoại">
            <input
              v-model="form.cell_number"
              class="hr-input"
              placeholder="09xxxxxxxx"
            >
          </Field>
        </div>
      </div>

      <!-- STEP 2: Account -->
      <div
        v-if="step === 2"
        class="space-y-3"
      >
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="m in ACCOUNT_MODES"
            :key="m.value"
            type="button"
            class="text-xs px-3 py-1.5 rounded-full border transition-colors"
            :class="form.account.mode === m.value
              ? 'bg-indigo-600 text-white border-indigo-600'
              : 'bg-app-bg text-app-text-muted border-app-border hover:border-indigo-500/40'"
            @click="form.account.mode = m.value"
          >
            {{ m.label }}
          </button>
        </div>

        <div
          v-if="form.account.mode === 'new'"
          class="space-y-3"
        >
          <Field label="Email *">
            <input
              v-model="form.account.email"
              type="email"
              class="hr-input"
              placeholder="nhanvien@congty.vn"
            >
          </Field>
          <Field label="Họ tên tài khoản">
            <input
              v-model="form.account.full_name"
              class="hr-input"
              placeholder="Nguyễn Văn A"
            >
          </Field>
          <label class="flex items-center gap-2 text-xs text-app-text-secondary">
            <input
              v-model="form.account.send_welcome_email"
              type="checkbox"
              class="accent-indigo-600"
            > Gửi email chào mừng (kèm link đặt mật khẩu)
          </label>
        </div>

        <div
          v-else-if="form.account.mode === 'existing'"
          class="space-y-2"
        >
          <Field label="Chọn người dùng chưa liên kết">
            <SearchableSelect
              v-model="form.account.existing_user"
              :options="unlinkedUserOptions"
              placeholder="Tìm theo email / tên…"
            />
          </Field>
          <p
            v-if="!unlinkedUserOptions.length"
            class="text-[11px] text-app-text-muted"
          >
            Không còn người dùng nào chưa liên kết nhân viên.
          </p>
        </div>

        <div
          v-else
          class="text-xs text-app-text-muted py-4 text-center"
        >
          Bạn có thể tạo tài khoản sau trong mục “Người dùng”.
        </div>
      </div>

      <!-- STEP 3: Roles -->
      <div
        v-if="step === 3"
        class="space-y-3"
      >
        <p class="text-[11px] text-app-text-muted">
          Vai trò quyết định menu và quyền người dùng sẽ thấy khi đăng nhập.
        </p>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="r in ASSIGNABLE_ROLES"
            :key="r"
            type="button"
            class="text-xs px-3 py-1.5 rounded-full border transition-colors"
            :class="form.roles.includes(r)
              ? 'bg-indigo-600 text-white border-indigo-600'
              : 'bg-app-bg text-app-text-muted border-app-border hover:border-indigo-500/40'"
            @click="toggleRole(r)"
          >
            {{ r }}
          </button>
        </div>
      </div>

      <!-- STEP 4: Shift -->
      <div
        v-if="step === 4"
        class="space-y-3"
      >
        <p class="text-[11px] text-app-text-muted">
          Gán ca làm việc (có thể bỏ qua và gán sau).
        </p>
        <Field label="Ca làm việc">
          <select
            v-model="form.shift.shift_type"
            class="hr-input"
          >
            <option value="">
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
        <div
          v-if="form.shift.shift_type"
          class="grid grid-cols-2 gap-3"
        >
          <Field label="Ngày bắt đầu">
            <input
              v-model="form.shift.start_date"
              type="date"
              class="hr-input"
            >
          </Field>
          <Field label="Ngày kết thúc (tuỳ chọn)">
            <input
              v-model="form.shift.end_date"
              type="date"
              class="hr-input"
            >
          </Field>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex justify-between gap-2 px-6 py-4 border-t border-app-border">
        <div class="flex gap-2">
          <AppButton
            v-if="step > 1"
            variant="ghost"
            type="button"
            :disabled="busy"
            @click="step--"
          >
            Quay lại
          </AppButton>
        </div>
        <div class="flex gap-2 items-center">
          <span
            v-if="result"
            class="text-[11px] text-emerald-500 mr-1"
          >✓ Đã tạo nhân viên</span>
          <AppButton
            variant="ghost"
            type="button"
            :disabled="busy"
            @click="onClose"
          >
            Đóng
          </AppButton>
          <AppButton
            v-if="step < 4"
            variant="primary"
            type="button"
            :loading="busy"
            @click="next"
          >
            Tiếp
          </AppButton>
          <AppButton
            v-else
            variant="success"
            type="button"
            :loading="busy"
            @click="finish"
          >
            {{ busy ? 'Đang lưu…' : 'Hoàn tất' }}
          </AppButton>
        </div>
      </div>
    </template>
  </ModalWrapper>
</template>

<script setup>
/**
 * OnboardingWizardView — Zero-Frappe onboarding wizard (plan §2.1, G1+G2+G3+G4).
 *
 * 4-step modal that lets an HR Manager onboard a new employee end-to-end
 * WITHOUT the Frappe desk:
 *   1. Employee info (creates Employee via useAdmin.saveEmployee)
 *   2. Account — create a new User, pick an existing unlinked User, or skip
 *   3. Roles — assign portal roles (Employee default)
 *   4. Shift — optionally assign a Shift Assignment
 *
 * Each step calls a separate endpoint so HR can resume later if a step fails.
 * Designed to be opened as a modal (route /hr/onboarding) per plan D7.
 */
import { ref, reactive, computed, watch, onMounted } from 'vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import Field from '../components/Field.vue'
import AppButton from '../components/AppButton.vue'
import SearchableSelect from '../components/SearchableSelect.vue'
import { useAdmin } from '../composables/useAdmin.js'
import { useHrMetadata } from '../composables/useHrMetadata.js'
import { useNotify } from '../composables/useNotify.js'
import { getList } from '../api/index.js'

const emit = defineEmits(['update:modelValue', 'done'])

const props = defineProps({
  modelValue: { type: Boolean, default: false },
})

const notify = useNotify()
const {
  saveEmployee, loadEmployees,
  shiftTypes, loadShiftTypes,
  ASSIGNABLE_ROLES, createUser, assignRoles, linkUserToEmployee,
  createShiftAssignment, catalogs, loadCatalogs,
} = useAdmin()
const { fetchMetadata } = useHrMetadata()

const open = computed({
  get: () => props.modelValue,
  set: v => emit('update:modelValue', v),
})

const step = ref(1)
const busy = ref(false)
const stepError = ref('')
const result = ref(null)
const companies = ref([])
const unlinkedUsers = ref([])

const stepLabels = ['Thông tin nhân viên', 'Tài khoản', 'Vai trò', 'Ca làm việc']
const ACCOUNT_MODES = [
  { value: 'new', label: '✨ Tạo tài khoản mới' },
  { value: 'existing', label: '🔗 Chọn người dùng có sẵn' },
  { value: 'skip', label: '⏭️ Bỏ qua (tạo sau)' },
]

const defaultForm = () => ({
  employee_name: '', vn_employee_code: '', company: '', department: '',
  designation: '', employment_type: '', gender: '', date_of_birth: '',
  date_of_joining: new Date().toISOString().slice(0, 10), cell_number: '',
  account: { mode: 'new', email: '', full_name: '', existing_user: '', send_welcome_email: true },
  roles: ['Employee'],
  shift: { shift_type: '', start_date: new Date().toISOString().slice(0, 10), end_date: '' },
})
const form = reactive(defaultForm())

const unlinkedUserOptions = computed(() =>
  unlinkedUsers.value.map(u => ({ value: u.name, label: u.full_name || u.name, description: u.email }))
)

function reset() {
  Object.assign(form, defaultForm())
  step.value = 1
  stepError.value = ''
  result.value = null
}

watch(open, v => { if (v) reset() })

function toggleRole(r) {
  const idx = form.roles.indexOf(r)
  if (idx === -1) form.roles.push(r)
  else form.roles.splice(idx, 1)
}

function validateStep1() {
  if (!form.employee_name.trim()) return 'Nhập họ tên nhân viên.'
  if (!form.date_of_joining) return 'Chọn ngày vào làm.'
  return ''
}
function validateStep2() {
  if (form.account.mode === 'new' && !form.account.email.trim()) return 'Nhập email tài khoản.'
  if (form.account.mode === 'existing' && !form.account.existing_user) return 'Chọn người dùng.'
  return ''
}

async function next() {
  stepError.value = ''
  if (step.value === 1) {
    const err = validateStep1()
    if (err) { stepError.value = err; return }
    // Create the Employee on step 1 (so later steps can reference it).
    busy.value = true
    try {
      const payload = { ...form }
      delete payload.account; delete payload.roles; delete payload.shift
      const emp = await saveEmployee(payload, { isNew: true })
      result.value = { employee: emp.name }
      notify.success('Đã tạo nhân viên')
      step.value = 2
    } catch (err) {
      stepError.value = err?.message || 'Không tạo được nhân viên.'
    } finally {
      busy.value = false
    }
    return
  }
  if (step.value === 2) {
    const err = validateStep2()
    if (err) { stepError.value = err; return }
    // Create/link the account.
    if (form.account.mode === 'skip') { step.value = 3; return }
    busy.value = true
    try {
      let userName
      if (form.account.mode === 'new') {
        const u = await createUser({
          email: form.account.email,
          full_name: form.account.full_name || form.employee_name,
          roles: form.roles,
          send_welcome_email: form.account.send_welcome_email,
        })
        userName = u.name
      } else {
        userName = form.account.existing_user
        await assignRoles(userName, form.roles)
      }
      await linkUserToEmployee(result.value.employee, userName)
      result.value.user = userName
      notify.success('Đã liên kết tài khoản')
      step.value = 3
    } catch (err) {
      stepError.value = err?.message || 'Không xử lý được tài khoản.'
    } finally {
      busy.value = false
    }
    return
  }
  if (step.value === 3) {
    // Roles already applied in step 2 (new user) or assigned above (existing).
    // If account was skipped, there is no user to assign roles to.
    step.value = 4
  }
}

async function finish() {
  stepError.value = ''
  // Optional shift assignment.
  if (form.shift.shift_type && form.shift.start_date) {
    busy.value = true
    try {
      const sa = await createShiftAssignment({
        employee: result.value.employee,
        shift_type: form.shift.shift_type,
        start_date: form.shift.start_date,
        end_date: form.shift.end_date || undefined,
      })
      result.value.shift_assignment = sa.name
      notify.success('Đã gán ca làm việc')
    } catch (err) {
      stepError.value = err?.message || 'Không gán được ca làm việc (nhân viên vẫn đã được tạo).'
      busy.value = false
      return
    } finally {
      busy.value = false
    }
  }
  notify.success('Onboarding hoàn tất')
  emit('done', result.value)
  open.value = false
}

function onClose() {
  if (!busy.value) open.value = false
}

async function loadSupportData() {
  await Promise.all([
    loadShiftTypes().catch(() => {}),
    loadCatalogs().catch(() => {}),
    fetchMetadata().catch(() => {}),
  ])
  // Companies (Frappe core).
  try {
    const rows = await getList('Company', { fields: ['name'], limit: 50, order_by: 'name asc' })
    companies.value = (rows || []).map(r => r.name)
    if (companies.value.length && !form.company) form.company = companies.value[0]
  } catch { companies.value = [] }
  // Unlinked users: Users with no Employee.user_id mapping.
  try {
    const linked = new Set((await getList('Employee', {
      fields: ['user_id'], filters: [['user_id', 'is', 'set']], limit: 500,
    }) || []).map(e => e.user_id))
    const rows = await getList('User', {
      fields: ['name', 'email', 'full_name', 'enabled'],
      filters: [['enabled', '=', 1]], limit: 200, order_by: 'full_name asc',
    })
    unlinkedUsers.value = (rows || []).filter(u =>
      !['Guest', 'Administrator'].includes(u.name) && !linked.has(u.name))
  } catch { unlinkedUsers.value = [] }
}

onMounted(async () => {
  await loadSupportData()
  await loadEmployees().catch(() => {})
})
</script>
