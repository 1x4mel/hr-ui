/**
 * Unit tests for useCorrection — Attendance Correction Request orchestration
 * (plan v5 §10.2 / doctype-design §12 / Milestone-2).
 *
 * useCorrection holds *module-level singleton* refs (requests / loading /
 * submitting / cancellingId / lastError). We wrap each test in
 * `effectScope(true)` and reset the two mutable singleton refs (requests /
 * lastError) in setup() so state never leaks between tests — mirroring the
 * pattern proven in useCheckIn.test.js / useLeave.test.js /
 * useOvertime.test.js / and the rest of the composable suite.
 *
 * The loading flags (loading / submitting / cancellingId) are exported via
 * `readonly()` wrappers, so they cannot be reset through `._value` — they
 * self-reset in `finally` blocks, leaving them idle at the start of each test.
 *
 * All side-effect HTTP goes through `api/index.js` which we mock wholesale;
 * `loadRequests` / `submit` (incl. the post-submit list refresh) / `cancel`
 * (incl. the post-cancel list reload) are pinned end-to-end via the public
 * surface.
 *
 * Note: unlike useOvertime.cancel (which optimistically drops the row in
 * place), useCorrection.cancel reloads the whole list via `loadRequests` —
 * the difference is pinned with a dedicated test.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { useCorrection } from './useCorrection.js'
import {
  fetchMyCorrectionRequests,
  submitCorrectionRequest,
  cancelCorrectionRequest,
} from '../api/index.js'

vi.mock('../api/index.js', () => ({
  fetchMyCorrectionRequests: vi.fn(),
  submitCorrectionRequest: vi.fn(),
  cancelCorrectionRequest: vi.fn(),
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
  const c = scope.run(() => useCorrection())
  // Reset the two mutable singleton refs so state never leaks between tests.
  // The readonly flags self-reset in `finally` and stay idle here.
  c.requests.value = []
  c.lastError.value = ''
  return c
}

/** Fresh correction-request fixtures per call. */
function rows() {
  return [
    { name: 'CR-001', employee: 'EMP-1', workflow_state: 'Pending', correction_type: 'Check-In' },
    { name: 'CR-002', employee: 'EMP-1', workflow_state: 'Approved', correction_type: 'Check-Out' },
  ]
}

const PAYLOAD = { employee: 'EMP-1', work_date: '2026-06-23', correction_type: 'Check-In', reason: 'missed punch' }

