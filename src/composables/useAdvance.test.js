/**
 * Unit tests for useAdvance — Salary Advance Request data orchestration
 * (plan v5 §10.5 / doctype-design §23 / Milestone-2).
 *
 * useAdvance holds *module-level singleton* refs spanning two concerns:
 *  - own:      requests / eligibility / loading / submitting / cancellingId /
 *              previewing / lastError
 *  - manager:  allRequests / loadingAll / allError / payingId / reversingId
 *
 * We wrap each test in `effectScope(true)` and call `reset()` in setup() so
 * neither the own nor the manager singleton state leaks between tests —
 * mirroring the pattern proven in useCheckIn.test.js / usePayroll.test.js /
 * useShift.test.js (both use a `reset()` method).
 *
 * The loading flags (loading / submitting / cancellingId / previewing /
 * loadingAll / payingId / reversingId) are exported via `readonly()` wrappers
 * — they cannot be reset through `._value`, but they self-reset in `finally`
 * blocks, leaving them idle at the start of each test.
 *
 * All side-effect HTTP goes through `api/index.js` which we mock wholesale.
 * Row fixtures are produced by the `rows()` / `allRows()` FACTORY helpers (not
 * shared constants) because `_patchAll` / `cancel` mutate the cached lists, so
 * a shared constant would leak state between tests.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { useAdvance } from './useAdvance.js'
import {
  fetchMyAdvanceRequests,
  previewAdvanceEligibility,
  submitAdvanceRequest,
  cancelAdvanceRequest,
  fetchAllAdvanceRequests,
  markAdvancePaid,
  reverseAdvancePayment,
} from '../api/index.js'

vi.mock('../api/index.js', () => ({
  fetchMyAdvanceRequests: vi.fn(),
  previewAdvanceEligibility: vi.fn(),
  submitAdvanceRequest: vi.fn(),
  cancelAdvanceRequest: vi.fn(),
  fetchAllAdvanceRequests: vi.fn(),
  markAdvancePaid: vi.fn(),
  reverseAdvancePayment: vi.fn(),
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
  const c = scope.run(() => useAdvance())
  // Reset both own + manager singleton state so nothing leaks between tests.
  c.reset()
  return c
}

/** Fresh own-list fixtures per call. */
function rows() {
  return [
    { name: 'SAR-001', employee: 'EMP-1', workflow_state: 'Pending', requested_amount: 1000000 },
    { name: 'SAR-002', employee: 'EMP-1', workflow_state: 'Approved', requested_amount: 2000000 },
  ]
}

/** Fresh manager-list fixtures per call (across employees). */
function allRows() {
  return [
    { name: 'SAR-002', employee: 'EMP-1', workflow_state: 'Approved', payment_status: 'Unpaid' },
    { name: 'SAR-003', employee: 'EMP-2', workflow_state: 'Paid', payment_status: 'Paid' },
  ]
}

const PAYLOAD = { employee: 'EMP-1', posting_date: '2026-06-23', requested_amount: 1500000 }

// ── defaults ───────────────────────────────────────────────────────────────
describe('useAdvance — defaults', () => {
  it('exposes empty lists, a neutral eligibility object, and idle flags', () => {
    const c = setup()
    expect(c.requests.value).toEqual([])
    expect(c.allRequests.value).toEqual([])
    expect(c.eligibility.value).toEqual({ policy: null, eligible_amount: 0, within_limit: true })
    expect(c.lastError.value).toBe('')
    expect(c.allError.value).toBe('')
    expect(c.loading.value).toBe(false)
    expect(c.submitting.value).toBe(false)
    expect(c.cancellingId.value).toBe('')
    expect(c.previewing.value).toBe(false)
    expect(c.loadingAll.value).toBe(false)
    expect(c.payingId.value).toBe('')
    expect(c.reversingId.value).toBe('')
  })
})

