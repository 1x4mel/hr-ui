# Current Plan — HR Portal (hr-ui)

Tracks the active phase + what's next.

## Done
- Phase 0 (Setup & Skeleton) ✅
- Phase 1 (Foundation — Auth + Layout + Design System) ✅
- Phase 2 (Mobile Check-in: 12-state button, GPS/geofence, offline queue) ✅
- Milestone-2 "My Attendance" (`MonthlyAttendanceView`) ✅
- Milestone-2 "Leave Application" (`LeaveView` + `LeaveFormView` + `useLeave`) ✅

## In progress / next (Milestone-2 — Employee & Manager MVP)
Remaining Employee self-service features, in suggested order:
1. **Overtime Request** — `OvertimeView` (list) + `OvertimeFormView`. APIs: `overtime.my_overtime_requests`, `overtime.submit_overtime_request`. `useOvertime.js`.
2. **Correction Request** — reuse `attendance.submit_correction_request`; entry from a Work-Session row in `MonthlyAttendanceView` (long-press / tap a row → "Yêu cầu điều chỉnh").
3. **Schedule (My)** — `ScheduleView`. APIs: `shift.my_schedule`, `shift.shift_type_options`. `useShift.js`.
4. **Approval Inbox** (Manager) — `ApprovalInboxView` + `TeamTodayView`. APIs: `approval.get_pending_approvals`, `approval.approve_request`, `approval.reject_request`, `approval.bulk_approve`, `attendance.team_daily_status`. `useApprovals.js` + `useBadgeCounts.js`.
5. **Profile** — `ProfileView` (employee self info, leave balances summary).

## Backend dependency note
The above `gege_hr` endpoints are specced in `hr-ui-plan-v5.md` §10 but may not all be shipped yet. Each view MUST degrade gracefully (friendly message when API 404s), mirroring `AttendanceView`/`MonthlyAttendanceView`/`LeaveView`.

## Conventions to keep (from this phase)
- All chấm công logic through Day.js; counts via `formatQty`, times via `formatTime`.
- Row/status derivation helpers live in `hrStatus.js` (e.g. `attendanceRowStatus`, `approvalStateBadge`).
- Non-currency stat tiles → `StatTile.vue`; currency → `SummaryCard.vue`; plain balance cards → inline `bg-app-surface` cards (see `LeaveView`).
- Leave-type selectors reuse `SearchableSelect` with `{ label, value, description }`.
- Heavy libs (SheetJS) lazy-imported in their util wrapper, not in route views.
