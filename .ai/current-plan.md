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

## Next (Milestone-3 polish / Phase 2+ business)
All planned Milestone-3 HR admin views, the notification shell, the device sync UI, and **all realtime Socket.IO HR channels** (plan v5 §14) are now wired. Remaining roadmap items:
1. **Payroll review flow** end-to-end once `gege_hr` backend ships (wire to live data).
2. ~~Realtime Socket.IO HR channels~~ ✅ — `approvals:{manager_id}`, `team:{manager_id}`, `payroll:{company}` now subscribed via `useHrRealtime` (see task-log 2026-06-21).
3. Optional full-page Notifications view (`/notifications`) if the dropdown inbox is outgrown (routes currently fixed at 28).
4. Device CRUD (create/edit VN Attendance Device) — current view is sync + read-only list + manual upload; full device master editing deferred.

## Backend dependency note
The above `gege_hr` endpoints are specced in `hr-ui-plan-v5.md` §10 but may not all be shipped yet. Each view MUST degrade gracefully (friendly message when API 404s), mirroring `AttendanceView`/`MonthlyAttendanceView`/`LeaveView`.

## Conventions to keep (from this phase)
- All chấm công logic through Day.js; counts via `formatQty`, times via `formatTime`.
- Row/status derivation helpers live in `hrStatus.js` (e.g. `attendanceRowStatus`, `approvalStateBadge`).
- Non-currency stat tiles → `StatTile.vue`; currency → `SummaryCard.vue`; plain balance cards → inline `bg-app-surface` cards (see `LeaveView`).
- Leave-type selectors reuse `SearchableSelect` with `{ label, value, description }`.
- Heavy libs (SheetJS) lazy-imported in their util wrapper, not in route views.
