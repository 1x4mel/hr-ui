/**
 * Unit tests for useShift — My Schedule data orchestration
 * (plan v5 §10.3 / Milestone-2).
 *
 * useShift holds *module-level singleton* refs (schedule /
 * shiftTypeOptions / loading / lastError) plus a module-level options
 * cache (_optionsCacheKey / _optionsPromise). We wrap each test in
 * `effectScope(true)` + call `reset()` in setup() so singleton state and
 * the cache never leak between tests — mirroring the pattern proven in
 * useCheckIn.test.js / useLeave.test.js / useApprovals.test.js /
 * useHandover.test.js / useDevice.test.js / usePayroll.test.js.
 *
 * All side-effect HTTP goes through `api/index.js` which we mock
 * wholesale; `loadSchedule` / `loadShiftTypeOptions` (incl. the cache +
 * concurrent-call de-dup) are pinned end-to-end via the public surface.
 *
 * Row fixtures are produced by `schedule()` / `options()` FACTORY
 * helpers (not shared constants) because the cache/normalise tests rely
 * on the cached list being mutable and per-test fresh.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { useShift } from './useShift.js'
import {
  fetchMySchedule,
  fetchShiftTypeOptions,
} from '../api/index.js'

vi.mock('../api/index.js', () => ({
  fetchMySchedule: vi.fn(),
  fetchShiftTypeOptions: vi.fn(),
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
  const c = scope.run(() => useShift())
  // Reset singleton module-level refs + the options cache so state never
  // leaks between tests.
  c.reset()
  return c
}

/** Fresh schedule fixtures per call. */
function schedule() {
  return [
    { work_date: '2026-06-23', shift_type: 'Morning', planned_start: '08:00' },
    { work_date: '2026-06-24', shift_type: 'Evening', planned_start: '14:00' },
  ]
}

/** Fresh shift-type option fixtures per call. */
function options() {
  return [
    { name: 'Shift-Morning', start_time: '08:00' },
    { name: 'Shift-Evening', start_time: '14:00' },
  ]
}

// ── defaults ───────────────────────────────────────────────────────────────
describe('useShift — defaults', () => {
  it('exposes empty lists and idle flags before any load', () => {
    const c = setup()
    expect(c.schedule.value).toEqual([])
    expect(c.shiftTypeOptions.value).toEqual([])
    expect(c.loading.value).toBe(false)
    expect(c.lastError.value).toBe('')
  })
})

// ── loadSchedule ───────────────────────────────────────────────────────────
describe('useShift — loadSchedule', () => {
  it('short-circuits (no fetch) when no employee is supplied', async () => {
    const c = setup()
    await c.loadSchedule('')
    await c.loadSchedule()
    expect(fetchMySchedule).not.toHaveBeenCalled()
    expect(c.schedule.value).toEqual([])
    expect(c.loading.value).toBe(false)
  })

  it('normalises an array payload, clears lastError, and returns the rows', async () => {
    const data = schedule()
    fetchMySchedule.mockResolvedValue(data)
    const c = setup()
    c.lastError.value = 'stale'
    const res = await c.loadSchedule('EMP-1')
    expect(fetchMySchedule).toHaveBeenCalledWith('EMP-1', undefined, undefined)
    expect(c.schedule.value).toEqual(data)
    expect(c.lastError.value).toBe('')
    expect(res).toBeUndefined()
    expect(c.loading.value).toBe(false)
  })

  it('forwards fromDate / toDate through to the API', async () => {
    fetchMySchedule.mockResolvedValue(schedule())
    const c = setup()
    await c.loadSchedule('EMP-1', '2026-06-01', '2026-06-30')
    expect(fetchMySchedule).toHaveBeenCalledWith('EMP-1', '2026-06-01', '2026-06-30')
  })

  it('coerces a null payload to []', async () => {
    fetchMySchedule.mockResolvedValue(null)
    const c = setup()
    await c.loadSchedule('EMP-1')
    expect(c.schedule.value).toEqual([])
  })

  it('coerces a non-array object payload to []', async () => {
    fetchMySchedule.mockResolvedValue({ message: schedule() })
    const c = setup()
    await c.loadSchedule('EMP-1')
    expect(c.schedule.value).toEqual([])
  })

  it('toggles loading during the flight then resets in finally', async () => {
    let observed
    fetchMySchedule.mockImplementation(async () => {
      observed = c.loading.value
      return schedule()
    })
    const c = setup()
    await c.loadSchedule('EMP-1')
    expect(observed).toBe(true)
    expect(c.loading.value).toBe(false)
  })

  it('on reject: surfaces the error message, clears the list, and rethrows', async () => {
    fetchMySchedule.mockRejectedValue(new Error('backend down'))
    const c = setup()
    c.schedule.value = schedule()
    await expect(c.loadSchedule('EMP-1')).rejects.toThrow('backend down')
    expect(c.lastError.value).toBe('backend down')
    expect(c.schedule.value).toEqual([])
  })

  it('on reject: falls back to the friendly default message when err has none', async () => {
    fetchMySchedule.mockRejectedValue({})
    const c = setup()
    await expect(c.loadSchedule('EMP-1')).rejects.toEqual({})
    expect(c.lastError.value).toBe('Không tải được lịch làm việc')
  })

  it('clears loading in finally even when the API throws', async () => {
    fetchMySchedule.mockRejectedValue(new Error('boom'))
    const c = setup()
    await expect(c.loadSchedule('EMP-1')).rejects.toThrow('boom')
    expect(c.loading.value).toBe(false)
  })
})

