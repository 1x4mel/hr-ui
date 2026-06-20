/**
 * useCheckIn — Check-in state machine & data orchestration (plan v5 §8.6).
 *
 * Responsibilities:
 *  - Pull `today_status` and expose the authoritative `button_state` (the 12
 *    values in CHECKIN_STATES), plus shift/times/geo/lock context.
 *  - Execute a check-in/out tap: acquire GPS → evaluate geofence (client-side
 *    pre-check per §19.2) → call `mobile_checkin` with an idempotency
 *    `client_request_id` and a 3s client rate-limit.
 *  - Fall back to the IndexedDB offline queue when the network/server is down,
 *    switching the button to PENDING_SYNC, then auto-flush on reconnect.
 *  - Surface a readable toast result via the injected `notify` callback.
 *
 * Degrades gracefully: if `gege_hr` attendance endpoints are not shipped yet,
 * `loadToday`/`checkIn` reject with a friendly message and leave the UI usable.
 */
import { ref, computed, readonly } from 'vue'
import { CHECKIN_STATES, GPS_CONFIG } from '../utils/constants.js'
import { fetchTodayStatus, mobileCheckin, fetchMyLogs, fetchMyMonthlySummary } from '../api/index.js'
import { useGeolocation } from './useGeolocation.js'
import { evaluateGeofence } from '../utils/geo.js'
import { enqueueCheckin, runSync, getAll } from '../utils/offlineQueue.js'

// ---- singleton state -------------------------------------------------------
const today = ref(null)        // today_status payload
const buttonState = ref(CHECKIN_STATES.NO_SHIFT_TODAY)
const loading = ref(false)
const submitting = ref(false)
const lastResult = ref(null)   // { result, message, ... } from most recent checkin
const lastError = ref('')
const lastSubmitAt = ref(0)    // rate-limit guard (ms epoch)
const pendingCount = ref(0)    // offline queue size for the banner

