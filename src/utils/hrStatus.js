import {
  DEVICE_TYPE_LABELS,
  DEVICE_SYNC_METHOD_LABELS,
} from './constants.js'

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

/**
 * Human label for a VN Overtime Request `overtime_type` (doctype-design §13).
 * Select options: Pre-shift \ Post-shift \ Holiday \ Custom.
 */
export function otTypeLabel(type) {
  const t = String(type || '').toLowerCase()
  if (t === 'pre-shift' || t === 'pre shift') return 'Trước ca'
  if (t === 'post-shift' || t === 'post shift') return 'Sau ca'
  if (t === 'holiday') return 'Ngày lễ'
  if (t === 'custom') return 'Tùy chỉnh'
  return type || 'OT'
}

/** Normalise a workflow_state / status string from an OT request row. */
export function otRequestStatus(req) {
  return req.workflow_state || req.status || req.vn_workflow_state || ''
}

/** Whether a Draft/Pending OT request can still be cancelled outright. */
export function otIsCancellable(req) {
  const s = String(otRequestStatus(req)).toLowerCase()
  return s === 'draft' || s.includes('pending') || s === 'open'
}

// ---------------------------------------------------------------------------
// Correction Request helpers (doctype-design §12).
// ---------------------------------------------------------------------------

/**
 * Human label for a VN Attendance Correction Request `correction_type`
 * (doctype-design §12). Select options: Missing IN \ Missing OUT \ Wrong Time \
 * Remote Work \ Business Trip \ Device Error \ Manual Correction.
 */
export function correctionTypeLabel(type) {
  const t = String(type || '').toLowerCase()
  if (t === 'missing in') return 'Thiếu giờ vào'
  if (t === 'missing out') return 'Thiếu giờ ra'
  if (t === 'wrong time') return 'Sai giờ'
  if (t === 'remote work') return 'Làm từ xa'
  if (t === 'business trip') return 'Công tác'
  if (t === 'device error') return 'Lỗi thiết bị'
  if (t === 'manual correction') return 'Điều chỉnh thủ công'
  return type || 'Điều chỉnh'
}

/** Correction request type options for the form (value → Vietnamese label). */
export const CORRECTION_TYPE_OPTIONS = [
  { value: 'Missing IN', label: 'Thiếu giờ vào' },
  { value: 'Missing OUT', label: 'Thiếu giờ ra' },
  { value: 'Wrong Time', label: 'Sai giờ' },
  { value: 'Remote Work', label: 'Làm từ xa' },
  { value: 'Business Trip', label: 'Công tác' },
  { value: 'Device Error', label: 'Lỗi thiết bị' },
  { value: 'Manual Correction', label: 'Điều chỉnh thủ công' },
]

/** Normalise the workflow_state / status string from a correction request row. */
export function correctionStatus(req) {
  return req.workflow_state || req.status || ''
}

/** Whether a Draft/Pending correction request can still be cancelled outright. */
export function correctionIsCancellable(req) {
  const s = String(correctionStatus(req)).toLowerCase()
  return s === 'draft' || s.includes('pending') || s === 'open'
}

// ---------------------------------------------------------------------------
// Shift Instance / My Schedule helpers (doctype-design §6.3 / plan v5 §10.3).
// ---------------------------------------------------------------------------

/** Normalise the status string from a VN Employee Shift Instance row. */
export function shiftInstanceStatus(row) {
  return row.status || row.vn_status || ''
}

/**
 * Vietnamese display label for a shift-instance status.
 * Select options: Scheduled \ Active \ Completed \ Cancelled \ Skipped.
 */
export function shiftStatusLabel(row) {
  const s = String(shiftInstanceStatus(row)).toLowerCase()
  if (s === 'scheduled') return 'Đã lên lịch'
  if (s === 'active') return 'Đang làm'
  if (s === 'completed') return 'Đã hoàn thành'
  if (s === 'cancelled') return 'Đã huỷ'
  if (s === 'skipped') return 'Bỏ qua'
  return shiftInstanceStatus(row) || '—'
}

/** Icon for a shift-instance status. */
export function shiftStatusIcon(row) {
  const s = String(shiftInstanceStatus(row)).toLowerCase()
  if (s === 'completed') return '✅'
  if (s === 'active') return '🟢'
  if (s === 'cancelled') return '⛔'
  if (s === 'skipped') return '⏭️'
  return '🗓️'
}

