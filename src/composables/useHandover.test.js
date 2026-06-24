/**
 * Unit tests for useHandover — VN Leave Handover Task inbox
 * (plan v5 §11.5 / doctype-design §32).
 *
 * useHandover holds *module-level singleton* refs (myHandovers / allHandovers /
 * error / unavailable / busyName / creating / receiverSuggestions ...) so we
 * wrap each test in `effectScope(true)` + reset the singleton refs in setup()
 * (mirroring the pattern proven in useCheckIn.test.js / useLeave.test.js /
 * useApprovals.test.js). All side-effect HTTP goes through `api/index.js`
 * which we mock wholesale; `normalizeRows` / `looksUnavailable` / `friendly`
 * are internal pure helpers pinned end-to-end via the public surface.
 *
 * Row fixtures are produced by a `rows()` FACTORY (not a shared constant) so
 * the optimistic-patch transition tests can mutate row.status in place without
 * leaking state into subsequent tests.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { useHandover } from './useHandover.js'
import {
  fetchMyHandovers,
  fetchAllHandovers,
  createHandover,
  updateHandoverStatus,
  suggestHandoverReceivers,
} from '../api/index.js'

vi.mock('../api/index.js', () => ({
  fetchMyHandovers: vi.fn(),
  fetchAllHandovers: vi.fn(),
  createHandover: vi.fn(),
  updateHandoverStatus: vi.fn(),
  suggestHandoverReceivers: vi.fn(),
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
  const c = scope.run(() => useHandover())
  // Reset singleton module-level refs so state never leaks between tests.
  c.myHandovers.value = []
  c.allHandovers.value = []
  c.error.value = ''
  c.unavailable.value = false
  c.busyName.value = ''
  c.creating.value = false
  c.receiverSuggestions.value = []
  c.loadingSuggestions.value = false
  return c
}

/** Fresh row fixtures per call (do not hoist to a shared constant — the
 *  optimistic-patch transition tests mutate row.status in place). */
function rows() {
  return [
    { name: 'H-1', status: 'Pending', to_employee: 'EMP-1' },
    { name: 'H-2', status: 'In Progress', to_employee: 'EMP-1' },
  ]
}

// ── defaults ──────────────────────────────────────────────────────────────
describe('useHandover — defaults', () => {
  it('exposes empty lists and idle flags before any load', () => {
    const c = setup()
    expect(c.myHandovers.value).toEqual([])
    expect(c.allHandovers.value).toEqual([])
    expect(c.receiverSuggestions.value).toEqual([])
    expect(c.loadingMine.value).toBe(false)
    expect(c.loadingAll.value).toBe(false)
    expect(c.loadingSuggestions.value).toBe(false)
    expect(c.creating.value).toBe(false)
    expect(c.busyName.value).toBe('')
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
  })
})

// ── loadMine ──────────────────────────────────────────────────────────────
describe('useHandover — loadMine', () => {
  it('normalises an array payload and clears error + unavailable', async () => {
    const data = rows()
    fetchMyHandovers.mockResolvedValue(data)
    const c = setup()
    c.error.value = 'stale'
    c.unavailable.value = true
    const res = await c.loadMine()
    expect(fetchMyHandovers).toHaveBeenCalledWith({ status: '' })
    expect(c.myHandovers.value).toEqual(data)
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    expect(res).toEqual(data)
    expect(c.loadingMine.value).toBe(false)
  })

  it('forwards an explicit status filter to the fetch', async () => {
    fetchMyHandovers.mockResolvedValue([rows()[0]])
    const c = setup()
    await c.loadMine('Pending')
    expect(fetchMyHandovers).toHaveBeenCalledWith({ status: 'Pending' })
  })

  it('normalises {message:[...]} envelope', async () => {
    const data = rows()
    fetchMyHandovers.mockResolvedValue({ message: data })
    const c = setup()
    await c.loadMine()
    expect(c.myHandovers.value).toEqual(data)
  })

  it('normalises {data:[...]} envelope', async () => {
    const data = rows()
    fetchMyHandovers.mockResolvedValue({ data: data })
    const c = setup()
    await c.loadMine()
    expect(c.myHandovers.value).toEqual(data)
  })

  it('treats a null payload as []', async () => {
    fetchMyHandovers.mockResolvedValue(null)
    const c = setup()
    await c.loadMine()
    expect(c.myHandovers.value).toEqual([])
  })

  it('sets unavailable + empty list on a "backend not shipped" error', async () => {
    fetchMyHandovers.mockRejectedValue(new Error('DocType VN Leave Handover Task does not exist'))
    const c = setup()
    c.myHandovers.value = rows()
    c.unavailable.value = false
    const res = await c.loadMine()
    expect(c.unavailable.value).toBe(true)
    expect(c.myHandovers.value).toEqual([])
    expect(c.error.value).toBe('')
    expect(res).toEqual([])
    expect(c.loadingMine.value).toBe(false)
  })

  it('detects permission / 403 / not installed as unavailable', async () => {
    // looksUnavailable keys on: not found / does not exist / not exist /
    // permission / forbidden / not installed / chưa được cài đặt / 404 / 403.
    for (const msg of ['PermissionError', '403 Forbidden', 'module not installed']) {
      fetchMyHandovers.mockRejectedValueOnce(new Error(msg))
      const c = setup()
      await c.loadMine()
      expect(c.unavailable.value).toBe(true)
      expect(c.error.value).toBe('')
    }
  })

  it('sets a friendly error on a non-unavailable failure', async () => {
    fetchMyHandovers.mockRejectedValue(new Error('boom <b>network</b>'))
    const c = setup()
    const data = rows()
    c.myHandovers.value = data
    const res = await c.loadMine()
    expect(c.unavailable.value).toBe(false)
    expect(c.error.value).toContain('boom')
    expect(c.error.value).not.toContain('<b>')
    expect(c.myHandovers.value).toEqual(data) // untouched on recoverable error
    expect(res).toEqual([])
  })

  it('resets loadingMine to false even when fetch throws', async () => {
    fetchMyHandovers.mockRejectedValue(new Error('boom'))
    const c = setup()
    await c.loadMine()
    expect(c.loadingMine.value).toBe(false)
  })
})

