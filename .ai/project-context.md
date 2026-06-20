# Project Context — HR Portal (hr-ui)

## Mục tiêu
Frontend SPA cho hệ thống Quản lý Nhân sự & Chấm công Việt Nam (plan v5).
Phase 0 (Setup) + Phase 1 (Foundation) — nền tảng tái sử dụng từ trader-ui.

## Tech Stack
- Vue 3.5 (`<script setup>`, JavaScript only — no TypeScript)
- Vite 8
- Tailwind CSS 4 (`@import "tailwindcss"` + `@theme`, không có tailwind.config.js)
- Vue Router 4 (auth/role guard + chunk-error reload)
- socket.io-client ^4, day.js (+utc/+timezone), SheetJS (xlsx)

## Backend
- Frappe / ERPNext với custom app `gege_hr`
- RPC paths: `gege_hr.gege_hr.api.*`
- Phase 1 chạy được trên vanilla Frappe (fallback khi gege_hr chưa ship)

## Quy ước kiến trúc
- Copy-not-alias: copy components từ trader-ui, KHÔNG alias/symlink
- FLAT directory: không subdirectory trong components/composables/views/utils
- 6 semantic tokens: app-bg, app-surface, app-border, app-text-primary/secondary/muted
- HR semantic palette: emerald (on-time), amber (warning), red (danger), sky (OT), violet (leave), gray (neutral)
- Module-level refs singleton pattern trong composables (useHrAuth)
- Timezone: Asia/Ho_Chi_Minh (UTC+7) mặc định

## Roles
Employee, Line Manager, HR User, HR Manager, Payroll User, Payroll Manager, System Manager

## Backend (đã cài — Frappe bench, 2026-06-20)
- Bench dir: `/home/frappe/frappe-bench` (user `frappe`)
- Site: `erp.local` (default_site) — login `Administrator` / `Gege128`
- Apps: frappe 15.112.0, erpnext 15.112.0, **hrms 15.61.0** (Frappe HR: Shift Type, Employee, Holiday List, Employee Checkin, Attendance, Leave Application)
- Web :8000 · Socket.IO :9000 · MariaDB (root pw `Gege128`) · Redis 6379 (DB1/2/3)
- `/etc/hosts`: `127.0.0.1 erp.local` — khớp vite proxy + `allowedHosts`
- gege_hr custom app: **đã cài** (2026-06-20) — `apps/gege_hr`, install vào site `erp.local` (`bench --site erp.local list-apps` → frappe/erpnext/hrms/gege_hr).
  - Git repo riêng tại `apps/gege_hr` (commit `547a337`). Out-of-scope đối với hr-ui repo.
  - Endpoint đã ship: `gege_hr.gege_hr.api.auth.me` → `{ user, roles, employee, portal_timezone, full_name, default_company }`. Guest bị chặn ở tầng whitelist (PermissionError).
  - `after_install` tạo 7 HR role chuẩn (plan v5 §16): Employee, Line Manager, HR User, HR Manager, Payroll User, Payroll Manager (+System Manager có sẵn).
  - Module Frappe: "Gege HR" → scrub → package `gege_hr.gege_hr` (RPC path `gege_hr.gege_hr.api.*` khớp plan v5 §2.6 & useHrAuth).
- Lệnh khởi động backend: `su - frappe -c 'cd /home/frappe/frappe-bench && bench start'`

## Tham khảo
- Master plan: `../hr/md/hr-ui-plan-v5.md`
- DocType spec: `../hr/md/doctype-design.md`
- Foundation plan: `../hr/plans/hr-ui-foundation-plan.md`
- Cài Frappe: `../hr/plans/frappe-install.md`
- Nguồn reuse: `../hr/src` (trader-ui)