/** Whether the shift spans midnight (overnight). Falls back to time inference. */
export function isOvernightShift(row) {
  if (row.vn_is_overnight_shift) return true
  // Infer from planned_start / planned_end (end on a later day, or end_time < start_time).
  const a = row.planned_start ? Date.parse(row.planned_start) : NaN
  const b = row.planned_end ? Date.parse(row.planned_end) : NaN
  if (!isNaN(a) && !isNaN(b) && b <= a) return true
  return false
}

/**
 * Vietnamese weekday label for a `work_date` (YYYY-MM-DD). Parsed as UTC midnight
 * so it is stable regardless of the device timezone (work_date is a portal-local
 * Date, plan v5 §2.7).
 */
const WEEKDAYS_VI = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7']
export function weekdayLabel(workDate) {
  if (!workDate) return ''
  const d = new Date(`${workDate}T00:00:00Z`)
  if (isNaN(d.getTime())) return ''
  return WEEKDAYS_VI[d.getUTCDay()]
}

// ---------------------------------------------------------------------------
// Approval inbox helpers (plan v5 §10.6 / §12 — unified inbox).
// ---------------------------------------------------------------------------

/** Canonical request-type strings the approval inbox groups by. */
export const APPROVAL_REQUEST_TYPES = {
  LEAVE: 'Leave Application',
  OVERTIME: 'Overtime Request',
  CORRECTION: 'Attendance Correction Request',
  ADVANCE: 'Salary Advance',
}

/** Vietnamese label + icon for a unified-inbox request type. */
const APPROVAL_TYPE_META = {
  [APPROVAL_REQUEST_TYPES.LEAVE]: { label: 'Nghỉ phép', icon: '🏖️' },
  [APPROVAL_REQUEST_TYPES.OVERTIME]: { label: 'Tăng ca', icon: '⏰' },
  [APPROVAL_REQUEST_TYPES.CORRECTION]: { label: 'Điều chỉnh chấm công', icon: '🛠️' },
  [APPROVAL_REQUEST_TYPES.ADVANCE]: { label: 'Ứng lương', icon: '💵' },
}

/** Human (Vietnamese) label for an approval request_type. */
export function approvalTypeLabel(type) {
  return (APPROVAL_TYPE_META[type] || {}).label || type || 'Yêu cầu'
}

/** Icon for an approval request_type. */
export function approvalTypeIcon(type) {
  return (APPROVAL_TYPE_META[type] || {}).icon || '✅'
}

/** Select options { value, label, icon } for the inbox type filter. */
export const APPROVAL_TYPE_OPTIONS = Object.values(APPROVAL_REQUEST_TYPES).map(t => ({
  value: t,
  label: APPROVAL_TYPE_META[t].label,
  icon: APPROVAL_TYPE_META[t].icon,
}))

/**
 * Normalise the workflow_state / status from an approval-inbox request row.
 * Pending rows may use "Pending" / "Open" / "Submitted" interchangeably.
 */
export function approvalRequestStatus(req) {
  return req.workflow_state || req.status || req.vn_workflow_state || ''
}

/**
 * Human-readable summary line for an inbox request (varies by type):
 * date range / hours / amount + reason. Returns a short string for the card.
 */
export function approvalRequestSummary(req) {
  const type = req.request_type
  if (type === APPROVAL_REQUEST_TYPES.LEAVE) {
    const f = req.from_date
    const t = req.to_date
    const range = f && t && f !== t ? `${f} → ${t}` : (f || t || '')
    const days = req.total_leave_days ?? req.leave_days
    return [range, days ? `${days} ngày` : ''].filter(Boolean).join(' · ')
  }
  if (type === APPROVAL_REQUEST_TYPES.OVERTIME) {
    const hours = req.requested_hours ?? req.approved_hours
    return [otTypeLabel(req.overtime_type), hours ? `${hours}h` : '']
      .filter(Boolean).join(' · ')
  }
  if (type === APPROVAL_REQUEST_TYPES.CORRECTION) {
    return correctionTypeLabel(req.correction_type)
  }
  if (type === APPROVAL_REQUEST_TYPES.ADVANCE) {
    const amt = req.advance_amount ?? req.amount
    return amt ? `${Number(amt).toLocaleString('vi-VN')} đ` : ''
  }
  return req.work_date || ''
}

// ---------------------------------------------------------------------------
// Team daily-status helpers (plan v5 §10.2 / §13).
// ---------------------------------------------------------------------------

/**
 * Normalise the per-member attendance status from a team_daily_status row.
 * Backend returns a raw `status` string (Present / Absent / Late / On Leave /
 * Half Day / Not Checked In / Week Off). We coerce to a stable token.
 */
