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
  fetchMyLeaveCancellations,
  fetchAllLeaveCancellations,
  fetchCancellationOptions,
  approveLeaveCancellation,
  rejectLeaveCancellation,
  fetchPendingLeaveApprovals,
  approveLeaveApplication,
  rejectLeaveApplication,
  fetchLeaveApprovalOptions,
  bulkApproveLeaveApplications,
  bulkRejectLeaveApplications,
  bulkApproveLeaveCancellations,
  bulkRejectLeaveCancellations,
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

// Leave Cancellation Request state (session 25 — VN Leave Cancellation Request).
const cancellations = ref([])      // employee's own cancellation requests
const allCancellations = ref([])   // every cancellation request (manager inbox)
const loadingCancellations = ref(false)
const loadingAllCancellations = ref(false)
const cancellationError = ref('')
const allCancellationError = ref('')
const approvingId = ref('')
const rejectingId = ref('')
const bulkApprovingCancellations = ref(false)  // bulk-approve in flight
const bulkRejectingCancellations = ref(false)  // bulk-reject in flight

// Cancellation inbox filter + options (mirror session 43 approval-queue filter).
const cancelFilterEmployee = ref('')        // inbox filter: narrow to one employee
const cancelFilterDepartment = ref('')      // inbox filter: narrow to one department
const cancellationOptions = ref({ employees: [], departments: [] })
const loadingCancellationOptions = ref(false)
const cancellationOptionsError = ref('')

// HR leave-approval queue state (session 42 — Open Leave Applications inbox).
const pendingApprovals = ref([])         // Open Leave Applications awaiting HR
const loadingPendingApprovals = ref(false)
const pendingApprovalsError = ref('')
const blackoutOnly = ref(false)          // filter toggle: only blackout-flagged
const filterEmployee = ref('')           // inbox filter: narrow to one employee
const filterDepartment = ref('')         // inbox filter: narrow to one department
const approvingLeave = ref('')           // name of leave being approved
const rejectingLeave = ref('')           // name of leave being rejected

