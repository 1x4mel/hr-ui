/**
 * Unit tests for useNotification — VN Notification inbox
 * (plan v5 §10.9 / §14 / doctype-design §25).
 *
 * useNotification holds *module-level singleton* refs (notifications /
 * unreadCount / loading / error / unavailable) plus module-level cache
 * bookkeeping (`lastFetched` stamp + `_inflight` de-dup promise + `_rtBound`
 * realtime handle). We wrap each test in `effectScope(true)` + call `reset()`
 * in setup() so state never leaks between tests — mirroring the pattern proven
 * in useDevice.test.js / useHandover.test.js / useApprovals.test.js.
 *
 * All side-effect HTTP goes through `api/index.js` (mocked wholesale) and the
 * realtime bus comes from `useRealtime.js` (mocked wholesale with on/off spies)
 * — `normalizeRows` / `recomputeUnread` / `looksUnavailable` are internal pure
 * helpers pinned end-to-end via the public surface.
 *
 * Row fixtures are produced by a `rows()` FACTORY (not a shared constant)
 * because the mark-read tests mutate the cached list.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { useNotification } from './useNotification.js'
import {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../api/index.js'

vi.mock('../api/index.js', () => ({
  fetchNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}))

// Realtime bus mock — exposes on/off spies so we can assert channel binding.
// vi.hoisted() lifts the spies above the vi.mock() factory so they exist when
// the (hoisted) factory is first invoked (avoids temporal-dead-zone access).
const { rtOn, rtOff } = vi.hoisted(() => ({ rtOn: vi.fn(), rtOff: vi.fn() }))
vi.mock('./useRealtime.js', () => ({
  useRealtime: () => ({ on: rtOn, off: rtOff, connected: ref(false) }),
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
  const c = scope.run(() => useNotification())
  // `reset()` also detaches any realtime binding + clears cache bookkeeping.
  c.reset()
  return c
}

/** Fresh notification fixtures per call (do not hoist — mark-read mutates). */
function rows() {
  return [
    { name: 'NTF-1', title: 'Chấm công', read: 0, read_at: '' },
    { name: 'NTF-2', title: 'Nghỉ phép', read: 0, read_at: '' },
    { name: 'NTF-3', title: 'Đã đọc', read: 1, read_at: '2026-06-20T00:00:00.000Z' },
  ]
}

// ── defaults ───────────────────────────────────────────────────────────────
describe('useNotification — defaults', () => {
  it('exposes an empty list and idle flags before any load', () => {
    const c = setup()
    expect(c.notifications.value).toEqual([])
    expect(c.unreadCount.value).toBe(0)
    expect(c.loading.value).toBe(false)
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    expect(c.hasAny.value).toBe(false)
  })
})

// ── load ───────────────────────────────────────────────────────────────────
describe('useNotification — load', () => {
  it('normalises an array payload, derives unread count, clears flags', async () => {
    const data = rows()
    fetchNotifications.mockResolvedValue(data)
    const c = setup()
    c.error.value = 'stale'
    c.unavailable.value = true
    const res = await c.load()
    expect(fetchNotifications).toHaveBeenCalledWith({ unreadOnly: false, limit: 50, offset: 0 })
    expect(c.notifications.value).toEqual(data)
    expect(c.unreadCount.value).toBe(2) // NTF-1 + NTF-2 unread, NTF-3 read
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    expect(c.hasAny.value).toBe(true)
    expect(res).toEqual(data)
    expect(c.loading.value).toBe(false)
  })

  it('forwards a custom limit', async () => {
    fetchNotifications.mockResolvedValue(rows())
    const c = setup()
    await c.load({ limit: 10 })
    expect(fetchNotifications).toHaveBeenCalledWith({ unreadOnly: false, limit: 10, offset: 0 })
  })

  it('normalises {notifications:[...]} envelope', async () => {
    const data = rows()
    fetchNotifications.mockResolvedValue({ notifications: data })
    const c = setup()
    await c.load()
    expect(c.notifications.value).toEqual(data)
  })

  it('normalises {message:[...]} envelope', async () => {
    const data = rows()
    fetchNotifications.mockResolvedValue({ message: data })
    const c = setup()
    await c.load()
    expect(c.notifications.value).toEqual(data)
  })

  it('normalises {data:[...]} envelope', async () => {
    const data = rows()
    fetchNotifications.mockResolvedValue({ data })
    const c = setup()
    await c.load()
    expect(c.notifications.value).toEqual(data)
  })

  it('coerces a null payload to []', async () => {
    fetchNotifications.mockResolvedValue(null)
    const c = setup()
    await c.load()
    expect(c.notifications.value).toEqual([])
    expect(c.unreadCount.value).toBe(0)
  })

  it('toggles loading during the flight then resets in finally', async () => {
    let observed
    fetchNotifications.mockImplementation(async () => {
      observed = c.loading.value
      return rows()
    })
    const c = setup()
    await c.load()
    expect(observed).toBe(true)
    expect(c.loading.value).toBe(false)
  })

  it('de-dupes concurrent callers via the shared _inflight promise', async () => {
    fetchNotifications.mockResolvedValue(rows())
    const c = setup()
    // Two near-simultaneous loads share one fetch.
    const p1 = c.load()
    const p2 = c.load()
    await Promise.all([p1, p2])
    expect(fetchNotifications).toHaveBeenCalledTimes(1)
  })

  it('detects "backend not shipped" errors and degrades to unavailable', async () => {
    fetchNotifications.mockRejectedValue(new Error('DocType does not exist'))
    const c = setup()
    const res = await c.load()
    expect(c.unavailable.value).toBe(true)
    expect(c.notifications.value).toEqual([])
    expect(c.unreadCount.value).toBe(0)
    // Unavailable path stays silent (no surfaced error string).
    expect(c.error.value).toBe('')
    expect(res).toEqual([])
  })

  it('surfaces a recoverable error message and zeroes unread', async () => {
    fetchNotifications.mockRejectedValue(new Error('Internal Server Error'))
    const c = setup()
    const res = await c.load()
    expect(c.unavailable.value).toBe(false)
    expect(c.error.value).toBe('Internal Server Error')
    expect(res).toEqual([])
  })

  it('detects 403/forbidden as unavailable too', async () => {
    fetchNotifications.mockRejectedValue(new Error('403 Forbidden'))
    const c = setup()
    await c.load()
    expect(c.unavailable.value).toBe(true)
    expect(c.error.value).toBe('')
  })
})

