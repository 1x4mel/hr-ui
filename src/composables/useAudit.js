/**
 * useAudit — VN Audit Event trail viewer (plan v5 §13.5 / doctype-design §26).
 *
 * Singleton composable that fronts the gege_hr audit endpoints:
 *   - audit_events     → filtered list of audit rows (HR/System read-only)
 *   - audit_categories → coarse category → types map for the filter UI
 *
 * Degrades gracefully: if the gege_hr audit backend / VN Audit Event DocType
 * is not shipped yet (404 / "does not exist" / permission), the list stays
 * empty and `unavailable` becomes true — HrAuditView renders a friendly
 * "tính năng chưa khả dụng" state instead of erroring (mirroring useDevice /
 * useNotification).
 */
import { ref } from 'vue'
import { fetchAuditEvents, fetchAuditCategories } from '../api/index.js'

// ── Singleton state ────────────────────────────────────────────────────────
const events = ref([])
const loading = ref(false)
const error = ref('')
const unavailable = ref(false)        // backend not shipped / not permitted

const categories = ref({})            // { category: [types...] }
const allTypes = ref([])
const categoriesLoading = ref(false)
const categoriesUnavailable = ref(false)

/** Friendly network/permission detection → "backend not shipped yet". */
function looksUnavailable(err) {
  const m = String(err && err.message ? err.message : err).toLowerCase()
  return (
    m.includes('not found') ||
    m.includes('does not exist') ||
    m.includes('not exist') ||
    m.includes('permission') ||
    m.includes('forbidden') ||
    m.includes('404') ||
    m.includes('403')
  )
}

function friendly(msg, fallback) {
  return (msg && String(msg).replace(/<[^>]*>/g, '').slice(0, 300)) || fallback
}

/** Normalise an audit_events payload into an array of rows. */
function normalizeRows(payload) {
  if (!payload) return []
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload.message)) return payload.message
  if (Array.isArray(payload.data)) return payload.data
  return []
}

/** Normalise an audit_categories payload. */
function normalizeCategories(payload) {
  const obj = payload && typeof payload === 'object' ? payload : {}
  const inner = obj.message && typeof obj.message === 'object' ? obj.message : obj
  return {
    categories: (inner && inner.categories) || {},
    types: Array.isArray(inner && inner.types) ? inner.types : [],
  }
}

export function useAudit() {
  async function loadEvents(filters = {}) {
    loading.value = true
    error.value = ''
    try {
      const rows = normalizeRows(await fetchAuditEvents(filters))
      events.value = rows
      unavailable.value = false
      return rows
    } catch (err) {
      if (looksUnavailable(err)) {
        unavailable.value = true
        events.value = []
      } else {
        error.value = friendly(err && err.message, 'Không tải được nhật ký kiểm toán.')
      }
      return []
    } finally {
      loading.value = false
    }
  }

  async function loadCategories() {
    categoriesLoading.value = true
    try {
      const { categories: cats, types } = normalizeCategories(await fetchAuditCategories())
      categories.value = cats
      allTypes.value = types
      categoriesUnavailable.value = false
    } catch (err) {
      if (looksUnavailable(err)) {
        categoriesUnavailable.value = true
      }
      categories.value = {}
      allTypes.value = []
    } finally {
      categoriesLoading.value = false
    }
  }

  return {
    // state
    events,
    loading,
    error,
    unavailable,
    categories,
    allTypes,
    categoriesLoading,
    categoriesUnavailable,
    // actions
    loadEvents,
    loadCategories,
  }
}