// ── loadAll ───────────────────────────────────────────────────────────────
describe('useHandover — loadAll', () => {
  it('normalises payload into allHandovers and returns rows', async () => {
    const data = rows()
    fetchAllHandovers.mockResolvedValue(data)
    const c = setup()
    const res = await c.loadAll()
    expect(fetchAllHandovers).toHaveBeenCalledWith({ status: '' })
    expect(c.allHandovers.value).toEqual(data)
    expect(res).toEqual(data)
    expect(c.loadingAll.value).toBe(false)
  })

  it('forwards an explicit status filter', async () => {
    fetchAllHandovers.mockResolvedValue([rows()[1]])
    const c = setup()
    await c.loadAll({ status: 'In Progress' })
    expect(fetchAllHandovers).toHaveBeenCalledWith({ status: 'In Progress' })
  })

  it('swallows errors into an empty list (non-HR callers)', async () => {
    fetchAllHandovers.mockRejectedValue(new Error('not permitted'))
    const c = setup()
    c.allHandovers.value = rows()
    const res = await c.loadAll()
    expect(c.allHandovers.value).toEqual([])
    // loadAll never surfaces an error ref — it degrades silently.
    expect(c.error.value).toBe('')
    expect(res).toEqual([])
    expect(c.loadingAll.value).toBe(false)
  })

  it('treats a null payload as []', async () => {
    fetchAllHandovers.mockResolvedValue(null)
    const c = setup()
    await c.loadAll()
    expect(c.allHandovers.value).toEqual([])
  })
})

// ── create ────────────────────────────────────────────────────────────────
describe('useHandover — create', () => {
  it('sets creating flag, calls createHandover, then refreshes both lists', async () => {
    createHandover.mockResolvedValue({ name: 'H-NEW' })
    fetchMyHandovers.mockResolvedValue([{ name: 'H-NEW', status: 'Pending' }])
    fetchAllHandovers.mockResolvedValue([{ name: 'H-NEW', status: 'Pending' }])
    const c = setup()
    const res = await c.create({ leave_application: 'LV-1', to_employee: 'EMP-2' })
    expect(createHandover).toHaveBeenCalledWith({ leave_application: 'LV-1', to_employee: 'EMP-2' })
    expect(fetchMyHandovers).toHaveBeenCalled()
    expect(fetchAllHandovers).toHaveBeenCalled()
    expect(c.myHandovers.value[0].name).toBe('H-NEW')
    expect(c.allHandovers.value[0].name).toBe('H-NEW')
    expect(res).toEqual({ name: 'H-NEW' })
    expect(c.creating.value).toBe(false)
  })

  it('resets creating to false even when createHandover throws', async () => {
    createHandover.mockRejectedValue(new Error('denied'))
    const c = setup()
    await expect(c.create({ leave_application: 'LV-1' })).rejects.toThrow()
    expect(c.creating.value).toBe(false)
    // refresh must NOT run on failure.
    expect(fetchMyHandovers).not.toHaveBeenCalled()
  })
})

