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
