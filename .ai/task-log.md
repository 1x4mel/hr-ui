# Task Log — HR Portal (hr-ui)

Chronological log of completed work. Newest at bottom.

## 2026-06-20 — Phase 0 + Phase 1 (Foundation)
- Scaffolded Vue 3.5 + Vite 8 + Tailwind CSS 4 SPA at `/root/hr-ui` (port 5174).
- Copied + adapted trader-ui design system: 24 as-is components, `StatusBadge`→`hrStatusBadge`, 7 as-is + 4 adapted composables, `api/index.js` (`gege_custom`→`gege_hr`), `useHrAuth` singleton, `HrAppLayout` (sidebar + mobile bottom tabs), 28 routes + auth/role guard, 28 view stubs.
- `npm install && npm run dev` boots; `npm run build` green.

## 2026-06-20 — Phase 2: Mobile Check-in
- `CheckInButton` 12-state machine, `useCheckIn`, `useGeolocation`, geofence pre-check, IndexedDB offline queue (`offlineQueue.js`), `FailedQueueBanner`, `GpsCheckIn`, `TodayStatusCard`.
- Attendance APIs wired: `attendance.today_status`, `attendance.mobile_checkin`, `attendance.my_logs`, `attendance.my_monthly_summary`.

## 2026-06-20 — Milestone-2: My Attendance (`MonthlyAttendanceView`)
- Built the employee "Chấm công tháng" view: month navigator (prev/next/current), 6 summary stat tiles (worked / payable / late / absent / leave / OT), daily Work-Session log rows (date, shift, status badge, planned & actual times, late/early/OT metrics, payable_day), empty/loading/error states.
- New reusable `attendanceRowStatus(row)` in `hrStatus.js` (priority: absent→leave→need-review→missing→late→on-time).
- New `StatTile.vue` component (non-currency stat tile, vs `SummaryCard` which is currency-formatted).
- Excel export of the month's logs via `excelExport.js` (SheetJS).
- **Perf:** refactored `excelExport.js` to dynamically `import('xlsx')` → `xlsx` split into a lazy chunk; `MonthlyAttendanceView` route bundle 292 kB → 8.8 kB.
- Degrades gracefully when `gege_hr` attendance endpoints are not yet shipped.
- `npm run build` green. No `gege_custom` / `getOrderType` / trader-role references introduced.

## 2026-06-20 — Milestone-2: Leave Application (`LeaveView` + `LeaveFormView`)
- New `useLeave.js` singleton composable fronting the leave endpoints (plan §10.5):
  `leave_type_options`, `my_leave_balance`, `my_applications`, `preview_leave`,
  `apply`, `cancel_draft_or_pending`, `request_cancellation`. Per-employee cache
  for options/balance; auto-refresh balance + applications after apply.
- `api/index.js`: added 7 leave RPC wrappers under `gege_hr.gege_hr.api.leave.*`.
- `LeaveView` — employee "Nghỉ phép": leave-balance cards (remaining / total /
  pending-approval), applications list with status badge + date range + days,
  optional date-range filter (`DateRangeFilter`). Draft/Pending apps can be
  cancelled outright; Approved/Submitted apps can request a cancellation
  (prompt for reason).
- `LeaveFormView` — apply wizard: `<SearchableSelect>` leave type → date range →
  optional half-day (date + First/Second Half) → reason → "Xem trước"
  (live preview: leave hours/days, remaining-after, warnings/blockers) →
  "Gửi yêu cầu". Submit is blocked when the server flags a blocker
  (insufficient balance, blackout, etc.).
- Added `blocked` to the danger palette in `hrStatus.js`.
- Degrades gracefully (friendly message) when leave backend not shipped yet.
- `npm run build` green. Route bundles: `LeaveView` 7.3 kB, `LeaveFormView` 14 kB.