export function teamMemberStatus(member) {
  const s = String(member.status || member.attendance_status || '').toLowerCase()
  if (!s) return member.checked_in ? 'Present' : 'Not Checked In'
  if (s.includes('present') || s === 'present') return 'Present'
  if (s.includes('absent')) return 'Absent'
  if (s.includes('late')) return 'Late'
  if (s.includes('leave') || s.includes('half')) return 'On Leave'
  if (s.includes('week off') || s.includes('off')) return 'Week Off'
  if (s.includes('not checked') || s.includes('missing')) return 'Not Checked In'
  return member.status || 'Present'
}

/** Vietnamese label for a team-member status token. */
export function teamMemberStatusLabel(member) {
  const t = teamMemberStatus(member)
  switch (t) {
    case 'Present': return 'Đi làm'
    case 'Absent': return 'Vắng'
    case 'Late': return 'Đi muộn'
    case 'On Leave': return 'Nghỉ phép'
    case 'Half Day': return 'Nửa ngày'
    case 'Week Off': return 'Nghỉ tuần'
    case 'Not Checked In': return 'Chưa chấm công'
    default: return t
  }
}

/** Map a team-member status token to a badge status for StatusBadge. */
export function teamMemberBadgeStatus(member) {
  const t = teamMemberStatus(member)
  switch (t) {
    case 'Present': return 'On Time'
    case 'Late': return 'Late'
    case 'Absent': return 'Absent'
    case 'On Leave': return 'Leave'
    case 'Half Day': return 'Leave'
    case 'Week Off': return 'Holiday'
    case 'Not Checked In': return 'Missing'
    default: return t
  }
}

/** Icon for a team-member status token. */
export function teamMemberStatusIcon(member) {
  const t = teamMemberStatus(member)
  switch (t) {
    case 'Present': return '🟢'
    case 'Late': return '⏰'
    case 'Absent': return '🔴'
    case 'On Leave': return '🏖️'
    case 'Half Day': return '🌗'
    case 'Week Off': return '🛌'
    case 'Not Checked In': return '⏳'
    default: return '👤'
  }
}

// ---------------------------------------------------------------------------
// Payroll — VN Payroll Review Period / Line + Salary Slip (plan v5 §10.8,
// doctype-design §20-21). Milestone-3.
// ---------------------------------------------------------------------------

/** VN Payroll Review Period status flow (doctype-design §20). */
export const PAYROLL_REVIEW_STATUSES = [
  'Draft', 'Calculated', 'Approved', 'Slips Generated', 'Published', 'Cancelled',
]

/** VN Payroll Review Line status tokens (doctype-design §21). */
export const PAYROLL_LINE_STATUSES = ['Draft', 'Confirmed', 'Adjusted', 'Approved']

/**
 * Map a payroll-review-period status to a VN label.
 * @param {string} status
 */
export function payrollPeriodStatusLabel(status) {
  const s = String(status || '').toLowerCase().replace(/[\s_]/g, '')
  switch (s) {
    case 'draft': return 'Nháp'
    case 'calculated': return 'Đã tính'
    case 'approved': return 'Đã duyệt'
    case 'slipsgenerated': return 'Đã tạo phiếu'
    case 'published': return 'Đã phát hành'
    case 'cancelled': return 'Đã hủy'
    default: return status || '—'
  }
}

/** Map a payroll-review-period status to a StatusBadge status token. */
export function payrollPeriodBadgeStatus(status) {
  const s = String(status || '').toLowerCase().replace(/[\s_]/g, '')
  switch (s) {
    case 'published': return 'Published'
    case 'approved':
    case 'slipsgenerated': return 'Approved'
    case 'calculated': return 'Calculated'
    case 'cancelled': return 'Cancelled'
    case 'draft':
    default: return 'Draft'
  }
}

/**
 * Map a VN Payroll Review Line status to a VN label (doctype-design §21).
 * @param {string} status
 */
export function payrollLineStatusLabel(status) {
  const s = String(status || '').toLowerCase()
  switch (s) {
    case 'draft': return 'Chưa chốt'
    case 'confirmed': return 'Đã chốt'
    case 'adjusted': return 'Đã chỉnh'
    case 'approved': return 'Đã duyệt'
    default: return status || '—'
  }
}

