<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="⚙️"
      title="Cài đặt"
      subtitle="Quản lý master catalogs hệ thống HR"
    >
      <template #actions>
        <AppButton
          variant="ghost"
          size="sm"
          :loading="reloading"
          @click="reloadMetadata"
        >
          <span class="mr-1">♻️</span>Tải lại metadata
        </AppButton>
      </template>
    </PageHeader>

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <p class="text-xs text-app-text-muted">
        Tạo / sửa / xoá các catalog trực tiếp tại đây. Khi xong, nhấn “Tải lại metadata” để bộ nhớ đệm portal cập nhật ngay (chu kỳ tự động: 10 phút).
      </p>

      <!-- Summary tiles -->
      <div
        v-if="hasCatalogs || loading"
        class="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        <StatTile
          v-for="dt in CATALOG_DOCTYPES"
          :key="dt"
          :label="catalogLabel(dt)"
          :value="(catalogs[dt] || []).length"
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
        v-else-if="allEmpty && !loading"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        Không tải được master catalogs (các DocType gege_hr chưa sẵn sàng hoặc bạn không có quyền).
      </p>

      <!-- Editable catalogs → MasterCatalogManager -->
      <div class="space-y-3">
        <MasterCatalogManager
          v-for="cfg in EDITABLE_MASTERS"
          :key="cfg.doctype"
          :doctype="cfg.doctype"
          :label="cfg.label"
          :fields="cfg.fields"
          :name-field="cfg.nameField"
          :subtitle-field="cfg.subtitleField || ''"
          :active-field="cfg.activeField || ''"
          @change="onMasterChanged"
        />
      </div>

      <!-- Zero-Frappe P2 remainder: Holiday List (child-table master → dedicated RPC) -->
      <section class="bg-app-surface border border-app-border rounded-2xl px-4 py-3">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-app-text-primary">
            {{ catalogLabel('Holiday List') }}
          </h3>
          <div class="flex items-center gap-2">
            <span class="text-[11px] text-app-text-muted">{{ holidayLists.length }} mục</span>
            <AppButton
              variant="primary"
              size="sm"
              :loading="holidaySaving"
              @click="openNewHolidayList"
            >
              ＋ Thêm
            </AppButton>
          </div>
        </div>
        <p
          v-if="holidayLoadError"
          class="mt-1 text-[11px] text-amber-500"
        >
          {{ holidayLoadError }}
        </p>
        <ul
          v-else-if="holidayLists.length"
          class="mt-2 space-y-2"
        >
          <li
            v-for="h in holidayLists"
            :key="h.name"
            class="flex items-center gap-3 bg-app-bg border border-app-border rounded-xl px-3 py-2"
          >
            <div class="flex-1 min-w-0">
              <p class="text-sm font-semibold text-app-text-primary truncate">
                {{ h.name }}
              </p>
              <p class="text-[11px] text-app-text-muted truncate">
                {{ h.company || '—' }}
              </p>
            </div>
            <AppButton
              variant="ghost"
              size="sm"
              :loading="holidayOpening === h.name"
              @click="onEditHolidayList(h)"
            >
              Sửa
            </AppButton>
            <AppButton
              variant="ghost"
              size="sm"
              :loading="holidayDeleting === h.name"
              @click="onDeleteHolidayList(h)"
            >
              Xóa
            </AppButton>
          </li>
        </ul>
        <p
          v-else
          class="mt-2 text-[11px] text-app-text-muted"
        >
          Chưa có danh sách ngày lễ nào.
        </p>
      </section>

      <!-- Read-only catalogs (complex / child-table masters) -->
      <section
        v-for="dt in READ_ONLY"
        :key="`ro-${dt}`"
        class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
      >
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-app-text-primary">
            {{ catalogLabel(dt) }}
          </h3>
          <span class="text-[11px] text-app-text-muted">{{ (catalogs[dt] || []).length }} mục</span>
        </div>
        <p
          v-if="catalogsError[dt]"
          class="mt-1 text-[11px] text-amber-500"
        >
          {{ catalogsError[dt] }}
        </p>
        <ul
          v-else-if="(catalogs[dt] || []).length"
          class="mt-2 flex flex-wrap gap-1.5"
        >
          <li
            v-for="item in catalogs[dt]"
            :key="item.name"
            class="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
          >
            {{ item.name }}
          </li>
        </ul>
        <p
          v-else
          class="mt-2 text-[11px] text-app-text-muted"
        >
          Chưa có mục nào.
        </p>
        <p class="mt-1 text-[10px] text-app-text-muted/70">
          Catalog phức tạp — quản lý qua Frappe Desk.
        </p>
      </section>
    </div>

    <!-- Holiday List editor modal -->
    <ModalWrapper
      v-model="holidayOpen"
      size="md"
      :persistent="holidaySaving"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            {{ holidayEditing ? 'Sửa danh sách ngày lễ' : 'Tạo danh sách ngày lễ' }}
          </h3>
          <p class="text-[11px] text-app-text-muted mt-0.5">
            Thêm các ngày nghỉ lễ trong năm
          </p>
        </div>
      </template>

      <form
        class="px-6 pb-6 space-y-4"
        @submit.prevent="onSaveHolidayList"
      >
        <p
          v-if="holidayError"
          class="text-xs text-amber-500"
        >
          {{ holidayError }}
        </p>

        <div class="grid grid-cols-2 gap-3">
          <Field label="Tên danh sách lễ">
            <input
              v-model="holidayForm.holiday_list_name"
              type="text"
              required
              class="hr-input"
              :disabled="holidayEditing"
              placeholder="VD: Lễ 2026"
            >
          </Field>
          <Field label="Công ty">
            <input
              v-model="holidayForm.company"
              type="text"
              class="hr-input"
              placeholder="Để trống = công ty mặc định"
            >
          </Field>
        </div>

        <div>
          <div class="flex items-center justify-between mb-1">
            <p class="text-xs font-bold text-app-text-primary">
              Các ngày lễ
            </p>
            <AppButton
              variant="ghost"
              size="sm"
              type="button"
              @click="addHolidayRow"
            >
              ＋ Thêm ngày
            </AppButton>
          </div>
          <div
            v-for="(row, i) in holidayForm.holidays"
            :key="'hl' + i"
            class="flex items-center gap-2 mb-1"
          >
            <input
              v-model="row.holiday_date"
              type="date"
              required
              class="hr-input w-40"
            >
            <input
              v-model="row.description"
              type="text"
              placeholder="Mô tả (VD: Tết Dương Lịch)"
              required
              class="hr-input flex-1"
            >
            <label class="flex items-center gap-1 text-[11px] text-app-text-muted whitespace-nowrap">
              <input
                v-model="row.weekly_off"
                type="checkbox"
                class="accent-indigo-500"
              >
              Nghỉ tuần
            </label>
            <AppButton
              variant="ghost"
              size="sm"
              type="button"
              @click="removeHolidayRow(i)"
            >
              ✕
            </AppButton>
          </div>
          <p
            v-if="!holidayForm.holidays.length"
            class="text-[11px] text-app-text-muted"
          >
            Chưa có ngày lễ nào. Nhấn “＋ Thêm ngày”.
          </p>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <AppButton
            variant="ghost"
            type="button"
            :disabled="holidaySaving"
            @click="closeHolidayList"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="success"
            type="submit"
            :loading="holidaySaving"
          >
            {{ holidaySaving ? 'Đang lưu…' : 'Lưu danh sách lễ' }}
          </AppButton>
        </div>
      </form>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrSettingsView — HR Manager "Cài đặt" (plan v5 §11 /hr/settings; zero-frappe
 * plan §4.5 / G5+G6+G7).
 *
 * Browse + CRUD for the gege_hr master catalogs:
 *  - Editable via MasterCatalogManager (simple masters): VN Work Location,
 *    Leave Type, Department, Designation, Branch, Employment Type.
 *  - Read-only (complex / child-table): VN Attendance Policy.
 *  - Holiday List: dedicated inline editor (child-table master → holiday_master RPC).
 *
 * Backed by useAdmin (loadCatalogs for counts + read-only + Holiday List RPC) +
 * useHrMetadata (cache refresh). Degrades gracefully.
 */
