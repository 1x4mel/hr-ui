/**
 * useAdmin — HR admin CRUD orchestration (Milestone-3 — plan v5 §11 routes
 * /hr/employees, /hr/users, /hr/shifts, /hr/attendance, /hr/settings).
 *
 * Singleton composable fronting the standard-Frappe REST helpers (getList /
 * getDoc / createDoc / updateDoc / setValue / deleteDoc) for the admin-managed
 * DocTypes (Employee, User, Shift Type, plus the gege_hr master catalogs) and
 * the gege_hr attendance recalc endpoint.
 *
 * Degrades gracefully: every loader rejects with a friendly Vietnamese message
 * on permission/404 errors so each admin view can show its "backend pending /
 * không có quyền" state — mirroring useAttendanceClosing / usePayroll.
 */
import { ref, readonly } from 'vue'
import {
  getList,
  getDoc,
  createDoc,
  updateDoc,
  setValue,
  deleteDoc,
  recalculateWorkSession,
} from '../api/index.js'

// ---- shared state -----------------------------------------------------------
const loading = ref(false)
const saving = ref(false)
const error = ref('')

// ---- Employees --------------------------------------------------------------
const employees = ref([])

// ---- Users ------------------------------------------------------------------
const users = ref([])

// ---- Shift Types ------------------------------------------------------------
const shiftTypes = ref([])

// ---- Settings catalogs ------------------------------------------------------
const catalogs = ref({})          // { 'VN Work Location': [], 'VN Attendance Policy': [] }
const catalogsError = ref({})

const SESSION_FIELDS = [
  'name', 'employee', 'employee_name', 'work_date', 'shift_type',
  'shift_instance', 'status', 'first_checkin', 'last_checkout',
  'planned_start_time', 'planned_end_time', 'actual_within_shift_hours',
  'late_minutes', 'early_leave_minutes', 'overtime_hours', 'payable_day',
]
const sessions = ref([])
const sessionsError = ref('')

const EMPLOYEE_FIELDS = [
  'name', 'employee_name', 'status', 'company', 'department', 'branch',
  'designation', 'employment_type', 'gender', 'date_of_birth',
  'date_of_joining', 'cell_number', 'reports_to', 'user_id',
  'vn_employee_code', 'line_manager', 'default_work_location',
  'default_attendance_policy', 'allow_mobile_checkin', 'allow_remote_checkin',
  'payroll_group',
]

const USER_FIELDS = [
  'name', 'email', 'full_name', 'enabled', 'user_type', 'last_active',
]

const SHIFT_FIELDS = [
  'name', 'shift_name', 'start_time', 'end_time',
  'vn_is_overnight_shift', 'vn_shift_duration_hours',
  'vn_earliest_checkin_minutes', 'vn_latest_checkin_minutes',
  'vn_earliest_checkout_minutes', 'vn_latest_checkout_minutes',
  'vn_max_checkout_after_end_minutes', 'vn_allow_overtime_after_shift',
  'vn_allow_overtime_before_shift', 'vn_max_overtime_hours',
  'vn_max_total_work_hours',
]

function friendly(msg, fallback) {
  return (msg && String(msg).replace(/<[^>]*>/g, '').slice(0, 300)) || fallback
}

