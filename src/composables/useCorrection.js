/**
 * useCorrection — Attendance Correction Request orchestration
 * (plan v5 §10.2 / doctype-design §12 / Milestone-2).
 *
 * Singleton composable that fronts the gege_hr attendance correction endpoints.
 * Responsibilities:
 *  - Load the employee's correction requests (optionally filtered by date range).
 *  - Submit a new correction request (7 correction types).
 *  - Cancel a Draft/Pending correction request (via setValue of workflow_state
 *    until a dedicated backend cancel endpoint ships — mirrors useOvertime).
 *
 * Degrades gracefully: if the gege_hr endpoints are not shipped yet, the loaders
 * reject with a friendly message and the UI shows the "backend pending" state —
 * mirroring useLeave / useOvertime / useCheckIn.
 */
import { ref, readonly } from 'vue'
import {
  fetchMyCorrectionRequests,
  submitCorrectionRequest,
} from '../api/index.js'
import { setValue } from '../api/index.js'

// ---- singleton state -------------------------------------------------------
const requests = ref([])          // list of VN Attendance Correction Request rows

const loading = ref(false)
const submitting = ref(false)
const cancellingId = ref('')

const lastError = ref('')

export function useCorrection() {
  async function loadRequests(employee, fromDate, toDate) {
    if (!employee) return
    loading.value = true
    lastError.value = ''
    try {
      const rows = await fetchMyCorrectionRequests(employee, fromDate, toDate)
      requests.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      lastError.value = err?.message || 'Không tải được danh sách yêu cầu điều chỉnh'
      requests.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  /**
   * Submit a new correction request. Returns { name, status, message }.
   * @param {object} payload { employee, work_date, correction_type, reason,
   *                           shift_instance?, work_session?,
   *                           current_checkin_time?, current_checkout_time?,
   *                           requested_checkin_time?, requested_checkout_time? }
   */
  async function submit(payload) {
    submitting.value = true
    try {
      const res = await submitCorrectionRequest(payload)
      // Refresh the local list so it reflects the new doc.
      if (payload?.employee) {
        await loadRequests(payload.employee).catch(() => {})
      }
      return res
    } finally {
      submitting.value = false
    }
  }

  /**
   * Cancel a Draft/Pending correction request by flipping its workflow_state
   * (kept client-side until a dedicated cancel endpoint ships). Mirrors the
   * useOvertime cancel pattern.
   */
  async function cancel(name, employee) {
    if (!name) return
    cancellingId.value = name
    try {
      await setValue('VN Attendance Correction Request', name, 'workflow_state', 'Cancelled')
      if (employee) await loadRequests(employee).catch(() => {})
    } finally {
      cancellingId.value = ''
    }
  }

  return {
    // state
    requests,
    loading: readonly(loading),
    submitting: readonly(submitting),
    cancellingId: readonly(cancellingId),
    lastError,
    // actions
    loadRequests,
    submit,
    cancel,
  }
}