function uuid() {
  if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

function deviceIdKey() {
  try {
    let id = localStorage.getItem('gege_hr_device_id')
    if (!id) {
      id = uuid()
      localStorage.setItem('gege_hr_device_id', id)
    }
    return id
  } catch {
    return 'web-' + Math.random().toString(36).slice(2)
  }
}

export function useCheckIn() {
  const geo = useGeolocation()

  const meta = computed(() => today.value || {})
  const shift = computed(() => meta.value.shift || null)
  const times = computed(() => meta.value.times || null)
  const workLocation = computed(() => meta.value.geo?.work_location || null)
  const requireGeolocation = computed(() => !!meta.value.geo?.require_geolocation)
  const locked = computed(() => !!meta.value.locked)

  /** Refresh pending-count from IndexedDB for the banner. */
  async function refreshPendingCount() {
    try {
      const all = await getAll()
      pendingCount.value = all.filter(r => r.state !== 'completed').length
    } catch {
      pendingCount.value = 0
    }
  }

  async function loadToday(employee) {
    loading.value = true
    lastError.value = ''
    try {
      const res = await fetchTodayStatus(employee)
      today.value = res
      buttonState.value = res?.button_state || CHECKIN_STATES.NO_SHIFT_TODAY
    } catch (err) {
      lastError.value = err?.message || 'Không tải được trạng thái chấm công'
      today.value = null
      buttonState.value = CHECKIN_STATES.NO_SHIFT_TODAY
    } finally {
      loading.value = false
      refreshPendingCount()
    }
  }

  function enforceRateLimit() {
    const now = Date.now()
    if (now - lastSubmitAt.value < GPS_CONFIG.RATE_LIMIT_MS) {
      throw new Error('Vui lòng đợi vài giây trước khi chấm công lại')
    }
    lastSubmitAt.value = now
  }

  async function acquirePosition() {
    // Geolocation not required by policy → skip GPS entirely.
    if (!requireGeolocation.value) return null
    const pos = await geo.getPosition()
    const evalRes = evaluateGeofence(pos, workLocation.value)
    if (!evalRes.ok) {
      const err = new Error(geoFailMessage(evalRes))
      err.geofence = evalRes
      throw err
    }
    return { pos, evalRes }
  }

  function geoFailMessage(evalRes) {
    if (evalRes.reason === 'low_accuracy') return 'Tín hiệu GPS yếu, hãy thử ra chỗ thoáng hơn'
    if (evalRes.reason === 'outside') return 'Bạn đang ngoài phạm vi chấm công'
    return 'Không xác định được vị trí'
  }

  function buildPayload(employee, acquired, clientTimestamp) {
    const payload = {
      employee,
      client_request_id: uuid(),
      client_timestamp: clientTimestamp,
      device_id: deviceIdKey(),
    }
    if (acquired) {
      const { pos, evalRes } = acquired
      payload.latitude = pos.latitude
      payload.longitude = pos.longitude
      payload.gps_accuracy = pos.accuracy
      payload.distance_from_location = evalRes.distance
      payload.work_location = workLocation.value?.name || null
    }
    return payload
  }

  /**
   * Perform a check-in/out tap.
   * @param {string} employee  Employee name (link)
   * @param {(msg: string, type?: string) => void} [notify]
   */
  async function checkIn(employee, notify) {
    if (!employee) {
      notify?.('Tài khoản chưa được liên kết nhân viên', 'error')
      return null
    }
    if (submitting.value) return null
    enforceRateLimit()

    submitting.value = true
    buttonState.value = CHECKIN_STATES.PENDING_SYNC
    const clientTimestamp = new Date().toISOString()

    let acquired = null
    try {
      acquired = await acquirePosition()
    } catch (err) {
      submitting.value = false
      if (err.geofence) {
        buttonState.value =
          err.geofence.reason === 'low_accuracy'
            ? CHECKIN_STATES.GPS_LOW_ACCURACY
            : CHECKIN_STATES.OUTSIDE_GEOFENCE
      } else {
        buttonState.value = CHECKIN_STATES.GPS_LOW_ACCURACY
      }
      lastError.value = err.message
      notify?.(err.message, 'error')
      return null
    }

    const payload = buildPayload(employee, acquired, clientTimestamp)
    const intendedWorkDate = today.value?.work_date || null

    try {
      const result = await mobileCheckin(payload)
      lastResult.value = result
      lastError.value = ''
      // Server is authoritative about the resulting state.
      if (result?.button_state) buttonState.value = result.button_state
      else if (today.value) await loadToday(employee)
      notify?.(result?.message || 'Đã chấm công', 'success')
      return result
    } catch (err) {
      // Network/server down → enqueue offline (plan §18.9).
      const online = typeof navigator !== 'undefined' ? navigator.onLine : true
      if (!online || isNetworkError(err)) {
        await enqueueCheckin({
          payload,
          intended_work_date: intendedWorkDate,
          employee,
        })
        buttonState.value = CHECKIN_STATES.PENDING_SYNC
        lastError.value = 'Không có mạng — đã lưu, sẽ đồng bộ khi có lại'
        notify?.(lastError.value, 'info')
        refreshPendingCount()
        return null
      }
      lastError.value = err?.message || 'Chấm công thất bại'
      buttonState.value =
        locked.value ? CHECKIN_STATES.LOCKED_PERIOD : (today.value?.button_state || buttonState.value)
      notify?.(lastError.value, 'error')
      return null
    } finally {
      submitting.value = false
    }
  }

  function isNetworkError(err) {
    const msg = (err?.message || '').toLowerCase()
    return msg.includes('network') || msg.includes('failed to fetch') || msg.includes('load failed')
  }

  /** Flush the offline queue (auto-called on reconnect; also callable manually). */
  async function syncQueue(notify) {
    try {
      await runSync((record) => {
        if (record.state === 'completed') {
          notify?.('Đã đồng bộ lượt chấm công đang chờ', 'success')
        } else if (record.state === 'rejected') {
          notify?.(record.last_error || 'Lượt chấm công bị từ chối', 'error')
        }
      })
      refreshPendingCount()
    } catch {
      /* best-effort */
    }
  }

  async function loadMonthlySummary(employee, month) {
    try {
      return await fetchMyMonthlySummary(employee, month)
    } catch {
      return null
    }
  }

  async function loadMyLogs(employee, fromDate, toDate) {
    try {
      return await fetchMyLogs(employee, fromDate, toDate) || []
    } catch {
      return []
    }
  }

  return {
    // state
    today: readonly(today),
    buttonState: readonly(buttonState),
    loading: readonly(loading),
    submitting: readonly(submitting),
    lastError: readonly(lastError),
    lastResult: readonly(lastResult),
    pendingCount: readonly(pendingCount),
    // derived
    shift,
    times,
    workLocation,
    requireGeolocation,
    locked,
    geo,
    // actions
    loadToday,
    checkIn,
    syncQueue,
    refreshPendingCount,
    loadMonthlySummary,
    loadMyLogs,
  }
}