## 2026-06-20 — Milestone-2: Overtime Request (`OvertimeView` + `OvertimeFormView`)
- New `useOvertime.js` singleton composable fronting the OT endpoints (plan §10.4):
  `my_overtime_requests`, `submit_overtime_request`. Auto-refresh the request
  list after submit.
- `api/index.js`: added 2 OT RPC wrappers under `gege_hr.gege_hr.api.overtime.*`
  (`fetchMyOvertimeRequests`, `submitOvertimeRequest`).
- `OvertimeView` — employee "Tăng ca": 3 summary tiles (requested hours /
  approved hours / pending count), requests list with OT-type label + status
  badge + work date + time range + requested/approved hours, optional
  date-range filter (`DateRangeFilter`). Draft/Pending requests can be
  cancelled (flips `workflow_state` via `setValue` until a dedicated cancel
  endpoint ships).
- `OvertimeFormView` — submit form: work date → OT type (Pre/Post-shift /
  Holiday / Custom, from doctype-design §13) → from/to datetime-local →
  auto-computed `requested_hours` (TZ-agnostic duration) → reason →
  "Gửi yêu cầu". Submit blocked until valid (to > from, hours > 0, reason set).
- New helpers in `hrStatus.js`: `otTypeLabel`, `otRequestStatus`, `otIsCancellable`.
- Degrades gracefully (friendly message) when OT backend not shipped yet.
- `npm run build` green. Route bundles: `OvertimeView` 5.3 kB,
  `OvertimeFormView` 4.9 kB, `useOvertime` 0.6 kB.

## 2026-06-20 — Milestone-2: Correction Request (`CorrectionView` + `CorrectionFormView`)
- New `useCorrection.js` singleton composable fronting the attendance correction
  endpoints (plan §10.2 / doctype-design §12): `my_correction_requests`,
  `submit_correction_request`. Cancel of a Draft/Pending request flips
  `workflow_state` via `setValue` (until a dedicated cancel endpoint ships),
  mirroring `useOvertime`.
- `api/index.js`: added 2 correction RPC wrappers under
  `gege_hr.gege_hr.api.attendance.*` (`fetchMyCorrectionRequests`,
  `submitCorrectionRequest`).
- `CorrectionView` — employee "Yêu cầu điều chỉnh": 3 summary tiles
  (approved / pending / rejected), requests list with correction-type label +
  status badge + work date + requested time-change + reason, optional
  date-range filter (`DateRangeFilter`). Draft/Pending requests cancellable.
- `CorrectionFormView` — submit form: work date → correction type (7 options
  Missing IN/OUT, Wrong Time, Remote Work, Business Trip, Device Error, Manual
  Correction via `<SearchableSelect>`) → optional requested check-in/out
  (datetime-local) → reason (min 10 chars) → "Gửi yêu cầu". Entry point: a
  "🛠️ Yêu cầu điều chỉnh" link added to each Work-Session row in
  `MonthlyAttendanceView`, which pre-fills work_date + shift/work_session +
  current check-in/out via query params. Reason ≥ 10 chars enforced client-side.
- New helpers in `hrStatus.js`: `correctionTypeLabel`, `correctionStatus`,
  `correctionIsCancellable`, `CORRECTION_TYPE_OPTIONS`.
- Router: added `/correction` + `/correction/new` (Employee role).
  `HrAppLayout`: added "Yêu cầu điều chỉnh" to the Employee sidebar section.
- Degrades gracefully (friendly message) when the correction backend is not
  shipped yet.
- `npm run build` green. Route bundles: `CorrectionView` 5.1 kB,
  `CorrectionFormView` 5.8 kB, `useCorrection` 0.8 kB. No `gege_custom` /
  `getOrderType` / trader-role references introduced.

## 2026-06-20 — Milestone-2: Schedule (My) (`ScheduleView` + `useShift`)
- New `useShift.js` singleton composable fronting the shift endpoints
  (plan §10.3): `my_schedule`, `shift_type_options`. Per-employee cached
  shift-type option list (concurrent-call de-dup); `loadSchedule` takes an
  optional date range.