export function useAdmin() {
  // ---- Employees -----------------------------------------------------------
  async function loadEmployees({ search = '', status = '', limit = 100 } = {}) {
    loading.value = true
    error.value = ''
    try {
      const filters = []
      if (status) filters.push(['status', '=', status])
      if (search) filters.push(['employee_name', 'like', `%${search}%`])
      const rows = await getList('Employee', {
        fields: EMPLOYEE_FIELDS, filters, limit, order_by: 'employee_name asc',
      })
      employees.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      error.value = friendly(err?.message, 'Không tải được danh sách nhân viên (thiếu quyền hoặc backend chưa sẵn sàng).')
      employees.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  async function loadEmployee(name) {
    try {
      return await getDoc('Employee', name)
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được chi tiết nhân viên.'))
    }
  }

  async function saveEmployee(values, { isNew = false } = {}) {
    saving.value = true
    try {
      const doc = isNew
        ? await createDoc('Employee', values)
        : await updateDoc('Employee', values.name, stripMeta(values))
      // keep the list in sync
      await loadEmployees().catch(() => {})
      return doc
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không lưu được nhân viên.'))
    } finally {
      saving.value = false
    }
  }

  async function setEmployeeStatus(name, status) {
    saving.value = true
    try {
      const doc = await setValue('Employee', name, 'status', status)
      patchRow(employees.value, name, { status })
      return doc
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không đổi được trạng thái nhân viên.'))
    } finally {
      saving.value = false
    }
  }

  // ---- Users ---------------------------------------------------------------
  async function loadUsers({ search = '', enabled = '', limit = 100 } = {}) {
    loading.value = true
    error.value = ''
    try {
      const filters = []
      if (enabled !== '') filters.push(['enabled', enabled === 'true' ? 1 : 0])
      if (search) {
        filters.push([
          ['full_name', 'like', `%${search}%`],
          ['email', 'like', `%${search}%`],
        ])
      }
      const rows = await getList('User', {
        fields: USER_FIELDS,
        filters,
        or_filters: search
          ? [['full_name', 'like', `%${search}%`], ['email', 'like', `%${search}%`]]
          : null,
        limit,
        order_by: 'full_name asc',
      })
      const list = Array.isArray(rows) ? rows : []
      // Skip system / guest accounts from the admin view.
      users.value = list.filter(u => !['Guest', 'Administrator'].includes(u.name))
    } catch (err) {
      error.value = friendly(err?.message, 'Không tải được danh sách người dùng (thiếu quyền hoặc backend chưa sẵn sàng).')
      users.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  async function loadUserRoles(name) {
    try {
      const rows = await getList('Has Role', {
        fields: ['role', 'parent'],
        filters: [['parent', '=', name]],
        limit: 100,
      })
      return (Array.isArray(rows) ? rows : []).map(r => r.role)
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được vai trò người dùng.'))
    }
  }

  async function setUserEnabled(name, enabled) {
    saving.value = true
    try {
      const doc = await setValue('User', name, 'enabled', enabled ? 1 : 0)
      patchRow(users.value, name, { enabled: enabled ? 1 : 0 })
      return doc
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không đổi được trạng thái người dùng.'))
    } finally {
      saving.value = false
    }
  }

  // ---- Shift Types ---------------------------------------------------------
  async function loadShiftTypes() {
    loading.value = true
    error.value = ''
    try {
      const rows = await getList('Shift Type', {
        fields: SHIFT_FIELDS, limit: 200, order_by: 'name asc',
      })
      shiftTypes.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      error.value = friendly(err?.message, 'Không tải được ca làm việc (backend chưa sẵn sàng).')
      shiftTypes.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  async function saveShiftType(values, { isNew = false } = {}) {
    saving.value = true
    try {
      const doc = isNew
        ? await createDoc('Shift Type', values)
        : await updateDoc('Shift Type', values.name, stripMeta(values))
      await loadShiftTypes().catch(() => {})
      return doc
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không lưu được ca làm việc.'))
    } finally {
      saving.value = false
    }
  }

  async function deleteShiftType(name) {
    saving.value = true
    try {
      await deleteDoc('Shift Type', name)
      shiftTypes.value = shiftTypes.value.filter(s => s.name !== name)
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không xoá được ca làm việc.'))
    } finally {
      saving.value = false
    }
  }

  // ---- Attendance admin (Work Sessions) -----------------------------------
  async function loadSessions({ employee = '', search = '', fromDate = '', toDate = '', limit = 100 } = {}) {
    loading.value = true
    sessionsError.value = ''
    try {
      let rows
      if (employee || fromDate || toDate) {
        const filters = []
        if (employee) filters.push(['employee', '=', employee])
        if (fromDate) filters.push(['work_date', '>=', fromDate])
        if (toDate) filters.push(['work_date', '<=', toDate])
        rows = await getList('VN Work Session', {
          fields: SESSION_FIELDS, filters, limit, order_by: 'work_date desc',
        })
      } else {
        rows = await getList('VN Work Session', {
          fields: SESSION_FIELDS, limit, order_by: 'work_date desc',
        })
      }
      let list = Array.isArray(rows) ? rows : []
      if (search) {
        const q = search.toLowerCase()
        list = list.filter(r => String(r.employee_name || r.employee || '').toLowerCase().includes(q))
      }
      sessions.value = list
    } catch (err) {
      sessionsError.value = friendly(err?.message, 'Không tải được chấm công (DocType VN Work Session chưa sẵn sàng).')
      sessions.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  async function recalc(workSession) {
    saving.value = true
    try {
      return await recalculateWorkSession(workSession)
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tính lại được công (endpoint chưa sẵn sàng).'))
    } finally {
      saving.value = false
    }
  }

  // ---- Settings catalogs ---------------------------------------------------
  const CATALOG_DOCTYPES = [
    'VN Work Location',
    'VN Attendance Policy',
    'Leave Type',
    'Holiday List',
  ]

  async function loadCatalogs() {
    loading.value = true
    catalogsError.value = {}
    const next = {}
    await Promise.all(CATALOG_DOCTYPES.map(async (dt) => {
      try {
        const rows = await getList(dt, { fields: ['name'], limit: 200, order_by: 'name asc' })
        next[dt] = Array.isArray(rows) ? rows : []
      } catch (err) {
        next[dt] = []
        catalogsError.value[dt] = friendly(err?.message, `${dt} chưa sẵn sàng.`)
      }
    }))
    catalogs.value = next
    loading.value = false
  }

  return {
    // shared
    loading: readonly(loading),
    saving: readonly(saving),
    error: readonly(error),
    // employees
    employees,
    loadEmployees,
    loadEmployee,
    saveEmployee,
    setEmployeeStatus,
    // users
    users,
    loadUsers,
    loadUserRoles,
    setUserEnabled,
    // shift types
    shiftTypes,
    loadShiftTypes,
    saveShiftType,
    deleteShiftType,
    // attendance admin
    sessions,
    sessionsError: readonly(sessionsError),
    loadSessions,
    recalc,
    // settings catalogs
    catalogs,
    catalogsError: readonly(catalogsError),
    loadCatalogs,
    CATALOG_DOCTYPES,
  }
}

/** Remove Frappe meta keys + read-only fields before an updateDoc payload. */
function stripMeta(values) {
  const { name, owner, creation, modified, modified_by, docstatus, ...rest } = values || {}
  return rest
}

function patchRow(list, name, patch) {
  const idx = list.findIndex(r => r.name === name)
  if (idx !== -1) list[idx] = { ...list[idx], ...patch }
}