// ── loadRequests (own) ─────────────────────────────────────────────────────
describe('useAdvance — loadRequests (own)', () => {
  it('short-circuits (no fetch) when no employee is supplied', async () => {
    const c = setup()
    await c.loadRequests('')
    await c.loadRequests()
    expect(fetchMyAdvanceRequests).not.toHaveBeenCalled()
    expect(c.requests.value).toEqual([])
  })

  it('normalises an array payload, clears lastError', async () => {
    fetchMyAdvanceRequests.mockResolvedValue(rows())
    const c = setup()
    c.lastError.value = 'stale'
    await c.loadRequests('EMP-1')
    expect(fetchMyAdvanceRequests).toHaveBeenCalledWith('EMP-1', undefined, undefined)
    expect(c.requests.value).toEqual(rows())
    expect(c.lastError.value).toBe('')
  })

  it('forwards fromDate / toDate', async () => {
    fetchMyAdvanceRequests.mockResolvedValue(rows())
    const c = setup()
    await c.loadRequests('EMP-1', '2026-06-01', '2026-06-30')
    expect(fetchMyAdvanceRequests).toHaveBeenCalledWith('EMP-1', '2026-06-01', '2026-06-30')
  })

  it('coerces null / non-array payloads to []', async () => {
    fetchMyAdvanceRequests.mockResolvedValueOnce(null)
    const c = setup()
    await c.loadRequests('EMP-1')
    expect(c.requests.value).toEqual([])
    fetchMyAdvanceRequests.mockResolvedValueOnce({ message: rows() })
    await c.loadRequests('EMP-1')
    expect(c.requests.value).toEqual([])
  })

  it('on reject: sets a friendly lastError, clears the list, and rethrows', async () => {
    fetchMyAdvanceRequests.mockRejectedValue(new Error('boom'))
    const c = setup()
    await expect(c.loadRequests('EMP-1')).rejects.toThrow('boom')
    expect(c.requests.value).toEqual([])
    expect(c.lastError.value).toBe('boom')
  })

  it('on reject with no message: falls back to the VN default', async () => {
    fetchMyAdvanceRequests.mockRejectedValue({})
    const c = setup()
    await expect(c.loadRequests('EMP-1')).rejects.toBeDefined()
    expect(c.lastError.value).toBe('Không tải được danh sách ứng lương')
  })
})

// ── preview ────────────────────────────────────────────────────────────────
describe('useAdvance — preview', () => {
  it('short-circuits (no fetch) and returns current eligibility when no employee', async () => {
    const c = setup()
    const res = await c.preview('', 1000)
    expect(previewAdvanceEligibility).not.toHaveBeenCalled()
    expect(res).toEqual(c.eligibility.value)
  })

  it('stores the eligibility result and returns it', async () => {
    const elig = { policy: 'P1', eligible_amount: 5000, within_limit: true }
    previewAdvanceEligibility.mockResolvedValue(elig)
    const c = setup()
    const res = await c.preview('EMP-1', 5000)
    expect(previewAdvanceEligibility).toHaveBeenCalledWith('EMP-1', 5000)
    expect(c.eligibility.value).toEqual(elig)
    expect(res).toEqual(elig)
  })

  it('keeps the previous eligibility when the API returns a falsy result', async () => {
    previewAdvanceEligibility.mockResolvedValue(null)
    const c = setup()
    c.eligibility.value = { policy: 'P1', eligible_amount: 5000, within_limit: true }
    const res = await c.preview('EMP-1', 9999)
    expect(c.eligibility.value.eligible_amount).toBe(5000)
    expect(res).toEqual(c.eligibility.value)
  })

  it('toggles previewing mid-flight and resets it in finally', async () => {
    let resolveFn
    previewAdvanceEligibility.mockReturnValue(
      new Promise((r) => {
        resolveFn = r
      }),
    )
    const c = setup()
    const p = c.preview('EMP-1', 5000)
    expect(c.previewing.value).toBe(true)
    resolveFn({ policy: 'P1', eligible_amount: 1, within_limit: true })
    await p
    expect(c.previewing.value).toBe(false)
  })
})

// ── submit ─────────────────────────────────────────────────────────────────
describe('useAdvance — submit', () => {
  it('submits, refreshes the own list, and returns the result', async () => {
    const created = { name: 'SAR-010', status: 'Pending', eligible_amount: 1500000, message: 'ok' }
    submitAdvanceRequest.mockResolvedValue(created)
    fetchMyAdvanceRequests.mockResolvedValue(rows())
    const c = setup()
    const res = await c.submit(PAYLOAD)
    expect(submitAdvanceRequest).toHaveBeenCalledWith(PAYLOAD)
    expect(res).toEqual(created)
    expect(fetchMyAdvanceRequests).toHaveBeenCalledWith('EMP-1', undefined, undefined)
    expect(c.submitting.value).toBe(false)
  })

  it('skips the refresh when the payload has no employee', async () => {
    submitAdvanceRequest.mockResolvedValue({ name: 'SAR-010' })
    const c = setup()
    const res = await c.submit({ requested_amount: 1000 })
    expect(fetchMyAdvanceRequests).not.toHaveBeenCalled()
    expect(res.name).toBe('SAR-010')
  })

  it('rethrows on failure and resets submitting (no refresh)', async () => {
    submitAdvanceRequest.mockRejectedValue(new Error('nope'))
    const c = setup()
    await expect(c.submit(PAYLOAD)).rejects.toThrow('nope')
    expect(c.submitting.value).toBe(false)
    expect(fetchMyAdvanceRequests).not.toHaveBeenCalled()
  })

  it('swallows a failed post-submit refresh (best-effort)', async () => {
    submitAdvanceRequest.mockResolvedValue({ name: 'SAR-010' })
    fetchMyAdvanceRequests.mockRejectedValue(new Error('refresh fail'))
    const c = setup()
    const res = await c.submit(PAYLOAD)
    expect(res.name).toBe('SAR-010')
    expect(c.submitting.value).toBe(false)
  })
})

