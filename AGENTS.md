# Agent Rules

## Commands
- Install:   `npm install`
- Dev:       `npm run dev` (port 5174, proxies to Frappe backend)
- Build:     `npm run build`
- Preview:   `npm run preview`

## Backend (Frappe bench)
- Bench dir:        `/home/frappe/frappe-bench` (run bench commands as user `frappe`)
- Start backend:    `su - frappe -c 'cd /home/frappe/frappe-bench && bench start'` → web :8000, socketio :9000
- Restart/stop:     bench is a foreground honcho stack; stop with the owning terminal / pkill
- Browser login:    http://localhost:8000  — `Administrator` / `Gege128`
- Site:             `erp.local` (default_site; also resolves via `/etc/hosts` → 127.0.0.1)
- Installed apps:   frappe 15.112.0, erpnext 15.112.0, hrms 15.61.0
- DB:               MariaDB 10.6 (root password `Gege128`); Redis on 6379 (DB1 cache / DB2 queue / DB3 socketio)
- gege_hr:          Installed (2026-06-20) at `apps/gege_hr`, registered on site `erp.local`. Ships `gege_hr.gege_hr.api.auth.me` (see `.ai/project-context.md`). Separate git repo; out-of-scope for this frontend repo.

## Rules
- Frontend-only repo. Backend lives in the separate `gege_hr` Frappe app — do not create backend files here.
- Không sửa file ngoài scope được giao trong `.ai/current-plan.md`.
- Luôn đọc pattern hiện có (trader-ui reuse + `.ai/coding-standards.md`) trước khi viết code.
- Vue 3.5 Composition API với `<script setup>` duy nhất. JavaScript only — KHÔNG TypeScript.
- Tailwind CSS 4 only — KHÔNG scoped CSS (trừ animation keyframes). KHÔNG tạo `tailwind.config.js`.
- State = module-level refs trong composables (singleton pattern).
- API layer = single file `src/api/index.js`. RPC paths bắt đầu `gege_hr.gege_hr.api.*`.
- Thư mục FLAT — không subdirectory trong `components/`, `composables/`, `views/`, `utils/`.
- Copy (không import via alias) component/composable từ trader-ui `/root/hr/src/`, chỉnh import paths. KHÔNG để lại tham chiếu `gege_custom`, `getOrderType`, hoặc trader roles.
- Form validation custom — không dùng library. Không dùng Pinia / TanStack / VeeValidate.
- Mọi logic chấm công dùng Day.js (plugins `utc`, `timezone`). KHÔNG format Native Date trực tiếp.
- Sau khi sửa: chạy `npm run build` và báo lỗi chính xác nếu fail.
- Commit nhỏ, mỗi commit một mục đích rõ. Model mặc định glm-4.7.
- Khi không chắc, hỏi lại thay vì đoán.

## Out of scope (không được đụng nếu chưa được duyệt)
- secrets / `.env.production` values thật, migration DB, file CI/CD production, backend `gege_hr/**`.
