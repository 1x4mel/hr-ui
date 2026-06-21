/**
 * useNotification — VN Notification inbox (plan v5 §10.9 / §14 / doctype-design §25).
 *
 * Singleton composable that fronts the notification endpoints:
 *   - get_notifications  → list (most recent first)
 *   - mark_read          → mark one notification read
 *   - mark_all_read      → mark every unread notification of the caller read
 *
 * Exposes a live `unreadCount` consumed by the shell badge (NotificationBell +
 * useBadgeCounts). The unread count is derived from the loaded rows so it is
 * always consistent with what the dropdown shows.
 *
 * Realtime (plan v5 §14): the personal channel `hr-portal:{employee_id}` is
 * subscribed on demand; an incoming event triggers a soft reload so the badge +
 * list refresh without a manual pull. Falls back to nothing if Socket.IO is not
 * connected / the channel has no employee id (non-employee users).
 *
 * Degrades gracefully: if the gege_hr notification backend is not shipped yet,
 * the list stays empty and `unavailable` becomes true — the bell renders a
 * friendly state instead of erroring.
 */
import { ref, computed } from 'vue'
import {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../api/index.js'
import { useRealtime } from './useRealtime.js'

// ── Singleton state ────────────────────────────────────────────────────────
const notifications = ref([])
const loading = ref(false)
const error = ref('')
const unavailable = ref(false)   // backend not shipped / not permitted
let lastFetched = 0
let _inflight = null

const CACHE_TTL = 30 * 1000 // 30s — notifications should feel fresh in the shell

// Realtime bookkeeping (single subscription for the whole shell).
let _rtBound = null     // { employeeId, channel, handler }
const realtime = useRealtime()

function isTruthyRead(v) {
  if (v === true || v === 1 || v === '1') return true
  return false
}

/**
 * Normalise whatever the backend returns into an array of notification rows.
 * Accepts: [] | { notifications: [] } | { message: [...] } | { data: [...] }.
 */
function normalizeRows(payload) {
  if (!payload) return []
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload.notifications)) return payload.notifications
  if (Array.isArray(payload.data)) return payload.data
  if (Array.isArray(payload.message)) return payload.message
  return []
}

const unreadCount = ref(0)

function recomputeUnread() {
  unreadCount.value = notifications.value.reduce(
    (n, row) => (isTruthyRead(row.read) ? n : n + 1),
    0,
  )
}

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

export function useNotification() {
  /**
   * Load the notification list. Concurrent callers share the same promise.
   * @param {object} opts { force?: boolean, limit?: number }
   */
  async function load({ force = false, limit = 50 } = {}) {
    const now = Date.now()
    if (!force && _inflight) return _inflight
    if (!force && lastFetched && (now - lastFetched) < CACHE_TTL && notifications.value.length >= 0 && !error.value) {
      // served from cache — still ok
    }
    loading.value = true
    error.value = ''
    _inflight = fetchNotifications({ unreadOnly: false, limit, offset: 0 })
      .then((payload) => {
        notifications.value = normalizeRows(payload)
        unavailable.value = false
        lastFetched = Date.now()
        recomputeUnread()
        return notifications.value
      })
      .catch((err) => {
        if (looksUnavailable(err)) {
          // Backend not shipped yet — keep the bell quiet, no scary error.
          unavailable.value = true
          notifications.value = []
          unreadCount.value = 0
          return []
        }
        error.value = String(err && err.message ? err.message : err)
        return []
      })
      .finally(() => {
        loading.value = false
        _inflight = null
      })
    return _inflight
  }

  /**
   * Mark a single notification read. Optimistic: flip the row locally first,
   * roll back on failure.
   */
  async function markRead(name) {
    if (!name) return
    const row = notifications.value.find((n) => n.name === name)
    const prev = row ? { read: row.read, read_at: row.read_at } : null
    if (row && !isTruthyRead(row.read)) {
      row.read = 1
      row.read_at = new Date().toISOString()
      recomputeUnread()
    }
    try {
      await markNotificationRead(name)
    } catch (err) {
      if (row && prev) {
        row.read = prev.read
        row.read_at = prev.read_at
        recomputeUnread()
      }
      throw err
    }
  }

  /**
   * Mark every unread notification read. Optimistic bulk flip, then confirm.
   */
  async function markAllRead() {
    const flipped = notifications.value.filter((n) => !isTruthyRead(n.read))
    if (!flipped.length) return
    flipped.forEach((n) => {
      n.read = 1
      n.read_at = new Date().toISOString()
    })
    recomputeUnread()
    try {
      await markAllNotificationsRead()
    } catch (err) {
      // Refresh from server to reconcile on failure.
      await load({ force: true })
      throw err
    }
  }

  /**
   * Subscribe to the personal realtime channel for live badge refreshes.
   * Idempotent — re-subscribing for a new employee id rebinds cleanly.
   * @param {string} employeeId  the Employee `.name` (omit/empty → no-op)
   */
  function subscribeRealtime(employeeId) {
    const id = employeeId || ''
    // Already bound to the same channel → nothing to do.
    if (_rtBound && _rtBound.employeeId === id) return
    // Rebind to a new channel.
    if (_rtBound) unsubscribeRealtime()
    if (!id) return
    const channel = `hr-portal:${id}`
    const handler = () => {
      // Soft reload on any personal event (check-in, leave, OT, payroll...).
      load({ force: true }).catch(() => {})
    }
    realtime.on(channel, handler)
    _rtBound = { employeeId: id, channel, handler }
  }

  /** Detach the realtime subscription (e.g. on logout). */
  function unsubscribeRealtime() {
    if (!_rtBound) return
    try {
      realtime.off(_rtBound.channel, _rtBound.handler)
    } catch (_) { /* socket may already be gone */ }
    _rtBound = null
  }

  /** Reset to pristine state (used by the auth layer on logout). */
  function reset() {
    unsubscribeRealtime()
    notifications.value = []
    unreadCount.value = 0
    loading.value = false
    error.value = ''
    unavailable.value = false
    lastFetched = 0
    _inflight = null
  }

  const hasAny = computed(() => notifications.value.length > 0)

  return {
    notifications,
    unreadCount,
    loading,
    error,
    unavailable,
    hasAny,
    load,
    markRead,
    markAllRead,
    subscribeRealtime,
    unsubscribeRealtime,
    reset,
  }
}
