<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🚫"
      title="Kỳ cấm nghỉ"
      subtitle="Cửa sổ thời gian hạn chế nghỉ phép"
    />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4 pb-10">
      <!-- Backend not shipped yet -->
      <EmptyState
        v-if="unavailable"
        icon="🚧"
        text="Tính năng cấm nghỉ chưa khả dụng"
        subtext="VN Leave Blackout Period chưa được cài trên hệ thống. Vui lòng kiểm tra lại sau."
      />

      <template v-else>
        <!-- Toolbar -->
        <div class="flex items-center gap-2 flex-wrap">
          <div class="flex items-center gap-1 flex-wrap">
            <button
              v-for="opt in SCOPE_OPTIONS"
              :key="opt.value"
              type="button"
              class="text-[11px] px-3 py-1.5 rounded-full border transition-colors"
              :class="scopeFilter === opt.value
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-app-surface text-app-text-secondary border-app-border hover:border-indigo-500/40'"
              @click="setScopeFilter(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
          <div class="flex items-center gap-2 ml-auto">
            <AppButton
              variant="primary"
              size="sm"
              :disabled="loading || saving"
              @click="openCreate"
            >
              <span class="mr-1">➕</span>Thêm kỳ cấm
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

        <!-- Summary tiles -->
        <div
          v-if="blackouts.length || loading"
          class="grid grid-cols-2 sm:grid-cols-4 gap-2"
        >
          <StatTile
            label="Tổng"
            :value="blackouts.length"
          />
          <StatTile
            label="Đang áp dụng"
            :value="countActive"
          />
          <StatTile
            label="Chặn cứng"
            :value="countByAction('Block')"
          />
          <StatTile
            label="Cần duyệt HR"
            :value="countByAction('Require HR Approval')"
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
          v-else-if="error && !blackouts.length"
          class="text-xs text-amber-500 text-center px-4 py-2"
        >
          {{ error }}
        </p>

        <EmptyState
          v-else-if="!blackouts.length"
          icon="📭"
          text="Chưa có kỳ cấm nghỉ nào"
          subtext="Thêm một cửa sổ hạn chế nghỉ phép (Cảnh báo / Chặn / Cần duyệt HR) để điều tiết lịch nghỉ của nhân viên."
        />

        <!-- Rule list -->
        <ul
          v-else
          class="space-y-2"
        >
          <li
            v-for="b in blackouts"
            :key="b.name"
            class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
          >
            <div class="flex items-start justify-between gap-3 flex-wrap">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-semibold text-app-text-primary truncate">
                    {{ b.blackout_name || '—' }}
                  </span>
                  <StatusBadge :status="b.action || 'Warning'" />
                  <span
                    v-if="b.is_active === false"
                    class="text-[10px] px-1.5 py-0.5 rounded-full bg-app-bg border border-app-border text-app-text-muted"
                  >Tạm dừng</span>
                </div>
                <p class="text-xs text-app-text-muted mt-0.5">
                  {{ formatDate(b.from_date) || '—' }} → {{ formatDate(b.to_date) || '—' }}
                  <span v-if="b.applies_to_leave_type"> · loại phép: {{ b.applies_to_leave_type }}</span>
                </p>
                <p
                  v-if="b.company || b.branch || b.department"
                  class="text-[11px] text-app-text-muted mt-0.5"
                >
                  <span v-if="b.company">{{ b.company }}</span>
                  <span v-if="b.branch"> · {{ b.branch }}</span>
                  <span v-if="b.department"> · {{ b.department }}</span>
                </p>
                <p
                  v-if="b.reason"
                  class="text-[13px] text-app-text-secondary mt-2 whitespace-pre-wrap break-words"
                >
                  {{ b.reason }}
                </p>
              </div>

              <div class="flex items-center gap-1.5 shrink-0">
                <AppButton
                  variant="ghost"
                  size="xs"
                  :disabled="saving"
                  @click="toggleActive(b)"
                >
                  {{ b.is_active === false ? 'Bật' : 'Tạm dừng' }}
                </AppButton>
                <AppButton
                  variant="ghost"
                  size="xs"
                  :disabled="saving"
                  @click="openEdit(b)"
                >
                  Sửa
                </AppButton>
                <AppButton
                  variant="danger-ghost"
                  size="xs"
                  :disabled="saving"
                  @click="onDelete(b)"
                >
                  Xóa
                </AppButton>
              </div>
            </div>
          </li>
        </ul>
      </template>

      <!-- Create / Edit modal -->
      <ModalWrapper
        v-model="showModal"
        size="lg"
      >
        <template #header>
          <div class="px-8 pt-8 pb-4">
            <h3 class="text-base font-semibold text-app-text-primary">
              {{ editingName ? 'Sửa kỳ cấm nghỉ' : 'Thêm kỳ cấm nghỉ' }}
            </h3>
            <p class="text-xs text-app-text-muted mt-1">
              Cửa sổ thời gian hạn chế nghỉ phép (theo công ty / chi nhánh / phòng ban / loại phép).
            </p>
          </div>
        </template>

        <div class="px-8 pb-2 space-y-4">
          <Field label="Tên kỳ cấm *">
            <input
              v-model="form.blackoutName"
              type="text"
              placeholder="VD: Cấm nghỉ Tết Nguyên Đán"
              class="hr-input"
            >
          </Field>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Từ ngày *">
              <input
                v-model="form.fromDate"
                type="date"
                class="hr-input"
              >
            </Field>
            <Field label="Đến ngày *">
              <input
                v-model="form.toDate"
                type="date"
                class="hr-input"
              >
            </Field>
          </div>

          <Field label="Hành động">
            <select
              v-model="form.action"
              class="hr-input"
            >
              <option
                v-for="a in ACTION_OPTIONS"
                :key="a.value"
                :value="a.value"
              >
                {{ a.label }}
              </option>
            </select>
          </Field>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Công ty">
              <input
                v-model="form.company"
                type="text"
                placeholder="Tên công ty"
                class="hr-input"
              >
            </Field>
            <Field label="Chi nhánh (tuỳ chọn)">
              <input
                v-model="form.branch"
                type="text"
                class="hr-input"
              >
            </Field>
            <Field label="Phòng ban (tuỳ chọn)">
              <input
                v-model="form.department"
                type="text"
                class="hr-input"
              >
            </Field>
          </div>

          <Field label="Loại phép áp dụng (tuỳ chọn)">
            <input
              v-model="form.appliesToLeaveType"
              type="text"
              placeholder="Để trống = áp dụng mọi loại phép"
              class="hr-input"
            >
          </Field>

          <Field label="Lý do *">
            <textarea
              v-model="form.reason"
              rows="3"
              placeholder="Giải thích lý do hạn chế nghỉ phép"
              class="hr-input resize-none"
            />
          </Field>

          <label class="flex items-center gap-2 text-xs text-app-text-secondary cursor-pointer">
            <input
              v-model="form.isActive"
              type="checkbox"
              class="w-4 h-4 accent-indigo-600"
            >
            Đang áp dụng
          </label>

          <p
            v-if="formError"
            class="text-xs text-red-500"
          >
            {{ formError }}
          </p>
        </div>

        <template #footer>
          <AppButton
            variant="ghost"
            size="sm"
            @click="closeModal"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="primary"
            size="sm"
            :loading="saving"
            :disabled="saving"
            @click="onSubmit"
          >
            {{ editingName ? 'Lưu' : 'Tạo' }}
          </AppButton>
        </template>
      </ModalWrapper>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import AppButton from '../components/AppButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import EmptyState from '../components/EmptyState.vue'
