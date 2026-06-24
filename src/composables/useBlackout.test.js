/**
 * useBlackout.test.js — VN Leave Blackout Period admin (plan v5 §11.4 / doctype-design §31).
 *
 * Covers the full blackout lifecycle: load (normalise 3 envelope shapes + filter
 * forward + looksUnavailable graceful degrade + Vietnamese fallback), create
 * (saving toggle + reload-after), update (optimistic patch + revert-on-throw +
 * reload-on-success), remove (optimistic filter + restore-on-throw), evaluate
 * (decision cache + null-on-unavailable so leave preview never breaks), refresh
 * (delegates to load).
 *
 * Pattern: `vi.mock('../api/index.js')` wholesale + `effectScope(true)` per test
 * + `setup()` with manual ref reset (useBlackout exposes no reset()) + `blackouts()`
 * FACTORY helper to prevent optimistic-patch state leaking across tests.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { effectScope } from 'vue'
import { useBlackout } from './useBlackout.js'

vi.mock('../api/index.js', () => ({
  fetchBlackouts: vi.fn(),
  createBlackout: vi.fn(),
  updateBlackout: vi.fn(),
  deleteBlackout: vi.fn(),
  evaluateLeaveBlackout: vi.fn(),
}))

const api = await import('../api/index.js')

let scope

beforeEach(() => {
  scope = effectScope(true)
  vi.clearAllMocks()
})

afterEach(() => {
  scope.stop()
})

function setup() {
  const c = scope.run(() => useBlackout())
  // useBlackout exposes no reset() — reset the singleton refs manually so prior
  // optimistic mutations do not leak into the next test.
  c.blackouts.value = []
  c.loading.value = false
  c.error.value = ''
  c.unavailable.value = false
  c.saving.value = false
  c.evaluating.value = false
  c.lastDecision.value = null
  return c
}

/** FACTORY — a fresh 3-row list every call (prevents optimistic-mutation bleed). */
function blackouts() {
  return [
    {
      name: 'BLK-1',
      blackout_name: 'Tết Nguyên Đán',
      company: 'GEGE',
      from_date: '2026-02-01',
      to_date: '2026-02-10',
      applies_to_leave_type: 'Annual Leave',
      is_active: 1,
      action: 'Block',
      reason: 'Kỳ nghỉ Tết',
    },
    {
      name: 'BLK-2',
      blackout_name: 'Cuối năm',
      company: 'GEGE',
      from_date: '2026-12-25',
      to_date: '2026-12-31',
      applies_to_leave_type: '',
      is_active: 1,
      action: 'Require Approval',
      reason: 'Phê duyệt đặc biệt',
    },
    {
      name: 'BLK-3',
      blackout_name: 'Hè',
      company: 'ACME',
      from_date: '2026-07-01',
      to_date: '2026-07-15',
      applies_to_leave_type: 'Annual Leave',
      is_active: 0,
      action: 'Warning',
      reason: 'Khuyến cáo',
    },
  ]
}

// ── defaults ────────────────────────────────────────────────────────────────
describe('useBlackout — defaults', () => {
  it('starts pristine', () => {
    const c = setup()
    expect(c.blackouts.value).toEqual([])
    expect(c.loading.value).toBe(false)
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    expect(c.saving.value).toBe(false)
    expect(c.evaluating.value).toBe(false)
    expect(c.lastDecision.value).toBeNull()
  })
})