/** Map a review-line status to a StatusBadge status token. */
export function payrollLineBadgeStatus(status) {
  const s = String(status || '').toLowerCase()
  switch (s) {
    case 'approved': return 'Approved'
    case 'confirmed':
    case 'adjusted': return 'Calculated'
    case 'draft':
    default: return 'Draft'
  }
}

/** Payslip (Salary Slip) status → StatusBadge token. */
export function payslipBadgeStatus(status) {
  const s = String(status || '').toLowerCase()
  if (s === 'submitted' || s === 'paid' || s === 'published') return 'Paid'
  if (s === 'draft' || s === 'open') return 'Draft'
  if (s === 'cancelled') return 'Cancelled'
  return status || ''
}

/** Payslip status → VN label. */
export function payslipStatusLabel(status) {
  const s = String(status || '').toLowerCase()
  switch (s) {
    case 'submitted': return 'Đã chốt'
    case 'draft': return 'Nháp'
    case 'cancelled': return 'Đã hủy'
    case 'paid': return 'Đã thanh toán'
    default: return status || '—'
  }
}

/** Build a "MM/YYYY" label from a payroll period row. */
export function payrollMonthLabel(period) {
  if (!period) return ''
  const m = period.payroll_month || ''
  const y = period.payroll_year || ''
  return `${m}/${y}`.trim()
}

/**
 * Whether a payroll-review-period status allows a given action.
 * Used to gate buttons in PayrollReviewView.
 */
export function canReviewAction(status, action) {
  const s = String(status || '').toLowerCase().replace(/[\s_]/g, '')
  switch (action) {
    case 'calculate': return s === 'draft'
    case 'approve': return s === 'calculated'
    case 'generate': return s === 'approved'
    case 'publish': return s === 'slipsgenerated'
    case 'export': return s === 'approved' || s === 'slipsgenerated' || s === 'published'
    default: return false
  }
}

// ---------------------------------------------------------------------------
// Monthly Attendance Period helpers (doctype-design §16 / plan v5 §10.2).
// Status: Draft / Generated / Locked / Unlocked.
// ---------------------------------------------------------------------------

/** Normalise a VN Monthly Attendance Period status string. */
export function periodStatus(period) {
  return period.status || ''
}

/** Vietnamese label for a period status. */
export function periodStatusLabel(period) {
  const s = String(periodStatus(period)).toLowerCase()
  if (s === 'draft') return 'Nháp'
  if (s === 'generated') return 'Đã tạo công'
  if (s === 'locked') return 'Đã chốt'
  if (s === 'unlocked') return 'Đã mở khóa'
  return periodStatus(period) || '—'
}

/** Period status → badge classes for StatusBadge. */
export function periodBadgeStatus(period) {
  return periodStatus(period) || 'Draft'
}

/**
 * Whether a period status allows a given closing action.
 *  - lock   → only from Generated / Unlocked (not already Locked, not Draft)
 *  - unlock → only from Locked (HR Manager)
 *  - detail → always (view per-employee lines)
 */
export function canPeriodAction(status, action) {
  const s = String(status || '').toLowerCase().replace(/[\s_]/g, '')
  switch (action) {
    case 'lock': return s === 'generated' || s === 'unlocked'
    case 'unlock': return s === 'locked'
    case 'detail': return true
    default: return false
  }
}

// ---------------------------------------------------------------------------
// Attendance Exception helpers (doctype-design §11 / plan v5 §2.6.7).
// Exception type: Missing Check-in / Missing Check-out / Excess OT /
//   Shift Overlap / Invalid GPS / Duplicate Log / Excess Work Hours /
//   Policy Violation / Manual Flag.
// Status: Open / In Progress / Resolved / Ignored / Escalated.
// ---------------------------------------------------------------------------

/** Vietnamese label for a VN Attendance Exception `exception_type`. */
export function exceptionTypeLabel(type) {
  const t = String(type || '').toLowerCase()
  const map = {
    'missing check-in': 'Thiếu giờ vào',
    'missing check-out': 'Thiếu giờ ra',
    'excess ot': 'OT quá mức',
    'shift overlap': 'Trùng ca',
    'invalid gps': 'GPS không hợp lệ',
    'duplicate log': 'Log trùng',
    'excess work hours': 'Quá giờ làm',
    'policy violation': 'Vi phạm quy định',
    'manual flag': 'Đánh dấu thủ công',
  }
  return map[t] || type || 'Lỗi công'
}

