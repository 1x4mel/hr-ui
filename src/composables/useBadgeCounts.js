/**
 * useBadgeCounts — cross-cutting badge counts (plan v5 §6.5).
 *
 * Singleton composable that exposes a small set of live badge numbers used by
 * the shell (HrAppLayout): the pending-approval count for Line Managers, and a
 * placeholder hook for unread notifications / exceptions (Phase 3+).
 *
 * The pending-approval count is sourced from `useApprovals` (which reads
 * `approval.get_pending_approvals`) and refreshed:
 *  - on demand via `refresh()`
 *  - after a successful approve/reject/bulk (handled inside useApprovals).
 *
 * Degrades gracefully: if the backend is not shipped yet, the count stays 0 and
 * no badge renders.
 */
import { computed } from 'vue'
import { useHrAuth } from './useHrAuth.js'
import { useApprovals } from './useApprovals.js'
import { useNotification } from './useNotification.js'

// Singleton refresh token so multiple callers don't trigger concurrent loads.
let _inflight = null

export function useBadgeCounts() {
  const { user, isManager, isAdmin } = useHrAuth()
  const { totalCount, load } = useApprovals()
  const { unreadCount: notifUnread, load: loadNotifications } = useNotification()

  /** Only managers (and admins) get an approval-inbox badge. */
  const pendingApprovalCount = computed(() =>
    (isManager.value || isAdmin.value) ? totalCount.value : 0,
  )

  /** Unread notification count — every logged-in user has a notification inbox. */
  const unreadNotificationCount = computed(() => notifUnread.value || 0)

  /**
   * Refresh the pending-approval count. Safe to call from many places — the
   * first concurrent caller wins and the others await the same promise.
   * Also touches the notification inbox so the bell stays fresh.
   */
  async function refresh() {
    // Notification inbox is universal (no role gate).
    loadNotifications({ force: true }).catch(() => {})
    if (!(isManager.value || isAdmin.value) || !user.value) return
    if (_inflight) return _inflight
    _inflight = load({ approver: user.value })
      .catch(() => { /* backend not shipped yet — keep count at 0 */ })
      .finally(() => { _inflight = null })
    return _inflight
  }

  return {
    pendingApprovalCount,
    unreadNotificationCount,
    refresh,
  }
}