// ── markRead ───────────────────────────────────────────────────────────────
describe('useNotification — markRead', () => {
  it('is a no-op when no name is supplied', async () => {
    const c = setup()
    await c.markRead('')
    expect(markNotificationRead).not.toHaveBeenCalled()
  })

  it('optimistically flips the row read and decrements unread', async () => {
    markNotificationRead.mockResolvedValue({ ok: true })
    const c = setup()
    c.notifications.value = rows()
    expect(c.unreadCount.value).toBe(0) // not computed until recompute
    // Seed unread count by recomputing through a load.
    fetchNotifications.mockResolvedValue(rows())
    await c.load()
    expect(c.unreadCount.value).toBe(2)
    await c.markRead('NTF-1')
    expect(markNotificationRead).toHaveBeenCalledWith('NTF-1')
    const row = c.notifications.value.find((n) => n.name === 'NTF-1')
    expect(row.read).toBe(1)
    expect(row.read_at).toBeTruthy()
    expect(c.unreadCount.value).toBe(1)
  })

  it('rolls back the optimistic flip when the API throws', async () => {
    markNotificationRead.mockRejectedValue(new Error('boom'))
    const c = setup()
    fetchNotifications.mockResolvedValue(rows())
    await c.load()
    await expect(c.markRead('NTF-1')).rejects.toThrow('boom')
    const row = c.notifications.value.find((n) => n.name === 'NTF-1')
    expect(row.read).toBe(0)
    expect(row.read_at).toBe('')
    expect(c.unreadCount.value).toBe(2)
  })

  it('does not flip an already-read row', async () => {
    markNotificationRead.mockResolvedValue({ ok: true })
    const c = setup()
    fetchNotifications.mockResolvedValue(rows())
    await c.load()
    const before = c.notifications.value.find((n) => n.name === 'NTF-3').read_at
    await c.markRead('NTF-3')
    const row = c.notifications.value.find((n) => n.name === 'NTF-3')
    expect(row.read).toBe(1)
    expect(row.read_at).toBe(before) // unchanged
    expect(c.unreadCount.value).toBe(2)
  })
})

// ── markAllRead ────────────────────────────────────────────────────────────
describe('useNotification — markAllRead', () => {
  it('optimistically flips every unread row then confirms', async () => {
    markAllNotificationsRead.mockResolvedValue({ ok: true })
    const c = setup()
    fetchNotifications.mockResolvedValue(rows())
    await c.load()
    expect(c.unreadCount.value).toBe(2)
    await c.markAllRead()
    expect(markAllNotificationsRead).toHaveBeenCalledTimes(1)
    expect(c.notifications.value.every((n) => n.read === 1 || n.read === true || n.read === '1')).toBe(true)
    expect(c.unreadCount.value).toBe(0)
  })

  it('reconciles via a forced reload when the API throws', async () => {
    markAllNotificationsRead.mockRejectedValue(new Error('boom'))
    const c = setup()
    // Fresh-per-call factory: optimistic markAllRead mutates the first array in
    // place, so the forced reconcile must receive a brand-new unmutated copy.
    fetchNotifications.mockImplementation(() => Promise.resolve(rows()))
    await c.load()
    await expect(c.markAllRead()).rejects.toThrow('boom')
    // On failure load({force:true}) is called to reconcile.
    expect(fetchNotifications).toHaveBeenCalledTimes(2)
    // After reload the rows are back to their server state (unread).
    expect(c.unreadCount.value).toBe(2)
  })

  it('is a no-op when there are no unread notifications', async () => {
    markAllNotificationsRead.mockResolvedValue({ ok: true })
    const c = setup()
    // All rows already read.
    c.notifications.value = [{ name: 'NTF-1', read: 1 }]
    c.unreadCount.value = 0
    await c.markAllRead()
    expect(markAllNotificationsRead).not.toHaveBeenCalled()
  })
})