/** Vietnamese label for an exception status. */
export function exceptionStatusLabel(status) {
  const s = String(status || '').toLowerCase()
  const map = {
    open: 'Mở',
    'in progress': 'Đang xử lý',
    resolved: 'Đã xử lý',
    ignored: 'Đã bỏ qua',
    escalated: 'Đã leo thang',
  }
  return map[s] || status || '—'
}

/** Exception status → badge status for StatusBadge. */
export function exceptionBadgeStatus(status) {
  return status || 'Open'
}

/** Exception severity → badge classes (overrides the generic mapping). */
export function exceptionSeverityBadge(severity) {
  const s = String(severity || '').toLowerCase()
  if (s === 'critical') return 'bg-red-500/20 text-red-400'
  if (s === 'high') return 'bg-red-500/20 text-red-400'
  if (s === 'medium') return 'bg-amber-500/20 text-amber-400 border-amber-500/30'
  if (s === 'low') return 'bg-sky-500/20 text-sky-400'
  return 'bg-gray-500/20 text-gray-400'
}

/** Whether an exception can still be acted on (not yet Resolved/Ignored). */
export function exceptionIsResolvable(exc) {
  const s = String(exc.status || '').toLowerCase()
  return s === 'open' || s === 'in progress' || s === 'escalated'
}

/** Exception status filter options for the admin list. */
export const EXCEPTION_STATUS_OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: 'Open', label: 'Mở' },
  { value: 'In Progress', label: 'Đang xử lý' },
  { value: 'Escalated', label: 'Đã leo thang' },
  { value: 'Resolved', label: 'Đã xử lý' },
  { value: 'Ignored', label: 'Đã bỏ qua' },
]

/** Resolution-type options for resolving/ignoring an exception. */
export const EXCEPTION_RESOLUTION_OPTIONS = [
  { value: 'Manual Override', label: 'Ghi đè thủ công' },
  { value: 'Correction Request', label: 'Yêu cầu điều chỉnh' },
  { value: 'Recalculate', label: 'Tính lại công' },
  { value: 'Auto Correct', label: 'Sửa tự động' },
  { value: 'Ignore', label: 'Bỏ qua' },
]

// ---------------------------------------------------------------------------
// HR admin (Milestone-3 CRUD) — Employee / User / Shift Type labels.
// ---------------------------------------------------------------------------

/** Employee status → badge classes. */
export function employeeStatusBadge(status) {
  const s = String(status || '').toLowerCase()
  if (s === 'active') return 'bg-emerald-500/20 text-emerald-400'
  if (s === 'inactive') return 'bg-gray-500/20 text-gray-400'
  if (s === 'left' || s === 'terminated') return 'bg-red-500/20 text-red-400'
  if (s === 'suspended') return 'bg-amber-500/20 text-amber-400 border-amber-500/30'
  return hrStatusBadge(status)
}

export function employeeStatusLabel(status) {
  const s = String(status || '').toLowerCase()
  if (s === 'active') return 'Đang làm việc'
  if (s === 'inactive') return 'Ngừng làm việc'
  if (s === 'left') return 'Đã nghỉ việc'
  if (s === 'suspended') return 'Tạm ngưng'
  return status || ''
}

export const EMPLOYEE_STATUS_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'Active', label: 'Đang làm việc' },
  { value: 'Inactive', label: 'Ngừng làm việc' },
  { value: 'Left', label: 'Đã nghỉ việc' },
  { value: 'Suspended', label: 'Tạm ngưng' },
]

/** User enabled → badge classes. */
export function userStatusBadge(enabled) {
  return enabled
    ? 'bg-emerald-500/20 text-emerald-400'
    : 'bg-red-500/20 text-red-400'
}

export function userStatusLabel(enabled) {
  return enabled ? 'Đang hoạt động' : 'Đã khoá'
}

/** Shift-type summary → boolean-overnight / OT-allowed pills. */
export function shiftTypeBadge(shift) {
  if (!shift) return 'bg-gray-500/20 text-gray-400'
  if (shift.vn_is_overnight_shift) return 'bg-violet-500/20 text-violet-400'
  return 'bg-sky-500/20 text-sky-400'
}

export function shiftTypeSummary(shift) {
  if (!shift) return ''
  const parts = []
  if (shift.vn_is_overnight_shift) parts.push('Qua đêm')
  if (shift.vn_allow_overtime_after_shift || shift.vn_allow_overtime_before_shift) parts.push('Có OT')
  return parts.join(' · ') || 'Ca thường'
}

// ── Notification helpers (plan v5 §14 / doctype-design §25 — VN Notification) ─

