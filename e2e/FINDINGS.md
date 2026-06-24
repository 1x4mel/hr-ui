# HR Portal — Playwright E2E Smoke Test Findings

**Date:** 2026-06-24
**Account:** `1x4mel@gmail.com`
**Harness:** [`e2e/full-smoke.spec.js`](e2e/full-smoke.spec.js) · [`playwright.config.js`](playwright.config.js)
**Run report:** `e2e-report.json`

## Result summary

- **Login (UI):** ✅ Successful — credentials accepted, redirected off `/login` to the dashboard.
- **Account roles:** The account has **Manager + HR** access (it could open team/HR routes). It has **no Employee role**, so the employee-only routes (`/attendance`, `/leave`, `/payslips`, …) correctly redirect to the NotFound page — this is **expected behaviour**, not an error.
- **37 routes visited**, **29 clean**, **8 routes produced backend-interaction errors** (genuine defects).

## Routes that passed cleanly
Dashboard, Handover, Team Today, Approval Inbox, Team Schedule, HR Users, HR Shifts, HR Shift Assignment, HR Devices, HR Audit, Leave Blackout, Attendance Lock, HR Reports, Leave Policy, Payroll Periods, Payroll Review, Payroll Export, Profile, plus all role-gated employee routes (NOACCESS = no Employee role).

## Failures (8) — with root cause

| # | Route | HTTP | Endpoint | Root cause |
|---|-------|------|----------|------------|
| 1 | `/hr/salary-structure` | **500** | `payroll_master.list_salary_assignments` | [`payroll_master.py`](../gege_hr/gege_hr/gege_hr/api/payroll_master.py):297 selects column **`to_date`** on *Salary Structure Assignment*, which does **not exist** → `pymysql OperationalError (1054) "Unknown column 'to_date'"`. |
| 2 | `/hr/settings` | **500** | `catalog_master.list_catalog_masters` (Leave Type) | [`catalog_master.py`](../gege_hr/gege_hr/gege_hr/api/catalog_master.py):144 passes the client-supplied field **`is_paid_leave`** straight to `frappe.get_all`; that column does **not exist** on this `tabLeave Type` table → `Unknown column 'is_paid_leave'`. |
| 3 | `/hr/exceptions` | 417 | `attendance.get_exceptions` | **Method does not exist** in backend — `gege_hr.api.attendance` has no `get_exceptions`. Frontend calls an undefined endpoint. |
| 4 | `/hr/leave-calendar` | 417 | `leave_calendar.get_leave_calendar` | `ValidationError: Thiếu hoặc sai company/year/month` — frontend does not pass the required `company`/`year`/`month` parameters (frontend↔backend contract mismatch). |
| 5 | `/team/attendance` | 417 | `attendance.team_attendance` | **Method does not exist** in backend — `gege_hr.api.attendance` has no `team_attendance`. |
| 6 | `/hr/employees` | **403** | `/api/resource/Company` | Frontend calls Frappe's raw REST resource endpoint directly; the logged-in user has **no read permission** on the *Company* DocType. |
| 7 | `/hr/onboarding` | **403** | `/api/resource/Company` | Same as #6 — direct resource call + missing Company read permission. |
| 8 | `/hr/attendance` | **403** | `/api/resource/VN Work Session` | Frontend calls raw `/api/resource/VN Work Session`; user lacks read permission on *VN Work Session*. |

## Recommended fixes

1. **`to_date` (item 1):** remove `to_date` from the field list in `list_salary_assignments` (SSA has only `from_date`), or add it as a real custom field.
2. **`is_paid_leave` (item 2):** the catalog master must validate requested fields against the DocType meta before querying, and/or create the missing custom field on Leave Type.
3. **Missing methods (items 3 & 5):** implement `attendance.get_exceptions` and `attendance.team_attendance` (or point the frontend at the real endpoint names).
4. **Leave calendar (item 4):** pass `company`/`year`/`month` from the view, or make the backend derive defaults.
5. **Direct resource + permissions (items 6–8):** route these look-ups through whitelisted methods (which already enforce HR permissions) instead of raw `/api/resource/`, or grant the HR role read access to *Company* and *VN Work Session*.

## How to re-run
```bash
cd hr-ui
E2E_EMAIL=1x4mel@gmail.com E2E_PASSWORD=Gege128 npx playwright test
# opens the trace of the failed run:
npx playwright show-trace test-results/full-smoke-HR-Portal-full*-*/trace.zip
```
