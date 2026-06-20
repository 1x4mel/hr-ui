/**
 * useAttendanceClosing — Monthly attendance closing + exceptions orchestration
 * (plan v5 §10.2 / doctype-design §11 & §16 — Milestone-3 HR admin).
 *
 * Singleton composable that fronts two HR-admin concerns:
 *  - **Monthly periods**: list/detail/generate/lock/unlock of VN Monthly
 *    Attendance Periods. Used by HrLockView.
 *  - **Exceptions**: list + resolve/ignore of VN Attendance Exceptions.
 *    Used by HrExceptionsView.
 *
 * Degrades gracefully: if the gege_hr attendance-closing endpoints are not
 * shipped yet, the loaders reject with a friendly message and the UI shows the
 * "backend pending" state — mirroring usePayroll / useApprovals.
 */
import { ref, readonly } from 'vue'
import {
  fetchMonthlyPeriods,
  fetchMonthlyPeriodDetail,
  generateMonthlyPeriod,
  lockMonthlyPeriod,
  unlockMonthlyPeriod,
  fetchExceptions,
  resolveException,
} from '../api/index.js'

// ---- singleton state: monthly periods --------------------------------------
const periods = ref([])             // list of VN Monthly Attendance Period rows
const periodDetail = ref(null)      // { period, lines }
const loadingPeriods = ref(false)
const loadingDetail = ref(false)
const generating = ref(false)
const locking = ref(false)
const unlocking = ref(false)
const periodsError = ref('')
const detailError = ref('')

// ---- singleton state: exceptions -------------------------------------------
const exceptions = ref([])          // list of VN Attendance Exception rows
const loadingExceptions = ref(false)
const resolving = ref(false)
const exceptionsError = ref('')

export function useAttendanceClosing() {
  // ---- monthly periods -----------------------------------------------------

  async function loadPeriods({ company = '', year = '' } = {}) {
    loadingPeriods.value = true
    periodsError.value = ''
    try {
      const rows = await fetchMonthlyPeriods({ company, year })
      periods.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      periodsError.value = err?.message || 'Chưa có dữ liệu kỳ công (backend gege_hr chưa sẵn sàng).'
      periods.value = []
      throw err
    } finally {
      loadingPeriods.value = false
    }
  }

  async function loadPeriodDetail(name) {
    if (!name) return
    loadingDetail.value = true
    detailError.value = ''
    try {
      const res = await fetchMonthlyPeriodDetail(name)
      periodDetail.value = normaliseDetail(res)
    } catch (err) {
      detailError.value = err?.message || 'Không tải được chi tiết kỳ công.'
      periodDetail.value = null
      throw err
    } finally {
      loadingDetail.value = false
    }
  }

  async function generate(payload) {
    generating.value = true
    try {
      const res = await generateMonthlyPeriod(payload)
      // Refresh the list so the new period appears.
      await loadPeriods().catch(() => {})
      return res
    } finally {
      generating.value = false
    }
  }

  async function lock(name) {
    locking.value = true
    try {
      const res = await lockMonthlyPeriod(name)
      await loadPeriods().catch(() => {})
      return res
    } finally {
      locking.value = false
    }
  }

  async function unlock(name, reason = '') {
    unlocking.value = true
    try {
      const res = await unlockMonthlyPeriod(name, reason)
      await loadPeriods().catch(() => {})
      return res
    } finally {
      unlocking.value = false
    }
  }

  function clearDetail() {
    periodDetail.value = null
    detailError.value = ''
  }

  // ---- exceptions ----------------------------------------------------------

  async function loadExceptions({ status = '', employee = '', workDate = '', fromDate = '', toDate = '' } = {}) {
    loadingExceptions.value = true
    exceptionsError.value = ''
    try {
      const rows = await fetchExceptions({ status, employee, workDate, fromDate, toDate })
      exceptions.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      exceptionsError.value = err?.message || 'Chưa có dữ liệu lỗi công (backend gege_hr chưa sẵn sàng).'
      exceptions.value = []
      throw err
    } finally {
      loadingExceptions.value = false
    }
  }

  async function resolve(p) {
    resolving.value = true
    try {
      const res = await resolveException(p)
      // Remove the resolved row from the local list for instant feedback.
      exceptions.value = exceptions.value.filter(e => e.name !== p.name)
      return res
    } finally {
      resolving.value = false
    }
  }

  return {
    // periods
    periods,
    periodDetail,
    loadingPeriods: readonly(loadingPeriods),
    loadingDetail: readonly(loadingDetail),
    generating: readonly(generating),
    locking: readonly(locking),
    unlocking: readonly(unlocking),
    periodsError: readonly(periodsError),
    detailError: readonly(detailError),
    loadPeriods,
    loadPeriodDetail,
    generate,
    lock,
    unlock,
    clearDetail,
    // exceptions
    exceptions,
    loadingExceptions: readonly(loadingExceptions),
    resolving: readonly(resolving),
    exceptionsError: readonly(exceptionsError),
    loadExceptions,
    resolve,
  }
}

/**
 * Normalise a get_monthly_period_detail payload into { period, lines }.
 * Accepts both `{ period, lines }`, `{ period, employees }`, or a flat object.
 */
function normaliseDetail(res) {
  if (!res) return null
  if (res.period) {
    return { period: res.period, lines: res.lines || res.employees || [] }
  }
  if (Array.isArray(res)) return { period: null, lines: res }
  return { period: res, lines: res.lines || res.employees || [] }
}