// ── realtime ───────────────────────────────────────────────────────────────
describe('useNotification — realtime', () => {
  it('subscribes to the personal channel for an employee id', () => {
    fetchNotifications.mockResolvedValue([])
    const c = setup()
    c.subscribeRealtime('EMP-1')
    expect(rtOn).toHaveBeenCalledTimes(1)
    expect(rtOn.mock.calls[0][0]).toBe('hr-portal:EMP-1')
    expect(typeof rtOn.mock.calls[0][1]).toBe('function')
  })

  it('is idempotent — re-subscribing the same id does not rebind', () => {
    const c = setup()
    c.subscribeRealtime('EMP-1')
    c.subscribeRealtime('EMP-1')
    expect(rtOn).toHaveBeenCalledTimes(1)
  })

  it('rebinds to a new channel (off the old one first)', () => {
    const c = setup()
    // reset() may fire an off() for a leaked _rtBound from a prior test;
    // discard that so we only count off()s triggered by this test's rebind.
    vi.clearAllMocks()
    c.subscribeRealtime('EMP-1')
    c.subscribeRealtime('EMP-2')
    expect(rtOff).toHaveBeenCalledTimes(1)
    expect(rtOff.mock.calls[0][0]).toBe('hr-portal:EMP-1')
    expect(rtOn).toHaveBeenCalledTimes(2)
    expect(rtOn.mock.calls[1][0]).toBe('hr-portal:EMP-2')
  })

  it('is a no-op for an empty employee id', () => {
    const c = setup()
    c.subscribeRealtime('')
    expect(rtOn).not.toHaveBeenCalled()
  })

  it('soft-reloads on an incoming realtime event', async () => {
    fetchNotifications.mockResolvedValue(rows())
    const c = setup()
    c.subscribeRealtime('EMP-1')
    const handler = rtOn.mock.calls[0][1]
    vi.clearAllMocks()
    fetchNotifications.mockResolvedValue(rows())
    await handler()
    expect(fetchNotifications).toHaveBeenCalledTimes(1)
    // Realtime reloads are forced (bypass cache).
    expect(fetchNotifications).toHaveBeenCalledWith({ unreadOnly: false, limit: 50, offset: 0 })
  })

  it('unsubscribe detaches the binding', () => {
    const c = setup()
    vi.clearAllMocks()
    c.subscribeRealtime('EMP-1')
    c.unsubscribeRealtime()
    expect(rtOff).toHaveBeenCalledTimes(1)
    expect(rtOff.mock.calls[0][0]).toBe('hr-portal:EMP-1')
    // Re-unsubscribing is a no-op.
    c.unsubscribeRealtime()
    expect(rtOff).toHaveBeenCalledTimes(1)
  })

  it('swallows an off() that throws (socket already gone)', () => {
    rtOff.mockImplementationOnce(() => { throw new Error('gone') })
    const c = setup()
    c.subscribeRealtime('EMP-1')
    expect(() => c.unsubscribeRealtime()).not.toThrow()
  })
})

// ── reset ──────────────────────────────────────────────────────────────────
describe('useNotification — reset', () => {
  it('restores the initial idle state and clears cache bookkeeping', async () => {
    fetchNotifications.mockResolvedValue(rows())
    const c = setup()
    c.error.value = 'boom'
    await c.load()
    expect(c.notifications.value.length).toBe(3)
    expect(c.unreadCount.value).toBe(2)
    c.subscribeRealtime('EMP-1')
    expect(rtOn).toHaveBeenCalled()
    c.reset()
    expect(c.notifications.value).toEqual([])
    expect(c.unreadCount.value).toBe(0)
    expect(c.loading.value).toBe(false)
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    // Realtime binding detached on reset.
    expect(rtOff).toHaveBeenCalled()
    // Cache stamp reset → next load hits the API again.
    vi.clearAllMocks()
    fetchNotifications.mockResolvedValue(rows())
    await c.load()
    expect(fetchNotifications).toHaveBeenCalledTimes(1)
  })
})