- `api/index.js`: added a `SHIFT` section with 2 RPC wrappers under
  `gege_hr.gege_hr.api.shift.*` (`fetchMySchedule`, `fetchShiftTypeOptions`).
- `ScheduleView` — employee "Lịch làm việc": VN Employee Shift Instances
  grouped by work_date (weekday + date header, "Hôm nay" pill), each shift card
  shows shift-type name, planned start→end time, duration, status badge,
  overnight indicator, optional work location. 3 summary tiles
  (total / upcoming / done). Defaults to a 14-day window centred on today
  (7 back → 7 ahead); `DateRangeFilter` widens it with a "Xoá lọc" reset.
- New helpers in `hrStatus.js`: `shiftInstanceStatus`, `shiftStatusLabel`,
  `shiftStatusIcon`, `isOvernightShift`, `weekdayLabel` (UTC-stable weekday
  for date-only `work_date`, plan §2.7).
- Degrades gracefully (friendly message) when the shift backend is not
  shipped yet.
- `npm run build` green. Route bundles: `ScheduleView` 6.8 kB,
  `useShift` ~0.9 kB, `hrStatus` 3.2 kB. No `gege_custom` / `getOrderType` /
  trader-role references introduced.

## 2026-06-20 — Milestone-2: Approval Inbox + Team Today (Manager)
- New `useApprovals.js` singleton composable fronting the unified approval
  endpoints (plan §10.6): `get_pending_approvals`, `approve_request`,
  `reject_request`, `bulk_approve`. Normalises both grouped `{groups:[...]}` and
  flat-list backend payloads into a stable grouped shape; keeps a live
  `totalCount`; removes resolved rows for instant feedback then re-loads after
  bulk.
- New `useBadgeCounts.js` singleton: exposes `pendingApprovalCount` (manager/
  admin only) sourced from `useApprovals` + a de-duplicated `refresh()` used by
  the shell badge.
- `api/index.js`: added an `APPROVAL` section (4 RPC wrappers under
  `gege_hr.gege_hr.api.approval.*`) + `fetchTeamDailyStatus` under the
  attendance section.
- `hrStatus.js`: approval helpers — `APPROVAL_REQUEST_TYPES`,
  `APPROVAL_TYPE_OPTIONS`, `approvalTypeLabel`, `approvalTypeIcon`,
  `approvalRequestStatus`, `approvalRequestSummary`; team helpers —
  `teamMemberStatus`, `teamMemberStatusLabel`, `teamMemberStatusIcon`,
  `teamMemberBadgeStatus`.
- `ApprovalInboxView` — manager "Duyệt yêu cầu": filter chips (All + one per
  present type), requests grouped by type with per-group "Duyệt loạt", per-card
  approve/reject (reject prompts for reason), cross-type selection +
  floating bulk-approve bar, status badges + summaries. Degrades gracefully.
- `TeamTodayView` — manager "Team hôm nay": 5 summary tiles
  (total/present/late/absent/on-leave), date picker (defaults today, re-queries),
  per-member cards sorted by status with check-in/out times, late/early
  minutes, status badge. Degrades gracefully.
- `HrAppLayout`: wired `useBadgeCounts` — the "Duyệt yêu cầu" sidebar item now
  shows a red pending-count badge (manager/admin), refreshed after login and
  after each approve/reject/bulk in the inbox.
- `npm run build` green. Route bundles: `ApprovalInboxView` 8.1 kB,
  `TeamTodayView` 5.1 kB. No `gege_custom` / `getOrderType` / trader-role
  references introduced.

