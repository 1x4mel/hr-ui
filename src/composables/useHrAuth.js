import { ref, computed } from 'vue'
import { frappeCall, getLoggedInUser, getRoles } from '../api/index.js'
import { DEFAULT_PORTAL_TIMEZONE } from '../utils/constants.js'

// Singleton auth state shared across all components (plan v5 §8.4 / §16)
const user = ref('')
const roles = ref([])
const employee = ref(null)   // Employee doc (or null for non-employee users)
const portalTimezone = ref(DEFAULT_PORTAL_TIMEZONE)
const lastFetched = ref(0)
const CACHE_TTL = 5 * 60 * 1000 // 5 minutes

// Canonical HR role strings (plan v5 §16). Must match Frappe role names exactly.
export const HR_ROLES = {
  EMPLOYEE: 'Employee',
  LINE_MANAGER: 'Line Manager',
  HR_USER: 'HR User',
  HR_MANAGER: 'HR Manager',
  PAYROLL_USER: 'Payroll User',
  PAYROLL_MANAGER: 'Payroll Manager',
  SYSTEM_MANAGER: 'System Manager',
}

export function useHrAuth() {
  const isLoggedIn = computed(() => !!user.value && user.value !== 'Guest')

  // A user is an "employee" only if they have a linked Employee record.
  // Admin / IT / pure System Manager → employee = null → no employee/manager menus.
  const isEmployee = computed(() => !!employee.value && roles.value.includes(HR_ROLES.EMPLOYEE))
  const isManager = computed(() => roles.value.includes(HR_ROLES.LINE_MANAGER))
  const isHrUser = computed(() => roles.value.includes(HR_ROLES.HR_USER))
  const isHrManager = computed(() => roles.value.includes(HR_ROLES.HR_MANAGER))
  const isPayrollUser = computed(() => roles.value.includes(HR_ROLES.PAYROLL_USER))
  const isPayrollManager = computed(() => roles.value.includes(HR_ROLES.PAYROLL_MANAGER))
  const isAdmin = computed(() =>
    user.value === 'Administrator' ||
    roles.value.includes(HR_ROLES.SYSTEM_MANAGER) ||
    roles.value.includes('Administrator')
  )

  /**
   * Fetch the current session via gege_hr auth.me.
   * Graceful fallback (plan v5 §9 risks): if the gege_hr backend hasn't shipped yet,
   * fall back to vanilla Frappe (get_logged_user + Has Role). In that case
   * employee stays null and the employee/manager UI is hidden — but login still works.
   */
  async function fetchUser(force = false) {
    const now = Date.now()
    if (!force && user.value && user.value !== 'Guest' && (now - lastFetched.value) < CACHE_TTL) {
      return user.value
    }

    let me = null
    try {
      me = await frappeCall('gege_hr.gege_hr.api.auth.me')
    } catch (e) {
      // gege_hr backend not available — vanilla Frappe fallback.
      me = null
    }

    if (me && (me.user || me.name)) {
      user.value = me.user || me.name
      roles.value = me.roles || []
      employee.value = me.employee || null
      portalTimezone.value = me.portal_timezone || me.timezone || DEFAULT_PORTAL_TIMEZONE
    } else {
      const [u, r] = await Promise.all([getLoggedInUser(), getRoles()])
      user.value = u || 'Guest'
      roles.value = r || []
      employee.value = null
      portalTimezone.value = DEFAULT_PORTAL_TIMEZONE
    }

    lastFetched.value = Date.now()
    return user.value
  }

  function clearAuth() {
    user.value = ''
    roles.value = []
    employee.value = null
    portalTimezone.value = DEFAULT_PORTAL_TIMEZONE
    lastFetched.value = 0
  }

  /** Redirect target after login, based on role (plan v5 §11 / §18.9). */
  function homeRoute() {
    if (isManager.value) return '/team/today'
    if (isEmployee.value) return '/attendance'
    return '/dashboard'
  }

  return {
    user,
    roles,
    employee,
    portalTimezone,
    isLoggedIn,
    isEmployee,
    isManager,
    isHrUser,
    isHrManager,
    isPayrollUser,
    isPayrollManager,
    isAdmin,
    fetchUser,
    clearAuth,
    homeRoute,
  }
}
