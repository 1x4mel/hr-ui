/**
 * Unit tests for usePayroll — Payroll (Closing) data orchestration
 * (plan v5 §10.8 / Milestone-3).
 *
 * usePayroll holds *module-level singleton* refs spanning two concerns:
 *  - payroll user/manager: periods / review / loading flags / errors
 *  - employee payslips: payslips / payslip / loading flags / error
 *
 * We wrap each test in `effectScope(true)` and reset every singleton ref in
 * setup() so state never leaks between tests — mirroring the pattern proven in
 * useCheckIn.test.js / useLeave.test.js / useApprovals.test.js /
 * useHandover.test.js / useDevice.test.js.
 *
 * All side-effect HTTP goes through `api/index.js` which we mock wholesale;
 * `normaliseReview` / `periodFromFlat` are internal pure helpers pinned
 * end-to-end via the public surface (loadReview).
 *
 * usePayroll does NOT expose a `reset()` helper (unlike useDevice), so setup()
 * resets every singleton ref explicitly.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { usePayroll } from './usePayroll.js'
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

vi.mock('../api/index.js', () => ({
  fetchPayrollPeriods: vi.fn(),
  createPayrollReview: vi.fn(),
  calculatePayrollReview: vi.fn(),
  fetchPayrollReviewDetail: vi.fn(),
  approvePayrollReview: vi.fn(),
  generateSalarySlips: vi.fn(),
  publishPayslips: vi.fn(),
  fetchMyPayslips: vi.fn(),
  fetchPayslipDetail: vi.fn(),
}))

let scope

beforeEach(() => {
  scope = effectScope(true)
  vi.clearAllMocks()
})

afterEach(() => {
  scope.stop()
})

function setup() {
  const c = scope.run(() => usePayroll())
  // Reset the mutable raw singleton refs (periods / review / payslips / payslip)
  // so data never leaks between tests. The loading flags + error strings are
  // exported as readonly() wrappers (not directly writable) — they self-reset
  // via the `finally` / clear-at-start logic of every loader, so no manual
  // reset is needed for them.
  c.periods.value = []
  c.review.value = null
  c.payslips.value = []
  c.payslip.value = null
  return c
}

/** Fresh period fixtures per call. */
function periods() {
  return [
    { name: 'PR-2026-06', company: 'Co', payroll_year: 2026, status: 'Draft' },
    { name: 'PR-2026-05', company: 'Co', payroll_year: 2026, status: 'Approved' },
  ]
}

describe('usePayroll — defaults', () => {
  it('exposes empty / idle state initially', () => {
    const c = setup()
    expect(c.periods.value).toEqual([])
    expect(c.review.value).toBeNull()
    expect(c.payslips.value).toEqual([])
    expect(c.payslip.value).toBeNull()
    expect(c.loadingPeriods.value).toBe(false)
    expect(c.loadingReview.value).toBe(false)
    expect(c.calculating.value).toBe(false)
    expect(c.approving.value).toBe(false)
    expect(c.generating.value).toBe(false)
    expect(c.publishing.value).toBe(false)
    expect(c.loadingPayslips.value).toBe(false)
    expect(c.loadingPayslip.value).toBe(false)
    expect(c.periodsError.value).toBe('')
    expect(c.reviewError.value).toBe('')
    expect(c.payslipsError.value).toBe('')
  })
})

