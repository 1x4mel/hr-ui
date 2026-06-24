<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🔁"
      title="Bàn giao công việc"
      subtitle="Nhiệm vụ bàn giao khi nghỉ phép"
    />

    <div class="mt-4 flex-1 max-w-3xl mx-auto w-full space-y-6 pb-10">
      <!-- Backend not shipped yet -->
      <EmptyState
        v-if="unavailable"
        icon="🚧"
        text="Tính năng bàn giao chưa khả dụng"
        subtext="VN Leave Handover Task chưa được cài trên hệ thống. Vui lòng liên hệ HR."
      />

      <template v-else>
        <!-- Top toolbar: create a new handover (the departing employee hands work off) -->
        <div
          v-if="hasEmployeeRecord"
          class="flex justify-end mb-1"
        >
          <AppButton
            variant="primary"
            size="sm"
            :disabled="creating"
            @click="openCreate"
          >
            <span class="mr-1">➕</span>{{ creating ? 'Đang tạo…' : 'Tạo bàn giao' }}
          </AppButton>
        </div>

        <!-- Employee inbox: tasks handed TO me (the receiver drives the lifecycle) -->
        <section v-if="hasEmployeeRecord || myHandovers.length">
          <div class="flex items-center justify-between gap-2 mb-3">
            <h2 class="text-sm font-semibold text-app-text-primary">
              Bàn giao cho tôi
              <span class="ml-1 text-[11px] text-app-text-muted">
                ({{ myOpenCount }}/{{ myHandovers.length }})
              </span>
            </h2>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loadingMine"
              @click="refreshOwn"
            >
              <span class="mr-1">🔄</span>{{ loadingMine ? 'Đang tải…' : 'Làm mới' }}
            </AppButton>
          </div>

          <p
            v-if="error && !myHandovers.length"
            class="text-xs text-red-500 text-center px-4 py-2"
          >
            {{ error }}
          </p>

          <EmptyState
            v-else-if="!myHandovers.length"
            icon="📭"
            text="Không có nhiệm vụ bàn giao"
            subtext="Khi đồng nghiệp bàn giao công việc trước khi nghỉ phép, danh sách sẽ hiện tại đây."
          />

          <ul
            v-else
            class="space-y-2"
          >
            <li
              v-for="h in myHandovers"
              :key="h.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-start gap-3">
                <div class="w-9 h-9 shrink-0 rounded-full bg-indigo-600/15 text-indigo-600 flex items-center justify-center text-xs font-bold">
                  {{ initialsOf(h.from_employee) }}
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-sm font-semibold text-app-text-primary truncate">
                      {{ employeeLabel(h.from_employee) }}
                    </span>
                    <StatusBadge :status="h.status || 'Pending'" />
                  </div>
                  <p class="text-xs text-app-text-muted mt-0.5">
                    Đơn phép {{ shortName(h.leave_application) }} · Bàn giao ngày {{ formatDate(h.handover_date) || '—' }}
                  </p>
                  <p
                    v-if="h.description"
                    class="text-[13px] text-app-text-secondary mt-2 whitespace-pre-wrap break-words"
                  >
                    {{ h.description }}
                  </p>
                  <p
                    v-if="h.note"
                    class="text-[11px] text-app-text-muted mt-1.5 italic"
                  >
                    Ghi chú: {{ h.note }}
                  </p>

                  <!-- Receiver actions: drive the lifecycle -->
                  <div
                    v-if="isMineToAction(h)"
                    class="flex items-center gap-2 mt-3 flex-wrap"
                  >
                    <AppButton
                      v-if="(h.status || '').toLowerCase() === 'pending'"
                      variant="success"
                      size="xs"
                      :loading="busyName === h.name"
                      :disabled="busyName === h.name"
                      @click="onTransition(h, 'In Progress')"
                    >
                      Bắt đầu
                    </AppButton>
                    <AppButton
                      v-if="(h.status || '').toLowerCase() === 'in progress'"
                      variant="primary"
                      size="xs"
                      :loading="busyName === h.name"
                      :disabled="busyName === h.name"
                      @click="onTransition(h, 'Completed')"
                    >
                      Hoàn thành
                    </AppButton>
                    <AppButton
                      v-if="!isTerminal(h)"
                      variant="danger-ghost"
                      size="xs"
                      :loading="busyName === h.name"
                      :disabled="busyName === h.name"
                      @click="onTransition(h, 'Cancelled')"
                    >
                      Hủy
                    </AppButton>
                    <AppButton
                      v-if="isTerminal(h)"
                      variant="ghost"
                      size="xs"
                      :loading="busyName === h.name"
                      :disabled="busyName === h.name"
                      @click="onTransition(h, 'Pending')"
                    >
                      Mở lại
                    </AppButton>
                  </div>
                </div>
              </div>
            </li>
          </ul>
        </section>

        <!-- Manager / HR panel: all handovers -->
        <section v-if="showManagerPanel">
          <div class="flex items-center justify-between gap-2 mb-3">
            <h2 class="text-sm font-semibold text-app-text-primary">
              Tất cả bàn giao
              <span class="ml-1 text-[11px] text-app-text-muted">
                ({{ allOpenCount }}/{{ allHandovers.length }})
              </span>
            </h2>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loadingAll"
              @click="refreshAll"
            >
              <span class="mr-1">🔄</span>{{ loadingAll ? 'Đang tải…' : 'Làm mới' }}
            </AppButton>
          </div>

          <EmptyState
            v-if="!allHandovers.length"
            icon="🗂️"
            text="Chưa có nhiệm vụ bàn giao nào"
            subtext="Tất cả các bàn giao (của mọi nhân viên) sẽ hiện tại đây."
          />

          <ul
            v-else
            class="space-y-2"
          >
            <li
              v-for="h in allHandovers"
              :key="h.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-sm font-semibold text-app-text-primary truncate">
                      {{ employeeLabel(h.from_employee) }}
                      <span class="text-app-text-muted font-normal">→</span>
                      {{ employeeLabel(h.to_employee) }}
                    </span>
                    <StatusBadge :status="h.status || 'Pending'" />
                  </div>
                  <p class="text-xs text-app-text-muted mt-0.5">
                    Đơn phép {{ shortName(h.leave_application) }} · {{ formatDate(h.handover_date) || '—' }}
                    <span v-if="h.completed_at"> · hoàn thành {{ formatTimeAgo(h.completed_at) }}</span>
                  </p>
                </div>
              </div>
              <p
                v-if="h.description"
                class="text-[13px] text-app-text-secondary mt-2 whitespace-pre-wrap break-words"
              >
                {{ h.description }}
              </p>
            </li>
          </ul>
        </section>

        <!-- No employee record + not HR → hint -->
        <EmptyState
          v-if="!hasEmployeeRecord && !showManagerPanel && !unavailable"
          icon="👤"
          text="Tài khoản chưa liên kết nhân viên"
          subtext="Bạn cần có hồ sơ nhân viên để nhận nhiệm vụ bàn giao."
        />
      </template>
    </div>

    <!-- Create-handover modal: the departing employee hands work to a colleague.
         HR/manager may set from_employee to anyone; a plain employee is locked to
         themselves (backend enforces this). -->
    <ModalWrapper
      v-model="showCreate"
      size="md"
      :persistent="creating"
    >
      <template #header>
        <div class="px-8 pt-8 pb-4 border-b border-app-border">
          <h3 class="text-base font-semibold text-app-text-primary">
            Tạo nhiệm vụ bàn giao
          </h3>
          <p class="text-xs text-app-text-muted mt-1">
            Bàn giao công việc cho đồng nghiệp trước khi nghỉ phép.
          </p>
        </div>
      </template>

      <div class="px-8 py-5 space-y-4">
        <p
          v-if="createError"
          class="text-xs text-red-500"
        >
          {{ createError }}
        </p>

        <div>
          <label class="handover-field-label">Đơn nghỉ phép <span class="text-red-500">*</span></label>
          <SearchableSelect
            v-model="form.leaveApplication"
            :async-search-fn="searchLeaveApplications"
            placeholder="Tìm đơn nghỉ phép…"
            clearable
          />
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="handover-field-label">Người bàn giao <span class="text-red-500">*</span></label>
            <SearchableSelect
              v-model="form.fromEmployee"
              :async-search-fn="searchEmployees"
              :disabled="!canPickFromEmployee"
              :placeholder="canPickFromEmployee ? 'Tìm nhân viên…' : (form.fromEmployee || '—')"
              clearable
            />
          </div>
          <div>
            <label class="handover-field-label">Người nhận <span class="text-red-500">*</span></label>
            <SearchableSelect
              v-model="form.toEmployee"
              :async-search-fn="searchEmployees"
              placeholder="Tìm nhân viên nhận bàn giao…"
              clearable
            />
            <!-- Auto-suggested receivers based on the departing employee's team -->
            <div
              v-if="receiverSuggestions.length"
              class="mt-2 flex flex-wrap gap-1.5"
            >
              <span class="text-[11px] text-app-text-muted self-center">Gợi ý:</span>
              <button
                v-for="s in receiverSuggestions"
                :key="s.name"
                type="button"
                class="handover-suggestion-chip"
                :class="{ 'handover-suggestion-chip--active': form.toEmployee === s.name }"
                :title="reasonLabel(s.reason)"
                @click="form.toEmployee = s.name"
              >
                {{ s.label }}
                <span class="handover-suggestion-chip__tag">{{ reasonLabel(s.reason) }}</span>
              </button>
            </div>
            <p
              v-else-if="loadingSuggestions"
              class="text-[11px] text-app-text-muted mt-2"
            >
              Đang tìm đồng nghiệp phù hợp…
            </p>
          </div>
        </div>

        <div>
          <label class="handover-field-label">Ngày bàn giao <span class="text-red-500">*</span></label>
          <input
            v-model="form.handoverDate"
            type="date"
            class="handover-input"
          >
        </div>

        <div>
          <label class="handover-field-label">Nội dung bàn giao <span class="text-red-500">*</span></label>
          <textarea
            v-model="form.description"
            rows="3"
            class="handover-input resize-y"
            placeholder="Mô tả công việc cần bàn giao, tiến độ, lưu ý…"
          />
        </div>

        <div>
          <label class="handover-field-label">Ghi chú (không bắt buộc)</label>
          <textarea
            v-model="form.note"
            rows="2"
            class="handover-input resize-y"
            placeholder="Ghi chú thêm cho người nhận…"
          />
        </div>
      </div>

      <template #footer>
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="creating"
          @click="closeCreate"
        >
          Hủy
        </AppButton>
        <AppButton
          variant="primary"
          size="sm"
          :loading="creating"
          :disabled="creating"
          @click="onCreate"
        >
          Tạo bàn giao
        </AppButton>
      </template>
    </ModalWrapper>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import AppButton from '../components/AppButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import EmptyState from '../components/EmptyState.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import SearchableSelect from '../components/SearchableSelect.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useHandover } from '../composables/useHandover.js'