## 2026-06-20 — Milestone-2: Profile (`ProfileView`)
- `ProfileView` — employee "Hồ sơ": identity card (avatar initials + name +
  designation/department + Active/Employment-type pills), HR info grid
  (`InfoRow`: mã NV, công ty, phòng ban, chi nhánh, chức vụ, loại HĐ, giới
  tính, ngày sinh, ngày vào làm, điện thoại, quản lý trực tiếp), leave-balance
  cards (reuse `useLeave.balances` — remaining/total + taken/pending), account
  info (username, timezone, roles). Non-employee users (Admin/IT) get a
  friendly "no Employee record" empty state. Leave section degrades gracefully
  when the `gege_hr` balance backend is not shipped yet.
- Reuses `useHrAuth` (`user/roles/employee/portalTimezone`) + `useLeave`
  (`ensureMetadata`) + `format.{formatDate,formatQty,normalizeName}`.
- Route (`/profile`) + sidebar/menu entries already present — no router/layout
  change needed. `npm run build` green. Route bundle: `ProfileView` 6.1 kB.

## 2026-06-20 — Milestone-2: Team Schedule + Team Attendance (Manager)
- `api/index.js`: added 2 manager RPC wrappers —
  `fetchTeamAttendance` (`attendance.team_attendance`) and
  `fetchTeamSchedule` (`shift.team_schedule`).
- `TeamScheduleView` — manager "Lịch team": team shift instances grouped by
  member across a 7-day window (defaults today→+6d, editable date range), 3
  summary tiles (members / total shifts / overnight count), per-member card
  with avatar + each shift (weekday + day-of-month, shift name, planned
  start→end, overnight pill, work location, `StatusBadge`).
- `TeamAttendanceView` — manager "Chấm công team": per-member × per-day
  status grid for the cursor month (month navigator prev/next + "Tháng này"),
  sticky name column, each cell a status icon (title = late/early minutes),
  status legend, 5 summary tiles (members/present/late/absent/on-leave).
- Both reuse `hrStatus` shift/team helpers (`shiftInstanceStatus`,
  `shiftStatusLabel`, `isOvernightShift`, `weekdayLabel`, `teamMemberStatus*`).
- Degrade gracefully (friendly message) when backends not shipped yet.
- `npm run build` green. Route bundles: `TeamScheduleView` ~7 kB,
  `TeamAttendanceView` 6.4 kB. No `gege_custom` / `getOrderType` / trader-role
  references introduced.

## 2026-06-20 — Milestone-3: Payroll (Closing) + Employee Payslips
- `api/index.js`: added a PAYROLL section (10 RPC wrappers under
  `gege_hr.gege_hr.api.payroll.*` per plan v5 §10.8): `periods`,
  `create_payroll_review`, `calculate_payroll_review`, `review_detail`,
  `approve_review`, `generate_salary_slips`, `publish_payslips`,
  `my_payslips`, `payslip_detail`.
- New `usePayroll.js` singleton composable: two concerns — payroll
  user/manager (periods list, review detail, calculate/approve/generate/publish
  with auto-refresh) and employee (own payslips list + single detail). Normalises
  both `{period, lines}` and flat/`employees` review payloads.
- `hrStatus.js`: payroll helpers — `PAYROLL_REVIEW_STATUSES`,
  `PAYROLL_LINE_STATUSES`, `payrollPeriodStatusLabel`, `payrollPeriodBadgeStatus`,
  `payrollLineStatusLabel`, `payrollLineBadgeStatus`, `payslipBadgeStatus`,
  `payslipStatusLabel`, `payrollMonthLabel`, `canReviewAction(status, action)`
  gating the Draft→Calculated→Approved→Slips Generated→Published flow.
- `PayrollPeriodsView` — payroll "Kỳ lương": year filter, 4 summary tiles,
  period cards (month, date range, status badge, net-pay + head-count, links to
  review/export). Degrades gracefully.
- `PayrollReviewView` — payroll "Tính lương": loads `?period=`, shows period
  totals (StatTile/SummaryCard), status-gated action bar (Tính/Duyệt/Tạo phiếu/
  Phát hành/Export) and per-employee VN Payroll Review Line table (công, OT,
  thu nhập, khấu trừ, thực lĩnh, line status). Degrades gracefully.
