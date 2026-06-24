<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="⏱️"
      title="Ca làm việc"
      subtitle="Cấu hình ca làm việc"
    >
      <template #actions>
        <AppButton
          variant="primary"
          size="sm"
          @click="openNew"
        >
          ＋ Thêm ca
        </AppButton>
      </template>
    </PageHeader>

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <div class="flex items-center gap-2">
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
        v-if="shiftTypes.length || loading"
        class="grid grid-cols-3 gap-2"
      >
        <StatTile
          label="Tổng ca"
          :value="shiftTypes.length"
        />
        <StatTile
          label="Qua đêm"
          :value="countOvernight()"
        />
        <StatTile
          label="Có OT"
          :value="countOT()"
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
        v-else-if="error && !shiftTypes.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ error }}
      </p>

      <EmptyState
        v-else-if="!shiftTypes.length"
        icon="⏱️"
        text="Không có ca làm việc"
        subtext="Chưa cấu hình ca nào. Nhấn “Thêm ca” để tạo (cần quyền Shift Type)."
      />

      <!-- Shift list -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="s in shiftTypes"
          :key="s.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3 cursor-pointer hover:border-indigo-500/40 transition-colors"
          @click="openEdit(s)"
        >
          <div class="flex items-center gap-3">
            <div class="flex-1 min-w-0">
              <p class="text-sm font-semibold text-app-text-primary truncate">
                {{ s.name }}
              </p>
              <p class="text-[11px] text-app-text-muted">
                {{ fmtTime(s.start_time) }} → {{ fmtTime(s.end_time) }}
                <span
                  v-if="s.vn_shift_duration_hours"
                  class="ml-1"
                >· {{ s.vn_shift_duration_hours }}h</span>
              </p>
            </div>
            <span
              class="text-[9px] px-2 py-0.5 rounded-full border border-black/5"
              :class="shiftTypeBadge(s)"
            >
              {{ shiftTypeSummary(s) }}
            </span>
          </div>
        </li>
      </ul>
    </div>

    <!-- Create / Edit modal -->
    <ModalWrapper
      v-model="formOpen"
      size="lg"
      :persistent="saving"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            {{ isNew ? 'Thêm ca làm việc' : 'Sửa ca làm việc' }}
          </h3>
          <p
            v-if="!isNew"
            class="text-[11px] text-app-text-muted mt-0.5"
          >
            {{ form.name }}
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

        <div class="grid grid-cols-2 gap-3">
          <Field label="Tên ca">
            <input
              v-model="form.shift_name"
              required
              class="hr-input"
              :disabled="!isNew"
            >
          </Field>
          <Field label="Giờ ca (h)">
            <input
              v-model.number="form.vn_shift_duration_hours"
              type="number"
              step="0.5"
              min="0"
              class="hr-input"
            >
          </Field>
          <Field label="Giờ bắt đầu">
            <input
              v-model="form.start_time"
              type="time"
              class="hr-input"
            >
          </Field>
          <Field label="Giờ kết thúc">
            <input
              v-model="form.end_time"
              type="time"
              class="hr-input"
            >
          </Field>
        </div>

        <div class="rounded-2xl border border-app-border p-3 space-y-3">
          <p class="text-[11px] font-bold text-app-text-secondary uppercase tracking-wider">
            Cửa sổ chấm công (phút)
          </p>
          <div class="grid grid-cols-2 gap-3">
            <Field label="Sớm nhất check-in">
              <input
                v-model.number="form.vn_earliest_checkin_minutes"
                type="number"
                min="0"
                class="hr-input"
              >
            </Field>
            <Field label="Muộn nhất check-in">
              <input
                v-model.number="form.vn_latest_checkin_minutes"
                type="number"
                min="0"
                class="hr-input"
              >
            </Field>
            <Field label="Sớm nhất check-out">
              <input
                v-model.number="form.vn_earliest_checkout_minutes"
                type="number"
                min="0"
                class="hr-input"
              >
            </Field>
            <Field label="Muộn nhất check-out">
              <input
                v-model.number="form.vn_latest_checkout_minutes"
                type="number"
                min="0"
                class="hr-input"
              >
            </Field>
            <Field label="Giới hạn check-out sau ca">
              <input
                v-model.number="form.vn_max_checkout_after_end_minutes"
                type="number"
                min="0"
                class="hr-input"
              >
            </Field>
          </div>
        </div>

        <div class="rounded-2xl border border-app-border p-3 space-y-2">
          <p class="text-[11px] font-bold text-app-text-secondary uppercase tracking-wider">
            Tăng ca
          </p>
          <label class="flex items-center gap-2 text-xs text-app-text-secondary">
            <input
              v-model="form.vn_is_overnight_shift"
              type="checkbox"
              class="accent-indigo-600"
            > Ca qua đêm (qua nửa đêm)
          </label>
          <label class="flex items-center gap-2 text-xs text-app-text-secondary">
            <input
              v-model="form.vn_allow_overtime_before_shift"
              type="checkbox"
              class="accent-indigo-600"
            > Cho phép OT trước ca
          </label>
          <label class="flex items-center gap-2 text-xs text-app-text-secondary">
            <input
              v-model="form.vn_allow_overtime_after_shift"
              type="checkbox"
              class="accent-indigo-600"
            > Cho phép OT sau ca
          </label>
          <div class="grid grid-cols-2 gap-3 pt-1">
            <Field label="OT tối đa / ca (h)">
              <input
                v-model.number="form.vn_max_overtime_hours"
                type="number"
                step="0.5"
                min="0"
                class="hr-input"
              >
            </Field>
            <Field label="Tổng giờ tối đa (h)">
              <input
                v-model.number="form.vn_max_total_work_hours"
                type="number"
                step="0.5"
                min="0"
                class="hr-input"
              >
            </Field>
          </div>
        </div>

        <div class="flex justify-between gap-2 pt-1">
          <AppButton
            v-if="!isNew"
            variant="danger-ghost"
            type="button"
            :disabled="saving"
            @click="onDelete"
          >
            Xoá ca
          </AppButton>
          <div class="ml-auto flex gap-2">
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
              {{ saving ? 'Đang lưu…' : 'Lưu' }}
            </AppButton>
          </div>
        </div>
      </form>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrShiftsView — HR admin "Ca làm việc" (plan v5 §11 /hr/shifts,
 * doctype-design §A.1 — Shift Type custom fields).
 *
 * Lists Shift Type rows, creates/edits them in a modal exposing the VN
 * custom fields (overnight flag, check-in/out windows, OT settings). Backed
 * by the standard Frappe Shift Type DocType via useAdmin
 * (getList/createDoc/updateDoc/deleteDoc). Degrades gracefully on 404.
 */