import { useNotify } from '../composables/useNotify.js'
import { useHrMetadata } from '../composables/useHrMetadata.js'
import { formatDate, formatTimeAgo } from '../utils/format.js'

const { employee, isHrManager, isAdmin } = useHrAuth()
const {
  myHandovers,
  allHandovers,
  loadingMine,
  loadingAll,
  error,
  unavailable,
  busyName,
  creating,
  receiverSuggestions,
  loadingSuggestions,
  loadMine,
  loadAll,
  create,
  transition,
  loadReceiverSuggestions,
} = useHandover()
const notify = useNotify()
const { searchLink } = useHrMetadata()

// Reason tag captions matching backend RECEIVER_REASON (utils/handover.py).
const REASON_LABELS = {
  direct_report: 'Cấp dưới',
  colleague: 'Cùng phòng ban',
  manager: 'Quản lý',
}
function reasonLabel(reason) {
  return REASON_LABELS[reason] || ''
}

const showManagerPanel = computed(() => isHrManager.value || isAdmin.value)
const hasEmployeeRecord = computed(() => !!employee.value)

const myOpenCount = computed(
  () => myHandovers.value.filter(h => !isTerminal(h)).length
)
const allOpenCount = computed(
  () => allHandovers.value.filter(h => !isTerminal(h)).length
)

