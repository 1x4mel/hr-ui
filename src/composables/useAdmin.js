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
  frappeCall,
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

// VN Attendance Work Session real fieldnames (the previous list used fictional
// columns — status/first_checkin/last_checkout/planned_start_time/
// planned_end_time/overtime_hours — which Frappe's /api/resource rejected with
// 417 "Field not permitted in query").
const SESSION_FIELDS = [
  'name', 'employee', 'employee_name', 'work_date', 'shift_type',
  'shift_instance', 'calculation_status', 'actual_checkin', 'actual_checkout',
  'planned_start', 'planned_end', 'actual_within_shift_hours',
  'late_minutes', 'early_leave_minutes', 'approved_overtime_hours', 'payable_day',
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
  'name', 'start_time', 'end_time',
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
        rows = await getList('VN Attendance Work Session', {
          fields: SESSION_FIELDS, filters, limit, order_by: 'work_date desc',
        })
      } else {
        rows = await getList('VN Attendance Work Session', {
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

  // ---- Zero-Frappe: User creation & roles (G1 + G2) -----------------------
  // Portal roles HR Manager may assign (mirrors backend PORTAL_ROLES).
  const ASSIGNABLE_ROLES = [
    'Employee', 'Line Manager', 'HR User', 'HR Manager',
    'Payroll User', 'Payroll Manager',
  ]
  const creatingUser = ref(false)

  async function loadAssignableRoles() {
    try {
      const rows = await frappeCall('gege_hr.gege_hr.api.admin.get_assignable_roles')
      return Array.isArray(rows) ? rows.map(r => r.value) : ASSIGNABLE_ROLES
    } catch {
      return ASSIGNABLE_ROLES
    }
  }

  async function createUser({ email, full_name, first_name, last_name, roles = [], send_welcome_email = true }) {
    creatingUser.value = true
    try {
      const doc = await frappeCall('gege_hr.gege_hr.api.admin.create_user', {
        email, full_name, first_name, last_name,
        roles, send_welcome_email: send_welcome_email ? 1 : 0,
      })
      await loadUsers().catch(() => {})
      return doc
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tạo được tài khoản.'))
    } finally {
      creatingUser.value = false
    }
  }

  async function assignRoles(user, roles) {
    saving.value = true
    try {
      return await frappeCall('gege_hr.gege_hr.api.admin.assign_roles', { user, roles })
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không gán được vai trò.'))
    } finally {
      saving.value = false
    }
  }

  async function removeRoles(user, roles) {
    saving.value = true
    try {
      return await frappeCall('gege_hr.gege_hr.api.admin.remove_roles', { user, roles })
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không gỡ được vai trò.'))
    } finally {
      saving.value = false
    }
  }

  async function linkUserToEmployee(employee, user) {
    saving.value = true
    try {
      return await frappeCall('gege_hr.gege_hr.api.admin.link_user_to_employee', { employee, user })
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không liên kết được tài khoản với nhân viên.'))
    } finally {
      saving.value = false
    }
  }

  // ---- Zero-Frappe: Shift Assignment (G3) ----------------------------------
  const shiftAssignments = ref([])
  const shiftAssignmentsError = ref('')

  async function loadShiftAssignments({ employee = '', shift_type = '', status = '', from_date = '', to_date = '', limit = 100 } = {}) {
    loading.value = true
    shiftAssignmentsError.value = ''
    try {
      const params = { limit }
      if (employee) params.employee = employee
      if (shift_type) params.shift_type = shift_type
      if (status) params.status = status
      if (from_date) params.from_date = from_date
      if (to_date) params.to_date = to_date
      const rows = await frappeCall('gege_hr.gege_hr.api.admin.list_shift_assignments', params)
      shiftAssignments.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      shiftAssignmentsError.value = friendly(err?.message, 'Không tải được gán ca làm việc (endpoint chưa sẵn sàng).')
      shiftAssignments.value = []
    } finally {
      loading.value = false
    }
  }

  async function createShiftAssignment(values) {
    saving.value = true
    try {
      const doc = await frappeCall('gege_hr.gege_hr.api.admin.create_shift_assignment', values)
      await loadShiftAssignments().catch(() => {})
      return doc
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không gán được ca làm việc.'))
    } finally {
      saving.value = false
    }
  }

  async function endShiftAssignment(name, end_date) {
    saving.value = true
    try {
      const doc = await frappeCall('gege_hr.gege_hr.api.admin.end_shift_assignment', { name, end_date })
      await loadShiftAssignments().catch(() => {})
      return doc
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không kết thúc được ca làm việc.'))
    } finally {
      saving.value = false
    }
  }

  // ---- Zero-Frappe: Generic master list + CRUD (G5 + G6) ------------------
  // Catalog masters (Department, Designation, Branch, Employment Type, VN Work
  // Location, Leave Type, …) are NOT granted read/write to HR Manager by
  // Frappe's default role permissions, so the generic /api/resource REST path
  // (getList/createDoc/updateDoc/deleteDoc) denies them:
  //   "User … does not have doctype access via role permission for document Department"
  // We route them through the dedicated catalog_master RPC (gated by
  // _require_hr_admin + ignore_permissions) — the same pattern the payroll &
  // holiday masters already use.
  const CATALOG_API = 'gege_hr.gege_hr.api.catalog_master'
  /**
   * Load rows of a master DocType with the given field projection.
   * Used by MasterCatalogManager (plan §4.5) which needs the editable
   * fields — unlike loadCatalogs() which only fetches `name` for counts.
   */
  async function loadMaster(doctype, fields = ['name'], { search = '', limit = 200 } = {}) {
    loading.value = true
    try {
      const rows = await frappeCall(`${CATALOG_API}.list_catalog_masters`, {
        doctype, fields, search, limit,
      })
      return Array.isArray(rows) ? rows : []
    } catch (err) {
      throw new Error(friendly(err?.message, `${doctype} chưa sẵn sàng hoặc bạn không có quyền.`))
    } finally {
      loading.value = false
    }
  }

  async function saveMaster(doctype, values, { isNew = false } = {}) {
    saving.value = true
    try {
      const doc = await frappeCall(`${CATALOG_API}.save_catalog_master`, {
        doctype, values, is_new: isNew ? 1 : 0,
      })
      await loadCatalogs().catch(() => {})
      return doc
    } catch (err) {
      throw new Error(friendly(err?.message, `Không lưu được ${doctype}.`))
    } finally {
      saving.value = false
    }
  }

  async function deleteMaster(doctype, name) {
    saving.value = true
    try {
      await frappeCall(`${CATALOG_API}.delete_catalog_master`, { doctype, name })
      await loadCatalogs().catch(() => {})
    } catch (err) {
      throw new Error(friendly(err?.message, `Không xoá được ${doctype}.`))
    } finally {
      saving.value = false
    }
  }

  // ---- Settings catalogs ---------------------------------------------------
  // G5 (gege_hr masters) + G6 (org structure — plan §4.5). Each is surfaced
  // in HrSettingsView as a MasterCatalogManager card with full CRUD.
  const CATALOG_DOCTYPES = [
    'VN Work Location',
    'VN Attendance Policy',
    'Leave Type',
    'Holiday List',
    'Department',
    'Designation',
    'Branch',
    'Employment Type',
  ]

  async function loadCatalogs() {
    loading.value = true
    catalogsError.value = {}
    const next = {}
    await Promise.all(CATALOG_DOCTYPES.map(async (dt) => {
      try {
        const rows = await frappeCall(`${CATALOG_API}.list_catalog_masters`, {
          doctype: dt, fields: ['name'], limit: 200,
        })
        next[dt] = Array.isArray(rows) ? rows : []
      } catch (err) {
        next[dt] = []
        catalogsError.value[dt] = friendly(err?.message, `${dt} chưa sẵn sàng.`)
      }
    }))
    catalogs.value = next
    loading.value = false
  }

  // ---- Zero-Frappe P2: Payroll / Leave Master (G8 + G9) ---------------------
  // Wrappers for gege_hr.api.payroll_master — validated, audited RPC endpoints
  // (NOT the generic REST helpers) because these docs carry child-table rows and
  // sensitive validation that must run server-side.
  const salaryStructures = ref([])
  const salaryAssignments = ref([])
  const leavePeriods = ref([])
  const leavePolicies = ref([])
  const leavePolicyAssignments = ref([])
  const holidayLists = ref([])
  const PAYROLL_API = 'gege_hr.gege_hr.api.payroll_master'
  const HOLIDAY_API = 'gege_hr.gege_hr.api.holiday_master'

  async function loadSalaryStructures({ company = '', isActive = 1, limit = 200 } = {}) {
    loading.value = true
    try {
      const rows = await frappeCall(`${PAYROLL_API}.list_salary_structures`, {
        company, is_active: isActive ? 1 : 0, limit,
      })
      salaryStructures.value = Array.isArray(rows) ? rows : []
      return salaryStructures.value
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được danh sách cấu trúc lương.'))
    } finally {
      loading.value = false
    }
  }

  async function getSalaryStructure(name) {
    try {
      return await frappeCall(`${PAYROLL_API}.get_salary_structure`, { name })
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được cấu trúc lương.'))
    }
  }

  async function saveSalaryStructure(values) {
    saving.value = true
    try {
      const res = await frappeCall(`${PAYROLL_API}.save_salary_structure`, values)
      await loadSalaryStructures().catch(() => {})
      return res
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không lưu được cấu trúc lương.'))
    } finally {
      saving.value = false
    }
  }

  async function assignSalaryStructure(values) {
    saving.value = true
    try {
      const res = await frappeCall(`${PAYROLL_API}.assign_salary_structure`, values)
      await loadSalaryAssignments({ employee: values.employee }).catch(() => {})
      return res
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không gán được cấu trúc lương.'))
    } finally {
      saving.value = false
    }
  }

  async function loadSalaryAssignments({ employee = '', limit = 200 } = {}) {
    loading.value = true
    try {
      const rows = await frappeCall(`${PAYROLL_API}.list_salary_assignments`, { employee, limit })
      salaryAssignments.value = Array.isArray(rows) ? rows : []
      return salaryAssignments.value
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được lịch sử gán lương.'))
    } finally {
      loading.value = false
    }
  }

  async function loadLeavePeriods({ company = '', isActive = 1, limit = 100 } = {}) {
    loading.value = true
    try {
      const rows = await frappeCall(`${PAYROLL_API}.list_leave_periods`, {
        company, is_active: isActive ? 1 : 0, limit,
      })
      leavePeriods.value = Array.isArray(rows) ? rows : []
      return leavePeriods.value
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được kỳ nghỉ phép.'))
    } finally {
      loading.value = false
    }
  }

  async function createLeavePeriod(values) {
    saving.value = true
    try {
      const res = await frappeCall(`${PAYROLL_API}.create_leave_period`, values)
      await loadLeavePeriods().catch(() => {})
      return res
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tạo được kỳ nghỉ phép.'))
    } finally {
      saving.value = false
    }
  }

  async function loadLeavePolicies({ limit = 200 } = {}) {
    loading.value = true
    try {
      const rows = await frappeCall(`${PAYROLL_API}.list_leave_policies`, { limit })
      leavePolicies.value = Array.isArray(rows) ? rows : []
      return leavePolicies.value
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được chính sách phép.'))
    } finally {
      loading.value = false
    }
  }

  async function saveLeavePolicy(values) {
    saving.value = true
    try {
      const res = await frappeCall(`${PAYROLL_API}.save_leave_policy`, values)
      await loadLeavePolicies().catch(() => {})
      return res
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không lưu được chính sách phép.'))
    } finally {
      saving.value = false
    }
  }

  async function assignLeavePolicy(values) {
    saving.value = true
    try {
      const res = await frappeCall(`${PAYROLL_API}.assign_leave_policy`, values)
      await loadLeavePolicyAssignments({ employee: values.employee }).catch(() => {})
      return res
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không gán được chính sách phép.'))
    } finally {
      saving.value = false
    }
  }

  async function loadLeavePolicyAssignments({ employee = '', limit = 200 } = {}) {
    loading.value = true
    try {
      const rows = await frappeCall(`${PAYROLL_API}.list_leave_policy_assignments`, { employee, limit })
      leavePolicyAssignments.value = Array.isArray(rows) ? rows : []
      return leavePolicyAssignments.value
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được lịch sử gán chính sách phép.'))
    } finally {
      loading.value = false
    }
  }

  // Zero-Frappe P2 remainder: Holiday List master (child-table doc → dedicated RPC).
  async function loadHolidayLists({ company = '', limit = 200 } = {}) {
    loading.value = true
    try {
      const rows = await frappeCall(`${HOLIDAY_API}.list_holiday_lists`, { company, limit })
      holidayLists.value = Array.isArray(rows) ? rows : []
      return holidayLists.value
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được danh sách ngày lễ.'))
    } finally {
      loading.value = false
    }
  }

  async function getHolidayList(name) {
    try {
      return await frappeCall(`${HOLIDAY_API}.get_holiday_list`, { name })
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không tải được danh sách ngày lễ.'))
    }
  }

  async function saveHolidayList(values) {
    saving.value = true
    try {
      const res = await frappeCall(`${HOLIDAY_API}.save_holiday_list`, values)
      await loadHolidayLists().catch(() => {})
      return res
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không lưu được danh sách ngày lễ.'))
    } finally {
      saving.value = false
    }
  }

  async function deleteHolidayList(name) {
    saving.value = true
    try {
      const res = await frappeCall(`${HOLIDAY_API}.delete_holiday_list`, { name })
      await loadHolidayLists().catch(() => {})
      return res
    } catch (err) {
      throw new Error(friendly(err?.message, 'Không xóa được danh sách ngày lễ.'))
    } finally {
      saving.value = false
    }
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
    // Zero-Frappe: user creation & roles (G1 + G2)
    ASSIGNABLE_ROLES,
    creatingUser: readonly(creatingUser),
    loadAssignableRoles,
    createUser,
    assignRoles,
    removeRoles,
    linkUserToEmployee,
    // Zero-Frappe: shift assignment (G3)
    shiftAssignments,
    shiftAssignmentsError: readonly(shiftAssignmentsError),
    loadShiftAssignments,
    createShiftAssignment,
    endShiftAssignment,
    // Zero-Frappe: generic master list + CRUD (G5 + G6)
    loadMaster,
    saveMaster,
    deleteMaster,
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
    // Zero-Frappe P2: Payroll / Leave Master (G8 + G9)
    salaryStructures,
    salaryAssignments,
    leavePeriods,
    leavePolicies,
    leavePolicyAssignments,
    loadSalaryStructures,
    getSalaryStructure,
    saveSalaryStructure,
    assignSalaryStructure,
    loadSalaryAssignments,
    loadLeavePeriods,
    createLeavePeriod,
    loadLeavePolicies,
    saveLeavePolicy,
    assignLeavePolicy,
    loadLeavePolicyAssignments,
    // Zero-Frappe P2 remainder: Holiday List master
    holidayLists,
    loadHolidayLists,
    getHolidayList,
    saveHolidayList,
    deleteHolidayList,
  }
}

/** Remove Frappe meta keys + read-only fields before an updateDoc payload. */
function stripMeta(values) {
  // Strip Frappe meta keys + read-only fields before an updateDoc payload.
  const META_KEYS = ['name', 'owner', 'creation', 'modified', 'modified_by', 'docstatus']
  const rest = {}
  for (const [key, value] of Object.entries(values || {})) {
    if (!META_KEYS.includes(key)) rest[key] = value
  }
  return rest
}

function patchRow(list, name, patch) {
  const idx = list.findIndex(r => r.name === name)
  if (idx !== -1) list[idx] = { ...list[idx], ...patch }
}
