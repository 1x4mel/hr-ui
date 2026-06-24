# Current Plan — HR Portal (hr-ui)

Tracks the active phase + what's next.

## Done
- Phase 0 (Setup & Skeleton) ✅
- Phase 1 (Foundation — Auth + Layout + Design System) ✅
- Phase 2 (Mobile Check-in: 12-state button, GPS/geofence, offline queue) ✅
- Milestone-2 "My Attendance" (`MonthlyAttendanceView`) ✅
- Milestone-2 "Leave Application" (`LeaveView` + `LeaveFormView` + `useLeave`) ✅
- Milestone-2 "Overtime Request" (`OvertimeView` + `OvertimeFormView` + `useOvertime`) ✅
- Milestone-2 "Correction Request" (`CorrectionView` + `CorrectionFormView` + `useCorrection`) ✅
- Milestone-2 "Schedule (My)" (`ScheduleView` + `useShift`) ✅
- Milestone-3 HR admin CRUD — `HrEmployeesView`, `HrUsersView`, `HrShiftsView`, `HrAttendanceAdminView`, `HrSettingsView` + `useAdmin` ✅

## Done (cont.)
- Approval Inbox (Manager) — `ApprovalInboxView` + `useApprovals` + `useBadgeCounts` ✅
- Team Today (Manager) — `TeamTodayView` + `attendance.team_daily_status` ✅
- Profile (Employee) — `ProfileView` (identity + HR info + leave balances + account) ✅
- Team Schedule (Manager) — `TeamScheduleView` + `shift.team_schedule` ✅
- Team Attendance (Manager) — `TeamAttendanceView` + `attendance.team_attendance` ✅
- Milestone-3 Payroll — `PayrollPeriodsView` + `PayrollReviewView` + `PayrollExportView` + `usePayroll` + `payroll.*` API ✅
- Milestone-3 Payslips (Employee) — `PayslipsView` + `PayslipDetailView` ✅
- Milestone-3 HR admin closing — `HrLockView` (period generate/lock/unlock + line preview), `HrExceptionsView` (resolve/ignore exceptions), `HrReportsView` (company KPIs + monthly period totals + Excel export) ✅
- **Notifications** — `useNotification` + `NotificationBell` (bell/badge/dropdown) + `notification.*` API + realtime personal-channel subscribe; unread count surfaced via `useBadgeCounts` ✅
- **Device Sync UI** — `useDevice` (list/sync/upload, graceful degrade) + `HrDevicesView` (device directory + status, on-demand sync, manual log upload) + `device.*` API surface + route `/hr/devices` + HR Admin sidebar entry; device status/label helpers in `hrStatus.js` + device domain constants in `constants.js` ✅

## Backend `gege_hr` (Milestone-1 foundation) — STARTED ✅
- Created the Frappe backend app `gege_hr/` in the workspace root (installable
  via `bench get-app`). App scaffold (`setup.py`, `hooks.py`, `modules.txt`,
  `patches.txt`) + `boot_session` injecting portal timezone + feature flags.
- Core DocTypes: `VN HR Portal Setting` (Single, timezone + flags),
  `VN Attendance Policy` (Master, grace/OT/night/penalty + full validations),
  `VN Attendance Penalty Rule` (child), `VN Work Location` (geofence),
  `VN Mobile Checkin Attempt` (audit/idempotency, MC-YYMMDD-###### naming).
- API layer (`api/`): `auth.py` (`get_csrf_token`/`login`/`logout`/`me`),
  `attendance.py` (`today_status` — 12-state machine, `mobile_checkin` — GPS +
  idempotency + 1/3s rate limit + geofence, `my_logs`, `my_monthly_summary`,
  `team_daily_status`), `shift.py` + `leave.py` read endpoints + hook stubs.
- Utils: `tz.py` (Asia/Ho_Chi_Minh, work_date, overnight, night-split),
  `employee.py` (User↔Employee, portal role), `ratelimit.py` (Redis INCR),
  `naming.py` (PREFIX-YYMMDD-XXXXXX).
- Verified: `py_compile` clean, all DocType JSON valid, `hr-ui` build still green.

## Next (Milestone-1 → M2 backend)
All planned Milestone-3 HR admin views, the notification shell, the device sync UI, and **all realtime Socket.IO HR channels** (plan v5 §14) are now wired. Remaining roadmap items:
1. **Payroll review flow** end-to-end once the `gege_hr` payroll endpoints ship (wire to live data).
2. ~~Realtime Socket.IO HR channels~~ ✅ — `approvals:{manager_id}`, `team:{manager_id}`, `payroll:{company}` now subscribed via `useHrRealtime`.
3. **Install `gege_hr`** into a bench (`bench get-app + install-app + migrate`) and smoke-test `auth.me` / `attendance.today_status` against real data.
4. **Work-Session calculation engine** (segments, night split, OT, payable_day) — replaces the M1 Attendance-count fallbacks in `my_monthly_summary` + powers the remaining DocTypes (Raw Log, Work Session, Shift Instance, Exception).
5. Optional full-page Notifications view (`/notifications`) if the dropdown inbox is outgrown.
6. Device CRUD (create/edit VN Attendance Device) — current view is sync + read-only list + manual upload.

## Backend dependency note
The above `gege_hr` endpoints are specced in `hr-ui-plan-v5.md` §10 but may not all be shipped yet. Each view MUST degrade gracefully (friendly message when API 404s), mirroring `AttendanceView`/`MonthlyAttendanceView`/`LeaveView`.

## Conventions to keep (from this phase)
- All chấm công logic through Day.js; counts via `formatQty`, times via `formatTime`.
- Row/status derivation helpers live in `hrStatus.js` (e.g. `attendanceRowStatus`, `approvalStateBadge`).
- Non-currency stat tiles → `StatTile.vue`; currency → `SummaryCard.vue`; plain balance cards → inline `bg-app-surface` cards (see `LeaveView`).
- Leave-type selectors reuse `SearchableSelect` with `{ label, value, description }`.
- Heavy libs (SheetJS) lazy-imported in their util wrapper, not in route views.
