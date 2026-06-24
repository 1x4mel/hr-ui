/**
 * useLeaveCalendar — VN Leave Calendar Cache front (plan v5 §11.3 / doctype-design §29).
 *
 * Singleton composable that fronts the gege_hr calendar endpoints:
 *   - get_leave_calendar       → serve fresh cache else build live
 *   - build_leave_calendar     → force a rebuild (HR)
 *   - invalidate_leave_calendar→ drop a cache row (HR)
 *
 * The month grid view renders Approved leave applications overlapping the
 * selected (company, year, month) scope. Degrades gracefully: if the gege_hr
 * calendar backend / VN Leave Calendar Cache DocType is not shipped yet
 * (404 / permission / not installed), `unavailable` becomes true and the view
 * renders a friendly "tính năng chưa khả dụng" state (mirroring useAudit /
 * useHandover / useBlackout / useDevice).
 */
import { ref } from 'vue'
import {
  getLeaveCalendar,
  invalidateLeaveCalendar,
} from '../api/index.js'

// ── Singleton state ────────────────────────────────────────────────────────
const rows = ref([])              // leave applications overlapping the month
const generatedAt = ref('')       // backend cache build timestamp
const fromCache = ref(false)      // whether last read hit the cache
const cacheKey = ref('')
const loading = ref(false)
const refreshing = ref(false)     // force rebuild / invalidate in flight
const error = ref('')
const unavailable = ref(false)    // backend not shipped / not permitted

/** Friendly network/permission detection → "backend not shipped yet". */
function looksUnavailable(err) {
  const m = String(err && err.message ? err.message : err).toLowerCase()
  return (
    m.includes('not found') ||
    m.includes('does not exist') ||
    m.includes('not exist') ||
    m.includes('permission') ||
    m.includes('forbidden') ||
    m.includes('not installed') ||
    m.includes('chưa được cài đặt') ||
    m.includes('404') ||
    m.includes('403')
  )
}

function friendly(msg, fallback) {
  return (msg && String(msg).replace(/<[^>]*>/g, '').slice(0, 300)) || fallback
}

/** Normalise a `data` payload (array / {message:[...]} / {data:[...]}) into rows. */
function normalizeData(payload) {
  if (!payload) return []
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload.message)) return payload.message
  if (Array.isArray(payload.data)) return payload.data
  return []
}

/**
 * Read the calendar for a scope. Defaults to current local month when year /
 * month are omitted. `forceRefresh=true` bypasses the cache (builds live).
 * Returns the normalised rows array.
 */
export function useLeaveCalendar() {
  async function load({ company = '', year = '', month = '', branch = '', department = '', forceRefresh = false } = {}) {
    loading.value = true
    error.value = ''
    try {
      const res = await getLeaveCalendar({ company, year, month, branch, department, forceRefresh })
      const data = (res && typeof res === 'object') ? res : {}
      rows.value = normalizeData(data.data)
      generatedAt.value = data.generated_at || ''
      fromCache.value = !!data.from_cache
      cacheKey.value = data.cache_key || ''
      unavailable.value = false
      return rows.value
    } catch (err) {
      if (looksUnavailable(err)) {
        unavailable.value = true
        rows.value = []
      } else {
        error.value = friendly(err && err.message, 'Không tải được lịch nghỉ phép.')
      }
      return []
    } finally {
      loading.value = false
    }
  }

  /** Drop the cache row then reload the scope (live rebuild). */
  async function refresh({ company = '', year = '', month = '', branch = '', department = '' } = {}) {
    refreshing.value = true
    try {
      await invalidateLeaveCalendar({ company, year, month, branch, department })
      await load({ company, year, month, branch, department, forceRefresh: true })
    } catch (err) {
      if (!looksUnavailable(err)) {
        error.value = friendly(err && err.message, 'Không làm mới được lịch nghỉ phép.')
      }
    } finally {
      refreshing.value = false
    }
  }

  function reset() {
    rows.value = []
    generatedAt.value = ''
    fromCache.value = false
    cacheKey.value = ''
    error.value = ''
    unavailable.value = false
  }

  return {
    // state
    rows,
    generatedAt,
    fromCache,
    cacheKey,
    loading,
    refreshing,
    error,
    unavailable,
    // actions
    load,
    refresh,
    reset,
  }
}