import StatTile from '../components/StatTile.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import Field from '../components/Field.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useBlackout } from '../composables/useBlackout.js'
import { useNotify } from '../composables/useNotify.js'
import { formatDate } from '../utils/format.js'

const { employee } = useHrAuth()
const {
  blackouts,
  loading,
  error,
  unavailable,
  saving,
  load,
  create,
  update,
  remove,
} = useBlackout()
const notify = useNotify()

// "Cấm nghỉ" defaults to the signed-in employee's company when known.
function defaultCompany() {
  return (employee && employee.value && (employee.value.company || '')) || ''
}

// scopeFilter: 'active' | 'inactive' | 'all'
const SCOPE_OPTIONS = [
  { value: 'active', label: 'Đang áp dụng' },
  { value: 'inactive', label: 'Tạm dừng' },
  { value: 'all', label: 'Tất cả' },
]
const scopeFilter = ref('active')

const ACTION_OPTIONS = [
  { value: 'Warning', label: 'Cảnh báo (cho phép nghỉ)' },
  { value: 'Require HR Approval', label: 'Cần HR duyệt' },
  { value: 'Block', label: 'Chặn cứng (không cho nghỉ)' },
]

const countActive = computed(() => blackouts.value.filter(b => b.is_active !== false).length)
function countByAction(action) {
  return blackouts.value.filter(b => (b.action || '') === action && b.is_active !== false).length
}

// ── Modal / form ───────────────────────────────────────────────────────────
const showModal = ref(false)
const editingName = ref('')
const formError = ref('')
const form = reactive({
  blackoutName: '',
  company: '',
  fromDate: '',
  toDate: '',
  reason: '',
  branch: '',
  department: '',
  appliesToLeaveType: '',
  isActive: true,
  action: 'Warning',
})