function isTerminal(h) {
  const s = String(h && h.status || '').toLowerCase()
  return s === 'completed' || s === 'cancelled'
}

// The receiver only drives rows handed *to* them (my_handovers are by definition
// to_employee = caller), so every row in myHandovers is actionable.
function isMineToAction() {
  return true
}

function shortName(name) {
  if (!name) return '—'
  return String(name)
}

function initialsOf(emp) {
  const name = emp || ''
  return (name.split(/[\s-]+/).filter(Boolean).slice(-2).map(w => w[0] || '').join('') || '?').toUpperCase()
}

function employeeLabel(emp) {
  return emp || '—'
}

async function onTransition(h, target) {
  const verbMap = {
    'In Progress': 'bắt đầu',
    Completed: 'hoàn thành',
    Cancelled: 'hủy',
    Pending: 'mở lại',
  }
  const verb = verbMap[target] || 'cập nhật'
  const ok = await notify.confirm(`Xác nhận ${verb} nhiệm vụ bàn giao "${shortName(h.name)}"?`)
  if (!ok) return
  let note = ''
  if (target === 'Completed' || target === 'Cancelled') {
    note = (window.prompt('Ghi chú (không bắt buộc):') || '').trim()
  }
  try {
    const res = await transition({ name: h.name, status: target, note })
    notify.success((res && res.message) || 'Đã cập nhật.')
  } catch (err) {
    notify.error(err && err.message ? err.message : 'Không cập nhật được trạng thái.')
  }
}