describe('usePayroll — loadPeriods', () => {
  it('populates periods and clears error on success', async () => {
    fetchPayrollPeriods.mockResolvedValue(periods())
    const c = setup()
    await c.loadPeriods({ company: 'Co', year: '2026' })
    expect(c.periods.value).toHaveLength(2)
    expect(c.periodsError.value).toBe('')
    expect(c.loadingPeriods.value).toBe(false)
    expect(fetchPayrollPeriods).toHaveBeenCalledWith({ company: 'Co', year: '2026' })
  })

  it('defaults args to empty company/year', async () => {
    fetchPayrollPeriods.mockResolvedValue([])
    const c = setup()
    await c.loadPeriods()
    expect(fetchPayrollPeriods).toHaveBeenCalledWith({ company: '', year: '' })
  })

  it('coerces non-array payload to []', async () => {
    fetchPayrollPeriods.mockResolvedValue({ message: 'unexpected' })
    const c = setup()
    await c.loadPeriods()
    expect(c.periods.value).toEqual([])
  })

  it('coerces null payload to []', async () => {
    fetchPayrollPeriods.mockResolvedValue(null)
    const c = setup()
    await c.loadPeriods()
    expect(c.periods.value).toEqual([])
  })

  it('sets VN error, clears list, and rethrows on failure', async () => {
    fetchPayrollPeriods.mockRejectedValue(new Error('Internal Server Error'))
    const c = setup()
    await expect(c.loadPeriods()).rejects.toThrow('Internal Server Error')
    expect(c.periods.value).toEqual([])
    expect(c.periodsError.value).toBe('Internal Server Error')
    expect(c.loadingPeriods.value).toBe(false)
  })

  it('uses generic VN fallback when error has no message', async () => {
    fetchPayrollPeriods.mockRejectedValue({})
    const c = setup()
    await expect(c.loadPeriods()).rejects.toBeDefined()
    expect(c.periodsError.value).toMatch(/Chưa có dữ liệu kỳ lương/)
  })

  it('toggles loadingPeriods true then false', async () => {
    let observed = null
    fetchPayrollPeriods.mockImplementation(() => {
      observed = c.loadingPeriods.value
      return Promise.resolve([])
    })
    const c = setup()
    await c.loadPeriods()
    expect(observed).toBe(true)
    expect(c.loadingPeriods.value).toBe(false)
  })
})

describe('usePayroll — loadReview (normaliseReview)', () => {
  it('no-ops when name is empty', async () => {
    const c = setup()
    await c.loadReview('')
    expect(fetchPayrollReviewDetail).not.toHaveBeenCalled()
    expect(c.loadingReview.value).toBe(false)
  })

  it('normalises { period, lines } shape', async () => {
    fetchPayrollReviewDetail.mockResolvedValue({
      period: { name: 'PR-1', status: 'Draft' },
      lines: [{ employee: 'E1', gross_pay: 100 }],
    })
    const c = setup()
    await c.loadReview('PR-1')
    expect(c.review.value).toEqual({
      period: { name: 'PR-1', status: 'Draft' },
      lines: [{ employee: 'E1', gross_pay: 100 }],
    })
    expect(c.reviewError.value).toBe('')
  })

  it('normalises flat payload via periodFromFlat + employees alias', async () => {
    fetchPayrollReviewDetail.mockResolvedValue({
      name: 'PR-1',
      company: 'Co',
      payroll_month: 6,
      payroll_year: 2026,
      status: 'Draft',
      total_employees: 5,
      employees: [{ employee: 'E1' }, { employee: 'E2' }],
    })
    const c = setup()
    await c.loadReview('PR-1')
    expect(c.review.value.period).toEqual({
      name: 'PR-1',
      company: 'Co',
      payroll_month: 6,
      payroll_year: 2026,
      from_date: undefined,
      to_date: undefined,
      attendance_period: undefined,
      status: 'Draft',
      total_employees: 5,
      total_gross_pay: undefined,
      total_deductions: undefined,
      total_net_pay: undefined,
    })
    expect(c.review.value.lines).toHaveLength(2)
  })

  it('normalises degenerate payload to empty lines', async () => {
    fetchPayrollReviewDetail.mockResolvedValue({})
    const c = setup()
    await c.loadReview('PR-1')
    expect(c.review.value.lines).toEqual([])
    expect(c.review.value.period).toEqual({})
  })

  it('sets error, clears review, rethrows on failure', async () => {
    fetchPayrollReviewDetail.mockRejectedValue(new Error('boom'))
    const c = setup()
    await expect(c.loadReview('PR-1')).rejects.toThrow('boom')
    expect(c.review.value).toBeNull()
    expect(c.reviewError.value).toBe('boom')
    expect(c.loadingReview.value).toBe(false)
  })

  it('toggles loadingReview true then false', async () => {
    let observed = null
    fetchPayrollReviewDetail.mockImplementation(() => {
      observed = c.loadingReview.value
      return Promise.resolve({ period: {}, lines: [] })
    })
    const c = setup()
    await c.loadReview('PR-1')
    expect(observed).toBe(true)
    expect(c.loadingReview.value).toBe(false)
  })
})

describe('usePayroll — createReview', () => {
  it('forwards payload to createPayrollReview and returns result', async () => {
    createPayrollReview.mockResolvedValue({ name: 'PR-NEW' })
    const c = setup()
    const res = await c.createReview({ company: 'Co', attendance_period: 'AP-1' })
    expect(res).toEqual({ name: 'PR-NEW' })
    expect(createPayrollReview).toHaveBeenCalledWith({ company: 'Co', attendance_period: 'AP-1' })
  })

  it('propagates rejection', async () => {
    createPayrollReview.mockRejectedValue(new Error('dup'))
    const c = setup()
    await expect(c.createReview({})).rejects.toThrow('dup')
  })
})