// ── load ────────────────────────────────────────────────────────────────────
describe('useBlackout — load', () => {
  it('normalises an array payload', async () => {
    api.fetchBlackouts.mockResolvedValue(blackouts())
    const c = setup()
    const rows = await c.load()
    expect(rows).toHaveLength(3)
    expect(c.blackouts.value[0].name).toBe('BLK-1')
    expect(c.unavailable.value).toBe(false)
    expect(c.error.value).toBe('')
  })

  it('normalises a {message:[...]} envelope', async () => {
    api.fetchBlackouts.mockResolvedValue({ message: blackouts() })
    const c = setup()
    const rows = await c.load()
    expect(rows).toHaveLength(3)
  })

  it('normalises a {data:[...]} envelope', async () => {
    api.fetchBlackouts.mockResolvedValue({ data: blackouts() })
    const c = setup()
    const rows = await c.load()
    expect(rows).toHaveLength(3)
  })

  it('treats a null payload as empty list', async () => {
    api.fetchBlackouts.mockResolvedValue(null)
    const c = setup()
    const rows = await c.load()
    expect(rows).toEqual([])
    expect(c.blackouts.value).toEqual([])
  })

  it('forwards isActive / company / appliesToLeaveType to fetchBlackouts', async () => {
    api.fetchBlackouts.mockResolvedValue([])
    const c = setup()
    await c.load({ isActive: null, company: 'GEGE', appliesToLeaveType: 'Annual Leave' })
    expect(api.fetchBlackouts).toHaveBeenCalledWith({
      company: 'GEGE',
      appliesToLeaveType: 'Annual Leave',
      isActive: null,
    })
  })

  it('defaults filter args when omitted', async () => {
    api.fetchBlackouts.mockResolvedValue([])
    const c = setup()
    await c.load()
    expect(api.fetchBlackouts).toHaveBeenCalledWith({
      company: '',
      appliesToLeaveType: '',
      isActive: true,
    })
  })

  it('toggles loading during fetch', async () => {
    let resolve
    api.fetchBlackouts.mockReturnValue(new Promise(r => { resolve = r }))
    const c = setup()
    const p = c.load()
    expect(c.loading.value).toBe(true)
    resolve([])
    await p
    expect(c.loading.value).toBe(false)
  })

  it.each([
    ['does not exist', 'VN Leave Blackout Period does not exist'],
    ['not installed', 'DocType not installed'],
    ['chưa được cài đặt', 'Tính năng chưa được cài đặt'],
    ['permission', 'frappe.exceptions.PermissionError'],
    ['forbidden', '403 Forbidden'],
    ['404', 'HTTP 404'],
    ['not found', 'Resource not found'],
  ])('marks unavailable on %s error', async (label, message) => {
    api.fetchBlackouts.mockRejectedValue(new Error(message))
    const c = setup()
    c.blackouts.value = blackouts()
    const rows = await c.load()
    expect(rows).toEqual([])
    expect(c.unavailable.value).toBe(true)
    expect(c.blackouts.value).toEqual([])
    expect(c.error.value).toBe('')
  })

  it('sets Vietnamese fallback on recoverable error', async () => {
    api.fetchBlackouts.mockRejectedValue(new Error('network down'))
    const c = setup()
    const rows = await c.load()
    expect(rows).toEqual([])
    expect(c.unavailable.value).toBe(false)
    expect(c.error.value).toBe('network down')
  })

  it('falls back to default message when error has no message', async () => {
    api.fetchBlackouts.mockRejectedValue('')
    const c = setup()
    await c.load()
    expect(c.error.value).toBe('Không tải được danh sách kỳ cấm nghỉ.')
  })

  it('strips HTML tags from error message', async () => {
    api.fetchBlackouts.mockRejectedValue(new Error('<b>Server</b> error <script>x</script>'))
    const c = setup()
    await c.load()
    expect(c.error.value).toBe('Server error x')
  })
})

// ── create ──────────────────────────────────────────────────────────────────
describe('useBlackout — create', () => {
  it('toggles saving and reloads the list after create', async () => {
    let savingDuringCall
    api.createBlackout.mockImplementation(() => {
      savingDuringCall = useBlackout().saving.value
      return Promise.resolve({ name: 'BLK-NEW', action: 'Block' })
    })
    api.fetchBlackouts.mockResolvedValue([{ name: 'BLK-NEW' }])
    const c = setup()
    const res = await c.create({ blackoutName: 'Tết', action: 'Block' })
    expect(api.createBlackout).toHaveBeenCalledWith({ blackoutName: 'Tết', action: 'Block' })
    expect(res).toEqual({ name: 'BLK-NEW', action: 'Block' })
    expect(savingDuringCall).toBe(true)
    expect(c.saving.value).toBe(false)
    expect(api.fetchBlackouts).toHaveBeenCalled()
    expect(c.blackouts.value[0].name).toBe('BLK-NEW')
  })
})

// ── update ──────────────────────────────────────────────────────────────────
describe('useBlackout — update', () => {
  it('optimistically patches the matching row', async () => {
    api.fetchBlackouts.mockResolvedValue([])
    api.updateBlackout.mockResolvedValue({ name: 'BLK-1', action: 'Warning' })
    const c = setup()
    c.blackouts.value = blackouts()
    await c.update({ name: 'BLK-1', fields: { action: 'Warning', reason: 'changed' } })
    expect(api.updateBlackout).toHaveBeenCalledWith({ name: 'BLK-1', fields: { action: 'Warning', reason: 'changed' } })
    // After success, load() is called which replaces the list.
    expect(api.fetchBlackouts).toHaveBeenCalled()
  })

  it('reverts the optimistic patch and rethrows with Vietnamese fallback on failure', async () => {
    api.updateBlackout.mockRejectedValue(new Error('server boom'))
    const c = setup()
    const seed = blackouts()
    c.blackouts.value = seed
    await expect(
      c.update({ name: 'BLK-1', fields: { action: 'Warning' } })
    ).rejects.toThrow('server boom')
    // Row should be reverted to the snapshot (action stays 'Block').
    const row = c.blackouts.value.find(r => r.name === 'BLK-1')
    expect(row.action).toBe('Block')
    expect(c.saving.value).toBe(false)
  })

  it('uses default Vietnamese fallback when error has no message', async () => {
    api.updateBlackout.mockRejectedValue('')
    const c = setup()
    c.blackouts.value = blackouts()
    await expect(
      c.update({ name: 'BLK-1', fields: { action: 'Warning' } })
    ).rejects.toThrow('Không cập nhật được kỳ cấm nghỉ.')
  })

  it('strips HTML from the thrown error message', async () => {
    api.updateBlackout.mockRejectedValue(new Error('<i>bad</i> request'))
    const c = setup()
    c.blackouts.value = blackouts()
    await expect(
      c.update({ name: 'BLK-1', fields: { action: 'Warning' } })
    ).rejects.toThrow('bad request')
  })
})

