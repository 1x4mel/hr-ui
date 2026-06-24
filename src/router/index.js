import { createRouter, createWebHistory } from 'vue-router'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useScrollMemory } from '../composables/useScrollMemory.js'
import HrAppLayout from '../components/HrAppLayout.vue'
import { HR_ROLES } from '../composables/useHrAuth.js'

// Route -> required HR role(s). 'any' = any authenticated user.
const E = [HR_ROLES.EMPLOYEE]
const M = [HR_ROLES.LINE_MANAGER]
const H = [HR_ROLES.HR_USER, HR_ROLES.HR_MANAGER]
const HM = [HR_ROLES.HR_MANAGER]
const P = [HR_ROLES.PAYROLL_USER, HR_ROLES.PAYROLL_MANAGER]
// Employee + HR (leave handover is a collaboration across both groups).
const EH = [...E, ...H]

const routes = [
  { path: '/login', component: () => import('../views/LoginView.vue'), name: 'LoginView' },
  {
    path: '/',
    component: HrAppLayout,
    meta: { auth: true },
    children: [
      { path: '', redirect: { name: 'DashboardView' } },
      { path: 'dashboard', component: () => import('../views/DashboardView.vue'), name: 'DashboardView' },

      // ── Employee ──
      { path: 'attendance', component: () => import('../views/AttendanceView.vue'), name: 'AttendanceView', meta: { roles: E } },
      { path: 'schedule', component: () => import('../views/ScheduleView.vue'), name: 'ScheduleView', meta: { roles: E } },
      { path: 'attendance/monthly', component: () => import('../views/MonthlyAttendanceView.vue'), name: 'MonthlyAttendanceView', meta: { roles: E } },
      { path: 'leave', component: () => import('../views/LeaveView.vue'), name: 'LeaveView', meta: { roles: E } },
      { path: 'leave/new', component: () => import('../views/LeaveFormView.vue'), name: 'LeaveFormView', meta: { roles: E } },
      { path: 'overtime', component: () => import('../views/OvertimeView.vue'), name: 'OvertimeView', meta: { roles: E } },
      { path: 'overtime/new', component: () => import('../views/OvertimeFormView.vue'), name: 'OvertimeFormView', meta: { roles: E } },
      { path: 'correction', component: () => import('../views/CorrectionView.vue'), name: 'CorrectionView', meta: { roles: E } },
      { path: 'correction/new', component: () => import('../views/CorrectionFormView.vue'), name: 'CorrectionFormView', meta: { roles: E } },
      { path: 'advance', component: () => import('../views/AdvanceView.vue'), name: 'AdvanceView', meta: { roles: E } },
      { path: 'payslips', component: () => import('../views/PayslipsView.vue'), name: 'PayslipsView', meta: { roles: E } },
      { path: 'payslips/:name', component: () => import('../views/PayslipDetailView.vue'), name: 'PayslipDetailView', meta: { roles: E } },
      { path: 'handover', component: () => import('../views/HandoverView.vue'), name: 'HandoverView', meta: { roles: EH } },
      { path: 'profile', component: () => import('../views/ProfileView.vue'), name: 'ProfileView', meta: { roles: E } },

      // ── Manager ──
      { path: 'team/today', component: () => import('../views/TeamTodayView.vue'), name: 'TeamTodayView', meta: { roles: M } },
      { path: 'approvals', component: () => import('../views/ApprovalInboxView.vue'), name: 'ApprovalInboxView', meta: { roles: M } },
      { path: 'team/schedule', component: () => import('../views/TeamScheduleView.vue'), name: 'TeamScheduleView', meta: { roles: M } },
      { path: 'team/attendance', component: () => import('../views/TeamAttendanceView.vue'), name: 'TeamAttendanceView', meta: { roles: M } },

      // ── HR Admin ──
      { path: 'hr/employees', component: () => import('../views/HrEmployeesView.vue'), name: 'HrEmployeesView', meta: { roles: H } },
      { path: 'hr/users', component: () => import('../views/HrUsersView.vue'), name: 'HrUsersView', meta: { roles: H } },
      { path: 'hr/shifts', component: () => import('../views/HrShiftsView.vue'), name: 'HrShiftsView', meta: { roles: H } },
      { path: 'hr/shift-assignment', component: () => import('../views/HrShiftAssignmentView.vue'), name: 'HrShiftAssignmentView', meta: { roles: H } },
      { path: 'hr/onboarding', component: () => import('../views/OnboardingWizardView.vue'), name: 'OnboardingWizardView', meta: { roles: HM } },
      { path: 'hr/attendance', component: () => import('../views/HrAttendanceAdminView.vue'), name: 'HrAttendanceAdminView', meta: { roles: H } },
      { path: 'hr/devices', component: () => import('../views/HrDevicesView.vue'), name: 'HrDevicesView', meta: { roles: H } },
      { path: 'hr/exceptions', component: () => import('../views/HrExceptionsView.vue'), name: 'HrExceptionsView', meta: { roles: H } },
      { path: 'hr/audit', component: () => import('../views/HrAuditView.vue'), name: 'HrAuditView', meta: { roles: H } },
      { path: 'hr/blackout', component: () => import('../views/HrBlackoutView.vue'), name: 'HrBlackoutView', meta: { roles: H } },
      { path: 'hr/leave-calendar', component: () => import('../views/LeaveCalendarView.vue'), name: 'LeaveCalendarView', meta: { roles: H } },
      { path: 'hr/lock', component: () => import('../views/HrLockView.vue'), name: 'HrLockView', meta: { roles: HM } },
      { path: 'hr/reports', component: () => import('../views/HrReportsView.vue'), name: 'HrReportsView', meta: { roles: H } },
      { path: 'hr/settings', component: () => import('../views/HrSettingsView.vue'), name: 'HrSettingsView', meta: { roles: HM } },
      { path: 'hr/salary-structure', component: () => import('../views/HrSalaryStructureView.vue'), name: 'HrSalaryStructureView', meta: { roles: HM } },
      { path: 'hr/leave-policy', component: () => import('../views/HrLeavePolicyView.vue'), name: 'HrLeavePolicyView', meta: { roles: HM } },

      // ── Payroll ──
      { path: 'payroll/periods', component: () => import('../views/PayrollPeriodsView.vue'), name: 'PayrollPeriodsView', meta: { roles: P } },
      { path: 'payroll/review', component: () => import('../views/PayrollReviewView.vue'), name: 'PayrollReviewView', meta: { roles: P } },
      { path: 'payroll/export', component: () => import('../views/PayrollExportView.vue'), name: 'PayrollExportView', meta: { roles: P } },

      { path: ':pathMatch(.*)*', component: () => import('../views/NotFoundView.vue'), name: 'NotFoundView' },
    ],
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (to.path === from.path) return false
    const { lastViewedObjectId } = useScrollMemory()
    if (lastViewedObjectId.value) return false
    return new Promise((resolve) => {
      setTimeout(() => resolve(savedPosition || { top: 0 }), 250)
    })
  },
})