// Bulk-triage + filter options state (session 43).
const approvalOptions = ref({ employees: [], departments: [] })
const loadingApprovalOptions = ref(false)
const approvalOptionsError = ref('')
const bulkApproving = ref(false)
const bulkRejecting = ref(false)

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
      if (employee) {
        await Promise.allSettled([
          loadApplications(employee),
          loadMyCancellations(employee),
        ])
      }
      return res
    } finally {
      submitting.value = false
    }
  }

  /** Load the caller's own cancellation requests. */
  async function loadMyCancellations(employee, fromDate, toDate) {
    if (!employee) return
    loadingCancellations.value = true
    cancellationError.value = ''
    try {
      const rows = await fetchMyLeaveCancellations(employee, fromDate, toDate)
      cancellations.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      cancellationError.value = err?.message || 'Không tải được yêu cầu hủy'
      cancellations.value = []
      throw err
    } finally {
      loadingCancellations.value = false
    }
  }

  /** Manager: load every cancellation request. `employee` / `department` narrow
   *  the inbox to a person or team (mirror session 43 approval-queue filter).
   *  Each filter falls back to its singleton toggle so the view can flip it
   *  without re-passing every argument. */
  async function loadAllCancellations({ status, employee, department, fromDate, toDate } = {}) {
    loadingAllCancellations.value = true
    allCancellationError.value = ''
    const emp = employee === undefined ? cancelFilterEmployee.value : employee
    const dep = department === undefined ? cancelFilterDepartment.value : department
    try {
      const rows = await fetchAllLeaveCancellations({
        status,
        employee: emp,
        department: dep,
        fromDate,
        toDate,
      })
      allCancellations.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      allCancellationError.value = err?.message || 'Không tải được danh sách duyệt hủy'
      allCancellations.value = []
      throw err
    } finally {
      loadingAllCancellations.value = false
    }
  }

  /** Manager: load the distinct employees + departments in the current
   *  non-terminal cancellation queue so the inbox filter selects stay in sync.
   *  Degrades to empty lists when the backend endpoint is unavailable. */
  async function loadCancellationOptions() {
    loadingCancellationOptions.value = true
    cancellationOptionsError.value = ''
    try {
      const res = await fetchCancellationOptions()
      const opts = res && typeof res === 'object' ? res : {}
      cancellationOptions.value = {
        employees: Array.isArray(opts.employees) ? opts.employees : [],
        departments: Array.isArray(opts.departments) ? opts.departments : [],
      }
    } catch (err) {
      cancellationOptionsError.value = err?.message || ''
      cancellationOptions.value = { employees: [], departments: [] }
    } finally {
      loadingCancellationOptions.value = false
    }
  }

  /** Manager: approve a cancellation request. Patches the inbox + own lists. */
  async function approveCancellation(name, employee) {
    approvingId.value = name
    try {
      const res = await approveLeaveCancellation(name)
      _patchCancellation(name, { workflow_state: 'Approved', status: 'Approved' })
      // Approved → the linked Leave Application is cancelled; refresh lists.
      const tasks = [
        loadAllCancellations().catch(() => {}),
        loadCancellationOptions().catch(() => {}),
      ]
      if (employee) tasks.push(loadApplications(employee).catch(() => {}), loadMyCancellations(employee).catch(() => {}))
      await Promise.allSettled(tasks)
      return res
    } finally {
      approvingId.value = ''
    }
  }

  /** Manager: reject a cancellation request with a reason. */
  async function rejectCancellation(name, rejectionReason, employee) {
    rejectingId.value = name
    try {
      const res = await rejectLeaveCancellation(name, rejectionReason)
      _patchCancellation(name, {
        workflow_state: 'Rejected',
        status: 'Rejected',
        rejection_reason: rejectionReason,
      })
      const tasks = [
        loadAllCancellations().catch(() => {}),
        loadCancellationOptions().catch(() => {}),
      ]
      if (employee) tasks.push(loadMyCancellations(employee).catch(() => {}))
      await Promise.allSettled(tasks)
      return res
    } finally {
      rejectingId.value = ''
    }
  }

  /** Optimistically patch a cancellation row in both lists after a state change. */
  function _patchCancellation(name, patch) {
    const apply = arr =>
      arr.value.map(r => (r.name === name ? { ...r, ...patch } : r))
    cancellations.value = apply(cancellations)
    allCancellations.value = apply(allCancellations)
  }

  /** Manager: approve many cancellation requests at once. Returns the backend
   *  summary `{ total, succeeded, failed, counts }` and refreshes the inbox
   *  (+ the employee's own lists when an employee is supplied) afterwards.
   *  Never throws on a partial failure — the caller reads `failed`. */
  async function bulkApproveCancellations(names, employee) {
    bulkApprovingCancellations.value = true
    try {
      const res = await bulkApproveLeaveCancellations(names)
      const tasks = [
        loadAllCancellations().catch(() => {}),
        loadCancellationOptions().catch(() => {}),
      ]
      if (employee) tasks.push(loadApplications(employee).catch(() => {}), loadMyCancellations(employee).catch(() => {}))
      await Promise.allSettled(tasks)
      return res
    } finally {
      bulkApprovingCancellations.value = false
    }
  }

  /** Manager: reject many cancellation requests with a shared reason. */
  async function bulkRejectCancellations(names, rejectionReason, employee) {
    bulkRejectingCancellations.value = true
    try {
      const res = await bulkRejectLeaveCancellations(names, rejectionReason)
      const tasks = [
        loadAllCancellations().catch(() => {}),
        loadCancellationOptions().catch(() => {}),
      ]
      if (employee) tasks.push(loadMyCancellations(employee).catch(() => {}))
      await Promise.allSettled(tasks)
      return res
    } finally {
      bulkRejectingCancellations.value = false
    }
  }

  /** Manager: load Open Leave Applications awaiting approval. `blackoutOnly`
   *  narrows to applications stamped as overlapping a blackout window;
   *  `employee` / `department` narrow the inbox to a person or team. Each
   *  filter falls back to its singleton toggle so the view can flip it
   *  without re-passing every argument. */
  async function loadPendingApprovals({ blackoutOnly: bo, employee, department, fromDate, toDate } = {}) {
    loadingPendingApprovals.value = true
    pendingApprovalsError.value = ''
    const only = bo === undefined ? blackoutOnly.value : !!bo
    const emp = employee === undefined ? filterEmployee.value : employee
    const dep = department === undefined ? filterDepartment.value : department
    try {
      const rows = await fetchPendingLeaveApprovals({
        blackoutOnly: only,
        employee: emp,
        department: dep,
        fromDate,
        toDate,
      })
      pendingApprovals.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      pendingApprovalsError.value = err?.message || 'Không tải được đơn nghỉ chờ duyệt'
      pendingApprovals.value = []
      throw err
    } finally {
      loadingPendingApprovals.value = false
    }
  }

  /** Manager: load the distinct employees + departments in the current Open
   *  queue so the inbox filter selects stay in sync. Degrades to empty lists
   *  when the backend endpoint is unavailable (older bench). */
  async function loadApprovalOptions() {
    loadingApprovalOptions.value = true
    approvalOptionsError.value = ''
    try {
      const res = await fetchLeaveApprovalOptions()
      const opts = res && typeof res === 'object' ? res : {}
      approvalOptions.value = {
        employees: Array.isArray(opts.employees) ? opts.employees : [],
        departments: Array.isArray(opts.departments) ? opts.departments : [],
      }
    } catch (err) {
      approvalOptionsError.value = err?.message || ''
      approvalOptions.value = { employees: [], departments: [] }
    } finally {
      loadingApprovalOptions.value = false
    }
  }

  /** Manager: approve many Open Leave Applications at once. Returns the
   *  backend summary `{ total, succeeded, failed, counts }` and refreshes the
   *  inbox + filter options afterwards. Never throws on a partial failure —
   *  the caller reads `failed` to surface leftovers. */
  async function bulkApprove(names) {
    bulkApproving.value = true
    try {
      const res = await bulkApproveLeaveApplications(names)
      await Promise.allSettled([loadPendingApprovals(), loadApprovalOptions()])
      return res
    } finally {
      bulkApproving.value = false
    }
  }

  /** Manager: reject many Open Leave Applications with a shared reason. */
  async function bulkReject(names, rejectionReason) {
    bulkRejecting.value = true
    try {
      const res = await bulkRejectLeaveApplications(names, rejectionReason)
      await Promise.allSettled([loadPendingApprovals(), loadApprovalOptions()])
      return res
    } finally {
      bulkRejecting.value = false
    }
  }

  /** Manager: approve an Open Leave Application; refreshes the inbox. */
  async function approveLeave(name) {
    approvingLeave.value = name
    try {
      const res = await approveLeaveApplication(name)
      _patchPendingLeave(name, { status: 'Approved' })
      await loadPendingApprovals().catch(() => {})
      return res
    } finally {
      approvingLeave.value = ''
    }
  }

  /** Manager: reject an Open Leave Application with a reason. */
  async function rejectLeave(name, rejectionReason) {
    rejectingLeave.value = name
    try {
      const res = await rejectLeaveApplication(name, rejectionReason)
      _patchPendingLeave(name, { status: 'Rejected' })
      await loadPendingApprovals().catch(() => {})
      return res
    } finally {
      rejectingLeave.value = ''
    }
  }

  /** Optimistically flag a leave row as decided (UI fades out before refresh). */
  function _patchPendingLeave(name, patch) {
    pendingApprovals.value = pendingApprovals.value.map(r =>
      r.name === name ? { ...r, ...patch } : r,
    )
  }

  function clearPreview() {
    lastPreview.value = null
  }

  return {
    // state
    leaveTypes,
    balances,
    applications,
    cancellations,
    allCancellations,
    pendingApprovals,
    approvalOptions,
    cancellationOptions,
    loadingOptions: readonly(loadingOptions),
    loadingBalance: readonly(loadingBalance),
    loadingApplications: readonly(loadingApplications),
    loadingCancellations: readonly(loadingCancellations),
    loadingAllCancellations: readonly(loadingAllCancellations),
    loadingPendingApprovals: readonly(loadingPendingApprovals),
    loadingApprovalOptions: readonly(loadingApprovalOptions),
    loadingCancellationOptions: readonly(loadingCancellationOptions),
    approvingId: readonly(approvingId),
    rejectingId: readonly(rejectingId),
    approvingLeave: readonly(approvingLeave),
    rejectingLeave: readonly(rejectingLeave),
    bulkApproving: readonly(bulkApproving),
    bulkRejecting: readonly(bulkRejecting),
    bulkApprovingCancellations: readonly(bulkApprovingCancellations),
    bulkRejectingCancellations: readonly(bulkRejectingCancellations),
    previewing: readonly(previewing),
    submitting: readonly(submitting),
    lastError,
    lastPreview,
    cancellationError,
    allCancellationError,
    pendingApprovalsError,
    approvalOptionsError,
    cancellationOptionsError,
    blackoutOnly,
    filterEmployee,
    filterDepartment,
    cancelFilterEmployee,
    cancelFilterDepartment,
    // derived
    leaveTypeOptions,
    // actions
    ensureMetadata,
    loadOptions,
    loadBalance,
    loadApplications,
    loadMyCancellations,
    loadAllCancellations,
    loadCancellationOptions,
    loadPendingApprovals,
    loadApprovalOptions,
    bulkApprove,
    bulkReject,
    bulkApproveCancellations,
    bulkRejectCancellations,
    approveCancellation,
    rejectCancellation,
    approveLeave,
    rejectLeave,
    preview,
    apply,
    cancelDraftOrPending,
    requestCancellation,
    clearPreview,
  }
}
