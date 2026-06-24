<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🖨️"
      title="Thiết bị chấm công"
      subtitle="Đồng bộ máy chấm công & tải log thủ công"
    />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Toolbar -->
      <div class="flex items-center gap-2 flex-wrap">
        <input
          v-model="search"
          type="search"
          placeholder="Lọc theo tên / mã thiết bị…"
          class="flex-1 min-w-[160px] bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary placeholder:text-app-text-muted"
        >
        <AppButton
          variant="ghost"
          size="sm"
          :loading="loading"
          @click="reload({ force: true })"
        >
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Tải lại' }}
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          @click="uploadOpen = true"
        >
          <span class="mr-1">⬆️</span>Tải log
        </AppButton>
      </div>

      <!-- Summary tiles -->
      <div
        v-if="devices.length || loading"
        class="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        <StatTile
          label="Thiết bị"
          :value="devices.length"
        />
        <StatTile
          label="Trực tuyến"
          :value="countStatus('Online')"
        />
        <StatTile
          label="Mất kết nối"
          :value="countStatus('Offline')"
        />
        <StatTile
          label="Ngưng HĐ"
          :value="countStatus('Inactive')"
        />
      </div>

      <!-- States -->
      <div
        v-if="loading && !devices.length"
        class="flex justify-center py-10"
      >
        <LoadingSpinner />
      </div>

      <div
        v-else-if="unavailable"
        class="bg-amber-500/10 border border-amber-500/30 text-amber-500 rounded-2xl px-4 py-6 text-center"
      >
        <p class="text-sm font-semibold">
          Tính năng đồng bộ thiết bị chưa khả dụng
        </p>
        <p class="text-xs mt-1 text-app-text-secondary">
          Danh sách thiết bị (VN Attendance Device) hoặc endpoint
          <code class="text-app-text-muted">device.list_devices</code> chưa được cài đặt trên hệ thống.
        </p>
      </div>

      <p
        v-else-if="error && !devices.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ error }}
      </p>

      <EmptyState
        v-else-if="!filteredDevices.length"
        icon="🖨️"
        text="Chưa có thiết bị chấm công"
        subtext="Khi máy chấm công được đăng ký (VN Attendance Device), danh sách và trạng thái đồng bộ sẽ hiển thị tại đây."
      />

      <!-- Device list -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="d in filteredDevices"
          :key="d.device_code || d.device_id || d.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-start gap-3">
            <div class="text-xl shrink-0">
              {{ deviceTypeIcon(d.device_type) }}
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <p class="text-sm font-semibold text-app-text-primary truncate">
                  {{ d.device_name || d.name }}
                </p>
                <StatusBadge :status="deviceStatus(d)" />
              </div>
              <p class="text-[11px] text-app-text-muted mt-0.5">
                <span v-if="d.device_code || d.device_id">Mã {{ d.device_code || d.device_id }}</span>
                <span v-if="deviceTypeLabel(d.device_type)"> · {{ deviceTypeLabel(d.device_type) }}</span>
                <span v-if="d.location || d.work_location"> · {{ d.location || d.work_location }}</span>
              </p>
              <div class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-app-text-secondary">
                <span>Đồng bộ: {{ syncMethodLabel(d.sync_method) }}</span>
                <span v-if="d.last_sync_at">Lần cuối: {{ formatDateTime(d.last_sync_at) }}</span>
                <span v-if="d.last_log_time">Log cuối: {{ formatDateTime(d.last_log_time) }}</span>
                <span v-if="d.employee_count != null">{{ formatQty(d.employee_count) }} NV map</span>
              </div>
            </div>
          </div>
          <div class="mt-2 flex justify-end gap-2">
            <AppButton
              variant="ghost"
              size="sm"
              :loading="syncingId === deviceId(d)"
              :disabled="!deviceId(d) || deviceStatus(d) === 'Inactive'"
              @click="onSync(d)"
            >
              🔄 Đồng bộ ngay
            </AppButton>
          </div>
        </li>
      </ul>
    </div>

    <!-- Manual upload modal -->
    <ModalWrapper v-model="uploadOpen">
      <template #header>
        <div class="px-8 pt-6 pb-2">
          <h3 class="text-app-text-primary font-bold text-lg">
            Tải log chấm công thủ công
          </h3>
        </div>
      </template>
      <div class="px-8 space-y-3">
        <p class="text-xs text-app-text-secondary">
          Dán mỗi dòng theo dạng <code class="text-app-text-muted">log_time, employee_or_user, punch_type(IN/OUT), device_id</code>.
          Mỗi dòng một lần chấm công. (Ánh xạ theo <em>device.upload_logs</em>.)
        </p>
        <textarea
          v-model="uploadText"
          rows="8"
          placeholder="2026-06-21 08:02, HR-EMP-0001, IN, DEV-01&#10;2026-06-21 17:35, HR-EMP-0001, OUT, DEV-01"
          class="w-full bg-app-surface border border-app-border rounded-xl px-3 py-2 text-xs font-mono text-app-text-primary placeholder:text-app-text-muted"
        />
        <p
          v-if="uploadError"
          class="text-xs text-red-500"
        >
          {{ uploadError }}
        </p>
        <p
          v-if="uploadResult"
          class="text-xs text-emerald-500"
        >
          {{ uploadResult }}
        </p>
      </div>
      <template #footer>
        <AppButton
          variant="neutral"
          size="sm"
          @click="uploadOpen = false"
        >
          Đóng
        </AppButton>
        <AppButton
          variant="primary"
          size="sm"
          :loading="uploading"
          :disabled="!uploadText.trim()"
          @click="onUpload"
        >
          <span class="mr-1">⬆️</span>Tải lên
        </AppButton>
      </template>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrDevicesView — HR admin "Thiết bị chấm công" (plan v5 §10.10 / doctype-design §4).
 *
 * Lists VN Attendance Device rows + their last-sync status, lets HR trigger an
 * on-demand sync for a device, and offers a Manual Upload path that parses raw
 * punch-log lines and posts them via device.upload_logs. Backed by useDevice.
 * Degrades gracefully (friendly "chưa khả dụng" state) when the device backend /
 * DocType is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import { useDevice } from '../composables/useDevice.js'