// Handle stale-build / chunk-load failures — reload the page (copied pattern).
function isChunkLoadError(message) {
  return (
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Expected a JavaScript') ||
    message.includes('error loading dynamically imported module')
  )
}
let hasChunkError = false
function handleChunkError() {
  if (hasChunkError) return
  hasChunkError = true
  window.location.reload()
}
router.onError((error) => {
  const msg = error.message || ''
  if (isChunkLoadError(msg)) handleChunkError()
})

// Auth + role guard.
router.beforeEach(async (to) => {
  if (to.matched.some(record => record.meta.auth)) {
    const { fetchUser, isAdmin, roles } = useHrAuth()
    const user = await fetchUser()
    if (!user || user === 'Guest') return '/login'
    const allowed = to.meta.roles
    if (allowed && allowed.length > 0 && !(roles.value.some(r => allowed.includes(r)) || isAdmin.value)) {
      return { name: 'NotFoundView' }
    }
  }
})

// Session-expired → redirect to login.
import { onSessionExpired } from '../api/index.js'
let hasListener = false
function setupPermissionGuard() {
  if (hasListener) return
  hasListener = true
  const { clearAuth } = useHrAuth()
  onSessionExpired(() => {
    clearAuth()
    router.push('/login')
  })
}
setupPermissionGuard()

export default router
