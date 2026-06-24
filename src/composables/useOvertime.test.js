/**
 * Unit tests for useOvertime — Overtime Request data orchestration
 * (plan v5 §10.4 / Milestone-2).
 *
 * useOvertime holds *module-level singleton* refs (requests / loading /
 * submitting / cancellingId / lastError). We wrap each test in
 * `effectScope(true)` and reset the two mutable singleton refs (requests /
 * lastError) in setup() so state never leaks between tests — mirroring the
 * pattern proven in useCheckIn.test.js / useLeave.test.js /
 * useApprovals.test.js / useHandover.test.js / useDevice.test.js /
 * usePayroll.test.js / useShift.test.js.
 *
 * The loading flags (loading / submitting / cancellingId) are exported via
 * `readonly()` wrappers, so they cannot be reset through `._value` — they
 * self-reset in `finally` blocks, leaving them idle at the start of each test.
 *
 * All side-effect HTTP goes through `api/index.js` which we mock wholesale;
 * `loadRequests` / `submit` (incl. the post-submit list refresh) / `cancel`
 * (incl. the optimistic in-memory drop) are pinned end-to-end via the public
 * surface.
 *
 * Row fixtures are produced by the `rows()` FACTORY helper (not a shared
 * constant) because `cancel` filters the cached list in place, and a shared
 * constant would leak removals between tests.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { useOvertime } from './useOvertime.js'
import {
  fetchMyOvertimeRequests,
  submitOvertimeRequest,
  cancelOvertimeRequest,
} from '../api/index.js'

vi.mock('../api/index.js', () => ({
  fetchMyOvertimeRequests: vi.fn(),
  submitOvertimeRequest: vi.fn(),
  cancelOvertimeRequest: vi.fn(),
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
  const c = scope.run(() => useOvertime())
  // Reset the two mutable singleton refs so state never leaks between tests.
  // The readonly flags self-reset in `finally` and stay idle here.
  c.requests.value = []
  c.lastError.value = ''
  return c
}

/** Fresh overtime-request fixtures per call. */
function rows() {
  return [
    { name: 'OT-001', employee: 'EMP-1', workflow_state: 'Pending', requested_hours: 2 },
    { name: 'OT-002', employee: 'EMP-1', workflow_state: 'Approved', requested_hours: 4 },
  ]
}

const PAYLOAD = { employee: 'EMP-1', work_date: '2026-06-23', requested_hours: 3 }

// ── defaults ───────────────────────────────────────────────────────────────
describe('useOvertime — defaults', () => {
  it('exposes an empty list and idle flags before any load', () => {
    const c = setup()
    expect(c.requests.value).toEqual([])
    expect(c.loading.value).toBe(false)
    expect(c.submitting.value).toBe(false)
    expect(c.cancellingId.value).toBe('')
    expect(c.lastError.value).toBe('')
  })
})

// ── loadRequests ───────────────────────────────────────────────────────────
describe('useOvertime — loadRequests', () => {
  it('short-circuits (no fetch) when no employee is supplied', async () => {
    const c = setup()
    await c.loadRequests('')
    await c.loadRequests()
    expect(fetchMyOvertimeRequests).not.toHaveBeenCalled()
    expect(c.requests.value).toEqual([])
    expect(c.loading.value).toBe(false)
  })

  it('normalises an array payload, clears lastError, and does not return rows', async () => {
    const data = rows()
    fetchMyOvertimeRequests.mockResolvedValue(data)
    const c = setup()
    c.lastError.value = 'stale'
    const res = await c.loadRequests('EMP-1')
    expect(fetchMyOvertimeRequests).toHaveBeenCalledWith('EMP-1', undefined, undefined)
    expect(c.requests.value).toEqual(data)
    expect(c.lastError.value).toBe('')
    expect(res).toBeUndefined()
    expect(c.loading.value).toBe(false)
  })

  it('forwards fromDate / toDate through to the API', async () => {
    fetchMyOvertimeRequests.mockResolvedValue(rows())
    const c = setup()
    await c.loadRequests('EMP-1', '2026-06-01', '2026-06-30')
    expect(fetchMyOvertimeRequests).toHaveBeenCalledWith('EMP-1', '2026-06-01', '2026-06-30')
  })

  it('coerces a null payload to []', async () => {
    fetchMyOvertimeRequests.mockResolvedValue(null)
    const c = setup()
    await c.loadRequests('EMP-1')
    expect(c.requests.value).toEqual([])
  })

  it('coerces a non-array object payload to []', async () => {
    fetchMyOvertimeRequests.mockResolvedValue({ message: rows() })
    const c = setup()
    await c.loadRequests('EMP-1')
    expect(c.requests.value).toEqual([])
  })

  it('toggles loading mid-flight', async () => {
    let resolveFn
    fetchMyOvertimeRequests.mockReturnValue(
      new Promise((r) => {
        resolveFn = r
      }),
    )
    const c = setup()
    const p = c.loadRequests('EMP-1')
    expect(c.loading.value).toBe(true)
    resolveFn(rows())
    await p
    expect(c.loading.value).toBe(false)
  })

  it('on reject: sets a friendly lastError, clears the list, and rethrows', async () => {
    fetchMyOvertimeRequests.mockRejectedValue(new Error('Not Found'))
    const c = setup()
    await expect(c.loadRequests('EMP-1')).rejects.toThrow('Not Found')
    expect(c.requests.value).toEqual([])
    expect(c.lastError.value).toBe('Not Found')
    expect(c.loading.value).toBe(false)
  })

  it('on reject with no message: falls back to the VN default', async () => {
    fetchMyOvertimeRequests.mockRejectedValue({})
    const c = setup()
    await expect(c.loadRequests('EMP-1')).rejects.toBeDefined()
    expect(c.lastError.value).toBe('Không tải được danh sách tăng ca')
  })

  it('clears lastError at the start of a successful load', async () => {
    fetchMyOvertimeRequests.mockResolvedValue(rows())
    const c = setup()
    c.lastError.value = 'stale'
    await c.loadRequests('EMP-1')
    expect(c.lastError.value).toBe('')
  })
})