describe('usePayroll — calculate / approve / generateSlips / publish', () => {
  it('calculate toggles flag, refreshes review, returns result', async () => {
    calculatePayrollReview.mockResolvedValue({ ok: true })
    fetchPayrollReviewDetail.mockResolvedValue({ period: { name: 'PR-1' }, lines: [{ employee: 'E1' }] })
    const c = setup()
    const res = await c.calculate('PR-1')
    expect(res).toEqual({ ok: true })
    expect(c.calculating.value).toBe(false)
    expect(calculatePayrollReview).toHaveBeenCalledWith('PR-1')
    expect(fetchPayrollReviewDetail).toHaveBeenCalledWith('PR-1')
  })

  it('calculate resets calculating flag even on failure (best-effort refresh swallow)', async () => {
    calculatePayrollReview.mockRejectedValue(new Error('calc fail'))
    const c = setup()
    await expect(c.calculate('PR-1')).rejects.toThrow('calc fail')
    expect(c.calculating.value).toBe(false)
  })

  it('approve forwards { name, comment } and refreshes review', async () => {
    approvePayrollReview.mockResolvedValue({ ok: true })
    fetchPayrollReviewDetail.mockResolvedValue({ period: { name: 'PR-1', status: 'Approved' }, lines: [] })
    const c = setup()
    const res = await c.approve('PR-1', 'lgtm')
    expect(res).toEqual({ ok: true })
    expect(approvePayrollReview).toHaveBeenCalledWith({ name: 'PR-1', comment: 'lgtm' })
    expect(c.review.value.period.status).toBe('Approved')
    expect(c.approving.value).toBe(false)
  })

  it('approve defaults comment to empty string', async () => {
    approvePayrollReview.mockResolvedValue({ ok: true })
    fetchPayrollReviewDetail.mockResolvedValue({ period: {}, lines: [] })
    const c = setup()
    await c.approve('PR-1')
    expect(approvePayrollReview).toHaveBeenCalledWith({ name: 'PR-1', comment: '' })
  })

  it('approve resets approving flag even on failure', async () => {
    approvePayrollReview.mockRejectedValue(new Error('nope'))
    const c = setup()
    await expect(c.approve('PR-1')).rejects.toThrow('nope')
    expect(c.approving.value).toBe(false)
  })

  it('generateSlips toggles generating and refreshes review', async () => {
    generateSalarySlips.mockResolvedValue({ count: 3 })
    fetchPayrollReviewDetail.mockResolvedValue({ period: {}, lines: [] })
    const c = setup()
    const res = await c.generateSlips('PR-1')
    expect(res).toEqual({ count: 3 })
    expect(generateSalarySlips).toHaveBeenCalledWith('PR-1')
    expect(c.generating.value).toBe(false)
  })

  it('generateSlips resets generating flag on failure', async () => {
    generateSalarySlips.mockRejectedValue(new Error('x'))
    const c = setup()
    await expect(c.generateSlips('PR-1')).rejects.toThrow('x')
    expect(c.generating.value).toBe(false)
  })

  it('publish toggles publishing and refreshes review', async () => {
    publishPayslips.mockResolvedValue({ published: 3 })
    fetchPayrollReviewDetail.mockResolvedValue({ period: {}, lines: [] })
    const c = setup()
    const res = await c.publish('PR-1')
    expect(res).toEqual({ published: 3 })
    expect(publishPayslips).toHaveBeenCalledWith('PR-1')
    expect(c.publishing.value).toBe(false)
  })

  it('publish resets publishing flag on failure', async () => {
    publishPayslips.mockRejectedValue(new Error('y'))
    const c = setup()
    await expect(c.publish('PR-1')).rejects.toThrow('y')
    expect(c.publishing.value).toBe(false)
  })

  it('refresh after action swallows loadReview failure (best-effort)', async () => {
    calculatePayrollReview.mockResolvedValue({ ok: true })
    fetchPayrollReviewDetail.mockRejectedValue(new Error('reload fail'))
    const c = setup()
    // Should NOT throw despite reload failure.
    const res = await c.calculate('PR-1')
    expect(res).toEqual({ ok: true })
    expect(c.calculating.value).toBe(false)
  })
})