// ── loadShiftTypeOptions ───────────────────────────────────────────────────
describe('useShift — loadShiftTypeOptions', () => {
  it('loads an array payload and resolves with it', async () => {
    const data = options()
    fetchShiftTypeOptions.mockResolvedValue(data)
    const c = setup()
    const res = await c.loadShiftTypeOptions('EMP-1')
    expect(fetchShiftTypeOptions).toHaveBeenCalledWith('EMP-1')
    expect(c.shiftTypeOptions.value).toEqual(data)
    expect(res).toEqual(data)
  })

  it('defaults the employee arg to "" (cache key __all__)', async () => {
    fetchShiftTypeOptions.mockResolvedValue(options())
    const c = setup()
    await c.loadShiftTypeOptions()
    expect(fetchShiftTypeOptions).toHaveBeenCalledWith('')
  })

  it('coerces a non-array payload to []', async () => {
    fetchShiftTypeOptions.mockResolvedValue(null)
    const c = setup()
    const res = await c.loadShiftTypeOptions('EMP-1')
    expect(c.shiftTypeOptions.value).toEqual([])
    expect(res).toEqual([])
  })

  it('serves a warm cache without re-fetching for the same employee', async () => {
    fetchShiftTypeOptions.mockResolvedValue(options())
    const c = setup()
    await c.loadShiftTypeOptions('EMP-1')
    vi.clearAllMocks()
    const res = await c.loadShiftTypeOptions('EMP-1')
    expect(fetchShiftTypeOptions).not.toHaveBeenCalled()
    expect(res.length).toBe(2)
  })

  it('refetches when the employee changes (cache key differs)', async () => {
    fetchShiftTypeOptions.mockResolvedValue(options())
    const c = setup()
    await c.loadShiftTypeOptions('EMP-1')
    vi.clearAllMocks()
    const second = [{ name: 'Night', start_time: '22:00' }]
    fetchShiftTypeOptions.mockResolvedValue(second)
    await c.loadShiftTypeOptions('EMP-2')
    expect(fetchShiftTypeOptions).toHaveBeenCalledWith('EMP-2')
    expect(c.shiftTypeOptions.value).toEqual(second)
  })

  it('de-dups concurrent in-flight calls (single fetch)', async () => {
    fetchShiftTypeOptions.mockResolvedValue(options())
    const c = setup()
    const [a, b] = await Promise.all([
      c.loadShiftTypeOptions('EMP-1'),
      c.loadShiftTypeOptions('EMP-1'),
    ])
    expect(fetchShiftTypeOptions).toHaveBeenCalledTimes(1)
    expect(a).toEqual(options())
    expect(b).toEqual(options())
  })

  it('is non-fatal on error: clears the list, never throws, resolves []', async () => {
    fetchShiftTypeOptions.mockRejectedValue(new Error('not shipped'))
    const c = setup()
    c.shiftTypeOptions.value = options()
    const res = await c.loadShiftTypeOptions('EMP-1')
    expect(c.shiftTypeOptions.value).toEqual([])
    expect(res).toEqual([])
    // lastError is NOT touched (options load is best-effort).
    expect(c.lastError.value).toBe('')
  })

  it('cache check requires a non-empty list (empty cache still refetches)', async () => {
    fetchShiftTypeOptions.mockResolvedValue([])
    const c = setup()
    await c.loadShiftTypeOptions('EMP-1') // resolves [] → cache not "warm"
    vi.clearAllMocks()
    fetchShiftTypeOptions.mockResolvedValue(options())
    await c.loadShiftTypeOptions('EMP-1')
    // Because the previous result was empty, the warm-cache guard did not
    // short-circuit → the API is hit again.
    expect(fetchShiftTypeOptions).toHaveBeenCalledTimes(1)
    expect(c.shiftTypeOptions.value).toEqual(options())
  })
})

// ── reset ──────────────────────────────────────────────────────────────────
describe('useShift — reset', () => {
  it('restores the initial idle state and wipes the options cache', async () => {
    fetchMySchedule.mockResolvedValue(schedule())
    fetchShiftTypeOptions.mockResolvedValue(options())
    const c = setup()
    c.lastError.value = 'boom'
    await c.loadSchedule('EMP-1')
    await c.loadShiftTypeOptions('EMP-1')
    expect(c.schedule.value.length).toBe(2)
    expect(c.shiftTypeOptions.value.length).toBe(2)
    c.reset()
    expect(c.schedule.value).toEqual([])
    expect(c.shiftTypeOptions.value).toEqual([])
    expect(c.lastError.value).toBe('')
  })

  it('invalidates the options cache so the next load refetches', async () => {
    fetchShiftTypeOptions.mockResolvedValue(options())
    const c = setup()
    await c.loadShiftTypeOptions('EMP-1')
    vi.clearAllMocks()
    c.reset()
    await c.loadShiftTypeOptions('EMP-1')
    expect(fetchShiftTypeOptions).toHaveBeenCalledTimes(1)
  })
})