- `PayrollExportView` — payroll "Export ngân hàng": loads review detail,
  Excel/CSV (SheetJS) export of the net-pay list (client-side, lazy xlsx chunk),
  status-gated; preview table. Degrades gracefully.
- `PayslipsView` — employee "Phiếu lương": list of published payslips (month,
  status, net pay, VN công/giờ/OT chips), links to detail; non-employee empty
  state. Degrades gracefully.
- `PayslipDetailView` — employee payslip detail: net-pay highlight, VN công &
  hours, earnings, deductions (incl. VN late-penalty + salary-advance), totals.
  Routes (`/payroll/*`, `/payslips`, `/payslips/:name`) already present.
- `npm run build` green. Route bundles: PayrollReviewView 6.45 kB,
  PayrollExportView 5.04 kB, PayrollPeriodsView 4.37 kB, PayslipDetailView 5.93 kB,
  PayslipsView 3.62 kB, usePayroll 2.64 kB. No `gege_custom` / `getOrderType`
  (real refs) / trader-role references introduced.

## 2026-06-20 — Milestone-3: HR Admin Closing (Lock / Exceptions / Reports)
- `api/index.js`: added an attendance-closing + exceptions + dashboard section
  under `gege_hr.gege_hr.api.attendance.*` / `dashboard.*` (plan v5 §10.2 /
  §10.9): `fetchMonthlyPeriods`, `fetchMonthlyPeriodDetail`,
  `generateMonthlyPeriod`, `lockMonthlyPeriod`, `unlockMonthlyPeriod`,
  `fetchExceptions`, `resolveException`, `fetchHrDashboard`.
- New `useAttendanceClosing.js` singleton composable — two concerns: monthly
  periods (list/detail/generate/lock/unlock with auto list refresh) and
  exceptions (list + resolve with instant local removal). Normalises both
  `{period, lines}` and flat detail payloads.
- `hrStatus.js`: period helpers — `periodStatus`, `periodStatusLabel`,
  `periodBadgeStatus`, `canPeriodAction(status, action)`; exception helpers —
  `exceptionTypeLabel`, `exceptionStatusLabel`, `exceptionBadgeStatus`,
  `exceptionSeverityBadge`, `exceptionIsResolvable`, `EXCEPTION_STATUS_OPTIONS`,
  `EXCEPTION_RESOLUTION_OPTIONS`.
- `HrLockView` (HR Manager) — "Chốt công tháng": year filter, summary tiles,
  period cards (status, totals, locked-by audit), inline per-employee line
  preview (open/close), generate-period dialog, confirm-gated lock + reason
  prompt unlock. Status-gated actions via `canPeriodAction`.
- `HrExceptionsView` (HR admin) — "Lỗi công": status filter chips, severity +
  type + weekday display, summary tiles, resolve/ignore dialog (target status
  Resolved/Ignored/In Progress + resolution_type + note). Severity-ranked sort.
- `HrReportsView` (HR admin) — "Báo cáo": company KPI tiles (from
  dashboard.get_employee_dashboard), open-exceptions + locked-periods cards,
  monthly period totals (present/absent/OT/late minutes), Excel export (lazy
  xlsx chunk). Month filter keeps only the selected period month.
- All three degrade gracefully (friendly message) when the gege_hr closing /
  dashboard backends are not shipped yet. Routes (`/hr/lock`, `/hr/exceptions`,
  `/hr/reports`) already present.
- `npm run build` green. Route bundles: HrLockView 9.79 kB, HrExceptionsView
  7.18 kB, HrReportsView 7.34 kB, useAttendanceClosing 3.66 kB. No `gege_custom`
  / `getOrderType` (real refs) / trader-role references introduced.

