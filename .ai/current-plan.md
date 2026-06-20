# Current Plan — HR Portal (hr-ui)

Tracks the active phase + what's next.

## Done
- Phase 0 (Setup & Skeleton) ✅
- Phase 1 (Foundation — Auth + Layout + Design System) ✅
- Phase 2 (Mobile Check-in: 12-state button, GPS/geofence, offline queue) ✅
- Milestone-2 "My Attendance" (`MonthlyAttendanceView`) ✅

## In progress / next (Milestone-2 — Employee & Manager MVP)
Remaining Employee self-service features, in suggested order:
1. **Leave Application** — `LeaveView` (list) + `LeaveFormView` (apply wizard). APIs: `leave.leave_type_options`, `leave.my_leave_balance`, `leave.my_applications`, `leave.preview_leave`, `leave.apply`, `leave.cancel_draft_or_pending`, `leave.request_cancellation`. Add `useLeave.js` composable (singleton). Stub the form with a leave-type `<SearchableSelect>`, date range (`DateRangeFilter`), and preview (balance impact + warnings) before submit.
2. **Overtime Request** — `OvertimeView` (list) + `OvertimeFormView`. APIs: `overtime.my_overtime_requests`, `overtime.submit_overtime_request`. `useOvertime.js`.
3. **Correction Request** — reuse `attendance.submit_correction_request`; entry from a Work-Session row in `MonthlyAttendanceView` (long-press / tap a row → "Yêu cầu điều chỉnh").
4. **Schedule (My)** — `ScheduleView`. APIs: `shift.my_schedule`, `shift.shift_type_options`. `useShift.js`.
5. **Approval Inbox** (Manager) — `ApprovalInboxView` + `TeamTodayView`. APIs: `approval.get_pending_approvals`, `approval.approve_request`, `approval.reject_request`, `approval.bulk_approve`, `attendance.team_daily_status`. `useApprovals.js` + `useBadgeCounts.js`.
6. **Profile** — `ProfileView` (employee self info, leave balances summary).

## Backend dependency note
The above `gege_hr` endpoints are specced in `hr-ui-plan-v5.md` §10 but may not all be shipped yet. Each view MUST degrade gracefully (friendly message when API 404s), mirroring `AttendanceView`/`MonthlyAttendanceView`.

## Conventions to keep (from this phase)
- All chấm công logic through Day.js; counts via `formatQty`, times via `formatTime`.
- Row/status derivation helpers live in `hrStatus.js` (e.g. `attendanceRowStatus`).
- Non-currency stat tiles → `StatTile.vue`; currency → `SummaryCard.vue`.
- Heavy libs (SheetJS) lazy-imported in their util wrapper, not in route views.