// ── cancel ─────────────────────────────────────────────────────────────────
describe('useAdvance — cancel', () => {
  it('short-circuits (no fetch) when no name is supplied', async () => {
    const c = setup()
    await c.cancel('')
    await c.cancel()
    expect(cancelAdvanceRequest).not.toHaveBeenCalled()
    expect(c.cancellingId.value).toBe('')
  })

  it('cancels server-side and drops the row optimistically from the own list', async () => {
    cancelAdvanceRequest.mockResolvedValue({ name: 'SAR-001', status: 'Cancelled' })
    const c = setup()
    c.requests.value = rows()
    const res = await c.cancel('SAR-001')
    expect(cancelAdvanceRequest).toHaveBeenCalledWith('SAR-001')
    expect(res).toEqual({ name: 'SAR-001', status: 'Cancelled' })
    expect(c.requests.value.map((r) => r.name)).toEqual(['SAR-002'])
    expect(c.cancellingId.value).toBe('')
  })

  it('toggles cancellingId and resets it in finally on failure', async () => {
    cancelAdvanceRequest.mockRejectedValue(new Error('blocked'))
    const c = setup()
    c.requests.value = rows()
    await expect(c.cancel('SAR-001')).rejects.toThrow('blocked')
    expect(c.cancellingId.value).toBe('')
    // optimistic drop only runs after success, so the row stays
    expect(c.requests.value.map((r) => r.name)).toContain('SAR-001')
  })
})

// ── loadAllRequests (manager) ──────────────────────────────────────────────
describe('useAdvance — loadAllRequests (manager)', () => {
  it('normalises an array payload, clears allError', async () => {
    fetchAllAdvanceRequests.mockResolvedValue(allRows())
    const c = setup()
    c.allError.value = 'stale'
    await c.loadAllRequests()
    expect(fetchAllAdvanceRequests).toHaveBeenCalledWith(undefined, undefined, undefined)
    expect(c.allRequests.value).toEqual(allRows())
    expect(c.allError.value).toBe('')
  })

  it('forwards status / fromDate / toDate', async () => {
    fetchAllAdvanceRequests.mockResolvedValue(allRows())
    const c = setup()
    await c.loadAllRequests('Approved', '2026-06-01', '2026-06-30')
    expect(fetchAllAdvanceRequests).toHaveBeenCalledWith('Approved', '2026-06-01', '2026-06-30')
  })

  it('coerces null / non-array payloads to []', async () => {
    fetchAllAdvanceRequests.mockResolvedValueOnce(null)
    const c = setup()
    await c.loadAllRequests()
    expect(c.allRequests.value).toEqual([])
    fetchAllAdvanceRequests.mockResolvedValueOnce({ data: allRows() })
    await c.loadAllRequests()
    expect(c.allRequests.value).toEqual([])
  })

  it('on reject: sets a friendly allError, clears the list, and rethrows', async () => {
    fetchAllAdvanceRequests.mockRejectedValue(new Error('denied'))
    const c = setup()
    await expect(c.loadAllRequests()).rejects.toThrow('denied')
    expect(c.allRequests.value).toEqual([])
    expect(c.allError.value).toBe('denied')
  })

  it('on reject with no message: falls back to the VN default', async () => {
    fetchAllAdvanceRequests.mockRejectedValue({})
    const c = setup()
    await expect(c.loadAllRequests()).rejects.toBeDefined()
    expect(c.allError.value).toBe('Không tải được danh sách ứng lương chung')
  })
})