## 2026-06-20 — Milestone-3: HR Admin CRUD (Employees / Users / Shifts / Attendance / Settings)
- `api/index.js`: added `recalculateWorkSession` (`attendance.recalculate_work_session`,
  plan v5 §10.2) for the admin manual recalc action.
- New `useAdmin.js` singleton composable — fronts the standard-Frappe REST
  helpers (getList/getDoc/createDoc/updateDoc/setValue/deleteDoc) for the
  admin DocTypes: Employee directory (load + detail + save + status set),
  User management (load + roles + enable/disable), Shift Type config (load +
  save + delete), attendance admin (VN Work Session search + recalc) and the
  Settings master catalogs (VN Work Location / VN Attendance Policy / Leave
  Type / Holiday List). Every loader degrades gracefully with a friendly
  Vietnamese message on permission/404 errors.
- New reusable `Field.vue` (labelled form wrapper) + `.hr-input` utility class
  in `style.css` for the admin edit forms (no form library, per plan §2.2).
- `hrStatus.js`: admin status/label helpers — `employeeStatusBadge`,
  `employeeStatusLabel`, `EMPLOYEE_STATUS_OPTIONS`, `userStatusBadge`,
  `userStatusLabel`, `shiftTypeBadge`, `shiftTypeSummary`.
- `HrEmployeesView` — directory: search-by-name + status filter, summary tiles,
  card list; detail modal → edit mode (status, HR info, VN check-in flags).
- `HrUsersView` — list (excludes Guest/Administrator), search + enabled filter,
  lazy-expanded role chips (Has Role child table), enable/disable toggle.
- `HrShiftsView` — Shift Type list + summary tiles; create/edit modal exposing
  the VN custom fields (overnight, check-in/out windows, OT settings); delete.
- `HrAttendanceAdminView` — search VN Work Session by employee/date, per-session
  metrics, manual "Tính lại" via `recalculate_work_session`.
- `HrSettingsView` — master-catalog browser + "Tải lại metadata" button that
  force-invalidates `useHrMetadata` (plan §8.4 manual refresh).
- All degrade gracefully (friendly message) when the gege_hr backend / VN
  Work Session DocType is not shipped yet.
- `npm run build` green. Route bundles: HrEmployeesView 9.33 kB,
  HrShiftsView 9.91 kB, HrUsersView 4.60 kB, HrAttendanceAdminView 4.83 kB,
  HrSettingsView 3.01 kB, useAdmin 6.17 kB. No `gege_custom` / `getOrderType`
  (real refs) / trader-role references introduced.

## 2026-06-21 — Notifications (plan v5 §10.9 / §14 / doctype-design §25)
- `api/index.js`: added a NOTIFICATION section (3 RPC wrappers under
  `gege_hr.gege_hr.api.notification.*`: `fetchNotifications`
  (`get_notifications`), `markNotificationRead` (`mark_read`),
  `markAllNotificationsRead` (`mark_all_read`)) and a DEVICE section (4 RPC
  wrappers under `gege_hr.gege_hr.api.device.*` per plan §10.10:
  `uploadDeviceLogs`, `syncDevice`, `fetchDeviceSyncStatus`, `listDevices` —
  API surface laid for the Device Sync view, UI deferred).
- New `useNotification.js` singleton composable: list (with 30s cache +
  concurrent-call de-dup), live `unreadCount` derived from rows, optimistic
  `markRead`/`markAllRead`, realtime subscribe to the personal channel
  `hr-portal:{employee_id}` (plan §14) for live refresh, `reset()` on logout,
  payload normalisation (`[] | {notifications} | {data} | {message}`).
  Degrades gracefully: network/404/403 → `unavailable` flag, no scary error.
- `hrStatus.js`: notification helpers — `notificationTypeLabel`,
  `notificationTypeIcon`, `notificationBadgeStatus` (maps notification_type →
  status string resolving through `hrStatusBadge` semantic palette).
