/**
 * useDevice — VN Attendance Device sync (plan v5 §10.10 / doctype-design §4).
 *
 * Singleton composable that fronts the gege_hr device endpoints:
 *   - list_devices        → device directory + last sync status
 *   - sync_status         → last sync status of one or all devices
 *   - sync_device         → trigger an on-demand sync for one device
 *   - upload_logs         → manual upload of raw punch logs
 *
 * Degrades gracefully: if the gege_hr device backend / VN Attendance Device
 * DocType is not shipped yet (404 / "does not exist" / permission), the list
 * stays empty and `unavailable` becomes true — HrDevicesView renders a friendly
 * "tính năng chưa khả dụng" state instead of erroring (mirroring useNotification
 * / useAdmin).
 */
import { ref } from 'vue'
import {
  listDevices,
  fetchDeviceSyncStatus,
  syncDevice,
  uploadDeviceLogs,
} from '../api/index.js'

// ── Singleton state ────────────────────────────────────────────────────────
const devices = ref([])
const loading = ref(false)
const error = ref('')
const unavailable = ref(false)     // backend not shipped / not permitted
const syncingId = ref('')          // device_code currently syncing
const uploading = ref(false)

let lastFetched = 0
const CACHE_TTL = 60 * 1000 // 1 min — device status changes infrequently

/** Friendly network/permission detection → "backend not shipped yet". */
function looksUnavailable(err) {
  const m = String(err && err.message ? err.message : err).toLowerCase()
  return (
    m.includes('not found') ||
    m.includes('does not exist') ||
    m.includes('not exist') ||
    m.includes('permission') ||
    m.includes('forbidden') ||
    m.includes('404') ||
    m.includes('403')
  )
}

function friendly(msg, fallback) {
  return (msg && String(msg).replace(/<[^>]*>/g, '').slice(0, 300)) || fallback
}

/**
 * Normalise a device payload into an array of rows. Accepts:
 * [] | { devices: [] } | { message: [...] } | { data: [...] }.
 */
function normalizeRows(payload) {
  if (!payload) return []
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload.devices)) return payload.devices
  if (Array.isArray(payload.data)) return payload.data
  if (Array.isArray(payload.message)) return payload.message
  return []
}

/** Stable row identity: device_code → device_id → name. */
function deviceId(d) {
  return d.device_code || d.device_id || d.name || ''
}

/** Merge fresh sync-status rows into the cached device list (keyed by id). */
function mergeStatusRows(statusRows) {
  if (!statusRows.length) return
  const byId = new Map(statusRows.map(r => [deviceId(r), r]))
  devices.value = devices.value.map(d => {
    const fresh = byId.get(deviceId(d))
    return fresh ? { ...d, ...fresh } : d
  })
}

export function useDevice() {
  async function loadDevices({ force = false } = {}) {
    // Short-circuit on a warm cache unless forced.
    if (!force && devices.value.length && Date.now() - lastFetched < CACHE_TTL) {
      return devices.value
    }
    loading.value = true
    error.value = ''
    try {
      const rows = normalizeRows(await listDevices())
      devices.value = rows
      lastFetched = Date.now()
      unavailable.value = false
      return rows
    } catch (err) {
      if (looksUnavailable(err)) {
        unavailable.value = true
        devices.value = []
      } else {
        error.value = friendly(err && err.message, 'Không tải được danh sách thiết bị.')
      }
      return []
    } finally {
      loading.value = false
    }
  }

  /** Refresh last-sync status for all (or one) device without dropping the list. */
  async function refreshStatus({ deviceId: id = '' } = {}) {
    try {
      const rows = normalizeRows(await fetchDeviceSyncStatus({ deviceId: id }))
      if (!devices.value.length) {
        // Nothing cached yet — seed from the status payload.
        devices.value = rows
        lastFetched = Date.now()
      } else {
        mergeStatusRows(rows)
      }
      unavailable.value = false
      return rows
    } catch (err) {
      if (looksUnavailable(err)) unavailable.value = true
      // Status refresh is best-effort; surface nothing louder than `error`.
      else error.value = friendly(err && err.message, 'Không cập nhật được trạng thái đồng bộ.')
      return []
    }
  }

  /** Trigger an on-demand sync for one device (by device_code/device_id). */
  async function sync(id) {
    if (!id) throw new Error('Thiếu mã thiết bị.')
    syncingId.value = id
    try {
      const res = await syncDevice(id)
      // Optimistically refresh this device's status after a sync trigger.
      await refreshStatus({ deviceId: id })
      return res
    } finally {
      syncingId.value = ''
    }
  }

  /**
   * Manual upload of raw punch logs (plan §10.10 Manual Upload).
   * @param {Array<object>} logs  [{ employee?, user?, log_time, device_id?, punch_type? }]
   * @returns {{ accepted: Number, rejected: Number, message: String }}
   */
  async function uploadLogs(logs) {
    if (!Array.isArray(logs) || !logs.length) {
      throw new Error('Chưa có dữ liệu để tải lên.')
    }
    uploading.value = true
    try {
      const res = await uploadDeviceLogs(logs)
      return res || { accepted: 0, rejected: 0, message: '' }
    } finally {
      uploading.value = false
    }
  }

  function reset() {
    devices.value = []
    loading.value = false
    error.value = ''
    unavailable.value = false
    syncingId.value = ''
    uploading.value = false
    lastFetched = 0
  }

  return {
    // state
    devices,
    loading,
    error,
    unavailable,
    syncingId,
    uploading,
    // actions
    loadDevices,
    refreshStatus,
    sync,
    uploadLogs,
    reset,
  }
}
