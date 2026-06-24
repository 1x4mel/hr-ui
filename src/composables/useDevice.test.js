/**
 * Unit tests for useDevice — VN Attendance Device sync
 * (plan v5 §10.10 / doctype-design §4).
 *
 * useDevice holds *module-level singleton* refs (devices / loading / error /
 * unavailable / syncingId / uploading) plus a module-level `lastFetched`
 * cache stamp. We wrap each test in `effectScope(true)` + reset the singleton
 * refs (and the cache stamp, via `reset()`) in setup() so state never leaks
 * between tests — mirroring the pattern proven in useCheckIn.test.js /
 * useLeave.test.js / useApprovals.test.js / useHandover.test.js.
 *
 * All side-effect HTTP goes through `api/index.js` which we mock wholesale;
 * `normalizeRows` / `looksUnavailable` / `friendly` / `mergeStatusRows` are
 * internal pure helpers pinned end-to-end via the public surface.
 *
 * Row fixtures are produced by a `devices()` FACTORY (not a shared constant)
 * because the merge/sync tests mutate the cached list.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { useDevice } from './useDevice.js'
import {
  listDevices,
  fetchDeviceSyncStatus,
  syncDevice,
  uploadDeviceLogs,
} from '../api/index.js'

vi.mock('../api/index.js', () => ({
  listDevices: vi.fn(),
  fetchDeviceSyncStatus: vi.fn(),
  syncDevice: vi.fn(),
  uploadDeviceLogs: vi.fn(),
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
  const c = scope.run(() => useDevice())
  // Reset singleton module-level refs so state never leaks between tests.
  // `reset()` also clears the module-level `lastFetched` cache stamp.
  c.reset()
  return c
}

/** Fresh device fixtures per call (do not hoist to a shared constant — the
 *  merge/sync tests rely on the cached list being mutable). */
function devices() {
  return [
    { device_code: 'DEV-1', name: 'Gate A', last_sync: '2026-06-20' },
    { device_code: 'DEV-2', name: 'Gate B', last_sync: '2026-06-21' },
  ]
}

// ── defaults ──────────────────────────────────────────────────────────────
describe('useDevice — defaults', () => {
  it('exposes an empty list and idle flags before any load', () => {
    const c = setup()
    expect(c.devices.value).toEqual([])
    expect(c.loading.value).toBe(false)
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    expect(c.syncingId.value).toBe('')
    expect(c.uploading.value).toBe(false)
  })
})

// ── loadDevices ───────────────────────────────────────────────────────────
describe('useDevice — loadDevices', () => {
  it('normalises an array payload and clears error + unavailable', async () => {
    const data = devices()
    listDevices.mockResolvedValue(data)
    const c = setup()
    c.error.value = 'stale'
    c.unavailable.value = true
    const res = await c.loadDevices()
    expect(listDevices).toHaveBeenCalledWith()
    expect(c.devices.value).toEqual(data)
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    expect(res).toEqual(data)
    expect(c.loading.value).toBe(false)
  })

  it('normalises {devices:[...]} envelope', async () => {
    const data = devices()
    listDevices.mockResolvedValue({ devices: data })
    const c = setup()
    await c.loadDevices()
    expect(c.devices.value).toEqual(data)
  })

  it('normalises {message:[...]} envelope', async () => {
    const data = devices()
    listDevices.mockResolvedValue({ message: data })
    const c = setup()
    await c.loadDevices()
    expect(c.devices.value).toEqual(data)
  })

  it('normalises {data:[...]} envelope', async () => {
    const data = devices()
    listDevices.mockResolvedValue({ data })
    const c = setup()
    await c.loadDevices()
    expect(c.devices.value).toEqual(data)
  })

  it('coerces a null payload to []', async () => {
    listDevices.mockResolvedValue(null)
    const c = setup()
    await c.loadDevices()
    expect(c.devices.value).toEqual([])
  })

  it('toggles loading during the flight then resets in finally', async () => {
    let observed
    listDevices.mockImplementation(async () => {
      observed = c.loading.value
      return devices()
    })
    const c = setup()
    await c.loadDevices()
    expect(observed).toBe(true)
    expect(c.loading.value).toBe(false)
  })

  it('short-circuits on a warm cache (no fetch) unless forced', async () => {
    listDevices.mockResolvedValue(devices())
    const c = setup()
    await c.loadDevices() // prime the cache + lastFetched stamp
    vi.clearAllMocks()
    // Warm cache → should NOT hit the API again.
    const res = await c.loadDevices()
    expect(listDevices).not.toHaveBeenCalled()
    expect(res.length).toBe(2)
    // Forced → bypasses the warm cache.
    listDevices.mockResolvedValue([devices()[0]])
    await c.loadDevices({ force: true })
    expect(listDevices).toHaveBeenCalledTimes(1)
  })

  it('detects "backend not shipped" errors and degrades to unavailable', async () => {
    listDevices.mockRejectedValue(new Error('DocType does not exist'))
    const c = setup()
    const res = await c.loadDevices()
    expect(c.unavailable.value).toBe(true)
    expect(c.devices.value).toEqual([])
    // Unavailable path stays silent (no surfaced error string).
    expect(c.error.value).toBe('')
    expect(res).toEqual([])
  })

  it('surfaces a recoverable error message and keeps the list as-is', async () => {
    listDevices.mockRejectedValue(new Error('Internal Server Error'))
    const c = setup()
    c.devices.value = devices()
    const res = await c.loadDevices({ force: true })
    expect(c.unavailable.value).toBe(false)
    // friendly() returns the real (HTML-stripped) message when non-empty.
    expect(c.error.value).toBe('Internal Server Error')
    // The previously cached list is retained on a recoverable error.
    expect(c.devices.value.length).toBe(2)
    expect(res).toEqual([])
  })

  it('strips HTML from an error message (friendly())', async () => {
    listDevices.mockRejectedValue(new Error('<b>Internal</b> Server Error'))
    const c = setup()
    await c.loadDevices({ force: true })
    expect(c.error.value).not.toContain('<')
  })
})