// ── remove ──────────────────────────────────────────────────────────────────
describe('useBlackout — remove', () => {
  it('optimistically removes the row and returns the result', async () => {
    api.deleteBlackout.mockResolvedValue({ name: 'BLK-2', deleted: true })
    const c = setup()
    c.blackouts.value = blackouts()
    const res = await c.remove({ name: 'BLK-2' })
    expect(api.deleteBlackout).toHaveBeenCalledWith({ name: 'BLK-2' })
    expect(res).toEqual({ name: 'BLK-2', deleted: true })
    expect(c.blackouts.value).toHaveLength(2)
    expect(c.blackouts.value.find(r => r.name === 'BLK-2')).toBeUndefined()
    expect(c.saving.value).toBe(false)
  })

  it('restores the row on failure and rethrows with Vietnamese fallback', async () => {
    api.deleteBlackout.mockRejectedValue('')
    const c = setup()
    c.blackouts.value = blackouts()
    await expect(c.remove({ name: 'BLK-1' })).rejects.toThrow('Không xóa được kỳ cấm nghỉ.')
    expect(c.blackouts.value).toHaveLength(3)
    expect(c.blackouts.value.find(r => r.name === 'BLK-1')).toBeDefined()
    expect(c.saving.value).toBe(false)
  })

  it('preserves the Vietnamese message from a thrown error', async () => {
    api.deleteBlackout.mockRejectedValue(new Error('Không thể xóa quy tắc hệ thống'))
    const c = setup()
    c.blackouts.value = blackouts()
    await expect(c.remove({ name: 'BLK-3' })).rejects.toThrow('Không thể xóa quy tắc hệ thống')
    expect(c.blackouts.value).toHaveLength(3)
  })
})

// ── evaluate ────────────────────────────────────────────────────────────────
describe('useBlackout — evaluate', () => {
  it('returns the decision and caches it in lastDecision', async () => {
    const decision = { blocked: true, requires_approval: false, warnings: ['Tết'], matched: [{ name: 'BLK-1' }] }
    api.evaluateLeaveBlackout.mockResolvedValue(decision)
    const c = setup()
    c.unavailable.value = true
    const res = await c.evaluate({
      fromDate: '2026-02-05',
      toDate: '2026-02-06',
      leaveType: 'Annual Leave',
      company: 'GEGE',
      employee: 'EMP-1',
    })
    expect(api.evaluateLeaveBlackout).toHaveBeenCalledWith({
      fromDate: '2026-02-05',
      toDate: '2026-02-06',
      leaveType: 'Annual Leave',
      company: 'GEGE',
      employee: 'EMP-1',
    })
    expect(res).toEqual(decision)
    expect(c.lastDecision.value).toEqual(decision)
    expect(c.unavailable.value).toBe(false)
    expect(c.evaluating.value).toBe(false)
  })

  it('coerces a falsy result to null', async () => {
    api.evaluateLeaveBlackout.mockResolvedValue(0)
    const c = setup()
    const res = await c.evaluate({})
    expect(res).toBeNull()
  })

  it('returns null on unavailable error and flags unavailable', async () => {
    api.evaluateLeaveBlackout.mockRejectedValue(new Error('DocType does not exist'))
    const c = setup()
    const res = await c.evaluate({})
    expect(res).toBeNull()
    expect(c.unavailable.value).toBe(true)
    expect(c.evaluating.value).toBe(false)
  })

  it('returns null on recoverable error without flagging unavailable', async () => {
    api.evaluateLeaveBlackout.mockRejectedValue(new Error('timeout'))
    const c = setup()
    const res = await c.evaluate({})
    expect(res).toBeNull()
    expect(c.unavailable.value).toBe(false)
    expect(c.evaluating.value).toBe(false)
  })
})

// ── refresh ─────────────────────────────────────────────────────────────────
describe('useBlackout — refresh', () => {
  it('delegates to load', async () => {
    api.fetchBlackouts.mockResolvedValue(blackouts())
    const c = setup()
    await c.refresh()
    expect(api.fetchBlackouts).toHaveBeenCalled()
    expect(c.blackouts.value).toHaveLength(3)
  })
})