- New `NotificationBell.vue` (plan §6 design-critical): bell + unread badge,
  dropdown panel (header + "Đánh dấu đã đọc tất cả", scrollable list with type
  icon/unread dot/title/message/time-ago, click-outside close, click row → mark
  read + deep-link `action_url`), loading skeleton, empty + "chưa khả dụng"
  states. Preloads the unread count on shell mount.
- `HrAppLayout`: wired the bell into the sidebar header (desktop) + mobile top
  bar; subscribes the personal realtime channel after login (employee id from
  `useHrAuth.employee`); resets the inbox on logout.
- `useBadgeCounts`: now also exposes `unreadNotificationCount`; `refresh()`
  refreshes both the approval inbox and the notification inbox.
- `npm run build` green. NotificationBell + useNotification bundle into the
  layout chunk (layout-level, not a route). No `gege_custom` / `getOrderType`
  (real refs) / trader-role references introduced.

## 2026-06-21 — Device Sync UI (plan v5 §10.10 / doctype-design §4)
- `constants.js`: device domain constants — `DEVICE_TYPES`, `DEVICE_SYNC_METHODS`,
  `DEVICE_TYPE_LABELS`, `DEVICE_SYNC_METHOD_LABELS`, `DEVICE_PUNCH_TYPES`.
- `hrStatus.js`: device helpers — `deviceStatus()` (normalises a device row's sync
  health into a StatusBadge-friendly token: Online/Synced/Syncing/Idle/Offline/
  Inactive), `deviceStatusBadge()`, `deviceStatusLabel()` (VN), `deviceTypeLabel()`,
  `syncMethodLabel()`, `deviceTypeIcon()` (emoji). Imports the label maps from
  constants.js.
- New `useDevice.js` singleton composable: `loadDevices` (1-min cache, force
  bypass), `refreshStatus` (best-effort merge of last-sync rows), `sync(id)`
  (trigger on-demand sync + optimistic status refresh), `uploadLogs(logs)`
  (manual upload), `reset()`. Degrades gracefully — 404/permission/does-not-exist
  → `unavailable` flag + empty list (mirrors useNotification/useAdmin); other
  errors → friendly VN message in `error`.
- New `HrDevicesView.vue` (/hr/devices, HR role): search filter, summary tiles
  (total/online/offline/inactive via StatTile), device cards (type icon, name,
  StatusBadge, code/type/location, sync method + last sync/log time + employee
  mapping count), per-device "Đồng bộ ngay" button (disabled for Inactive), and a
  Manual Upload modal (ModalWrapper, v-model) that parses
  `log_time, employee|user, punch_type, device_id` lines and posts via
  `device.upload_logs`, surfacing accepted/rejected counts. Friendly "chưa khả
  dụng" state when the device backend / VN Attendance Device DocType is absent.
- `router/index.js`: added route `/hr/devices` → HrDevicesView (meta roles H).
- `HrAppLayout`: added "Thiết bị" (🖨️) entry to the HR Admin sidebar section.
- `npm run build` green. Route bundle HrDevicesView 9.74 kB. No
  `gege_custom` / `getOrderType` (real refs) / trader-role references introduced.

## 2026-06-21 — Realtime HR channels (plan v5 §14)
- The personal notification channel `hr-portal:{employee_id}` was already wired
  in `useNotification`/`HrAppLayout`. This commit completes the remaining
  Socket.IO HR channels so the live views refresh without a manual pull.
- New `src/composables/useHrRealtime.js`: view-scoped lifecycle wrapper around
  `useRealtime`. Exports `HR_CHANNELS` builders (`personal`, `approvals`,
  `team`, `payroll`) + `useHrRealtime()` returning `onApprovals/onTeam/onPayroll`
  — each subscribes a custom Socket.IO event on `onMounted` and detaches on
  `onUnmounted`. Empty key (e.g. non-employee admin) → no-op, so callers don't
  pre-gate. Mirrors the graceful degrade behaviour of the notification channel.
