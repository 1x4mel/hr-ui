/**
 * usePayroll — Payroll (Closing) data orchestration (plan v5 §10.8 / Milestone-3).
 *
 * Singleton composable that fronts the gege_hr payroll endpoints. Two concerns:
 *  - **Payroll user/manager** side: list of review periods, review detail
 *    (period + per-employee lines), calculate / approve / generate slips /
 *    publish. Used by PayrollPeriodsView, PayrollReviewView, PayrollExportView.
 *  - **Employee** side: own published payslips + a single payslip detail.
 *    Used by PayslipsView / PayslipDetailView.
 *
 * Degrades gracefully: if the gege_hr payroll endpoints are not shipped yet,
 * the loaders reject with a friendly message and the UI shows the
 * "backend pending" state — mirroring useLeave / useApprovals.
 */
import { ref, readonly } from 'vue'
import {
  fetchPayrollPeriods,
  createPayrollReview,
  calculatePayrollReview,
  fetchPayrollReviewDetail,
  approvePayrollReview,
  generateSalarySlips,
  publishPayslips,
  fetchMyPayslips,
  fetchPayslipDetail,
} from '../api/index.js'

// ---- singleton state: payroll user/manager ---------------------------------
const periods = ref([])            // list of VN Payroll Review Period rows
const review = ref(null)           // { period, lines }
const loadingPeriods = ref(false)
const loadingReview = ref(false)
const calculating = ref(false)
const approving = ref(false)
const generating = ref(false)
const publishing = ref(false)
const periodsError = ref('')
const reviewError = ref('')

// ---- singleton state: employee payslips ------------------------------------
const payslips = ref([])           // employee's payslip rows
const payslip = ref(null)          // single payslip detail
const loadingPayslips = ref(false)
const loadingPayslip = ref(false)
const payslipsError = ref('')

export function usePayroll() {
  // ---- payroll user / manager ---------------------------------------------

  async function loadPeriods({ company = '', year = '' } = {}) {
    loadingPeriods.value = true
    periodsError.value = ''
    try {
      const rows = await fetchPayrollPeriods({ company, year })
      periods.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      periodsError.value = err?.message || 'Chưa có dữ liệu kỳ lương (backend gege_hr chưa sẵn sàng).'
      periods.value = []
      throw err
    } finally {
      loadingPeriods.value = false
    }
  }

  async function loadReview(name) {
    if (!name) return
    loadingReview.value = true
    reviewError.value = ''
    try {
      const res = await fetchPayrollReviewDetail(name)
      review.value = normaliseReview(res)
    } catch (err) {
      reviewError.value = err?.message || 'Không tải được chi tiết kỳ lương.'
      review.value = null
      throw err
    } finally {
      loadingReview.value = false
    }
  }

  async function createReview(payload) {
    return createPayrollReview(payload)
  }

  async function calculate(name) {
    calculating.value = true
    try {
      const res = await calculatePayrollReview(name)
      // Refresh detail so totals/lines reflect the new calculation.
      await loadReview(name).catch(() => {})
      return res
    } finally {
      calculating.value = false
    }
  }

  async function approve(name, comment = '') {
    approving.value = true
    try {
      const res = await approvePayrollReview({ name, comment })
      await loadReview(name).catch(() => {})
      return res
    } finally {
      approving.value = false
    }
  }

  async function generateSlips(name) {
    generating.value = true
    try {
      const res = await generateSalarySlips(name)
      await loadReview(name).catch(() => {})
      return res
    } finally {
      generating.value = false
    }
  }

  async function publish(name) {
    publishing.value = true
    try {
      const res = await publishPayslips(name)
      await loadReview(name).catch(() => {})
      return res
    } finally {
      publishing.value = false
    }
  }

  function clearReview() {
    review.value = null
    reviewError.value = ''
  }

  // ---- employee payslips ---------------------------------------------------

  async function loadPayslips(employee, fromDate, toDate) {
    if (!employee) return
    loadingPayslips.value = true
    payslipsError.value = ''
    try {
      const rows = await fetchMyPayslips(employee, fromDate, toDate)
      payslips.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      payslipsError.value = err?.message || 'Không tải được phiếu lương (backend gege_hr chưa sẵn sàng).'
      payslips.value = []
      throw err
    } finally {
      loadingPayslips.value = false
    }
  }

  async function loadPayslip(name) {
    if (!name) return
    loadingPayslip.value = true
    try {
      const res = await fetchPayslipDetail(name)
      payslip.value = res || null
      return res
    } catch (err) {
      payslip.value = null
      throw err
    } finally {
      loadingPayslip.value = false
    }
  }

  return {
    // manager
    periods,
    review,
    loadingPeriods: readonly(loadingPeriods),
    loadingReview: readonly(loadingReview),
    calculating: readonly(calculating),
    approving: readonly(approving),
    generating: readonly(generating),
    publishing: readonly(publishing),
    periodsError: readonly(periodsError),
    reviewError: readonly(reviewError),
    loadPeriods,
    loadReview,
    createReview,
    calculate,
    approve,
    generateSlips,
    publish,
    clearReview,
    // employee
    payslips,
    payslip,
    loadingPayslips: readonly(loadingPayslips),
    loadingPayslip: readonly(loadingPayslip),
    payslipsError: readonly(payslipsError),
    loadPayslips,
    loadPayslip,
  }
}

/**
 * Normalise a review_detail payload into a stable shape.
 * Backend may return either { period, lines } or a flat object whose `lines`
 * are sometimes called `employees`. We coerce both.
 */
function normaliseReview(res) {
  if (!res) return null
  const period = res.period || periodFromFlat(res) || {}
  const lines = Array.isArray(res.lines)
    ? res.lines
    : Array.isArray(res.employees)
      ? res.employees
      : []
  return { period, lines }
}

function periodFromFlat(res) {
  // If the backend merged period totals into the top-level object.
  if (res.name || res.status || res.payroll_year) {
    return {
      name: res.name,
      company: res.company,
      payroll_month: res.payroll_month,
      payroll_year: res.payroll_year,
      from_date: res.from_date,
      to_date: res.to_date,
      attendance_period: res.attendance_period,
      status: res.status,
      total_employees: res.total_employees,
      total_gross_pay: res.total_gross_pay,
      total_deductions: res.total_deductions,
      total_net_pay: res.total_net_pay,
    }
  }
  return null
}
