/**
 * useGeolocation — thin wrapper around navigator.geolocation (plan v5 §8.5).
 *
 * Exposes reactive position state + a single `getPosition()` promise that
 * resolves with { latitude, longitude, accuracy } using the GPS_CONFIG
 * timeout / maxAge settings. Singleton module-level state so all check-in UI
 * shares one position read.
 */
import { ref, readonly } from 'vue'
import { GPS_CONFIG } from '../utils/constants.js'

const position = ref(null)        // { latitude, longitude, accuracy, timestamp }
const status = ref('idle')        // idle | locating | ready | error
const error = ref('')             // human-readable error
const supported = typeof navigator !== 'undefined' && !!navigator.geolocation

let _watchId = null

function mapGeolocationError(err) {
  if (!err) return 'Không lấy được vị trí'
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return 'Bạn đã từ chối quyền truy cập vị trí'
    case err.POSITION_UNAVAILABLE:
      return 'Không xác định được vị trí'
    case err.TIMEOUT:
      return 'Hết thời gian lấy vị trí GPS'
    default:
      return 'Lỗi GPS không xác định'
  }
}

function setPosition(pos) {
  position.value = {
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
    accuracy: pos.coords.accuracy,
    timestamp: pos.timestamp,
  }
  status.value = 'ready'
  error.value = ''
}

/**
 * Resolve a fresh geolocation fix as a promise.
 * @param {object} [opts] override GPS_CONFIG
 * @returns {Promise<{latitude:number, longitude:number, accuracy:number}>}
 */
export function useGeolocation() {
  function startWatch() {
    if (!supported || _watchId != null) return
    _watchId = navigator.geolocation.watchPosition(setPosition, (err) => {
      status.value = 'error'
      error.value = mapGeolocationError(err)
    }, {
      enableHighAccuracy: true,
      maximumAge: GPS_CONFIG.MAX_AGE,
      timeout: GPS_CONFIG.TIMEOUT,
    })
  }

  function stopWatch() {
    if (_watchId != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(_watchId)
      _watchId = null
    }
  }

  function getPosition(opts = {}) {
    return new Promise((resolve, reject) => {
      if (!supported) {
        status.value = 'error'
        error.value = 'Thiết bị không hỗ trợ GPS'
        reject(new Error('Geolocation not supported'))
        return
      }
      status.value = 'locating'
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setPosition(pos)
          resolve(position.value)
        },
        (err) => {
          status.value = 'error'
          error.value = mapGeolocationError(err)
          reject(new Error(error.value))
        },
        {
          enableHighAccuracy: true,
          maximumAge: opts.maxAge ?? GPS_CONFIG.MAX_AGE,
          timeout: opts.timeout ?? GPS_CONFIG.TIMEOUT,
        }
      )
    })
  }

  return {
    position: readonly(position),
    status: readonly(status),
    error: readonly(error),
    supported,
    startWatch,
    stopWatch,
    getPosition,
  }
}
