/**
 * Unit tests for useBadgeCounts — cross-cutting shell badge counts
 * (plan v5 §6.5).
 *
 * useBadgeCounts is a thin orchestrator over three sibling composables:
 *   - useHrAuth     → user / isManager / isAdmin
 *   - useApprovals   → totalCount / load
 *   - useNotification → unreadCount / load
 *
 * We mock all three sibling modules wholesale. To keep the mocked refs
 * *reactive* and *resettable per test*, we hold them in a stable `holders`
 * object created via `vi.hoisted` (so it survives mock-factory hoisting), then
 * re-seed fresh refs in beforeEach. Each test runs inside `effectScope(true)`.
 *
 * The module-level `_inflight` de-dup token is exercised via concurrent
 * refresh() calls.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { useBadgeCounts } from './useBadgeCounts.js'

// Stable holder survives hoisting; re-seeded in beforeEach with fresh refs.
const holders = vi.hoisted(() => ({ auth: {}, approvals: {}, notif: {} }))

vi.mock('./useHrAuth.js', () => ({
  useHrAuth: () => holders.auth,
}))
vi.mock('./useApprovals.js', () => ({
  useApprovals: () => holders.approvals,
}))
vi.mock('./useNotification.js', () => ({
  useNotification: () => holders.notif,
}))

let scope

beforeEach(() => {
  scope = effectScope(true)
  vi.clearAllMocks()
  holders.auth = {
    user: ref('emp-1'),
    isManager: ref(false),
    isAdmin: ref(false),
  }
  holders.approvals = {
    totalCount: ref(0),
    load: vi.fn().mockResolvedValue([]),
  }
  holders.notif = {
    unreadCount: ref(0),
    load: vi.fn().mockResolvedValue([]),
  }
})

afterEach(() => {
  scope.stop()
})

function setup() {
  return scope.run(() => useBadgeCounts())
}

// ── pendingApprovalCount ───────────────────────────────────────────────────
describe('useBadgeCounts — pendingApprovalCount', () => {
  it('is 0 for a plain employee (no approval-inbox badge)', () => {
    const c = setup()
    holders.approvals.totalCount.value = 5
    expect(c.pendingApprovalCount.value).toBe(0)
  })

  it('reflects totalCount for a Line Manager', () => {
    const c = setup()
    holders.auth.isManager.value = true
    holders.approvals.totalCount.value = 7
    expect(c.pendingApprovalCount.value).toBe(7)
  })

  it('reflects totalCount for an Admin', () => {
    const c = setup()
    holders.auth.isAdmin.value = true
    holders.approvals.totalCount.value = 3
    expect(c.pendingApprovalCount.value).toBe(3)
  })

  it('reacts to a live totalCount change for a manager', () => {
    const c = setup()
    holders.auth.isManager.value = true
    expect(c.pendingApprovalCount.value).toBe(0)
    holders.approvals.totalCount.value = 4
    expect(c.pendingApprovalCount.value).toBe(4)
  })
})

// ── unreadNotificationCount ────────────────────────────────────────────────
describe('useBadgeCounts — unreadNotificationCount', () => {
  it('mirrors the notification unread count', () => {
    const c = setup()
    holders.notif.unreadCount.value = 9
    expect(c.unreadNotificationCount.value).toBe(9)
  })

  it('defaults to 0 when unread count is falsy', () => {
    const c = setup()
    holders.notif.unreadCount.value = 0
    expect(c.unreadNotificationCount.value).toBe(0)
  })
})

// ── refresh ────────────────────────────────────────────────────────────────
describe('useBadgeCounts — refresh', () => {
  it('always reloads notifications (universal inbox)', async () => {
    const c = setup()
    await c.refresh()
    expect(holders.notif.load).toHaveBeenCalledWith({ force: true })
  })

  it('skips the approval load for a plain employee', async () => {
    const c = setup()
    await c.refresh()
    expect(holders.approvals.load).not.toHaveBeenCalled()
  })

  it('loads the approval inbox for a manager, scoped to the current user', async () => {
    const c = setup()
    holders.auth.isManager.value = true
    holders.auth.user.value = 'emp-9'
    await c.refresh()
    expect(holders.approvals.load).toHaveBeenCalledWith({ approver: 'emp-9' })
  })

  it('loads the approval inbox for an admin too', async () => {
    const c = setup()
    holders.auth.isAdmin.value = true
    holders.auth.user.value = 'admin@x'
    await c.refresh()
    expect(holders.approvals.load).toHaveBeenCalledWith({ approver: 'admin@x' })
  })

  it('does not load approvals when the manager has no user (logged out)', async () => {
    const c = setup()
    holders.auth.isManager.value = true
    holders.auth.user.value = ''
    await c.refresh()
    expect(holders.approvals.load).not.toHaveBeenCalled()
    // Notifications still reload.
    expect(holders.notif.load).toHaveBeenCalled()
  })

  it('swallows an approval load rejection (backend not shipped → count stays 0)', async () => {
    const c = setup()
    holders.auth.isManager.value = true
    holders.approvals.load.mockRejectedValue(new Error('403 Forbidden'))
    await expect(c.refresh()).resolves.toBeUndefined()
  })

  it('de-dupes concurrent refresh() calls via the shared _inflight promise', async () => {
    const c = setup()
    holders.auth.isManager.value = true
    let resolve
    holders.approvals.load.mockReturnValue(new Promise((r) => { resolve = r }))
    const p1 = c.refresh()
    const p2 = c.refresh()
    expect(holders.approvals.load).toHaveBeenCalledTimes(1)
    resolve([])
    await Promise.all([p1, p2])
  })

  it('notification load failure is swallowed (best-effort bell refresh)', async () => {
    const c = setup()
    holders.notif.load.mockRejectedValue(new Error('boom'))
    await expect(c.refresh()).resolves.toBeUndefined()
  })
})