// ── submit ─────────────────────────────────────────────────────────────────
describe('useOvertime — submit', () => {
  it('submits the payload, refreshes the local list, and returns the result', async () => {
    const created = { name: 'OT-003', status: 'Pending', message: 'ok' }
    submitOvertimeRequest.mockResolvedValue(created)
    fetchMyOvertimeRequests.mockResolvedValue(rows())
    const c = setup()
    const res = await c.submit(PAYLOAD)
    expect(submitOvertimeRequest).toHaveBeenCalledWith(PAYLOAD)
    expect(res).toEqual(created)
    // post-submit list refresh
    expect(fetchMyOvertimeRequests).toHaveBeenCalledWith('EMP-1', undefined, undefined)
    expect(c.requests.value).toHaveLength(2)
    expect(c.submitting.value).toBe(false)
  })

  it('skips the list refresh when the payload has no employee', async () => {
    const created = { name: 'OT-003', status: 'Pending' }
    submitOvertimeRequest.mockResolvedValue(created)
    const c = setup()
    const res = await c.submit({ work_date: '2026-06-23' })
    expect(fetchMyOvertimeRequests).not.toHaveBeenCalled()
    expect(res).toEqual(created)
  })

  it('does not swallow a submit failure — rethrows and resets submitting', async () => {
    submitOvertimeRequest.mockRejectedValue(new Error('boom'))
    const c = setup()
    await expect(c.submit(PAYLOAD)).rejects.toThrow('boom')
    expect(c.submitting.value).toBe(false)
    // no list refresh ran
    expect(fetchMyOvertimeRequests).not.toHaveBeenCalled()
  })

  it('swallows a failed post-submit refresh (best-effort)', async () => {
    submitOvertimeRequest.mockResolvedValue({ name: 'OT-003' })
    fetchMyOvertimeRequests.mockRejectedValue(new Error('refresh fail'))
    const c = setup()
    // must not throw even though the refresh fails
    const res = await c.submit(PAYLOAD)
    expect(res.name).toBe('OT-003')
    expect(c.submitting.value).toBe(false)
  })

  it('toggles submitting mid-flight', async () => {
    let resolveFn
    submitOvertimeRequest.mockReturnValue(
      new Promise((r) => {
        resolveFn = r
      }),
    )
    const c = setup()
    const p = c.submit(PAYLOAD)
    expect(c.submitting.value).toBe(true)
    resolveFn({ name: 'OT-003' })
    await p
    expect(c.submitting.value).toBe(false)
  })
})

// ── cancel ─────────────────────────────────────────────────────────────────
describe('useOvertime — cancel', () => {
  it('short-circuits (no fetch) when no name is supplied', async () => {
    const c = setup()
    await c.cancel('')
    await c.cancel()
    expect(cancelOvertimeRequest).not.toHaveBeenCalled()
    expect(c.cancellingId.value).toBe('')
  })

  it('cancels server-side and drops the row optimistically from the list', async () => {
    fetchMyOvertimeRequests.mockResolvedValue(rows())
    cancelOvertimeRequest.mockResolvedValue({ name: 'OT-001', status: 'Cancelled' })
    const c = setup()
    await c.loadRequests('EMP-1')
    expect(c.requests.value).toHaveLength(2)
    const res = await c.cancel('OT-001')
    expect(cancelOvertimeRequest).toHaveBeenCalledWith('OT-001')
    expect(res).toEqual({ name: 'OT-001', status: 'Cancelled' })
    expect(c.requests.value.map((r) => r.name)).toEqual(['OT-002'])
    expect(c.cancellingId.value).toBe('')
  })

  it('toggles cancellingId mid-flight', async () => {
    let resolveFn
    cancelOvertimeRequest.mockReturnValue(
      new Promise((r) => {
        resolveFn = r
      }),
    )
    const c = setup()
    c.requests.value = rows()
    const p = c.cancel('OT-001')
    expect(c.cancellingId.value).toBe('OT-001')
    resolveFn({ name: 'OT-001' })
    await p
    expect(c.cancellingId.value).toBe('')
  })

  it('resets cancellingId in finally even when the API throws', async () => {
    cancelOvertimeRequest.mockRejectedValue(new Error('cannot cancel'))
    const c = setup()
    c.requests.value = rows()
    await expect(c.cancel('OT-001')).rejects.toThrow('cannot cancel')
    expect(c.cancellingId.value).toBe('')
    // optimistic drop only runs after a successful response, so the row stays
    expect(c.requests.value.map((r) => r.name)).toContain('OT-001')
  })
})
