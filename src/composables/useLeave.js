/**
 * useLeave — Leave Application data orchestration (plan v5 §10.5 / Milestone-2).
 *
 * Singleton composable that fronts the gege_hr leave endpoints. Responsibilities:
 *  - Load leave-type options + the employee's leave balances (cached per employee).
 *  - Load the employee's leave applications (optionally filtered by date range).
 *  - Preview a leave request (balance impact + warnings) before submit.
 *  - Submit (apply) a leave request, cancel draft/pending, or request cancellation
 *    of an already-approved application.
 *
 * Degrades gracefully: if the gege_hr leave endpoints are not shipped yet, the
 * loaders reject with a friendly message and the UI shows the "backend pending"
 * state — mirroring useCheckIn / MonthlyAttendanceView.
 */
import { ref, readonly } from 'vue'
import {
  fetchLeaveTypeOptions,
  fetchMyLeaveBalance,
  fetchMyLeaveApplications,
  previewLeave,
  applyLeave,
  cancelLeaveDraftOrPending,
  requestLeaveCancellation,
} from '../api/index.js'

// ---- singleton state -------------------------------------------------------
const leaveTypes = ref([])        // [{ leave_type, leave_type_name, is_paid, description }]
const balances = ref([])          // [{ leave_type, leave_type_name, total_leaves, leaves_taken, leaves_pending_approval, balance_leaves }]
const applications = ref([])      // list of leave application rows

const loadingOptions = ref(false)
const loadingBalance = ref(false)
const loadingApplications = ref(false)
const previewing = ref(false)
const submitting = ref(false)

const lastError = ref('')
const lastPreview = ref(null)     // { leave_hours, leave_days, balance_after, balance_impact, warnings, is_blocker }

// Simple per-employee cache so we don't refetch options/balance on every mount.
let _cachedFor = null

export function useLeave() {
  /** Leave-type select options for SearchableSelect: [{ label, value, ...raw }]. */
  function leaveTypeOptions() {
    return leaveTypes.value.map(t => ({
      label: t.leave_type_name || t.leave_type,
      value: t.leave_type,
      description: t.description || (t.is_paid ? 'Có lương' : 'Không lương'),
      raw: t,
    }))
  }

  function resetIfEmployeeChanged(employee) {
    if (employee && _cachedFor !== employee) {
      _cachedFor = employee
      leaveTypes.value = []
      balances.value = []
    }
  }

  async function loadOptions(employee) {
    if (!employee) return
    loadingOptions.value = true
    try {
      const rows = await fetchLeaveTypeOptions(employee)
      leaveTypes.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      leaveTypes.value = []
      throw err
    } finally {
      loadingOptions.value = false
    }
  }

  async function loadBalance(employee) {
    if (!employee) return
    loadingBalance.value = true
    try {
      const rows = await fetchMyLeaveBalance(employee)
      balances.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      balances.value = []
      throw err
    } finally {
      loadingBalance.value = false
    }
  }

  async function loadApplications(employee, fromDate, toDate) {
    if (!employee) return
    loadingApplications.value = true
    lastError.value = ''
    try {
      const rows = await fetchMyLeaveApplications(employee, fromDate, toDate)
      applications.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      lastError.value = err?.message || 'Không tải được danh sách nghỉ phép'
      applications.value = []
      throw err
    } finally {
      loadingApplications.value = false
    }
  }

  /**
   * Ensure options + balance are loaded for this employee (cached).
   * Resolves silently when the backend is not available.
   */
  async function ensureMetadata(employee) {
    if (!employee) return
    resetIfEmployeeChanged(employee)
    const tasks = []
    if (!leaveTypes.value.length) tasks.push(loadOptions(employee).catch(() => {}))
    if (!balances.value.length) tasks.push(loadBalance(employee).catch(() => {}))
    if (tasks.length) await Promise.all(tasks)
  }

  /**
   * Preview a leave request.
   * @param {object} payload { employee, leave_type, from_date, to_date, half_day?, half_day_date?, description? }
   */
  async function preview(payload) {
    previewing.value = true
    try {
      const res = await previewLeave(payload)
      lastPreview.value = res
      return res
    } finally {
      previewing.value = false
    }
  }

  /** Submit the leave request. Returns { name, status, message }. */
  async function apply(payload) {
    submitting.value = true
    try {
      const res = await applyLeave(payload)
      // Refresh local balance + applications so the list reflects the new doc.
      if (payload?.employee) {
        await Promise.allSettled([
          loadBalance(payload.employee),
          loadApplications(payload.employee),
        ])
      }
      return res
    } finally {
      submitting.value = false
    }
  }

  /** Cancel a Draft or Pending application outright. */
  async function cancelDraftOrPending(name, employee) {
    submitting.value = true
    try {
      const res = await cancelLeaveDraftOrPending(name)
      if (employee) await loadApplications(employee).catch(() => {})
      return res
    } finally {
      submitting.value = false
    }
  }

  /** Request cancellation of an already-approved application. */
  async function requestCancellation(name, reason, employee) {
    submitting.value = true
    try {
      const res = await requestLeaveCancellation(name, reason)
      if (employee) await loadApplications(employee).catch(() => {})
      return res
    } finally {
      submitting.value = false
    }
  }

  function clearPreview() {
    lastPreview.value = null
  }

  return {
    // state
    leaveTypes,
    balances,
    applications,
    loadingOptions: readonly(loadingOptions),
    loadingBalance: readonly(loadingBalance),
    loadingApplications: readonly(loadingApplications),
    previewing: readonly(previewing),
    submitting: readonly(submitting),
    lastError,
    lastPreview,
    // derived
    leaveTypeOptions,
    // actions
    ensureMetadata,
    loadOptions,
    loadBalance,
    loadApplications,
    preview,
    apply,
    cancelDraftOrPending,
    requestCancellation,
    clearPreview,
  }
}