- `ApprovalInboxView`: subscribes `approvals:{manager Employee.name}` → reloads
  the inbox + refreshes the shell badge (`useBadgeCounts`) when a new
  leave/OT/correction/advance request arrives.
- `TeamTodayView` + `TeamAttendanceView`: subscribe `team:{manager
  Employee.name}` → re-run their loader on team check-in/out events.
- `PayrollReviewView`: subscribes `payroll:{company}` (company from the
  reviewer's Employee doc) → reloads the review on period status changes.
- `HrAppLayout`: shell-level `approvals:{manager_id}` subscription (bound after
  `fetchUser()` resolves, detached on logout) so the sidebar pending-approval
  badge bumps even when the inbox view isn't open — mirrors how the personal
  notification channel is managed.
- `npm run build` green. Affected view bundles grew ~0.1–0.3 kB. No
  `gege_custom` / `getOrderType` (real refs) / trader-role references introduced.

## 2026-06-21 — Backend `gege_hr` Frappe app (Milestone-1 foundation)
- The hr-ui frontend was feature-complete and degrading gracefully without a
  backend; the next project step was the **backend**. Created the installable
  Frappe app `gege_hr/` in the workspace root (`bench get-app` ready).
- App scaffold: `setup.py`, `requirements.txt`, `hooks.py` (doc_events for
  Shift Instance / Employee Checkin / Leave Application, daily + cron
  scheduler, `boot_session` injecting portal timezone + feature flags),
  `modules.txt` (module `gege_hr`), `patches.txt`.
- Core DocTypes (JSON + Python, module `gege_hr`):
  - `VN HR Portal Setting` (Single) — timezone + mobile/GPS/selfie/device
    flags, default policy/work location, payroll cutoff.
  - `VN Attendance Policy` (Master) — grace/thresholds, OT settings, night
    band, missing-log actions, penalty-rule child; full server validations
    (effective window, locked, penalty ordering, half<full day, version bump).
  - `VN Attendance Penalty Rule` (child table).
  - `VN Work Location` (Master) — geofence (lat/lng/radius) + Wi-Fi/IP.
  - `VN Mobile Checkin Attempt` (Transaction, MC-YYMMDD-###### naming) —
    audit + idempotency key (`client_request_id` unique).
- API layer (`gege_hr/gege_hr/api/`):
  - `auth.py` — `get_csrf_token` (guest), `login`, `logout`, `me` (user +
    roles + coarse portal role + employee mapping + portal timezone +
    home route), `get_boot_data` hook.
  - `attendance.py` — `today_status` (authoritative 12-state button_state
    mirroring hr-ui CHECKIN_STATES, shift/times/geo/lock context),
    `mobile_checkin` (GPS + idempotency + Redis 1/3s rate limit +
    server-side geofence, creates audit record + Employee Checkin, IN/OUT by
    parity), `my_logs`, `my_monthly_summary` (M1 Attendance-count fallbacks,
    OT pending M2), `team_daily_status`, hook stubs.
  - `shift.py` — `my_schedule` (from Shift Assignment), `shift_type_options`,
    `team_schedule`, hook stubs.
  - `leave.py` — `leave_type_options`, `my_leave_balance`, `my_applications`,
    hook stubs.
- Utils: `tz.py` (Asia/Ho_Chi_Minh default, `to_portal`, `combine_work_date`,
  `is_overnight`, `planned_window`, `split_by_night`, `utc_iso`),
  `employee.py` (User↔Employee, portal role), `ratelimit.py` (Redis INCR),
  `naming.py` (PREFIX-YYMMDD-XXXXXX).
- Verified: `python3 -m py_compile` clean across all modules; all DocType
  JSON valid; `hr-ui` `npm run build` still green (4.34s, 224 kB main bundle).
- No `gege_custom` / `getOrderType` / trader-role references introduced.
