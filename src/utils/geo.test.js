import { describe, it, expect } from 'vitest'
import { haversineMeters, evaluateGeofence, geofenceReasonState } from './geo.js'

describe('haversineMeters', () => {
  it('returns null on missing or non-numeric coords', () => {
    expect(haversineMeters(null, 1, 1, 1)).toBeNull()
    expect(haversineMeters(1, undefined, 1, 1)).toBeNull()
    expect(haversineMeters('x', 1, 1, 1)).toBeNull()
  })
  it('returns ~0 for identical points', () => {
    expect(haversineMeters(10.77, 106.7, 10.77, 106.7)).toBeCloseTo(0, 5)
  })
  it('matches a known distance (HCM ~1 deg lat ≈ 111km)', () => {
    const d = haversineMeters(10, 106, 11, 106)
    // 1 degree latitude ≈ 110.574 km
    expect(d).toBeGreaterThan(110000)
    expect(d).toBeLessThan(111500)
  })
  it('is symmetric', () => {
    const ab = haversineMeters(10.5, 106.2, 10.8, 106.9)
    const ba = haversineMeters(10.8, 106.9, 10.5, 106.2)
    expect(ab).toBeCloseTo(ba, 3)
  })
})

describe('evaluateGeofence', () => {
  const HQ = { latitude: 10.77, longitude: 106.7, allowed_radius_meters: 50 }

  it('accepts when no geofence configured', () => {
    const r = evaluateGeofence({ latitude: 0, longitude: 0, accuracy: 5 }, null)
    expect(r.ok).toBe(true)
    expect(r.reason).toBe('no_geofence')
    expect(r.distance).toBeNull()
  })

  it('accepts when location lacks coords', () => {
    const r = evaluateGeofence({ latitude: 10.77, longitude: 106.7, accuracy: 5 }, { latitude: null, longitude: null })
    expect(r.ok).toBe(true)
    expect(r.reason).toBe('no_geofence')
  })

  it('rejects low accuracy (accuracy >= radius)', () => {
    const r = evaluateGeofence({ latitude: 10.77, longitude: 106.7, accuracy: 60 }, HQ)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('low_accuracy')
  })

  it('accepts inside geofence (distance + accuracy <= radius)', () => {
    // Same coords as HQ → distance 0; small accuracy → within radius
    const r = evaluateGeofence({ latitude: 10.77, longitude: 106.7, accuracy: 10 }, HQ)
    expect(r.ok).toBe(true)
    expect(r.reason).toBe('inside')
    expect(r.distance).toBeLessThan(1)
  })

  it('rejects outside geofence', () => {
    // ~1 degree away → far outside a 50m radius, tight accuracy
    const r = evaluateGeofence({ latitude: 11.77, longitude: 106.7, accuracy: 5 }, HQ)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('outside')
    expect(r.distance).toBeGreaterThan(100000)
  })

  it('falls back to default GPS_CONFIG.GEOFENCE_RADIUS when radius missing', () => {
    const loc = { latitude: 10.77, longitude: 106.7 }
    const r = evaluateGeofence({ latitude: 10.77, longitude: 106.7, accuracy: 5 }, loc)
    expect(r.ok).toBe(true)
    expect(r.reason).toBe('inside')
  })
})

describe('geofenceReasonState', () => {
  it('maps reasons to CHECKIN_STATES', () => {
    expect(geofenceReasonState('low_accuracy')).toBe('GPS_LOW_ACCURACY')
    expect(geofenceReasonState('outside')).toBe('OUTSIDE_GEOFENCE')
    expect(geofenceReasonState('no_position')).toBe('OUTSIDE_GEOFENCE')
  })
  it('returns null for acceptable / unknown reasons', () => {
    expect(geofenceReasonState('inside')).toBeNull()
    expect(geofenceReasonState('no_geofence')).toBeNull()
    expect(geofenceReasonState('???')).toBeNull()
  })
})