/** VN Notification `notification_type` → VN label. */
export function notificationTypeLabel(type) {
  const t = String(type || '').toLowerCase()
  switch (t) {
    case 'check-in': return 'Chấm công vào'
    case 'check-out': return 'Chấm công ra'
    case 'leave': return 'Nghỉ phép'
    case 'ot': return 'Tăng ca'
    case 'correction': return 'Điều chỉnh'
    case 'advance': return 'Ứng lương'
    case 'shift change': return 'Đổi ca'
    case 'payroll': return 'Lương'
    case 'alert': return 'Cảnh báo'
    case 'system': return 'Hệ thống'
    default: return type || 'Thông báo'
  }
}

/** VN Notification `notification_type` → emoji icon. */
export function notificationTypeIcon(type) {
  const t = String(type || '').toLowerCase()
  switch (t) {
    case 'check-in': return '🟢'
    case 'check-out': return '🔴'
    case 'leave': return '🏖️'
    case 'ot': return '⏰'
    case 'correction': return '🛠️'
    case 'advance': return '💵'
    case 'shift change': return '🗓️'
    case 'payroll': return '🧾'
    case 'alert': return '⚠️'
    case 'system': return '⚙️'
    default: return '🔔'
  }
}

/**
 * Map a VN Notification `notification_type` to a status string that resolves to
 * the right semantic palette via hrStatusBadge() (so the copied StatusBadge
 * renders the correct color). Check-in/OT → sky, Leave/Shift → violet,
 * Correction/Advance → amber, Alert/System → gray, Check-out/Payroll → emerald.
 */
export function notificationBadgeStatus(type) {
  const t = String(type || '').toLowerCase()
  if (t === 'leave' || t === 'shift change') return 'Leave'
  if (t === 'ot') return 'Overtime'
  if (t === 'check-in') return 'Checked_in'
  if (t === 'check-out') return 'Checked_out'
  if (t === 'payroll') return 'Paid'
  if (t === 'correction' || t === 'advance') return 'Pending'
  return t || ''
}

// ---------------------------------------------------------------------------
// Device Sync (plan v5 §10.10 / doctype-design §4 VN Attendance Device).
// ---------------------------------------------------------------------------

/**
 * Normalise a device row's sync health into a display status string that maps
 * through hrStatusBadge(). Used by the StatusBadge in HrDevicesView.
 *
 * @param {object} d  a VN Attendance Device row (status / last_sync_at / is_active)
 * @returns {string}  one of: Online, Synced, Idle, Offline, Inactive, Syncing
 */
export function deviceStatus(d) {
  if (!d) return ''
  if (d.syncing || d.is_syncing) return 'Syncing'
  if (d.is_active != null && Number(d.is_active) === 0) return 'Inactive'
  const st = String(d.status || '').toLowerCase()
  if (['online', 'connected'].includes(st)) return 'Online'
  if (['synced', 'ok', 'success'].includes(st)) return 'Synced'
  if (['syncing', 'running', 'in progress'].includes(st)) return 'Syncing'
  if (['offline', 'disconnected', 'error', 'failed', 'unreachable'].includes(st)) return 'Offline'
  return 'Idle'
}

/** VN Attendance Device row → badge classes (delegates to hrStatusBadge). */
export function deviceStatusBadge(d) {
  return hrStatusBadge(deviceStatus(d))
}

/** VN Attendance Device row → Vietnamese status label. */
export function deviceStatusLabel(d) {
  switch (deviceStatus(d)) {
    case 'Online': return 'Trực tuyến'
    case 'Synced': return 'Đã đồng bộ'
    case 'Syncing': return 'Đang đồng bộ'
    case 'Idle': return 'Chờ'
    case 'Offline': return 'Mất kết nối'
    case 'Inactive': return 'Ngưng hoạt động'
    default: return '—'
  }
}

/** device_type value → Vietnamese label (fallback to the raw value). */
export function deviceTypeLabel(type) {
  return DEVICE_TYPE_LABELS[type] || type || ''
}

/** sync_method value → Vietnamese label (fallback to the raw value). */
export function syncMethodLabel(method) {
  return DEVICE_SYNC_METHOD_LABELS[method] || method || ''
}

/** device_type value → emoji icon for list cards. */
export function deviceTypeIcon(type) {
  switch (String(type || '').toLowerCase()) {
    case 'biometric': return '🖐️'
    case 'face recognition': return '😀'
    case 'mobile': return '📱'
    case 'card reader': return '💳'
    default: return '🖨️'
  }
}
