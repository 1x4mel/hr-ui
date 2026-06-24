/**
 * Unit tests for useAudit — VN Audit Event trail viewer
 * (plan v5 §13.5 / doctype-design §26).
 *
 * useAudit holds *module-level singleton* refs (events / loading / error /
 * unavailable / categories / allTypes / categoriesLoading /
 * categoriesUnavailable). There is no exposed `reset()`, so setup() resets
 * each ref manually (mirroring useHandover.test.js). Each test is wrapped in
 * `effectScope(true)` so watchers/computeds are torn down afterwards.
 *
 * All side-effect HTTP goes through `api/index.js` (mocked wholesale);
 * `normalizeRows` / `normalizeCategories` / `looksUnavailable` / `friendly`
 * are internal pure helpers pinned end-to-end via the public surface.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { useAudit } from './useAudit.js'
import { fetchAuditEvents, fetchAuditCategories } from '../api/index.js'

vi.mock('../api/index.js', () => ({
  fetchAuditEvents: vi.fn(),
  fetchAuditCategories: vi.fn(),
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
  const c = scope.run(() => useAudit())
  // No exposed reset() — reset every ref manually so state never leaks.
  c.events.value = []
  c.loading.value = false
  c.error.value = ''
  c.unavailable.value = false
  c.categories.value = {}
  c.allTypes.value = []
  c.categoriesLoading.value = false
  c.categoriesUnavailable.value = false
  return c
}

/** Fresh event fixtures per call. */
function rows() {
  return [
    { name: 'AUD-1', action: 'create', reference_doctype: 'Leave Application' },
    { name: 'AUD-2', action: 'approve', reference_doctype: 'Salary Slip' },
  ]
}

// ── defaults ───────────────────────────────────────────────────────────────
describe('useAudit — defaults', () => {
  it('exposes an empty list and idle flags before any load', () => {
    const c = setup()
    expect(c.events.value).toEqual([])
    expect(c.loading.value).toBe(false)
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    expect(c.categories.value).toEqual({})
    expect(c.allTypes.value).toEqual([])
    expect(c.categoriesLoading.value).toBe(false)
    expect(c.categoriesUnavailable.value).toBe(false)
  })
})

// ── loadEvents ─────────────────────────────────────────────────────────────
describe('useAudit — loadEvents', () => {
  it('normalises an array payload and clears error + unavailable', async () => {
    const data = rows()
    fetchAuditEvents.mockResolvedValue(data)
    const c = setup()
    c.error.value = 'stale'
    c.unavailable.value = true
    const res = await c.loadEvents({ reference_doctype: 'Leave Application' })
    expect(fetchAuditEvents).toHaveBeenCalledWith({ reference_doctype: 'Leave Application' })
    expect(c.events.value).toEqual(data)
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    expect(res).toEqual(data)
    expect(c.loading.value).toBe(false)
  })

  it('defaults to {} filters when none supplied', async () => {
    fetchAuditEvents.mockResolvedValue(rows())
    const c = setup()
    await c.loadEvents()
    expect(fetchAuditEvents).toHaveBeenCalledWith({})
  })

  it('normalises {message:[...]} envelope', async () => {
    const data = rows()
    fetchAuditEvents.mockResolvedValue({ message: data })
    const c = setup()
    await c.loadEvents()
    expect(c.events.value).toEqual(data)
  })

  it('normalises {data:[...]} envelope', async () => {
    const data = rows()
    fetchAuditEvents.mockResolvedValue({ data })
    const c = setup()
    await c.loadEvents()
    expect(c.events.value).toEqual(data)
  })

  it('coerces a null payload to []', async () => {
    fetchAuditEvents.mockResolvedValue(null)
    const c = setup()
    await c.loadEvents()
    expect(c.events.value).toEqual([])
  })

  it('toggles loading during the flight then resets in finally', async () => {
    let observed
    fetchAuditEvents.mockImplementation(async () => {
      observed = c.loading.value
      return rows()
    })
    const c = setup()
    await c.loadEvents()
    expect(observed).toBe(true)
    expect(c.loading.value).toBe(false)
  })

  it('detects "backend not shipped" errors and degrades to unavailable', async () => {
    fetchAuditEvents.mockRejectedValue(new Error('DocType does not exist'))
    const c = setup()
    const res = await c.loadEvents()
    expect(c.unavailable.value).toBe(true)
    expect(c.events.value).toEqual([])
    expect(c.error.value).toBe('') // unavailable stays silent
    expect(res).toEqual([])
  })

  it('surfaces a recoverable error with a friendly message', async () => {
    fetchAuditEvents.mockRejectedValue(new Error('Internal Server Error'))
    const c = setup()
    const res = await c.loadEvents()
    expect(c.unavailable.value).toBe(false)
    expect(c.error.value).toBe('Internal Server Error')
    expect(res).toEqual([])
  })

  it('strips HTML from an error message (friendly())', async () => {
    fetchAuditEvents.mockRejectedValue(new Error('<b>Internal</b> Server Error'))
    const c = setup()
    await c.loadEvents()
    expect(c.error.value).not.toContain('<')
  })

  it('falls back to the Vietnamese default when the error message is empty', async () => {
    fetchAuditEvents.mockRejectedValue(new Error(''))
    const c = setup()
    await c.loadEvents()
    expect(c.error.value).toBe('Không tải được nhật ký kiểm toán.')
  })
})