describe('usePayroll — clearReview', () => {
  it('clears review detail', () => {
    const c = setup()
    c.review.value = { period: {}, lines: [{ employee: 'E1' }] }
    c.clearReview()
    expect(c.review.value).toBeNull()
  })

  it('clears reviewError after a failed load', async () => {
    fetchPayrollReviewDetail.mockRejectedValue(new Error('boom'))
    const c = setup()
    await expect(c.loadReview('PR-1')).rejects.toThrow('boom')
    expect(c.reviewError.value).toBe('boom')
    c.clearReview()
    expect(c.review.value).toBeNull()
    expect(c.reviewError.value).toBe('')
  })
})

describe('usePayroll — loadPayslips (employee)', () => {
  it('no-ops when employee is empty', async () => {
    const c = setup()
    await c.loadPayslips('')
    expect(fetchMyPayslips).not.toHaveBeenCalled()
    expect(c.loadingPayslips.value).toBe(false)
  })

  it('populates payslips and clears error on success', async () => {
    fetchMyPayslips.mockResolvedValue([{ name: 'PS-1' }, { name: 'PS-2' }])
    const c = setup()
    await c.loadPayslips('EMP-1', '2026-06-01', '2026-06-30')
    expect(c.payslips.value).toHaveLength(2)
    expect(c.payslipsError.value).toBe('')
    expect(fetchMyPayslips).toHaveBeenCalledWith('EMP-1', '2026-06-01', '2026-06-30')
  })

  it('coerces non-array payload to []', async () => {
    fetchMyPayslips.mockResolvedValue({ unexpected: true })
    const c = setup()
    await c.loadPayslips('EMP-1')
    expect(c.payslips.value).toEqual([])
  })

  it('sets VN error, clears list, rethrows on failure', async () => {
    fetchMyPayslips.mockRejectedValue(new Error('PermissionError'))
    const c = setup()
    await expect(c.loadPayslips('EMP-1')).rejects.toThrow('PermissionError')
    expect(c.payslips.value).toEqual([])
    expect(c.payslipsError.value).toBe('PermissionError')
    expect(c.loadingPayslips.value).toBe(false)
  })

  it('uses generic VN fallback when error has no message', async () => {
    fetchMyPayslips.mockRejectedValue({})
    const c = setup()
    await expect(c.loadPayslips('EMP-1')).rejects.toBeDefined()
    expect(c.payslipsError.value).toMatch(/Không tải được phiếu lương/)
  })

  it('toggles loadingPayslips true then false', async () => {
    let observed = null
    fetchMyPayslips.mockImplementation(() => {
      observed = c.loadingPayslips.value
      return Promise.resolve([])
    })
    const c = setup()
    await c.loadPayslips('EMP-1')
    expect(observed).toBe(true)
    expect(c.loadingPayslips.value).toBe(false)
  })
})

describe('usePayroll — loadPayslip (employee)', () => {
  it('no-ops when name is empty', async () => {
    const c = setup()
    await c.loadPayslip('')
    expect(fetchPayslipDetail).not.toHaveBeenCalled()
    expect(c.loadingPayslip.value).toBe(false)
  })

  it('populates payslip detail and returns result', async () => {
    fetchPayslipDetail.mockResolvedValue({ name: 'PS-1', gross_pay: 1000 })
    const c = setup()
    const res = await c.loadPayslip('PS-1')
    expect(res).toEqual({ name: 'PS-1', gross_pay: 1000 })
    expect(c.payslip.value).toEqual({ name: 'PS-1', gross_pay: 1000 })
    expect(c.loadingPayslip.value).toBe(false)
  })

  it('coerces falsy result to null', async () => {
    fetchPayslipDetail.mockResolvedValue(null)
    const c = setup()
    const res = await c.loadPayslip('PS-1')
    expect(res).toBeNull()
    expect(c.payslip.value).toBeNull()
  })

  it('clears payslip and rethrows on failure', async () => {
    fetchPayslipDetail.mockRejectedValue(new Error('not found'))
    const c = setup()
    await expect(c.loadPayslip('PS-1')).rejects.toThrow('not found')
    expect(c.payslip.value).toBeNull()
    expect(c.loadingPayslip.value).toBe(false)
  })

  it('toggles loadingPayslip true then false', async () => {
    let observed = null
    fetchPayslipDetail.mockImplementation(() => {
      observed = c.loadingPayslip.value
      return Promise.resolve({})
    })
    const c = setup()
    await c.loadPayslip('PS-1')
    expect(observed).toBe(true)
    expect(c.loadingPayslip.value).toBe(false)
  })
})