import { ref, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import MasterCatalogManager from '../components/MasterCatalogManager.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import Field from '../components/Field.vue'
import { useAdmin } from '../composables/useAdmin.js'
import { useHrMetadata } from '../composables/useHrMetadata.js'
import { useNotify } from '../composables/useNotify.js'

const notify = useNotify()
const { catalogs, catalogsError, CATALOG_DOCTYPES, loading, loadCatalogs,
  holidayLists, loadHolidayLists, getHolidayList, saveHolidayList, deleteHolidayList } = useAdmin()
const { fetchMetadata } = useHrMetadata()

const reloading = ref(false)

const hasCatalogs = computed(() => CATALOG_DOCTYPES.some(dt => (catalogs.value[dt] || []).length))
const allEmpty = computed(() => CATALOG_DOCTYPES.every(dt => !(catalogs.value[dt] || []).length))

const LABELS = {
  'VN Work Location': 'Địa điểm làm việc',
  'VN Attendance Policy': 'Chính sách chấm công',
  'Leave Type': 'Loại nghỉ phép',
  'Holiday List': 'Danh sách ngày lễ',
  'Department': 'Phòng ban',
  'Designation': 'Chức danh',
  'Branch': 'Chi nhánh',
  'Employment Type': 'Loại hìnhNV',
}
function catalogLabel(dt) { return LABELS[dt] || dt }

// Masters too complex for the generic component (child tables / many fields).
const READ_ONLY = ['VN Attendance Policy']

// Field schemas for editable masters (zero-frappe §4.5 / G5+G6).
const EDITABLE_MASTERS = [
  {
    doctype: 'VN Work Location',
    label: 'Địa điểm làm việc',
    nameField: 'location_name',
    activeField: 'is_active',
    fields: [
      { fieldname: 'location_name', label: 'Tên địa điểm', fieldtype: 'Data', reqd: true, readOnlyOnEdit: true, fullWidth: true },
      { fieldname: 'company', label: 'Công ty', fieldtype: 'Link', options: 'Company', reqd: true },
      { fieldname: 'branch', label: 'Chi nhánh', fieldtype: 'Link', options: 'Branch' },
      { fieldname: 'is_active', label: 'Đang sử dụng', fieldtype: 'Check', hint: 'Đang sử dụng', default: 1 },
      { fieldname: 'allowed_radius_meters', label: 'Bán kính GPS (m)', fieldtype: 'Int', default: 50 },
      { fieldname: 'latitude', label: 'Vĩ độ', fieldtype: 'Float' },
      { fieldname: 'longitude', label: 'Kinh độ', fieldtype: 'Float' },
      { fieldname: 'allowed_wifi_ssid', label: 'WiFi SSID', fieldtype: 'Data' },
      { fieldname: 'allowed_ip_range', label: 'IP range', fieldtype: 'Data' },
      { fieldname: 'notes', label: 'Ghi chú', fieldtype: 'Small Text', fullWidth: true },
    ],
  },
  {
    doctype: 'Leave Type',
    label: 'Loại nghỉ phép',
    nameField: 'leave_type_name',
    fields: [
      { fieldname: 'leave_type_name', label: 'Tên loại nghỉ', fieldtype: 'Data', reqd: true, readOnlyOnEdit: true, fullWidth: true },
      { fieldname: 'is_paid_leave', label: 'Có lương', fieldtype: 'Check', hint: 'Nghỉ có lương' },
      { fieldname: 'is_carry_forward', label: 'Được phép chuyển kỳ', fieldtype: 'Check', hint: 'Cho phép chuyển dư sang kỳ sau' },
      { fieldname: 'include_holiday', label: 'Bao gồm ngày lễ', fieldtype: 'Check', hint: 'Đếm cả ngày lễ trong số ngày nghỉ' },
      { fieldname: 'max_leaves_allowed', label: 'Số ngày tối đa / năm', fieldtype: 'Float' },
    ],
  },
  {
    doctype: 'Department',
    label: 'Phòng ban',
    nameField: 'department_name',
    subtitleField: 'company',
    fields: [
      { fieldname: 'department_name', label: 'Tên phòng ban', fieldtype: 'Data', reqd: true, fullWidth: true },
      { fieldname: 'company', label: 'Công ty', fieldtype: 'Link', options: 'Company', reqd: true },
      { fieldname: 'parent_department', label: 'Phòng ban cha', fieldtype: 'Link', options: 'Department' },
    ],
  },
  {
    doctype: 'Designation',
    label: 'Chức danh',
    nameField: 'designation_name',
    subtitleField: 'department',
    fields: [
      { fieldname: 'designation_name', label: 'Tên chức danh', fieldtype: 'Data', reqd: true, fullWidth: true },
      { fieldname: 'department', label: 'Phòng ban', fieldtype: 'Link', options: 'Department' },
    ],
  },
  {
    doctype: 'Branch',
    label: 'Chi nhánh',
    nameField: 'branch',
    fields: [
      { fieldname: 'branch', label: 'Tên chi nhánh', fieldtype: 'Data', reqd: true, fullWidth: true },
    ],
  },
  {
    doctype: 'Employment Type',
    label: 'Loại hình nhân viên',
    nameField: 'employee_type_name',
    fields: [
      { fieldname: 'employee_type_name', label: 'Tên loại hình', fieldtype: 'Data', reqd: true, fullWidth: true },
    ],
  },
]

async function onMasterChanged() {
  // Refresh shared metadata cache so other views pick up the new master.
  await fetchMetadata(true).catch(() => {})
  await loadCatalogs().catch(() => {})
}

async function reloadMetadata() {
  reloading.value = true
  try {
    await fetchMetadata(true)
    await loadCatalogs()
    notify.success('Đã làm mới metadata')
  } catch {
    notify.error('Không làm mới được metadata')
  } finally {
    reloading.value = false
  }
}

// ── Holiday List (Zero-Frappe P2 remainder: dedicated child-table master) ──
const holidayOpen = ref(false)
const holidayEditing = ref(false)
const holidaySaving = ref(false)
const holidayOpening = ref('')
const holidayDeleting = ref('')
const holidayError = ref('')
const holidayLoadError = ref('')
const holidayForm = ref({ holiday_list_name: '', company: '', holidays: [] })

function blankHolidayRow() {
  return { holiday_date: '', description: '', weekly_off: false }
}
function addHolidayRow() {
  holidayForm.value.holidays.push(blankHolidayRow())
}
function removeHolidayRow(i) {
  holidayForm.value.holidays.splice(i, 1)
}
function openNewHolidayList() {
  holidayEditing.value = false
  holidayError.value = ''
  holidayForm.value = { holiday_list_name: '', company: '', holidays: [blankHolidayRow()] }
  holidayOpen.value = true
}
function closeHolidayList() {
  if (holidaySaving.value) return
  holidayOpen.value = false
  holidayError.value = ''
}

async function onEditHolidayList(h) {
  holidayOpening.value = h.name
  holidayError.value = ''
  try {
    const detail = await getHolidayList(h.name)
    holidayEditing.value = true
    holidayForm.value = {
      holiday_list_name: detail.holiday_list_name || detail.name || h.name,
      company: detail.company || h.company || '',
      holidays: (detail.holidays || []).map(r => ({
        holiday_date: (r.holiday_date || '').slice(0, 10),
        description: r.description || r.holiday_name || '',
        weekly_off: !!r.weekly_off,
      })),
    }
    if (!holidayForm.value.holidays.length) holidayForm.value.holidays.push(blankHolidayRow())
    holidayOpen.value = true
  } catch {
    notify.error('Không tải được chi tiết danh sách ngày lễ')
  } finally {
    holidayOpening.value = ''
  }
}

async function onSaveHolidayList() {
  holidayError.value = ''
  if (!holidayForm.value.holiday_list_name.trim()) {
    holidayError.value = 'Vui lòng nhập tên danh sách lễ.'
    return
  }
  if (!holidayForm.value.holidays.length) {
    holidayError.value = 'Cần ít nhất một ngày lễ.'
    return
  }
  holidaySaving.value = true
  try {
    const payload = {
      ...holidayForm.value,
      holiday_list_name: holidayForm.value.holiday_list_name.trim(),
      holidays: holidayForm.value.holidays.map(r => ({
        holiday_date: r.holiday_date,
        description: (r.description || '').trim(),
        weekly_off: r.weekly_off ? 1 : 0,
      })),
    }
    await saveHolidayList(payload)
    notify.success(holidayEditing.value ? 'Đã cập nhật danh sách ngày lễ' : 'Đã tạo danh sách ngày lễ')
    holidayOpen.value = false
    await fetchMetadata(true).catch(() => {})
  } catch (err) {
    holidayError.value = err?.message || 'Không lưu được danh sách ngày lễ.'
  } finally {
    holidaySaving.value = false
  }
}

async function onDeleteHolidayList(h) {
  if (!confirm(`Xóa danh sách ngày lễ "${h.name}"? Hành động này không thể hoàn tác.`)) return
  holidayDeleting.value = h.name
  try {
    await deleteHolidayList(h.name)
    notify.success('Đã xóa danh sách ngày lễ')
    await fetchMetadata(true).catch(() => {})
  } catch (err) {
    notify.error(err?.message || 'Không xóa được danh sách ngày lễ')
  } finally {
    holidayDeleting.value = ''
  }
}

async function loadHolidaySection() {
  try {
    await loadHolidayLists()
    holidayLoadError.value = ''
  } catch (err) {
    holidayLoadError.value = err?.message || 'Không tải được danh sách ngày lễ.'
  }
}

onMounted(() => {
  loadCatalogs()
  loadHolidaySection()
})
</script>
