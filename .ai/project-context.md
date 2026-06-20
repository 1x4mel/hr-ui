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

## Tham khảo
- Master plan: `../hr/md/hr-ui-plan-v5.md`
- DocType spec: `../hr/md/doctype-design.md`
- Foundation plan: `../hr/plans/hr-ui-foundation-plan.md`
- Nguồn reuse: `../hr/src` (trader-ui)
