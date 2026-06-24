/**
 * Unit tests for useApprovals — the unified approval-inbox orchestration
 * composable (plan v5 §10.6 / §12 — Milestone-2).
 *
 * useApprovals holds *module-level singleton* refs (groups / loading / acting /
 * lastError) so we wrap each test in `effectScope(true)` + reset the singleton
 * refs in setup() (mirroring the pattern proven in useCheckIn.test.js /
 * useLeave.test.js). All side-effect HTTP goes through `api/index.js` which we
 * mock wholesale; the pure helpers in `utils/hrStatus.js`
 * (approvalTypeLabel / approvalTypeIcon) are left unmocked so the
 * payload-normalisation mapping is pinned end-to-end.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { useApprovals } from './useApprovals.js'
import {
  fetchPendingApprovals,
  approveRequest,
  rejectRequest,
  bulkApprove,
  bulkReject,
} from '../api/index.js'
import { APPROVAL_REQUEST_TYPES } from '../utils/hrStatus.js'

vi.mock('../api/index.js', () => ({
  fetchPendingApprovals: vi.fn(),
  approveRequest: vi.fn(),
  rejectRequest: vi.fn(),
  bulkApprove: vi.fn(),
  bulkReject: vi.fn(),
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
  const c = scope.run(() => useApprovals())
  // Reset singleton module-level refs so state never leaks between tests.
  c.groups.value = []
  c.lastError.value = ''
  return c
}

const LEAVE = APPROVAL_REQUEST_TYPES.LEAVE          // 'Leave Application'
const OVERTIME = APPROVAL_REQUEST_TYPES.OVERTIME     // 'Overtime Request'

describe('useApprovals — derived computeds defaults', () => {
  it('allRequests is [] and totalCount 0 before any load', () => {
    const c = setup()
    expect(c.allRequests.value).toEqual([])
    expect(c.totalCount.value).toBe(0)
  })

  it('exposes loading / acting as readonly refs (false by default)', () => {
    const c = setup()
    expect(c.loading.value).toBe(false)
    expect(c.acting.value).toBe(false)
  })
})

describe('useApprovals — load', () => {
  it('short-circuits (no fetch) when approver is missing', async () => {
    const c = setup()
    await c.load({})
    await c.load()
    expect(fetchPendingApprovals).not.toHaveBeenCalled()
    expect(c.loading.value).toBe(false)
  })

  it('normalises a grouped payload, populating groups with label/icon/count', async () => {
    fetchPendingApprovals.mockResolvedValue({
      groups: [
        {
          request_type: LEAVE,
          requests: [{ name: 'LV-1' }, { name: 'LV-2' }],
        },
      ],
    })
    const c = setup()
    await c.load({ approver: 'mgr@x' })
    expect(fetchPendingApprovals).toHaveBeenCalledWith({ approver: 'mgr@x' })
    expect(c.groups.value).toHaveLength(1)
    const g = c.groups.value[0]
    expect(g.request_type).toBe(LEAVE)
    expect(g.label).toBe('Nghỉ phép')
    expect(g.icon).toBe('🏖️')
    expect(g.count).toBe(2)
    expect(c.totalCount.value).toBe(2)
    expect(c.allRequests.value.map(r => r.name)).toEqual(['LV-1', 'LV-2'])
    expect(c.loading.value).toBe(false)
    expect(c.lastError.value).toBe('')
  })

  it('respects an explicit backend label and count when provided', async () => {
    fetchPendingApprovals.mockResolvedValue({
      groups: [
        {
          request_type: OVERTIME,
          label: 'OT custom',
          count: 9,
          requests: [{ name: 'OT-1' }],
        },
      ],
    })
    const c = setup()
    await c.load({ approver: 'm' })
    expect(c.groups.value[0].label).toBe('OT custom')
    expect(c.groups.value[0].count).toBe(9)
  })

  it('buckets a flat list payload by request_type client-side', async () => {
    fetchPendingApprovals.mockResolvedValue([
      { name: 'A', request_type: LEAVE },
      { name: 'B', request_type: LEAVE },
      { name: 'C', request_type: OVERTIME },
    ])
    const c = setup()
    await c.load({ approver: 'm' })
    expect(c.groups.value).toHaveLength(2)
    const leaveGroup = c.groups.value.find(g => g.request_type === LEAVE)
    expect(leaveGroup.count).toBe(2)
    const otGroup = c.groups.value.find(g => g.request_type === OVERTIME)
    expect(otGroup.label).toBe('Tăng ca')
    expect(c.totalCount.value).toBe(3)
  })

  it('treats rows without request_type as "Other" when bucketing a flat list', async () => {
    fetchPendingApprovals.mockResolvedValue([{ name: 'X' }])
    const c = setup()
    await c.load({ approver: 'm' })
    expect(c.groups.value[0].request_type).toBe('Other')
    expect(c.groups.value[0].label).toBe('Other')
  })

  it('drops grouped entries whose requests array is empty', async () => {
    fetchPendingApprovals.mockResolvedValue({
      groups: [
        { request_type: LEAVE, requests: [] },
        { request_type: OVERTIME, requests: [{ name: 'OT-1' }] },
      ],
    })
    const c = setup()
    await c.load({ approver: 'm' })
    expect(c.groups.value).toHaveLength(1)
    expect(c.groups.value[0].request_type).toBe(OVERTIME)
  })

  it('returns [] groups for a non-array / non-grouped payload', async () => {
    fetchPendingApprovals.mockResolvedValue({ total: 5 })
    const c = setup()
    await c.load({ approver: 'm' })
    expect(c.groups.value).toEqual([])
    expect(c.totalCount.value).toBe(0)
  })

  it('records lastError, resets groups and rethrows on fetch failure', async () => {
    fetchPendingApprovals.mockRejectedValue(new Error('boom'))
    const c = setup()
    await expect(c.load({ approver: 'm' })).rejects.toThrow('boom')
    expect(c.groups.value).toEqual([])
    expect(c.lastError.value).toBe('boom')
    expect(c.loading.value).toBe(false)
  })

  it('falls back to a generic Vietnamese message when error has none', async () => {
    fetchPendingApprovals.mockRejectedValue({})
    const c = setup()
    await expect(c.load({ approver: 'm' })).rejects.toBeDefined()
    expect(c.lastError.value).toBe('Không tải được danh sách yêu cầu duyệt')
  })
})

describe('useApprovals — approve', () => {
  it('calls approveRequest, removes the resolved request locally and returns the result', async () => {
    approveRequest.mockResolvedValue({ name: 'LV-1', status: 'Approved' })
    fetchPendingApprovals.mockResolvedValue({
      groups: [{ request_type: LEAVE, requests: [{ name: 'LV-1' }, { name: 'LV-2' }] }],
    })
    const c = setup()
    await c.load({ approver: 'm' })

    const res = await c.approve({ name: 'LV-1', request_type: LEAVE })
    expect(approveRequest).toHaveBeenCalledWith({ name: 'LV-1', request_type: LEAVE })
    expect(res).toEqual({ name: 'LV-1', status: 'Approved' })
    expect(c.allRequests.value.map(r => r.name)).toEqual(['LV-2'])
    expect(c.totalCount.value).toBe(1)
    expect(c.acting.value).toBe(false)
  })

  it('drops an entire group once its last request is resolved', async () => {
    approveRequest.mockResolvedValue({ name: 'LV-1' })
    fetchPendingApprovals.mockResolvedValue({
      groups: [{ request_type: LEAVE, requests: [{ name: 'LV-1' }] }],
    })
    const c = setup()
    await c.load({ approver: 'm' })
    await c.approve({ name: 'LV-1', request_type: LEAVE })
    expect(c.groups.value).toEqual([])
    expect(c.totalCount.value).toBe(0)
  })

  it('propagates the API error and clears acting in finally', async () => {
    approveRequest.mockRejectedValue(new Error('nope'))
    fetchPendingApprovals.mockResolvedValue({
      groups: [{ request_type: LEAVE, requests: [{ name: 'LV-1' }] }],
    })
    const c = setup()
    await c.load({ approver: 'm' })
    await expect(c.approve({ name: 'LV-1' })).rejects.toThrow('nope')
    // request not removed on failure
    expect(c.totalCount.value).toBe(1)
    expect(c.acting.value).toBe(false)
  })
})

describe('useApprovals — reject', () => {
  it('calls rejectRequest, removes the request locally and returns the result', async () => {
    rejectRequest.mockResolvedValue({ name: 'LV-2', status: 'Rejected' })
    fetchPendingApprovals.mockResolvedValue({
      groups: [{ request_type: LEAVE, requests: [{ name: 'LV-1' }, { name: 'LV-2' }] }],
    })
    const c = setup()
    await c.load({ approver: 'm' })
    const res = await c.reject({ name: 'LV-2', request_type: LEAVE, comment: 'no' })
    expect(rejectRequest).toHaveBeenCalledWith({ name: 'LV-2', request_type: LEAVE, comment: 'no' })
    expect(res).toEqual({ name: 'LV-2', status: 'Rejected' })
    expect(c.allRequests.value.map(r => r.name)).toEqual(['LV-1'])
    expect(c.acting.value).toBe(false)
  })

  it('propagates the API error and clears acting in finally', async () => {
    rejectRequest.mockRejectedValue(new Error('blocked'))
    fetchPendingApprovals.mockResolvedValue({
      groups: [{ request_type: LEAVE, requests: [{ name: 'LV-1' }] }],
    })
    const c = setup()
    await c.load({ approver: 'm' })
    await expect(c.reject({ name: 'LV-1' })).rejects.toThrow('blocked')
    expect(c.totalCount.value).toBe(1)
    expect(c.acting.value).toBe(false)
  })
})

describe('useApprovals — bulkApproveMany', () => {
  it('calls bulkApprove, reloads when approver present, returns the result', async () => {
    bulkApprove.mockResolvedValue({ approved: 2, failed: 0, message: 'ok' })
    fetchPendingApprovals
      .mockResolvedValueOnce({ groups: [{ request_type: LEAVE, requests: [{ name: 'A' }, { name: 'B' }] }] })
      .mockResolvedValueOnce({ groups: [] })
    const c = setup()
    await c.load({ approver: 'm' })

    const res = await c.bulkApproveMany({ names: ['A', 'B'], request_type: LEAVE, approver: 'm' })
    expect(bulkApprove).toHaveBeenCalledWith({ names: ['A', 'B'], request_type: LEAVE, approver: 'm' })
    expect(res).toEqual({ approved: 2, failed: 0, message: 'ok' })
    // re-load happened (second mock response → empty groups)
    expect(fetchPendingApprovals).toHaveBeenCalledTimes(2)
    expect(c.groups.value).toEqual([])
    expect(c.acting.value).toBe(false)
  })

  it('skips the re-load when no approver is supplied', async () => {
    bulkApprove.mockResolvedValue({ approved: 1, failed: 0 })
    const c = setup()
    await c.bulkApproveMany({ names: ['A'], request_type: LEAVE })
    expect(bulkApprove).toHaveBeenCalledTimes(1)
    expect(fetchPendingApprovals).not.toHaveBeenCalled()
  })

  it('swallows the reload failure (best-effort) while still returning the result', async () => {
    bulkApprove.mockResolvedValue({ approved: 1 })
    fetchPendingApprovals
      .mockResolvedValueOnce({ groups: [{ request_type: LEAVE, requests: [{ name: 'A' }] }] })
      .mockRejectedValueOnce(new Error('reload down'))
    const c = setup()
    await c.load({ approver: 'm' })
    const res = await c.bulkApproveMany({ names: ['A'], request_type: LEAVE, approver: 'm' })
    expect(res).toEqual({ approved: 1 })
    expect(c.acting.value).toBe(false)
  })
})

describe('useApprovals — bulkRejectMany', () => {
  it('calls bulkReject, reloads when approver present, returns the result', async () => {
    bulkReject.mockResolvedValue({ rejected: 2, failed: 0, message: 'done' })
    fetchPendingApprovals
      .mockResolvedValueOnce({ groups: [{ request_type: OVERTIME, requests: [{ name: 'X' }, { name: 'Y' }] }] })
      .mockResolvedValueOnce({ groups: [{ request_type: OVERTIME, requests: [{ name: 'Z' }] }] })
    const c = setup()
    await c.load({ approver: 'm' })
    const res = await c.bulkRejectMany({ names: ['X', 'Y'], request_type: OVERTIME, approver: 'm' })
    expect(bulkReject).toHaveBeenCalledWith({ names: ['X', 'Y'], request_type: OVERTIME, approver: 'm' })
    expect(res).toEqual({ rejected: 2, failed: 0, message: 'done' })
    expect(fetchPendingApprovals).toHaveBeenCalledTimes(2)
    expect(c.totalCount.value).toBe(1) // reloaded to a single remaining row
    expect(c.acting.value).toBe(false)
  })

  it('skips the re-load when no approver is supplied', async () => {
    bulkReject.mockResolvedValue({ rejected: 1 })
    const c = setup()
    await c.bulkRejectMany({ names: ['A'], request_type: LEAVE })
    expect(bulkReject).toHaveBeenCalledTimes(1)
    expect(fetchPendingApprovals).not.toHaveBeenCalled()
  })
})