// ── transition (optimistic patch) ─────────────────────────────────────────
describe('useHandover — transition', () => {
  it('optimistically patches the row in both lists and clears busy on success', async () => {
    const data = rows()
    fetchMyHandovers.mockResolvedValue(data)
    fetchAllHandovers.mockResolvedValue(data)
    updateHandoverStatus.mockResolvedValue({ name: 'H-1', status: 'Completed' })
    const c = setup()
    await c.loadMine()
    await c.loadAll()
    const res = await c.transition({ name: 'H-1', status: 'Completed', note: 'done' })
    expect(updateHandoverStatus).toHaveBeenCalledWith({ name: 'H-1', status: 'Completed', note: 'done' })
    expect(c.myHandovers.value.find(r => r.name === 'H-1').status).toBe('Completed')
    expect(c.allHandovers.value.find(r => r.name === 'H-1').status).toBe('Completed')
    expect(c.busyName.value).toBe('')
    expect(res).toEqual({ name: 'H-1', status: 'Completed' })
  })

  it('defaults note to empty string', async () => {
    updateHandoverStatus.mockResolvedValue({})
    const c = setup()
    await c.transition({ name: 'H-1', status: 'In Progress' })
    expect(updateHandoverStatus).toHaveBeenCalledWith({ name: 'H-1', status: 'In Progress', note: '' })
  })

  it('reverts the optimistic patch when the backend rejects', async () => {
    const data = rows()
    fetchMyHandovers.mockResolvedValue(data)
    fetchAllHandovers.mockResolvedValue(data)
    updateHandoverStatus.mockRejectedValue(new Error('cannot transition'))
    const c = setup()
    await c.loadMine()
    await c.loadAll()
    await expect(c.transition({ name: 'H-1', status: 'Completed' })).rejects.toThrow('cannot transition')
    expect(c.myHandovers.value.find(r => r.name === 'H-1').status).toBe('Pending')
    expect(c.allHandovers.value.find(r => r.name === 'H-1').status).toBe('Pending')
    expect(c.busyName.value).toBe('')
  })

  it('strips HTML from the rejection message', async () => {
    updateHandoverStatus.mockRejectedValue(new Error('<b>Invalid</b> transition'))
    const c = setup()
    await expect(c.transition({ name: 'H-9', status: 'X' })).rejects.toThrow('Invalid')
  })

  it('sets busyName during the call and clears it in finally', async () => {
    let capturedBusy
    fetchMyHandovers.mockResolvedValue(rows())
    fetchAllHandovers.mockResolvedValue(rows())
    const c = setup()
    await c.loadMine()
    await c.loadAll()
    // Wire the mock AFTER `c` exists so it can close over the live busyName ref
    // and snapshot its value while the call is still in flight.
    updateHandoverStatus.mockImplementation(async () => {
      capturedBusy = c.busyName.value
      return { name: 'H-1', status: 'In Progress' }
    })
    await c.transition({ name: 'H-1', status: 'In Progress' })
    expect(capturedBusy).toBe('H-1')
    expect(c.busyName.value).toBe('')
  })
})

// ── loadReceiverSuggestions ───────────────────────────────────────────────
describe('useHandover — loadReceiverSuggestions', () => {
  it('normalises payload into receiverSuggestions and forwards employee', async () => {
    suggestHandoverReceivers.mockResolvedValue({ message: [{ name: 'EMP-2', employee_name: 'Bob' }] })
    const c = setup()
    const res = await c.loadReceiverSuggestions('EMP-1')
    expect(suggestHandoverReceivers).toHaveBeenCalledWith({ employee: 'EMP-1' })
    expect(c.receiverSuggestions.value).toEqual([{ name: 'EMP-2', employee_name: 'Bob' }])
    expect(res).toHaveLength(1)
    expect(c.loadingSuggestions.value).toBe(false)
  })

  it('defaults employee to empty string', async () => {
    suggestHandoverReceivers.mockResolvedValue([])
    const c = setup()
    await c.loadReceiverSuggestions()
    expect(suggestHandoverReceivers).toHaveBeenCalledWith({ employee: '' })
  })

  it('degrades to an empty list (never surfaces an error) on failure', async () => {
    suggestHandoverReceivers.mockRejectedValue(new Error('boom'))
    const c = setup()
    c.receiverSuggestions.value = [{ name: 'STALE' }]
    const res = await c.loadReceiverSuggestions('EMP-1')
    expect(c.receiverSuggestions.value).toEqual([])
    expect(res).toEqual([])
    expect(c.error.value).toBe('')
    expect(c.loadingSuggestions.value).toBe(false)
  })
})

// ── refresh ───────────────────────────────────────────────────────────────
describe('useHandover — refresh', () => {
  it('reloads mine + all by default', async () => {
    const data = rows()
    fetchMyHandovers.mockResolvedValue(data)
    fetchAllHandovers.mockResolvedValue(data)
    const c = setup()
    await c.refresh()
    expect(fetchMyHandovers).toHaveBeenCalled()
    expect(fetchAllHandovers).toHaveBeenCalled()
    expect(c.myHandovers.value).toEqual(data)
    expect(c.allHandovers.value).toEqual(data)
  })

  it('skips loadAll when { all: false }', async () => {
    fetchMyHandovers.mockResolvedValue(rows())
    fetchAllHandovers.mockResolvedValue([{ name: 'X' }])
    const c = setup()
    await c.refresh({ all: false })
    expect(fetchMyHandovers).toHaveBeenCalled()
    expect(fetchAllHandovers).not.toHaveBeenCalled()
  })
})