// ── refreshStatus ─────────────────────────────────────────────────────────
describe('useDevice — refreshStatus', () => {
  it('seeds the list from a status payload when nothing is cached', async () => {
    const data = devices()
    fetchDeviceSyncStatus.mockResolvedValue(data)
    const c = setup()
    await c.refreshStatus()
    expect(fetchDeviceSyncStatus).toHaveBeenCalledWith({ deviceId: '' })
    expect(c.devices.value).toEqual(data)
    expect(c.unavailable.value).toBe(false)
  })

  it('merges fresh status rows into the cached list (keyed by device_code)', async () => {
    const data = devices()
    fetchDeviceSyncStatus.mockResolvedValue(data)
    const c = setup()
    // Seed a cached list where DEV-1 has a stale last_sync.
    c.devices.value = [
      { device_code: 'DEV-1', name: 'Gate A', last_sync: 'OLD' },
      { device_code: 'DEV-2', name: 'Gate B', last_sync: 'OLD' },
    ]
    const fresh = [{ device_code: 'DEV-1', last_sync: 'NEW', status: 'online' }]
    fetchDeviceSyncStatus.mockResolvedValue(fresh)
    await c.refreshStatus()
    expect(c.devices.value[0].last_sync).toBe('NEW')
    expect(c.devices.value[0].status).toBe('online')
    // Untouched device keeps its original fields.
    expect(c.devices.value[1].last_sync).toBe('OLD')
  })

  it('does not mutate the cached list when status rows are empty', async () => {
    fetchDeviceSyncStatus.mockResolvedValue([])
    const c = setup()
    c.devices.value = devices()
    await c.refreshStatus()
    expect(c.devices.value.length).toBe(2)
  })

  it('degrades to unavailable on a permission/404 error', async () => {
    fetchDeviceSyncStatus.mockRejectedValue(new Error('403 Forbidden'))
    const c = setup()
    await c.refreshStatus()
    expect(c.unavailable.value).toBe(true)
    expect(c.error.value).toBe('') // best-effort: not surfaced louder than unavailable
  })

  it('surfaces a recoverable status error but does not throw', async () => {
    fetchDeviceSyncStatus.mockRejectedValue(new Error('Internal Server Error'))
    const c = setup()
    await expect(c.refreshStatus()).resolves.toEqual([])
    // friendly() returns the real (HTML-stripped) message when non-empty.
    expect(c.error.value).toBe('Internal Server Error')
    expect(c.unavailable.value).toBe(false)
  })
})