// ── markPaid / reverse (manager) ───────────────────────────────────────────
describe('useAdvance — markPaid (manager)', () => {
  it('patches the row to Paid + Paid and returns the result', async () => {
    const result = { name: 'SAR-002', status: 'Paid', additional_salary: 'AS-1', payment_status: 'Paid' }
    markAdvancePaid.mockResolvedValue(result)
    const c = setup()
    c.allRequests.value = allRows()
    const res = await c.markPaid('SAR-002', 'PE-001')
    expect(markAdvancePaid).toHaveBeenCalledWith('SAR-002', 'PE-001')
    expect(res).toEqual(result)
    const patched = c.allRequests.value.find((r) => r.name === 'SAR-002')
    expect(patched.workflow_state).toBe('Paid')
    expect(patched.payment_status).toBe('Paid')
    expect(c.payingId.value).toBe('')
  })

  it('defaults the paymentEntry argument to an empty string', async () => {
    markAdvancePaid.mockResolvedValue({ name: 'SAR-002' })
    const c = setup()
    c.allRequests.value = allRows()
    await c.markPaid('SAR-002')
    expect(markAdvancePaid).toHaveBeenCalledWith('SAR-002', '')
  })

  it('short-circuits (no fetch) when no name is supplied', async () => {
    const c = setup()
    await c.markPaid('')
    expect(markAdvancePaid).not.toHaveBeenCalled()
    expect(c.payingId.value).toBe('')
  })

  it('resets payingId in finally on failure (no patch applied)', async () => {
    markAdvancePaid.mockRejectedValue(new Error('nope'))
    const c = setup()
    c.allRequests.value = allRows()
    await expect(c.markPaid('SAR-002')).rejects.toThrow('nope')
    expect(c.payingId.value).toBe('')
    const row = c.allRequests.value.find((r) => r.name === 'SAR-002')
    expect(row.workflow_state).toBe('Approved') // unchanged
  })
})

describe('useAdvance — reverse (manager)', () => {
  it('reverses to Approved when cancelRequest is falsy', async () => {
    reverseAdvancePayment.mockResolvedValue({ name: 'SAR-003', status: 'Approved', reversed: true })
    const c = setup()
    c.allRequests.value = allRows()
    await c.reverse('SAR-003')
    expect(reverseAdvancePayment).toHaveBeenCalledWith('SAR-003', false)
    const row = c.allRequests.value.find((r) => r.name === 'SAR-003')
    expect(row.workflow_state).toBe('Approved')
    expect(row.payment_status).toBe('Unpaid')
    expect(c.reversingId.value).toBe('')
  })

  it('reverses to Cancelled when cancelRequest is truthy', async () => {
    reverseAdvancePayment.mockResolvedValue({ name: 'SAR-003', status: 'Cancelled' })
    const c = setup()
    c.allRequests.value = allRows()
    await c.reverse('SAR-003', true)
    expect(reverseAdvancePayment).toHaveBeenCalledWith('SAR-003', true)
    const row = c.allRequests.value.find((r) => r.name === 'SAR-003')
    expect(row.workflow_state).toBe('Cancelled')
    expect(row.payment_status).toBe('Unpaid')
  })

  it('short-circuits (no fetch) when no name is supplied', async () => {
    const c = setup()
    await c.reverse('')
    expect(reverseAdvancePayment).not.toHaveBeenCalled()
    expect(c.reversingId.value).toBe('')
  })

  it('resets reversingId in finally on failure (no patch applied)', async () => {
    reverseAdvancePayment.mockRejectedValue(new Error('nope'))
    const c = setup()
    c.allRequests.value = allRows()
    await expect(c.reverse('SAR-003')).rejects.toThrow('nope')
    expect(c.reversingId.value).toBe('')
    const row = c.allRequests.value.find((r) => r.name === 'SAR-003')
    expect(row.workflow_state).toBe('Paid') // unchanged
  })
})

// ── _patchAll (no-op when row absent) ──────────────────────────────────────
describe('useAdvance — _patchAll edge', () => {
  it('markPaid leaves the list untouched when the name is not in the manager list', async () => {
    markAdvancePaid.mockResolvedValue({ name: 'SAR-999' })
    const c = setup()
    c.allRequests.value = allRows()
    await c.markPaid('SAR-999', '')
    expect(c.allRequests.value).toHaveLength(2) // no row added/removed
  })
})

// ── reset ──────────────────────────────────────────────────────────────────
describe('useAdvance — reset', () => {
  it('restores idle state for both own + manager concerns', () => {
    const c = setup()
    c.requests.value = rows()
    c.eligibility.value = { policy: 'P1', eligible_amount: 9, within_limit: false }
    c.lastError.value = 'err'
    c.allRequests.value = allRows()
    c.allError.value = 'mgr err'
    c.reset()
    expect(c.requests.value).toEqual([])
    expect(c.eligibility.value).toEqual({ policy: null, eligible_amount: 0, within_limit: true })
    expect(c.lastError.value).toBe('')
    expect(c.allRequests.value).toEqual([])
    expect(c.allError.value).toBe('')
  })
})