function resetForm() {
  form.blackoutName = ''
  form.company = defaultCompany()
  form.fromDate = ''
  form.toDate = ''
  form.reason = ''
  form.branch = ''
  form.department = ''
  form.appliesToLeaveType = ''
  form.isActive = true
  form.action = 'Warning'
  formError.value = ''
}

function openCreate() {
  editingName.value = ''
  resetForm()
  showModal.value = true
}

function openEdit(b) {
  editingName.value = b.name
  form.blackoutName = b.blackout_name || ''
  form.company = b.company || ''
  form.fromDate = b.from_date || ''
  form.toDate = b.to_date || ''
  form.reason = b.reason || ''
  form.branch = b.branch || ''
  form.department = b.department || ''
  form.appliesToLeaveType = b.applies_to_leave_type || ''
  form.isActive = b.is_active !== false
  form.action = b.action || 'Warning'
  formError.value = ''
  showModal.value = true
}

function closeModal() {
  showModal.value = false
  editingName.value = ''
  formError.value = ''
}

function validate() {
  if (!(form.blackoutName || '').trim()) return 'Vui lòng nhập tên kỳ cấm.'
  if (!(form.company || '').trim()) return 'Vui lòng nhập công ty.'
  if (!form.fromDate || !form.toDate) return 'Vui lòng chọn khoảng thời gian.'
  if (form.fromDate > form.toDate) return 'Từ ngày phải trước hoặc bằng Đến ngày.'
  if (!(form.reason || '').trim()) return 'Vui lòng nhập lý do.'
  return ''
}

async function onSubmit() {
  const err = validate()
  if (err) {
    formError.value = err
    return
  }
  try {
    if (editingName.value) {
      await update({
        name: editingName.value,
        fields: {
          blackout_name: form.blackoutName.trim(),
          from_date: form.fromDate,
          to_date: form.toDate,
          reason: form.reason.trim(),
          branch: form.branch || undefined,
          department: form.department || undefined,
          applies_to_leave_type: form.appliesToLeaveType || undefined,
          is_active: form.isActive,
          action: form.action,
        },
      })
      notify.success('Đã cập nhật kỳ cấm nghỉ.')
    } else {
      await create({
        blackoutName: form.blackoutName.trim(),
        company: form.company.trim(),
        fromDate: form.fromDate,
        toDate: form.toDate,
        reason: form.reason.trim(),
        branch: form.branch,
        department: form.department,
        appliesToLeaveType: form.appliesToLeaveType,
        isActive: form.isActive,
        action: form.action,
      })
      notify.success('Đã tạo kỳ cấm nghỉ.')
    }
    showModal.value = false
    await reload()
  } catch (e) {
    formError.value = (e && e.message) || 'Không lưu được, vui lòng thử lại.'
  }
}

async function onDelete(b) {
  const ok = await notify.confirm(`Xóa kỳ cấm "${b.blackout_name || b.name}"?`)
  if (!ok) return
  try {
    await remove({ name: b.name })
    notify.success('Đã xóa kỳ cấm nghỉ.')
  } catch (e) {
    notify.error((e && e.message) || 'Không xóa được.')
  }
}

async function toggleActive(b) {
  const next = b.is_active === false
  try {
    await update({ name: b.name, fields: { is_active: next } })
    notify.success(next ? 'Đã bật kỳ cấm.' : 'Đã tạm dừng kỳ cấm.')
  } catch (e) {
    notify.error((e && e.message) || 'Không cập nhật được.')
  }
}

// ── Data loading ───────────────────────────────────────────────────────────
async function reload() {
  const isActive =
    scopeFilter.value === 'active' ? true
      : scopeFilter.value === 'inactive' ? false
        : null
  await load({ isActive })
}

function setScopeFilter(value) {
  scopeFilter.value = value
  reload()
}

onMounted(reload)
</script>

<style scoped>
.hr-input {
  width: 100%;
  border: 1px solid var(--app-border, #e5e7eb);
  border-radius: 0.5rem;
  padding: 0.5rem 0.75rem;
  font-size: 0.875rem;
  background: var(--app-bg, #fff);
  color: var(--app-text-primary, #111);
  outline: none;
  transition: border-color 0.15s ease;
}
.hr-input::placeholder {
  color: var(--app-text-muted, #9ca3af);
}
.hr-input:focus {
  border-color: var(--app-primary, #6366f1);
  box-shadow: 0 0 0 1px var(--app-primary, #6366f1);
}
</style>