// ── Create-handover form ───────────────────────────────────────────────────
// A plain employee can only create a handover for themselves (backend enforces
// this via _require_manager → from_employee must equal current employee). HR /
// admin may set from_employee to anyone.
const canPickFromEmployee = computed(() => isHrManager.value || isAdmin.value)
const showCreate = ref(false)
const createError = ref('')
const todayStr = () => new Date().toISOString().slice(0, 10)

function blankForm() {
  const myName = employee.value?.name || ''
  return {
    leaveApplication: '',
    fromEmployee: canPickFromEmployee.value ? '' : myName,
    toEmployee: '',
    handoverDate: todayStr(),
    description: '',
    note: '',
  }
}
const form = reactive(blankForm())

function openCreate() {
  Object.assign(form, blankForm())
  createError.value = ''
  showCreate.value = true
  // Pre-fetch receiver suggestions for the departing employee (self for plain
  // employees; reloaded when HR picks a different from_employee — see watch).
  refreshSuggestions(form.fromEmployee)
}

function refreshSuggestions(emp) {
  if (!emp) {
    receiverSuggestions.value = []
    return
  }
  loadReceiverSuggestions(emp)
}

// HR/admin can change from_employee in the form — re-suggest accordingly.
watch(
  () => form.fromEmployee,
  (next) => {
    if (showCreate.value && canPickFromEmployee.value) {
      refreshSuggestions(next)
    }
  }
)

function closeCreate() {
  if (creating.value) return
  showCreate.value = false
  receiverSuggestions.value = []
}

/** Async employee search backed by Frappe search_link (active employees). */
async function searchEmployees(txt) {
  return searchLink('Employee', txt || '', 20, ['employee_name'])
}

/** Async Leave Application search (non-terminal, so the leave is still relevant). */
async function searchLeaveApplications(txt) {
  return searchLink('Leave Application', txt || '', 20, ['employee_name', 'leave_type'])
}

function validateForm() {
  if (!form.leaveApplication) return 'Vui lòng chọn đơn nghỉ phép.'
  if (!form.fromEmployee) return 'Vui lòng chọn người bàn giao.'
  if (!form.toEmployee) return 'Vui lòng chọn người nhận.'
  if (form.fromEmployee === form.toEmployee) return 'Người nhận phải khác người bàn giao.'
  if (!form.handoverDate) return 'Vui lòng chọn ngày bàn giao.'
  if (!form.description.trim()) return 'Vui lòng nhập nội dung bàn giao.'
  return ''
}

async function onCreate() {
  const err = validateForm()
  if (err) {
    createError.value = err
    return
  }
  createError.value = ''
  try {
    const res = await create({
      leaveApplication: form.leaveApplication,
      fromEmployee: form.fromEmployee,
      toEmployee: form.toEmployee,
      handoverDate: form.handoverDate,
      description: form.description,
      note: form.note,
    })
    notify.success((res && res.message) || 'Đã tạo nhiệm vụ bàn giao.')
    showCreate.value = false
  } catch (e) {
    createError.value = e && e.message ? e.message : 'Không tạo được nhiệm vụ bàn giao.'
  }
}

async function refreshOwn() {
  await loadMine()
}
async function refreshAll() {
  await loadAll()
}

onMounted(async () => {
  if (hasEmployeeRecord.value) await loadMine()
  if (showManagerPanel.value) await loadAll()
  // If neither (e.g. admin with no employee record), the backend will just
  // return empty — no need to call.
  if (!unavailable.value && !hasEmployeeRecord.value && !showManagerPanel.value) {
    await loadMine()
  }
})
</script>

<style scoped>
.handover-field-label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: var(--app-text-secondary, #475569);
  margin-bottom: 4px;
}
.handover-input {
  width: 100%;
  background: var(--app-surface, #fff);
  border: 1px solid var(--app-border, #e2e8f0);
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 13px;
  color: var(--app-text-primary, #0f172a);
  outline: none;
  transition: border-color 0.15s ease;
}
.handover-input:focus {
  border-color: var(--app-accent, #4f46e5);
}
.handover-suggestion-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 9999px;
  border: 1px solid var(--app-border, #e2e8f0);
  background: var(--app-surface, #fff);
  color: var(--app-text-secondary, #475569);
  font-size: 12px;
  line-height: 1.4;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.handover-suggestion-chip:hover {
  border-color: var(--app-accent, #4f46e5);
}
.handover-suggestion-chip--active {
  border-color: var(--app-accent, #4f46e5);
  background: rgba(79, 70, 229, 0.1);
  color: var(--app-accent, #4f46e5);
}
.handover-suggestion-chip__tag {
  font-size: 10px;
  opacity: 0.75;
}
</style>
