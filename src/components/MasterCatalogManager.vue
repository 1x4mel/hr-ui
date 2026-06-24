<template>
  <section class="bg-app-surface border border-app-border rounded-2xl px-4 py-3">
    <!-- Card header -->
    <div class="flex items-center justify-between gap-2">
      <div class="min-w-0">
        <h3 class="text-sm font-bold text-app-text-primary truncate">
          {{ label }}
        </h3>
        <p class="text-[11px] text-app-text-muted">
          {{ rows.length }} mục
        </p>
      </div>
      <AppButton
        variant="ghost"
        size="sm"
        :disabled="busy"
        @click="openNew"
      >
        ＋ Thêm
      </AppButton>
    </div>

    <!-- Error / states -->
    <p
      v-if="error"
      class="mt-2 text-[11px] text-amber-500"
    >
      {{ error }}
    </p>

    <div
      v-if="busy && !rows.length"
      class="mt-3 flex justify-center py-4"
    >
      <LoadingSpinner />
    </div>

    <ul
      v-else-if="rows.length"
      class="mt-2 space-y-1.5"
    >
      <li
        v-for="row in rows"
        :key="row.name"
        class="flex items-center gap-3 rounded-xl border border-app-border px-3 py-2 cursor-pointer hover:border-indigo-500/40 transition-colors"
        @click="openEdit(row)"
      >
        <div class="flex-1 min-w-0">
          <p class="text-sm font-semibold text-app-text-primary truncate">
            {{ rowLabel(row) }}
          </p>
          <p
            v-if="subtitleField && row[subtitleField]"
            class="text-[11px] text-app-text-muted truncate"
          >
            {{ row[subtitleField] }}
          </p>
        </div>
        <span
          v-if="row[is_active_field] !== undefined"
          class="text-[9px] px-2 py-0.5 rounded-full border"
          :class="row[is_active_field] ? 'border-emerald-500/30 text-emerald-500 bg-emerald-500/5' : 'border-black/10 text-app-text-muted'"
        >
          {{ row[is_active_field] ? 'Đang dùng' : 'Tạm dừng' }}
        </span>
      </li>
    </ul>

    <p
      v-else
      class="mt-2 text-[11px] text-app-text-muted"
    >
      Chưa có mục nào. Nhấn “＋ Thêm” để tạo.
    </p>

    <!-- Create / Edit modal -->
    <ModalWrapper
      v-model="formOpen"
      size="lg"
      :persistent="saving"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            {{ isNew ? `Thêm ${label}` : `Sửa ${label}` }}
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

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field
            v-for="f in editableFields"
            :key="f.fieldname"
            :label="`${f.label}${f.reqd ? ' *' : ''}`"
            :class="f.fullWidth ? 'sm:col-span-2' : ''"
          >
            <!-- Data / text -->
            <input
              v-if="f.fieldtype === 'Data'"
              v-model="form[f.fieldname]"
              class="hr-input"
              :required="f.reqd"
              :disabled="f.readOnlyOnEdit && !isNew"
              :placeholder="f.placeholder || ''"
            >

            <!-- Int / Float -->
            <input
              v-else-if="f.fieldtype === 'Int' || f.fieldtype === 'Float'"
              v-model.number="form[f.fieldname]"
              type="number"
              :step="f.fieldtype === 'Float' ? '0.01' : '1'"
              class="hr-input"
              :required="f.reqd"
            >

            <!-- Date -->
            <input
              v-else-if="f.fieldtype === 'Date'"
              v-model="form[f.fieldname]"
              type="date"
              class="hr-input"
              :required="f.reqd"
            >

            <!-- Check -->
            <label
              v-else-if="f.fieldtype === 'Check'"
              class="flex items-center gap-2 text-xs text-app-text-secondary py-1"
            >
              <input
                v-model="form[f.fieldname]"
                type="checkbox"
                class="accent-indigo-600"
              >
              {{ f.hint || f.label }}
            </label>

            <!-- Select (static options) -->
            <SearchableSelect
              v-else-if="f.fieldtype === 'Select'"
              :model-value="form[f.fieldname]"
              :options="(f.options || []).map(o => ({ label: o, value: o }))"
              :placeholder="f.placeholder || '-- Chọn --'"
              @update:model-value="form[f.fieldname] = $event"
            />

            <!-- Link (async search) -->
            <SearchableSelect
              v-else-if="f.fieldtype === 'Link'"
              :model-value="form[f.fieldname]"
              :async-search-fn="(txt) => linkSearchFn(f.options, txt)"
              :placeholder="f.placeholder || `-- Chọn ${f.label} --`"
              @update:model-value="form[f.fieldname] = $event"
            />

            <!-- Small Text -->
            <textarea
              v-else-if="f.fieldtype === 'Small Text' || f.fieldtype === 'Text'"
              v-model="form[f.fieldname]"
              rows="3"
              class="hr-input resize-none"
              :placeholder="f.placeholder || ''"
            />

            <!-- Fallback: plain text -->
            <input
              v-else
              v-model="form[f.fieldname]"
              class="hr-input"
              :required="f.reqd"
            >
          </Field>
        </div>

        <div class="flex justify-between gap-2 pt-1">
          <AppButton
            v-if="!isNew"
            variant="danger-ghost"
            type="button"
            :disabled="saving"
            @click="onDelete"
          >
            Xoá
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
  </section>
</template>

