/**
 * useOvertime — Overtime Request data orchestration (plan v5 §10.4 / Milestone-2).
 *
 * Singleton composable that fronts the gege_hr overtime endpoints. Responsibilities:
 *  - Load the employee's OT requests (optionally filtered by date range).
 *  - Submit a new OT request.
 *  - Cancel a Draft/Pending OT request (via setValue of workflow_state, kept
 *    client-side for now — a dedicated backend cancel endpoint may ship later).
 *
 * Degrades gracefully: if the gege_hr overtime endpoints are not shipped yet,
 * the loaders reject with a friendly message and the UI shows the "backend
 * pending" state — mirroring useLeave / useCheckIn.
 */
import { ref, readonly } from 'vue'
import {
  fetchMyOvertimeRequests,
  submitOvertimeRequest,
  cancelOvertimeRequest,
} from '../api/index.js'

// ---- singleton state -------------------------------------------------------
const requests = ref([])          // list of VN Overtime Request rows

const loading = ref(false)
const submitting = ref(false)
const cancellingId = ref('')

const lastError = ref('')

export function useOvertime() {
  async function loadRequests(employee, fromDate, toDate) {
    if (!employee) return
    loading.value = true
    lastError.value = ''
    try {
      const rows = await fetchMyOvertimeRequests(employee, fromDate, toDate)
      requests.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      lastError.value = err?.message || 'Không tải được danh sách tăng ca'
      requests.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  /**
   * Submit a new OT request. Returns { name, status, message }.
   * @param {object} payload { employee, work_date, overtime_type, from_datetime,
   *                           to_datetime, requested_hours, reason? }
   */
  async function submit(payload) {
    submitting.value = true
    try {
      const res = await submitOvertimeRequest(payload)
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
   * Cancel a Draft/Pending OT request server-side. Returns { name, status }.
   * Approved/Confirmed requests are rejected by the backend.
   */
  async function cancel(name) {
    if (!name) return
    cancellingId.value = name
    try {
      const res = await cancelOvertimeRequest(name)
      // Drop the cancelled row from the in-memory list optimistically.
      requests.value = requests.value.filter((r) => r.name !== name)
      return res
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