// ── sync ──────────────────────────────────────────────────────────────────
describe('useDevice — sync', () => {
  it('throws when no device id is supplied', async () => {
    const c = setup()
    await expect(c.sync('')).rejects.toThrow('Thiếu mã thiết bị')
    expect(c.syncingId.value).toBe('')
  })

  it('sets syncingId during the flight and refreshes status after', async () => {
    syncDevice.mockResolvedValue({ ok: true })
    fetchDeviceSyncStatus.mockImplementation(async () => {
      observed = c.syncingId.value
      return [{ device_code: 'DEV-1', status: 'online' }]
    })
    let observed
    const c = setup()
    c.devices.value = [{ device_code: 'DEV-1', name: 'Gate A', last_sync: 'OLD' }]
    const res = await c.sync('DEV-1')
    expect(syncDevice).toHaveBeenCalledWith('DEV-1')
    expect(fetchDeviceSyncStatus).toHaveBeenCalledWith({ deviceId: 'DEV-1' })
    expect(observed).toBe('DEV-1') // syncingId was set mid-flight
    expect(c.syncingId.value).toBe('') // cleared in finally
    // Status refresh merged the fresh row.
    expect(c.devices.value[0].status).toBe('online')
    expect(res).toEqual({ ok: true })
  })

  it('clears syncingId in finally even when the API throws', async () => {
    syncDevice.mockRejectedValue(new Error('device offline'))
    const c = setup()
    await expect(c.sync('DEV-1')).rejects.toThrow('device offline')
    expect(c.syncingId.value).toBe('')
  })
})

// ── uploadLogs ────────────────────────────────────────────────────────────
describe('useDevice — uploadLogs', () => {
  it('throws when given an empty / non-array payload', async () => {
    const c = setup()
    await expect(c.uploadLogs([])).rejects.toThrow('Chưa có dữ liệu')
    await expect(c.uploadLogs(null)).rejects.toThrow('Chưa có dữ liệu')
    expect(c.uploading.value).toBe(false)
    expect(uploadDeviceLogs).not.toHaveBeenCalled()
  })

  it('returns the backend result and toggles uploading', async () => {
    const payload = { accepted: 5, rejected: 1, message: 'done' }
    uploadDeviceLogs.mockResolvedValue(payload)
    let observed
    uploadDeviceLogs.mockImplementation(async () => {
      observed = c.uploading.value
      return payload
    })
    const c = setup()
    const res = await c.uploadLogs([{ log_time: '2026-06-20T08:00:00' }])
    expect(uploadDeviceLogs).toHaveBeenCalledWith([{ log_time: '2026-06-20T08:00:00' }])
    expect(observed).toBe(true)
    expect(c.uploading.value).toBe(false)
    expect(res).toEqual(payload)
  })

  it('defaults to a zero-count object when backend resolves falsy', async () => {
    uploadDeviceLogs.mockResolvedValue(null)
    const c = setup()
    const res = await c.uploadLogs([{ log_time: '2026-06-20T08:00:00' }])
    expect(res).toEqual({ accepted: 0, rejected: 0, message: '' })
    expect(c.uploading.value).toBe(false)
  })

  it('clears uploading in finally even when the API throws', async () => {
    uploadDeviceLogs.mockRejectedValue(new Error('upload failed'))
    const c = setup()
    await expect(
      c.uploadLogs([{ log_time: '2026-06-20T08:00:00' }]),
    ).rejects.toThrow('upload failed')
    expect(c.uploading.value).toBe(false)
  })
})

// ── reset ─────────────────────────────────────────────────────────────────
describe('useDevice — reset', () => {
  it('restores the initial idle state', async () => {
    listDevices.mockResolvedValue(devices())
    const c = setup()
    c.error.value = 'boom'
    c.unavailable.value = true
    await c.loadDevices()
    expect(c.devices.value.length).toBe(2)
    c.reset()
    expect(c.devices.value).toEqual([])
    expect(c.loading.value).toBe(false)
    expect(c.error.value).toBe('')
    expect(c.unavailable.value).toBe(false)
    expect(c.syncingId.value).toBe('')
    expect(c.uploading.value).toBe(false)
    // Cache stamp reset → next loadDevices hits the API again.
    listDevices.mockClear()
    await c.loadDevices()
    expect(listDevices).toHaveBeenCalledTimes(1)
  })
})