// ── loadCategories ─────────────────────────────────────────────────────────
describe('useAudit — loadCategories', () => {
  it('normalises a flat {categories, types} payload', async () => {
    fetchAuditCategories.mockResolvedValue({
      categories: { leave: ['L1', 'L2'], payroll: ['P1'] },
      types: ['create', 'approve'],
    })
    const c = setup()
    await c.loadCategories()
    expect(c.categories.value).toEqual({ leave: ['L1', 'L2'], payroll: ['P1'] })
    expect(c.allTypes.value).toEqual(['create', 'approve'])
    expect(c.categoriesUnavailable.value).toBe(false)
    expect(c.categoriesLoading.value).toBe(false)
  })

  it('unwraps a nested {message:{categories, types}} envelope', async () => {
    fetchAuditCategories.mockResolvedValue({
      message: { categories: { x: ['X1'] }, types: ['t'] },
    })
    const c = setup()
    await c.loadCategories()
    expect(c.categories.value).toEqual({ x: ['X1'] })
    expect(c.allTypes.value).toEqual(['t'])
  })

  it('tolerates a missing types array', async () => {
    fetchAuditCategories.mockResolvedValue({ categories: { a: [] } })
    const c = setup()
    await c.loadCategories()
    expect(c.categories.value).toEqual({ a: [] })
    expect(c.allTypes.value).toEqual([])
  })

  it('tolerates a non-object payload', async () => {
    fetchAuditCategories.mockResolvedValue(null)
    const c = setup()
    await c.loadCategories()
    expect(c.categories.value).toEqual({})
    expect(c.allTypes.value).toEqual([])
  })

  it('toggles categoriesLoading during the flight then resets in finally', async () => {
    let observed
    fetchAuditCategories.mockImplementation(async () => {
      observed = c.categoriesLoading.value
      return { categories: {}, types: [] }
    })
    const c = setup()
    await c.loadCategories()
    expect(observed).toBe(true)
    expect(c.categoriesLoading.value).toBe(false)
  })

  it('degrades to categoriesUnavailable on a 404/permission error', async () => {
    fetchAuditCategories.mockRejectedValue(new Error('403 Forbidden'))
    const c = setup()
    c.categories.value = { stale: ['x'] }
    c.allTypes.value = ['stale']
    await c.loadCategories()
    expect(c.categoriesUnavailable.value).toBe(true)
    expect(c.categories.value).toEqual({})
    expect(c.allTypes.value).toEqual([])
  })

  it('clears categories on a recoverable error too', async () => {
    fetchAuditCategories.mockRejectedValue(new Error('boom'))
    const c = setup()
    c.categories.value = { stale: ['x'] }
    await c.loadCategories()
    expect(c.categoriesUnavailable.value).toBe(false) // not an availability error
    expect(c.categories.value).toEqual({})
    expect(c.allTypes.value).toEqual([])
    expect(c.categoriesLoading.value).toBe(false)
  })
})