import { useNotify } from '../composables/useNotify.js'
import { formatQty, formatTime, formatDate } from '../utils/format.js'
import {
  deviceStatus,
  deviceTypeLabel,
  syncMethodLabel,
  deviceTypeIcon,
} from '../utils/hrStatus.js'

const notify = useNotify()
const { devices, loading, error, unavailable, syncingId, uploading, loadDevices, sync, uploadLogs } = useDevice()

const search = ref('')
const uploadOpen = ref(false)
const uploadText = ref('')
const uploadError = ref('')
const uploadResult = ref('')

const filteredDevices = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return devices.value
  return devices.value.filter(d => {
    const hay = `${d.device_name || ''} ${d.device_code || ''} ${d.device_id || ''} ${d.name || ''}`.toLowerCase()
    return hay.includes(q)
  })
})

function deviceId(d) {
  return d.device_code || d.device_id || d.name || ''
}

function countStatus(token) {
  return devices.value.filter(d => deviceStatus(d) === token).length
}

/** Combine date + time for a datetime string. */
function formatDateTime(d) {
  if (!d) return '—'
  return `${formatDate(d)} ${formatTime(d)}`.trim()
}

async function reload({ force = false } = {}) {
  try {
    await loadDevices({ force })
  } catch { /* friendly error surfaced via `error`/`unavailable` */ }
}

async function onSync(d) {
  const id = deviceId(d)
  if (!id) return
  try {
    await sync(id)
    notify.success('Đã yêu cầu đồng bộ thiết bị')
    await reload({ force: true })
  } catch (err) {
    notify.error(err && err.message ? err.message : 'Đồng bộ thất bại')
  }
}

function parseUploadLines(text) {
  const logs = []
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  for (const line of lines) {
    // Skip comment/heading lines.
    if (line.startsWith('#') || line.startsWith('//')) continue
    const parts = line.split(',').map(p => p.trim())
    if (parts.length < 2) {
      throw new Error(`Dòng không hợp lệ (cần ≥2 cột): "${line}"`)
    }
    const [log_time, who, punch_type, device_id] = parts
    if (!log_time) throw new Error(`Thiếu thời gian chấm công: "${line}"`)
    const log = {}
    // Identify employee vs user: numeric/HR-EMP → employee; else treat as user email.
    if (/^[A-Z]{2,}-EMP/i.test(who) || /^\d+$/.test(who)) log.employee = who
    else log.user = who
    log.log_time = log_time
    if (punch_type) log.punch_type = punch_type.toUpperCase()
    if (device_id) log.device_id = device_id
    logs.push(log)
  }
  return logs
}

async function onUpload() {
  uploadError.value = ''
  uploadResult.value = ''
  let logs
  try {
    logs = parseUploadLines(uploadText.value)
  } catch (err) {
    uploadError.value = err.message
    return
  }
  if (!logs.length) {
    uploadError.value = 'Không có dòng hợp lệ.'
    return
  }
  try {
    const res = await uploadLogs(logs)
    const acc = Number(res.accepted || 0)
    const rej = Number(res.rejected || 0)
    uploadResult.value = `Đã nhận ${acc} log hợp lệ${rej ? `, ${rej} bị từ chối` : ''}.`
    notify.success(uploadResult.value)
    uploadText.value = ''
    await reload({ force: true })
  } catch (err) {
    uploadError.value = err && err.message ? err.message : 'Tải lên thất bại'
  }
}

onMounted(reload)
</script>
