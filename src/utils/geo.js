/**
 * Geo helpers for mobile check-in (plan v5 §19.2 GPS anti-spoofing).
 *
 * Geofence acceptance rule (authoritative):
 *   accuracy < GEOFENCE_RADIUS            → GPS trustworthy enough to test position
 *   (distance + accuracy) ≤ radius        → employee is within the allowed zone
 *
 * If accuracy ≥ radius the device cannot reliably place the employee inside the
 * zone, so the check-in is rejected with state GPS_LOW_ACCURACY (not OUTSIDE).
 */

import { GPS_CONFIG } from './constants.js'

const EARTH_RADIUS_M = 6371000

function toRad(deg) {
  return (deg * Math.PI) / 180
}

/** Great-circle distance between two lat/lng points, in meters (Haversine). */
export function haversineMeters(lat1, lng1, lat2, lng2) {
  if (
    lat1 == null || lng1 == null || lat2 == null || lng2 == null ||
    Number.isNaN(+lat1) || Number.isNaN(+lng1) || Number.isNaN(+lat2) || Number.isNaN(+lng2)
  ) {
    return null
  }
  const dLat = toRad(+lat2 - +lat1)
  const dLng = toRad(+lng2 - +lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(+lat1)) * Math.cos(toRad(+lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return EARTH_RADIUS_M * c
}

/**
 * Evaluate a check-in position against a work-location geofence.
 * @param {object} pos       { latitude, longitude, accuracy }
 * @param {object} location  { latitude, longitude, allowed_radius_meters }
 * @returns {{ ok: boolean, distance: number|null, accuracy: number|null, reason: string }}
 */
export function evaluateGeofence(pos, location) {
  const radius = (location && location.allowed_radius_meters) || GPS_CONFIG.GEOFENCE_RADIUS
  const accuracy = pos && pos.accuracy != null ? +pos.accuracy : null

  if (!location || location.latitude == null || location.longitude == null) {
    // No geofence configured → GPS not required, accept.
    return { ok: true, distance: null, accuracy, reason: 'no_geofence' }
  }

  const distance = haversineMeters(
    pos.latitude, pos.longitude, location.latitude, location.longitude
  )

  if (accuracy != null && accuracy >= radius) {
    return { ok: false, distance, accuracy, reason: 'low_accuracy' }
  }
  if (distance == null) {
    return { ok: false, distance, accuracy, reason: 'no_position' }
  }
  const within = distance + (accuracy || 0)
  if (within <= radius) {
    return { ok: true, distance, accuracy, reason: 'inside' }
  }
  return { ok: false, distance, accuracy, reason: 'outside' }
}

/** Human label for a geofence reason → maps onto the CHECKIN_STATES. */
export function geofenceReasonState(reason) {
  switch (reason) {
    case 'low_accuracy':
      return 'GPS_LOW_ACCURACY'
    case 'outside':
    case 'no_position':
      return 'OUTSIDE_GEOFENCE'
    default:
      return null
  }
}
