/**
 * Unit tests for useCheckIn — the check-in state machine & data orchestration
 * composable (plan v5 §8.6 / §19.2).
 *
 * All side-effect modules (api, geolocation, geo evaluator, IndexedDB offline
 * queue) are mocked. Because useCheckIn holds module-level *singleton* refs
 * (today, buttonState, lastSubmitAt, …), we (a) reset state via loadToday each
 * test and (b) advance fake system time between tests so the 3s client
 * rate-limit guard never collides across cases.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope } from 'vue'
import { useCheckIn } from './useCheckIn.js'
import { CHECKIN_STATES } from '../utils/constants.js'
import {
  fetchTodayStatus,
  mobileCheckin,
  fetchMyLogs,
  fetchMyMonthlySummary,
} from '../api/index.js'
import { enqueueCheckin, runSync, getAll } from '../utils/offlineQueue.js'
import { useGeolocation } from './useGeolocation.js'
import { evaluateGeofence } from '../utils/geo.js'

vi.mock('../api/index.js', () => ({
  fetchTodayStatus: vi.fn(),
  mobileCheckin: vi.fn(),
  fetchMyLogs: vi.fn(),
  fetchMyMonthlySummary: vi.fn(),
}))
vi.mock('../utils/offlineQueue.js', () => ({
  enqueueCheckin: vi.fn().mockResolvedValue(),
  runSync: vi.fn().mockResolvedValue(),
  getAll: vi.fn().mockResolvedValue([]),
}))
vi.mock('./useGeolocation.js', () => ({ useGeolocation: vi.fn() }))
vi.mock('../utils/geo.js', () => ({ evaluateGeofence: vi.fn() }))

const BASE = new Date('2026-01-01T00:00:00Z').getTime()
let scope
let tick = 0

beforeEach(() => {
  tick += 1
  // Monotonic clock; gap of 10s between tests > 3s rate-limit so the singleton
  // lastSubmitAt never trips a later case unexpectedly.
  vi.useFakeTimers()
  vi.setSystemTime(BASE + tick * 10_000)

  scope = effectScope(true)

  vi.clearAllMocks()
  // re-establish default mock behaviour after clearAllMocks
  enqueueCheckin.mockResolvedValue()
  runSync.mockResolvedValue()
  getAll.mockResolvedValue([])
  useGeolocation.mockReturnValue({ getPosition: vi.fn() })
  evaluateGeofence.mockReturnValue({ ok: true, distance: 10 })
})

afterEach(() => {
  scope.stop()
  vi.useRealTimers()
})

function setup() {
  return scope.run(() => useCheckIn())
}

describe('useCheckIn — derived computeds', () => {
  it('defaults to empty meta / NO_SHIFT_TODAY before load', () => {
    const c = setup()
    expect(c.shift.value).toBeNull()
    expect(c.times.value).toBeNull()
    expect(c.workLocation.value).toBeNull()
    expect(c.requireGeolocation.value).toBe(false)
    expect(c.locked.value).toBe(false)
  })

  it('exposes shift/times/work_location/require_geolocation/locked from today_status', async () => {
    fetchTodayStatus.mockResolvedValue({
      button_state: CHECKIN_STATES.CAN_CHECK_IN,
      shift: { name: 'Morning' },
      times: { start: '08:00' },
      geo: { require_geolocation: true, work_location: { name: 'HQ', latitude: 10, longitude: 106, radius: 50 } },
      locked: true,
    })
    const c = setup()
    await c.loadToday('EMP-1')
    expect(c.shift.value).toEqual({ name: 'Morning' })
    expect(c.times.value).toEqual({ start: '08:00' })
    expect(c.workLocation.value).toEqual({ name: 'HQ', latitude: 10, longitude: 106, radius: 50 })
    expect(c.requireGeolocation.value).toBe(true)
    expect(c.locked.value).toBe(true)
  })
})

describe('useCheckIn — loadToday', () => {
  it('stores today_status and applies button_state', async () => {
    fetchTodayStatus.mockResolvedValue({
      button_state: CHECKIN_STATES.CAN_CHECK_OUT,
      shift: { name: 'Morning' },
    })
    const c = setup()
    await c.loadToday('EMP-1')
    expect(c.buttonState.value).toBe(CHECKIN_STATES.CAN_CHECK_OUT)
    expect(c.loading.value).toBe(false)
    expect(c.lastError.value).toBe('')
    expect(fetchTodayStatus).toHaveBeenCalledWith('EMP-1')
  })

  it('resets to NO_SHIFT_TODAY on failure and records lastError', async () => {
    fetchTodayStatus.mockRejectedValue(new Error('boom'))
    const c = setup()
    await c.loadToday('EMP-1')
    expect(c.today.value).toBeNull()
    expect(c.buttonState.value).toBe(CHECKIN_STATES.NO_SHIFT_TODAY)
    expect(c.lastError.value).toBe('boom')
  })

  it('falls back to a generic message when error has none', async () => {
    fetchTodayStatus.mockRejectedValue({})
    const c = setup()
    await c.loadToday('EMP-1')
    expect(c.lastError.value).toBe('Không tải được trạng thái chấm công')
  })
})

describe('useCheckIn — refreshPendingCount', () => {
  it('counts non-completed records from the offline queue', async () => {
    getAll.mockResolvedValue([
      { state: 'pending' },
      { state: 'completed' },
      { state: 'rejected' },
    ])
    const c = setup()
    await c.refreshPendingCount()
    expect(c.pendingCount.value).toBe(2)
  })

  it('resets to 0 when getAll rejects', async () => {
    getAll.mockRejectedValue(new Error('idb'))
    const c = setup()
    await c.refreshPendingCount()
    expect(c.pendingCount.value).toBe(0)
  })
})

describe('useCheckIn — checkIn guards', () => {
  it('rejects an empty employee and notifies error', async () => {
    const notify = vi.fn()
    const c = setup()
    const res = await c.checkIn('', notify)
    expect(res).toBeNull()
    expect(notify).toHaveBeenCalledWith('Tài khoản chưa được liên kết nhân viên', 'error')
    expect(mobileCheckin).not.toHaveBeenCalled()
  })

  it('returns null without double-submitting while a check-in is in-flight', async () => {
    let releaseMobile
    mobileCheckin.mockReturnValue(new Promise((r) => { releaseMobile = r }))
    const c = setup()
    const first = c.checkIn('EMP-1') // pending, submitting = true
    const second = await c.checkIn('EMP-1')
    expect(second).toBeNull()
    expect(mobileCheckin).toHaveBeenCalledTimes(1)
    releaseMobile({ button_state: CHECKIN_STATES.CHECKED_IN })
    await first
  })

  it('rate-limits rapid consecutive taps (3s client debounce)', async () => {
    mobileCheckin.mockResolvedValue({ button_state: CHECKIN_STATES.CHECKED_IN })
    const c = setup()
    await c.checkIn('EMP-1')
    await expect(c.checkIn('EMP-1')).rejects.toThrow('Vui lòng đợi vài giây')
  })
})

describe('useCheckIn — checkIn happy path', () => {
  it('skips GPS entirely when geolocation is not required', async () => {
    fetchTodayStatus.mockResolvedValue({
      button_state: CHECKIN_STATES.CAN_CHECK_IN,
      geo: { require_geolocation: false },
    })
    mobileCheckin.mockResolvedValue({ button_state: CHECKIN_STATES.CHECKED_IN, message: 'OK' })
    const notify = vi.fn()
    const c = setup()
    await c.loadToday('EMP-1')

    const res = await c.checkIn('EMP-1', notify)
    expect(c.geo.getPosition).not.toHaveBeenCalled()
    expect(evaluateGeofence).not.toHaveBeenCalled()
    const payload = mobileCheckin.mock.calls[0][0]
    expect(payload.employee).toBe('EMP-1')
    expect(payload.client_request_id).toBeTruthy()
    expect(payload.client_timestamp).toBeTruthy()
    expect(payload.device_id).toBeTruthy()
    expect(payload).not.toHaveProperty('latitude')
    expect(res.button_state).toBe(CHECKIN_STATES.CHECKED_IN)
    expect(c.lastError.value).toBe('')
    expect(notify).toHaveBeenCalledWith('OK', 'success')
    expect(c.submitting.value).toBe(false)
  })

  it('acquires GPS and attaches geo fields when geolocation is required', async () => {
    const getPosition = vi.fn().mockResolvedValue({ latitude: 10.77, longitude: 106.7, accuracy: 5 })
    useGeolocation.mockReturnValue({ getPosition })
    evaluateGeofence.mockReturnValue({ ok: true, distance: 25 })
    fetchTodayStatus.mockResolvedValue({
      button_state: CHECKIN_STATES.CAN_CHECK_IN,
      geo: {
        require_geolocation: true,
        work_location: { name: 'HQ', latitude: 10.77, longitude: 106.7, radius: 50 },
      },
    })
    mobileCheckin.mockResolvedValue({ button_state: CHECKIN_STATES.CHECKED_IN, message: 'vào' })
    const notify = vi.fn()
    const c = setup()
    await c.loadToday('EMP-1')

    await c.checkIn('EMP-1', notify)
    expect(getPosition).toHaveBeenCalled()
    expect(evaluateGeofence).toHaveBeenCalled()
    const payload = mobileCheckin.mock.calls[0][0]
    expect(payload.latitude).toBe(10.77)
    expect(payload.longitude).toBe(106.7)
    expect(payload.gps_accuracy).toBe(5)
    expect(payload.distance_from_location).toBe(25)
    expect(payload.work_location).toBe('HQ')
  })
})

describe('useCheckIn — geofence / GPS failures', () => {
  function geoRequiredSetup() {
    const getPosition = vi.fn().mockResolvedValue({ latitude: 1, longitude: 2, accuracy: 5 })
    useGeolocation.mockReturnValue({ getPosition })
    fetchTodayStatus.mockResolvedValue({
      button_state: CHECKIN_STATES.CAN_CHECK_IN,
      geo: {
        require_geolocation: true,
        work_location: { name: 'HQ', latitude: 1, longitude: 2, radius: 50 },
      },
    })
  }

  it('maps an outside-geofence result to OUTSIDE_GEOFENCE', async () => {
    geoRequiredSetup()
    evaluateGeofence.mockReturnValue({ ok: false, reason: 'outside', distance: 999 })
    const notify = vi.fn()
    const c = setup()
    await c.loadToday('EMP-1')
    const res = await c.checkIn('EMP-1', notify)
    expect(res).toBeNull()
    expect(c.buttonState.value).toBe(CHECKIN_STATES.OUTSIDE_GEOFENCE)
    expect(c.lastError.value).toBe('Bạn đang ngoài phạm vi chấm công')
    expect(mobileCheckin).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith('Bạn đang ngoài phạm vi chấm công', 'error')
  })

  it('maps a low_accuracy result to GPS_LOW_ACCURACY', async () => {
    geoRequiredSetup()
    evaluateGeofence.mockReturnValue({ ok: false, reason: 'low_accuracy', distance: 40 })
    const notify = vi.fn()
    const c = setup()
    await c.loadToday('EMP-1')
    await c.checkIn('EMP-1', notify)
    expect(c.buttonState.value).toBe(CHECKIN_STATES.GPS_LOW_ACCURACY)
    expect(c.lastError.value).toBe('Tín hiệu GPS yếu, hãy thử ra chỗ thoáng hơn')
  })

  it('maps a non-geofence getPosition rejection to GPS_LOW_ACCURACY', async () => {
    useGeolocation.mockReturnValue({
      getPosition: vi.fn().mockRejectedValue(new Error('permission denied')),
    })
    fetchTodayStatus.mockResolvedValue({
      button_state: CHECKIN_STATES.CAN_CHECK_IN,
      geo: { require_geolocation: true, work_location: { name: 'HQ' } },
    })
    const notify = vi.fn()
    const c = setup()
    await c.loadToday('EMP-1')
    await c.checkIn('EMP-1', notify)
    expect(c.buttonState.value).toBe(CHECKIN_STATES.GPS_LOW_ACCURACY)
  })
})

describe('useCheckIn — offline queue fallback', () => {
  it('enqueues and switches to PENDING_SYNC when offline (navigator.onLine false)', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    fetchTodayStatus.mockResolvedValue({
      button_state: CHECKIN_STATES.CAN_CHECK_IN,
      geo: { require_geolocation: false },
    })
    mobileCheckin.mockRejectedValue(new Error('whatever'))
    const notify = vi.fn()
    const c = setup()
    await c.loadToday('EMP-1')

    const res = await c.checkIn('EMP-1', notify)
    expect(res).toBeNull()
    expect(enqueueCheckin).toHaveBeenCalledTimes(1)
    expect(enqueueCheckin.mock.calls[0][0].payload.employee).toBe('EMP-1')
    expect(c.buttonState.value).toBe(CHECKIN_STATES.PENDING_SYNC)
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('Không có mạng'), 'info')
  })

  it('enqueues when the error is a recognised network error', async () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    fetchTodayStatus.mockResolvedValue({
      button_state: CHECKIN_STATES.CAN_CHECK_IN,
      geo: { require_geolocation: false },
    })
    mobileCheckin.mockRejectedValue(new Error('Failed to fetch'))
    const notify = vi.fn()
    const c = setup()
    await c.loadToday('EMP-1')
    await c.checkIn('EMP-1', notify)
    expect(enqueueCheckin).toHaveBeenCalledTimes(1)
    expect(c.buttonState.value).toBe(CHECKIN_STATES.PENDING_SYNC)
  })

  it('does NOT enqueue on a non-network server error', async () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    fetchTodayStatus.mockResolvedValue({
      button_state: CHECKIN_STATES.CAN_CHECK_IN,
      geo: { require_geolocation: false },
    })
    mobileCheckin.mockRejectedValue(new Error('Shift not configured'))
    const notify = vi.fn()
    const c = setup()
    await c.loadToday('EMP-1')
    const res = await c.checkIn('EMP-1', notify)
    expect(res).toBeNull()
    expect(enqueueCheckin).not.toHaveBeenCalled()
    expect(c.lastError.value).toBe('Shift not configured')
    expect(notify).toHaveBeenCalledWith('Shift not configured', 'error')
  })
})

describe('useCheckIn — syncQueue', () => {
  it('flushes the offline queue and notifies completed/rejected records', async () => {
    runSync.mockImplementation(async (cb) => {
      cb({ state: 'completed' })
      cb({ state: 'rejected', last_error: 'stale' })
    })
    getAll.mockResolvedValue([{ state: 'pending' }])
    const notify = vi.fn()
    const c = setup()
    await c.syncQueue(notify)
    expect(runSync).toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith('Đã đồng bộ lượt chấm công đang chờ', 'success')
    expect(notify).toHaveBeenCalledWith('stale', 'error')
    expect(c.pendingCount.value).toBe(1)
  })

  it('swallows runSync rejections (best-effort)', async () => {
    runSync.mockRejectedValue(new Error('idb locked'))
    const c = setup()
    await expect(c.syncQueue()).resolves.toBeUndefined()
  })
})

describe('useCheckIn — read-only data loaders', () => {
  it('loadMonthlySummary passes through and returns null on error', async () => {
    fetchMyMonthlySummary.mockResolvedValue({ total: 22 })
    const c = setup()
    expect(await c.loadMonthlySummary('EMP-1', '2026-06')).toEqual({ total: 22 })
    fetchMyMonthlySummary.mockRejectedValue(new Error('x'))
    expect(await c.loadMonthlySummary('EMP-1', '2026-06')).toBeNull()
  })

  it('loadMyLogs passes through and returns [] on error/null', async () => {
    fetchMyLogs.mockResolvedValue([{ id: 1 }])
    const c = setup()
    expect(await c.loadMyLogs('EMP-1', 'a', 'b')).toEqual([{ id: 1 }])
    fetchMyLogs.mockResolvedValue(null)
    expect(await c.loadMyLogs('EMP-1', 'a', 'b')).toEqual([])
    fetchMyLogs.mockRejectedValue(new Error('x'))
    expect(await c.loadMyLogs('EMP-1', 'a', 'b')).toEqual([])
  })
})