import { ref, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import Field from '../components/Field.vue'
import { useAdmin } from '../composables/useAdmin.js'
import { useNotify } from '../composables/useNotify.js'
import { formatTime } from '../utils/format.js'
import { shiftTypeBadge, shiftTypeSummary } from '../utils/hrStatus.js'

const notify = useNotify()
const { shiftTypes, loading, error, loadShiftTypes, saveShiftType, deleteShiftType } = useAdmin()

const formOpen = ref(false)
const isNew = ref(false)
const saving = ref(false)
const formError = ref('')
const form = ref({})

const DEFAULT_SHIFT = () => ({
  name: '',
  shift_name: '',
  start_time: '08:00:00',
  end_time: '17:00:00',
  vn_is_overnight_shift: 0,
  vn_shift_duration_hours: null,
  vn_earliest_checkin_minutes: 60,
  vn_latest_checkin_minutes: 30,
  vn_earliest_checkout_minutes: 30,
  vn_latest_checkout_minutes: 60,
  vn_max_checkout_after_end_minutes: 360,
  vn_allow_overtime_after_shift: 0,
  vn_allow_overtime_before_shift: 0,
  vn_max_overtime_hours: 4,
  vn_max_total_work_hours: 20,
})

function fmtTime(t) { return formatTime(t) || '—' }

function countOvernight() { return shiftTypes.value.filter(s => s.vn_is_overnight_shift).length }
function countOT() {
  return shiftTypes.value.filter(s => s.vn_allow_overtime_after_shift || s.vn_allow_overtime_before_shift).length
}

async function reload() {
  try { await loadShiftTypes() } catch { /* friendly error in `error` */ }
}

function openNew() {
  isNew.value = true
  form.value = DEFAULT_SHIFT()
  formError.value = ''
  formOpen.value = true
}

function openEdit(s) {
  isNew.value = false
  form.value = { ...s, vn_is_overnight_shift: !!s.vn_is_overnight_shift,
    vn_allow_overtime_after_shift: !!s.vn_allow_overtime_after_shift,
    vn_allow_overtime_before_shift: !!s.vn_allow_overtime_before_shift }
  // Shift Type's name IS the shift label (this HRMS has no `shift_name` field)
  // — surface it in the (disabled) label field.
  form.value.shift_name = s.name
  formError.value = ''
  formOpen.value = true
}

function closeForm() {
  formOpen.value = false
  form.value = {}
}

async function onSave() {
  if (!form.value.shift_name?.trim()) {
    formError.value = 'Vui lòng nhập tên ca.'
    return
  }
  saving.value = true
  formError.value = ''
  try {
    // Shift Type's name IS the shift label (no `shift_name` field on this HRMS)
    // — set the doc name from the typed label and drop the unknown field.
    const { shift_name, ...rest } = form.value
    const payload = {
      ...rest,
      name: isNew.value ? shift_name.trim() : (form.value.name || shift_name.trim()),
    }
    payload.vn_is_overnight_shift = payload.vn_is_overnight_shift ? 1 : 0
    payload.vn_allow_overtime_after_shift = payload.vn_allow_overtime_after_shift ? 1 : 0
    payload.vn_allow_overtime_before_shift = payload.vn_allow_overtime_before_shift ? 1 : 0
    await saveShiftType(payload, { isNew: isNew.value })
    notify.success(isNew.value ? 'Đã tạo ca làm việc' : 'Đã cập nhật ca làm việc')
    closeForm()
  } catch (err) {
    formError.value = err.message
  } finally {
    saving.value = false
  }
}

async function onDelete() {
  if (!await notify.confirm(`Xoá ca “${form.value.name}”? Hành động này không thể hoàn tác.`)) return
  saving.value = true
  try {
    await deleteShiftType(form.value.name)
    notify.success('Đã xoá ca làm việc')
    closeForm()
  } catch (err) {
    formError.value = err.message
  } finally {
    saving.value = false
  }
}

onMounted(reload)
</script>