// ── defaults ───────────────────────────────────────────────────────────────
describe('useCorrection — defaults', () => {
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
describe('useCorrection — loadRequests', () => {
  it('short-circuits (no fetch) when no employee is supplied', async () => {
    const c = setup()
    await c.loadRequests('')
    await c.loadRequests()
    expect(fetchMyCorrectionRequests).not.toHaveBeenCalled()
    expect(c.requests.value).toEqual([])
    expect(c.loading.value).toBe(false)
  })

  it('normalises an array payload, clears lastError, and does not return rows', async () => {
    const data = rows()
    fetchMyCorrectionRequests.mockResolvedValue(data)
    const c = setup()
    c.lastError.value = 'stale'
    const res = await c.loadRequests('EMP-1')
    expect(fetchMyCorrectionRequests).toHaveBeenCalledWith('EMP-1', undefined, undefined)
    expect(c.requests.value).toEqual(data)
    expect(c.lastError.value).toBe('')
    expect(res).toBeUndefined()
    expect(c.loading.value).toBe(false)
  })

  it('forwards fromDate / toDate through to the API', async () => {
    fetchMyCorrectionRequests.mockResolvedValue(rows())
    const c = setup()
    await c.loadRequests('EMP-1', '2026-06-01', '2026-06-30')
    expect(fetchMyCorrectionRequests).toHaveBeenCalledWith('EMP-1', '2026-06-01', '2026-06-30')
  })

  it('coerces a null payload to []', async () => {
    fetchMyCorrectionRequests.mockResolvedValue(null)
    const c = setup()
    await c.loadRequests('EMP-1')
    expect(c.requests.value).toEqual([])
  })

  it('coerces a non-array object payload to []', async () => {
    fetchMyCorrectionRequests.mockResolvedValue({ message: rows() })
    const c = setup()
    await c.loadRequests('EMP-1')
    expect(c.requests.value).toEqual([])
  })

  it('toggles loading mid-flight', async () => {
    let resolveFn
    fetchMyCorrectionRequests.mockReturnValue(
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
    fetchMyCorrectionRequests.mockRejectedValue(new Error('Not Found'))
    const c = setup()
    await expect(c.loadRequests('EMP-1')).rejects.toThrow('Not Found')
    expect(c.requests.value).toEqual([])
    expect(c.lastError.value).toBe('Not Found')
    expect(c.loading.value).toBe(false)
  })

  it('on reject with no message: falls back to the VN default', async () => {
    fetchMyCorrectionRequests.mockRejectedValue({})
    const c = setup()
    await expect(c.loadRequests('EMP-1')).rejects.toBeDefined()
    expect(c.lastError.value).toBe('Không tải được danh sách yêu cầu điều chỉnh')
  })
})

// ── submit ─────────────────────────────────────────────────────────────────
describe('useCorrection — submit', () => {
  it('submits the payload, refreshes the local list, and returns the result', async () => {
    const created = { name: 'CR-003', status: 'Pending', message: 'ok' }
    submitCorrectionRequest.mockResolvedValue(created)
    fetchMyCorrectionRequests.mockResolvedValue(rows())
    const c = setup()
    const res = await c.submit(PAYLOAD)
    expect(submitCorrectionRequest).toHaveBeenCalledWith(PAYLOAD)
    expect(res).toEqual(created)
    expect(fetchMyCorrectionRequests).toHaveBeenCalledWith('EMP-1', undefined, undefined)
    expect(c.requests.value).toHaveLength(2)
    expect(c.submitting.value).toBe(false)
  })

  it('skips the list refresh when the payload has no employee', async () => {
    const created = { name: 'CR-003', status: 'Pending' }
    submitCorrectionRequest.mockResolvedValue(created)
    const c = setup()
    const res = await c.submit({ work_date: '2026-06-23' })
    expect(fetchMyCorrectionRequests).not.toHaveBeenCalled()
    expect(res).toEqual(created)
  })

  it('does not swallow a submit failure — rethrows and resets submitting', async () => {
    submitCorrectionRequest.mockRejectedValue(new Error('boom'))
    const c = setup()
    await expect(c.submit(PAYLOAD)).rejects.toThrow('boom')
    expect(c.submitting.value).toBe(false)
    expect(fetchMyCorrectionRequests).not.toHaveBeenCalled()
  })

  it('swallows a failed post-submit refresh (best-effort)', async () => {
    submitCorrectionRequest.mockResolvedValue({ name: 'CR-003' })
    fetchMyCorrectionRequests.mockRejectedValue(new Error('refresh fail'))
    const c = setup()
    const res = await c.submit(PAYLOAD)
    expect(res.name).toBe('CR-003')
    expect(c.submitting.value).toBe(false)
  })

  it('toggles submitting mid-flight', async () => {
    let resolveFn
    submitCorrectionRequest.mockReturnValue(
      new Promise((r) => {
        resolveFn = r
      }),
    )
    const c = setup()
    const p = c.submit(PAYLOAD)
    expect(c.submitting.value).toBe(true)
    resolveFn({ name: 'CR-003' })
    await p
    expect(c.submitting.value).toBe(false)
  })
})

// ── cancel ─────────────────────────────────────────────────────────────────
describe('useCorrection — cancel', () => {
  it('short-circuits (no fetch) when no name is supplied', async () => {
    const c = setup()
    await c.cancel('')
    await c.cancel()
    expect(cancelCorrectionRequest).not.toHaveBeenCalled()
    expect(c.cancellingId.value).toBe('')
  })

  it('cancels server-side and reloads the list when an employee is provided', async () => {
    cancelCorrectionRequest.mockResolvedValue({ name: 'CR-001', status: 'Rejected' })
    fetchMyCorrectionRequests.mockResolvedValue([rows()[1]]) // CR-001 gone after reload
    const c = setup()
    c.requests.value = rows()
    await c.cancel('CR-001', 'EMP-1')
    expect(cancelCorrectionRequest).toHaveBeenCalledWith('CR-001')
    expect(fetchMyCorrectionRequests).toHaveBeenCalledWith('EMP-1', undefined, undefined)
    expect(c.requests.value.map((r) => r.name)).toEqual(['CR-002'])
    expect(c.cancellingId.value).toBe('')
  })

  it('skips the reload when no employee is supplied', async () => {
    cancelCorrectionRequest.mockResolvedValue({ name: 'CR-001' })
    const c = setup()
    c.requests.value = rows()
    await c.cancel('CR-001')
    expect(cancelCorrectionRequest).toHaveBeenCalled()
    expect(fetchMyCorrectionRequests).not.toHaveBeenCalled()
  })

  it('toggles cancellingId mid-flight', async () => {
    let resolveFn
    cancelCorrectionRequest.mockReturnValue(
      new Promise((r) => {
        resolveFn = r
      }),
    )
    const c = setup()
    c.requests.value = rows()
    const p = c.cancel('CR-001', 'EMP-1')
    expect(c.cancellingId.value).toBe('CR-001')
    resolveFn({ name: 'CR-001' })
    await p
    expect(c.cancellingId.value).toBe('')
  })

  it('resets cancellingId in finally even when the API throws', async () => {
    cancelCorrectionRequest.mockRejectedValue(new Error('cannot cancel'))
    const c = setup()
    c.requests.value = rows()
    await expect(c.cancel('CR-001', 'EMP-1')).rejects.toThrow('cannot cancel')
    expect(c.cancellingId.value).toBe('')
  })

  it('swallows a failed post-cancel reload (best-effort)', async () => {
    cancelCorrectionRequest.mockResolvedValue({ name: 'CR-001' })
    fetchMyCorrectionRequests.mockRejectedValue(new Error('reload fail'))
    const c = setup()
    // must not throw even though the reload fails
    await expect(c.cancel('CR-001', 'EMP-1')).resolves.toBeUndefined()
    expect(c.cancellingId.value).toBe('')
  })
})
