/**
 * useHrRealtime — view-scoped HR realtime channel helper (plan v5 §14).
 *
 * The personal notification channel `hr-portal:{employee_id}` is wired in
 * `useNotification` (shell level). This composable covers the remaining
 * domain channels so the relevant views refresh live without a manual pull:
 *
 *   - approvals:{manager_id}  → new leave/OT/correction/advance request
 *   - team:{manager_id}       → team check-in/out updates
 *   - payroll:{company}       → payroll period status changes
 *
 * Each helper subscribes a custom Socket.IO event on mount and detaches on
 * unmount. Pass a stable identity key (the manager Employee `.name`, or the
 * company name) + an event handler. If the key is empty (e.g. a non-employee
 * admin) the subscription is a no-op, so callers don't need to pre-gate.
 *
 * The underlying socket lives in `useRealtime`; if Socket.IO is not connected,
 * `on()`/`off()` simply register listeners that fire whenever the server emits
 * — same graceful behaviour as the notification channel.
 */
import { onMounted, onUnmounted } from 'vue'
import { useRealtime } from './useRealtime.js'

/**
 * Channel name builders. Exported so callers (e.g. the shell) can build a
 * channel key directly without the lifecycle wrapper.
 */
export const HR_CHANNELS = {
  personal: (employeeId) => (employeeId ? `hr-portal:${employeeId}` : ''),
  approvals: (managerId) => (managerId ? `approvals:${managerId}` : ''),
  team: (managerId) => (managerId ? `team:${managerId}` : ''),
  payroll: (company) => (company ? `payroll:${company}` : ''),
}

export function useHrRealtime() {
  const realtime = useRealtime()
  let _bound = [] // [{ channel, handler }]

  function _bind(channel, handler) {
    if (!channel || typeof handler !== 'function') return
    realtime.on(channel, handler)
    _bound.push({ channel, handler })
  }

  function _cleanup() {
    for (const { channel, handler } of _bound) {
      try { realtime.off(channel, handler) } catch (_) { /* socket may be gone */ }
    }
    _bound = []
  }

  /**
   * Approvals inbox channel — fires when a new request lands for a Line
   * Manager. `managerId` = the manager's Employee `.name`.
   */
  function onApprovals(managerId, handler) {
    onMounted(() => _bind(HR_CHANNELS.approvals(managerId), handler))
  }

  /**
   * Team roster channel — fires on team check-in/out updates.
   * `managerId` = the manager's Employee `.name`.
   */
  function onTeam(managerId, handler) {
    onMounted(() => _bind(HR_CHANNELS.team(managerId), handler))
  }

  /**
   * Payroll period channel — fires on period status changes (calculate,
   * approve, publish...). `company` = the Employee/Period company name.
   */
  function onPayroll(company, handler) {
    onMounted(() => _bind(HR_CHANNELS.payroll(company), handler))
  }

  onUnmounted(_cleanup)

  return { onApprovals, onTeam, onPayroll }
}
