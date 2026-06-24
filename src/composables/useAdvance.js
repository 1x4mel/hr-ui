/**
 * useAdvance — Salary Advance Request data orchestration (plan v5 §10.5 /
 * doctype-design §23 / Milestone-2).
 *
 * Singleton composable fronting the gege_hr advance endpoints. Responsibilities:
 *  - Load the employee's advance requests (optionally filtered by date range).
 *  - Preview the eligible advance amount for a requested value (policy-driven).
 *  - Submit a new advance request.
 *  - Cancel a Draft/Pending advance request (Rejected server-side + audit trail).
 *  - Manager actions (HR/Payroll Manager): load every request across all
 *    employees, mark an Approved request as Paid (materialises the Additional
 *    Salary deduction), and reverse a Paid request (cancels its deduction).
 *
 * Degrades gracefully: if the gege_hr advance endpoints are not shipped yet,
 * the loaders reject with a friendly message and the UI shows the pending
 * state — mirroring useOvertime / useLeave.
 */
import { ref, readonly } from 'vue'
import {
  fetchMyAdvanceRequests,
  previewAdvanceEligibility,
  submitAdvanceRequest,
  cancelAdvanceRequest,
  fetchAllAdvanceRequests,
  markAdvancePaid,
  reverseAdvancePayment,
} from '../api/index.js'

// ---- singleton state -------------------------------------------------------
const requests = ref([]) // list of VN Salary Advance Request rows (own)
const eligibility = ref({ policy: null, eligible_amount: 0, within_limit: true })

const loading = ref(false)
const submitting = ref(false)
const cancellingId = ref('')
const previewing = ref(false)

const lastError = ref('')

// ---- manager state (Mark Paid / Reverse panel) -----------------------------
const allRequests = ref([])       // every SAR across all employees
const loadingAll = ref(false)
const allError = ref('')
const payingId = ref('')          // name currently being marked Paid
const reversingId = ref('')       // name currently being reversed

export function useAdvance() {
  async function loadRequests(employee, fromDate, toDate) {
    if (!employee) return
    loading.value = true
    lastError.value = ''
    try {
      const rows = await fetchMyAdvanceRequests(employee, fromDate, toDate)
      requests.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      lastError.value = err?.message || 'Không tải được danh sách ứng lương'
      requests.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  /**
   * Live eligible-amount preview (no row created).
   * @param {string} employee
   * @param {number|string} requestedAmount
   * @returns {Promise<{ policy, eligible_amount, within_limit }>}
   */
  async function preview(employee, requestedAmount) {
    if (!employee) return eligibility.value
    previewing.value = true
    try {
      const res = await previewAdvanceEligibility(employee, requestedAmount)
      eligibility.value = res || eligibility.value
      return eligibility.value
    } finally {
      previewing.value = false
    }
  }

  /**
   * Submit a new advance request. Returns { name, status, eligible_amount, message }.
   * @param {object} payload { employee, posting_date, requested_amount, reason?,
   *                           repayment_plan?, salary_advance_policy?, payroll_period? }
   */
  async function submit(payload) {
    submitting.value = true
    try {
      const res = await submitAdvanceRequest(payload)
      if (payload?.employee) {
        await loadRequests(payload.employee).catch(() => {})
      }
      return res
    } finally {
      submitting.value = false
    }
  }

  /**
   * Cancel a Draft/Pending advance request server-side. Returns { name, status }.
   * Approved/Paid requests are rejected by the backend.
   */
  async function cancel(name) {
    if (!name) return
    cancellingId.value = name
    try {
      const res = await cancelAdvanceRequest(name)
      requests.value = requests.value.filter((r) => r.name !== name)
      return res
    } finally {
      cancellingId.value = ''
    }
  }

  // ---- manager actions -----------------------------------------------------
  /**
   * Load every salary advance request across all employees (manager-only).
   * @param {string} status  optional workflow_state filter (Approved/Paid/…)
   * @param {string} fromDate optional posting_date lower bound
   * @param {string} toDate   optional posting_date upper bound
   */
  async function loadAllRequests(status, fromDate, toDate) {
    loadingAll.value = true
    allError.value = ''
    try {
      const rows = await fetchAllAdvanceRequests(status, fromDate, toDate)
      allRequests.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      allError.value = err?.message || 'Không tải được danh sách ứng lương chung'
      allRequests.value = []
      throw err
    } finally {
      loadingAll.value = false
    }
  }

  /**
   * Mark an Approved advance request as Paid server-side. Returns
   * { name, status, additional_salary, payment_status, message }.
   * @param {string} name
   * @param {string} paymentEntry  optional ERPNext Payment Entry reference
   */
  async function markPaid(name, paymentEntry = '') {
    if (!name) return
    payingId.value = name
    try {
      const res = await markAdvancePaid(name, paymentEntry)
      _patchAll(name, { workflow_state: 'Paid', payment_status: 'Paid' })
      return res
    } finally {
      payingId.value = ''
    }
  }

  /**
   * Reverse a Paid advance request server-side — cancels its linked Additional
   * Salary deduction and returns it to Approved (or Cancelled when
   * cancelRequest=true). Returns { name, status, reversed, message }.
   */
  async function reverse(name, cancelRequest = false) {
    if (!name) return
    reversingId.value = name
    try {
      const res = await reverseAdvancePayment(name, cancelRequest)
      const next = cancelRequest
        ? { workflow_state: 'Cancelled', payment_status: 'Unpaid' }
        : { workflow_state: 'Approved', payment_status: 'Unpaid' }
      _patchAll(name, next)
      return res
    } finally {
      reversingId.value = ''
    }
  }

  /** Locally patch a row in the manager list (best-effort, keep UI in sync). */
  function _patchAll(name, patch) {
    const idx = allRequests.value.findIndex((r) => r.name === name)
    if (idx >= 0) {
      allRequests.value[idx] = { ...allRequests.value[idx], ...patch }
    }
  }

  function reset() {
    requests.value = []
    eligibility.value = { policy: null, eligible_amount: 0, within_limit: true }
    lastError.value = ''
    allRequests.value = []
    allError.value = ''
  }

  return {
    // state (own)
    requests,
    eligibility,
    loading: readonly(loading),
    submitting: readonly(submitting),
    cancellingId: readonly(cancellingId),
    previewing: readonly(previewing),
    lastError,
    // state (manager)
    allRequests,
    loadingAll: readonly(loadingAll),
    allError,
    payingId: readonly(payingId),
    reversingId: readonly(reversingId),
    // actions
    loadRequests,
    preview,
    submit,
    cancel,
    loadAllRequests,
    markPaid,
    reverse,
    reset,
  }
}