<script setup>
/**
 * MasterCatalogManager — generic CRUD card for simple Frappe master DocTypes
 * (zero-frappe plan §4.5 / G5+G6).
 *
 * Props
 *   doctype       Frappe DocType name (e.g. "Department")
 *   label         Vietnamese card title
 *   fields        [{ fieldname, label, fieldtype, options, reqd, default,
 *                   fullWidth, readOnlyOnEdit, placeholder, hint }]
 *                 fieldtype ∈ Data|Int|Float|Date|Check|Select|Link|Small Text|Text
 *                 options: Link→target doctype(str), Select→[str]
 *   nameField     field used as the list-row label (default "name")
 *   subtitleField optional field shown under the row label
 *   activeField   optional boolean field rendered as a status chip
 *
 * Backed by useAdmin.loadMaster / saveMaster / deleteMaster. Link fields use
 * useHrMetadata.searchLink via an async SearchableSelect. Emits @change after
 * each create/update/delete so the parent (HrSettingsView) can refresh
 * shared metadata caches.
 */
import { ref, computed, onMounted, watch } from 'vue'
import AppButton from './AppButton.vue'
import Field from './Field.vue'
import LoadingSpinner from './LoadingSpinner.vue'
import ModalWrapper from './ModalWrapper.vue'
import SearchableSelect from './SearchableSelect.vue'
import { useAdmin } from '../composables/useAdmin.js'
import { useHrMetadata } from '../composables/useHrMetadata.js'
import { useNotify } from '../composables/useNotify.js'

const props = defineProps({
  doctype: { type: String, required: true },
  label: { type: String, required: true },
  fields: { type: Array, required: true },
  nameField: { type: String, default: 'name' },
  subtitleField: { type: String, default: '' },
  activeField: { type: String, default: '' },
})

const emit = defineEmits(['change'])

const notify = useNotify()
const { loadMaster, saveMaster, deleteMaster } = useAdmin()
const { searchLink } = useHrMetadata()

const is_active_field = computed(() => props.activeField || '')
const editableFields = computed(() => props.fields)

const rows = ref([])
const busy = ref(false)
const error = ref('')

const formOpen = ref(false)
const isNew = ref(false)
const saving = ref(false)
const formError = ref('')
const form = ref({})

function listFields() {
  const names = props.fields.map(f => f.fieldname)
  if (!names.includes('name')) names.push('name')
  if (props.subtitleField && !names.includes(props.subtitleField)) names.push(props.subtitleField)
  if (props.activeField && !names.includes(props.activeField)) names.push(props.activeField)
  return names
}

function rowLabel(row) {
  const v = row[props.nameField]
  return (v && String(v).trim()) ? v : row.name
}

function linkSearchFn(targetDoctype, txt) {
  return searchLink(targetDoctype, txt || '', 20, [])
}

function defaultForm() {
  const o = { name: '' }
  for (const f of props.fields) {
    o[f.fieldname] = f.fieldtype === 'Check'
      ? (f.default ? 1 : 0)
      : (f.default ?? '')
  }
  return o
}

async function reload() {
  busy.value = true
  error.value = ''
  try {
    rows.value = await loadMaster(props.doctype, listFields(), { limit: 500 })
  } catch (err) {
    error.value = err?.message || `${props.label} chưa sẵn sàng.`
    rows.value = []
  } finally {
    busy.value = false
  }
}

function openNew() {
  isNew.value = true
  form.value = defaultForm()
  formError.value = ''
  formOpen.value = true
}

function openEdit(row) {
  isNew.value = false
  const o = defaultForm()
  form.value = { ...o, ...row }
  // coerce checks to boolean for v-model checkbox
  for (const f of props.fields) {
    if (f.fieldtype === 'Check') form.value[f.fieldname] = !!form.value[f.fieldname]
  }
  formError.value = ''
  formOpen.value = true
}

function closeForm() {
  formOpen.value = false
  form.value = {}
}

async function onSave() {
  // required-field validation
  const missing = props.fields.filter(f => f.reqd && (form.value[f.fieldname] === '' || form.value[f.fieldname] === null || form.value[f.fieldname] === undefined))
  if (missing.length) {
    formError.value = `Vui lòng nhập: ${missing.map(f => f.label).join(', ')}`
    return
  }
  saving.value = true
  formError.value = ''
  try {
    const payload = { ...form.value }
    for (const f of props.fields) {
      if (f.fieldtype === 'Check') payload[f.fieldname] = payload[f.fieldname] ? 1 : 0
      if (payload[f.fieldname] === '') delete payload[f.fieldname]
    }
    await saveMaster(props.doctype, payload, { isNew: isNew.value })
    notify.success(isNew.value ? `Đã tạo ${props.label}` : `Đã cập nhật ${props.label}`)
    closeForm()
    await reload()
    emit('change')
  } catch (err) {
    formError.value = err?.message || 'Không lưu được.'
  } finally {
    saving.value = false
  }
}

async function onDelete() {
  if (!await notify.confirm(`Xoá “${form.value.name}”? Hành động này không thể hoàn tác.`)) return
  saving.value = true
  formError.value = ''
  try {
    await deleteMaster(props.doctype, form.value.name)
    notify.success('Đã xoá')
    closeForm()
    await reload()
    emit('change')
  } catch (err) {
    formError.value = err?.message || 'Không xoá được.'
  } finally {
    saving.value = false
  }
}

onMounted(reload)
watch(() => props.doctype, reload)
defineExpose({ reload })
</script>
