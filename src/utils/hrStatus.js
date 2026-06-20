/**
 * HR status → Tailwind class mapping (semantic colors per plan v5 §2.4).
 * Mirrors the shape of trader-ui's format.statusBadge() so the copied
 * StatusBadge.vue works unchanged (it calls hrStatusBadge(status)).
 *
 * Semantic palette:
 *   On-time / approved  → emerald
 *   Warning / pending   → amber
 *   Danger / rejected   → red
 *   Info / OT           → sky
 *   Leave               → violet
 *   Neutral / upcoming  → gray
 */
export function hrStatusBadge(status) {
  if (!status) return 'bg-gray-500/20 text-gray-400'

  const s = String(status).toLowerCase()

  // On-time / approved (emerald)
  if (['on time', 'ontime', 'approved', 'paid', 'present', 'completed', 'checked_in', 'checked_out', 'calculated', 'published', 'resolved'].includes(s)) {
    return 'bg-emerald-500/20 text-emerald-400'
  }
  // Danger / absent / rejected (red)
  if (['absent', 'rejected', 'error', 'failed', 'invalid', 'locked', 'overdue', 'critical', 'cancelled', 'blocked'].includes(s)) {
    return 'bg-red-500/20 text-red-400'
  }
  // Warning / late / pending (amber)
  if (['late', 'early leave', 'pending', 'need review', 'missing', 'in progress', 'draft', 'escalated', 'queued', 'processing'].includes(s)) {
    return 'bg-amber-500/20 text-amber-400 border-amber-500/30'
  }
  // Info / OT (sky)
  if (['overtime', 'ot', 'info', 'syncing', 'synced', 'running'].includes(s)) {
    return 'bg-sky-500/20 text-sky-400'
  }
  // Leave (violet)
  if (['leave', 'on leave', 'vacation', 'holiday'].includes(s)) {
    return 'bg-violet-500/20 text-violet-400'
  }
  // Neutral / upcoming / scheduled (gray)
  return 'bg-gray-500/20 text-gray-400'
}

/** Shift-instance status → badge classes (admin grids). */
export function shiftStatusBadge(status) {
  return hrStatusBadge(status)
}

/**
 * Derive a human-readable status string for a Work Session / attendance row
 * (plan v5 Work Session fields). Priority: absent → leave → need-review →
 * missing logs → late/early-leave → on-time. The returned string maps to the
 * semantic palette above via hrStatusBadge().
 *
 * @param {object} row  a my_logs Work Session row
 * @returns {string}    display status label
 */
export function attendanceRowStatus(row) {
  if (!row) return ''
  if (row.absent) return 'Absent'
  if (row.has_leave) return 'Leave'
  if (row.need_review) return 'Need Review'
  if (row.missing_checkin || row.missing_checkout) return 'Missing'
  if ((row.late_minutes ?? 0) > 0 || (row.early_leave_minutes ?? 0) > 0) return 'Late'
  if ((row.regular_hours ?? 0) > 0 || (row.total_actual_hours ?? 0) > 0) return 'On Time'
  return ''
}

/** Approval workflow state → badge classes. */
export function approvalStateBadge(state) {
  if (!state) return 'bg-gray-500/20 text-gray-400'
  const s = String(state).toLowerCase()
  if (s.includes('approved')) return 'bg-emerald-500/20 text-emerald-400'
  if (s.includes('reject')) return 'bg-red-500/20 text-red-400'
  if (s.includes('pending') || s.includes('draft')) return 'bg-amber-500/20 text-amber-400 border-amber-500/30'
  if (s.includes('cancel')) return 'bg-gray-500/20 text-gray-400'
  return 'bg-sky-500/20 text-sky-400'
}
