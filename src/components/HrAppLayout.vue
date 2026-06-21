<template>
  <div class="h-screen bg-app-bg text-app-text-primary flex overflow-hidden transition-colors duration-200">
    <!-- Mobile backdrop -->
    <div v-if="sidebarOpen" class="fixed inset-0 bg-black/60 z-40 md:hidden" @click="sidebarOpen = false"></div>

    <!-- Desktop hover trigger strip (hidden when pinned) -->
    <div v-if="!sidebarPinned" class="hidden md:block fixed left-0 top-0 w-4 h-full z-40 cursor-pointer"
      @mouseenter="cancelClose(); sidebarHover = true"></div>

    <!-- Sidebar (desktop + mobile drawer) -->
    <aside
      :class="[
        'w-60 bg-app-surface border-r border-app-border flex flex-col fixed h-full z-50 transition-transform duration-150',
        (sidebarOpen || sidebarHover || sidebarPinned) ? 'translate-x-0' : '-translate-x-full',
      ]"
      @mouseenter="cancelClose(); sidebarHover = true"
      @mouseleave="scheduleCloseSidebar"
      @wheel.stop
      @click="cancelClose(); sidebarHover = true"
    >
      <div class="px-5 py-5 border-b border-app-border flex items-center justify-between">
        <div>
          <h1 class="text-app-text-primary font-bold text-lg tracking-tight">🧑‍💼 HR Portal</h1>
          <p class="text-app-text-muted text-xs mt-0.5">Quản lý Nhân sự & Chấm công</p>
        </div>
        <div class="flex items-center gap-1">
          <!-- Notification bell (desktop) -->
          <NotificationBell class="hidden md:flex" />
          <button @click="togglePin"
            class="hidden md:flex w-7 h-7 items-center justify-center rounded-md transition text-sm"
            :class="sidebarPinned ? 'bg-indigo-600 text-white' : 'text-app-text-muted hover:bg-indigo-500/10 hover:text-indigo-600'"
            :title="sidebarPinned ? 'Bỏ ghim' : 'Ghim sidebar'">
            <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
              <path v-if="sidebarPinned" d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z"/>
              <path v-else d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z" opacity=".3"/>
              <path v-if="!sidebarPinned" d="M2 17h4l3 3v-3h3v-2H2v2z" opacity=".7"/>
            </svg>
          </button>
          <button @click="sidebarOpen = false" class="md:hidden text-app-text-secondary hover:text-app-text-primary p-1">
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
      </div>

      <nav class="flex-1 px-3 py-4 space-y-1 overflow-y-auto overscroll-y-contain">
        <template v-for="(section, si) in navSections" :key="section.title">
          <p class="text-app-text-muted text-[10px] px-3 pb-1 uppercase font-bold tracking-widest"
             :class="{ 'pt-3': si > 0 }">{{ section.title }}</p>
          <router-link v-for="item in section.items" :key="item.to" :to="item.to" @click="sidebarOpen = false"
            class="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition"
            :class="isActive(item.to) ? 'bg-indigo-600 text-white' : 'text-app-text-secondary hover:bg-indigo-500/10 hover:text-indigo-600'">
            <span class="text-base">{{ item.icon }}</span>
            <span>{{ item.label }}</span>
            <span v-if="item.badge && item.badge > 0"
              class="ml-auto bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[20px] h-5 px-1 flex items-center justify-center">
              {{ item.badge > 999 ? '999+' : item.badge }}
            </span>
          </router-link>
        </template>
      </nav>

      <div class="px-3 py-4 border-t border-app-border space-y-2">
        <button @click="toggleTheme"
          class="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-indigo-500/10 text-app-text-secondary hover:text-indigo-600 transition text-left group">
          <span class="text-lg group-hover:scale-110 transition-transform">{{ theme === 'dark' ? '🌙' : '☀️' }}</span>
          <span class="text-xs font-medium">{{ theme === 'dark' ? 'Dark Mode' : 'Light Mode' }}</span>
        </button>

        <button @click="menuOpen = !menuOpen"
          class="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-indigo-500/10 transition text-left group">
          <div class="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-lg shadow-indigo-600/20">
            {{ initials }}
          </div>
          <div class="flex-1 min-w-0">
            <p class="text-app-text-primary text-xs font-bold truncate">{{ displayName }}</p>
            <p class="text-app-text-muted text-xs truncate">{{ primaryRoleLabel }}</p>
          </div>
          <span class="text-app-text-muted text-xs transition-transform" :class="{ 'rotate-180': menuOpen }">▼</span>
        </button>
        <div v-if="menuOpen" class="mt-1 bg-app-surface rounded-lg overflow-hidden border border-app-border shadow-2xl">
          <router-link v-if="isEmployee" to="/profile" @click="menuOpen = false"
            class="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-app-text-secondary hover:bg-indigo-500/10 hover:text-indigo-600 transition font-medium">
            <span>👤</span> Hồ sơ
          </router-link>
          <button @click="handleLogout"
            class="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-red-500 hover:bg-red-500/10 transition font-medium">
            <span>🚪</span> Đăng xuất
          </button>
        </div>
      </div>
    </aside>

    <!-- Main content -->
    <main class="flex-1 flex flex-col min-h-0 transition-colors duration-200"
          :class="(sidebarHover || sidebarPinned) ? 'md:ml-60' : 'md:ml-0'"
          style="transition: margin-left 150ms;">
      <!-- Mobile top bar -->
      <div class="md:hidden flex items-center gap-3 px-4 py-3 bg-app-surface border-b border-app-border z-30 transition-colors duration-200"
           :style="{ paddingTop: 'calc(0.75rem + var(--safe-top))' }">
        <button @click="sidebarOpen = true" class="text-app-text-secondary hover:text-app-text-primary p-1">
          <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/></svg>
        </button>
        <h1 class="text-app-text-primary font-bold text-base flex-1">🧑‍💼 HR Portal</h1>
        <NotificationBell />
        <button @click="toggleTheme" class="text-lg ml-1">{{ theme === 'dark' ? '🌙' : '☀️' }}</button>
      </div>

      <div class="flex-1 min-h-0 pt-4 px-4 md:pt-8 md:px-8 overflow-hidden pb-20 md:pb-0">
        <router-view v-slot="{ Component }">
          <transition name="fade-slide" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </div>
    </main>

    <!-- Mobile bottom tab bar (plan v5 §18.2) -->
    <nav v-if="bottomTabs.length" class="md:hidden fixed bottom-0 inset-x-0 z-40 bg-app-surface border-t border-app-border flex items-stretch"
         :style="{ paddingBottom: 'var(--safe-bottom)' }">
      <router-link v-for="tab in bottomTabs" :key="tab.to" :to="tab.to"
        class="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition"
        :class="isActive(tab.to) ? 'text-indigo-600' : 'text-app-text-muted'">
        <span class="text-xl">{{ tab.icon }}</span>
        <span>{{ tab.label }}</span>
      </router-link>
      <!-- "More" button opens the full sidebar drawer -->
      <button @click="sidebarOpen = true"
        class="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium text-app-text-muted">
        <span class="text-xl">☰</span>
        <span>Thêm</span>
      </button>
    </nav>
  </div>
</template>

<style>
.fade-slide-enter-active,
.fade-slide-leave-active {
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.fade-slide-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.fade-slide-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}
</style>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { logout } from '../api/index.js'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useTheme } from '../composables/useTheme.js'
import { useBadgeCounts } from '../composables/useBadgeCounts.js'
import { useNotification } from '../composables/useNotification.js'
import { useRealtime } from '../composables/useRealtime.js'
import { HR_CHANNELS } from '../composables/useHrRealtime.js'
import NotificationBell from './NotificationBell.vue'

const route = useRoute()
const router = useRouter()
const { user, roles, employee, isEmployee, isManager, isHrUser, isHrManager, isPayrollUser, isPayrollManager, isAdmin, fetchUser } = useHrAuth()
const { theme, toggleTheme } = useTheme()
const { pendingApprovalCount, refresh: refreshBadges } = useBadgeCounts()
const { subscribeRealtime, reset: resetNotifications } = useNotification()
const realtime = useRealtime()
let _approvalsRt = null // { channel, handler } — manager approvals badge channel

const menuOpen = ref(false)
const sidebarOpen = ref(false)
const sidebarHover = ref(false)
const sidebarPinned = ref(localStorage.getItem('hr_sidebar_pinned') === 'true')
const hoverTimer = ref(null)

function togglePin() {
  sidebarPinned.value = !sidebarPinned.value
  localStorage.setItem('hr_sidebar_pinned', sidebarPinned.value)
  sidebarHover.value = true
}

function cancelClose() {
  if (hoverTimer.value) clearTimeout(hoverTimer.value)
  sidebarHover.value = true
}

function scheduleCloseSidebar() {
  if (sidebarPinned.value) return
  hoverTimer.value = setTimeout(() => { sidebarHover.value = false }, 300)
}

/** Prefix-match active link (handles nested paths like /payslips/:name). */
function isActive(to) {
  if (route.path === to) return true
  // exact section root: '/attendance' should not match '/attendance/monthly'
  return route.path.startsWith(to + '/')
}

// ── Sidebar sections by role (plan v5 §12) ──────────────────────────────
const navSections = computed(() => {
  const sections = []

  // Common: Dashboard
  sections.push({
    title: 'Chung',
    items: [{ to: '/dashboard', icon: '📊', label: 'Tổng quan' }],
  })

  // Employee
  if (isEmployee.value || isAdmin.value) {
    sections.push({
      title: 'Cá nhân',
      items: [
        { to: '/attendance', icon: '📍', label: 'Chấm công' },
        { to: '/schedule', icon: '🗓️', label: 'Lịch làm việc' },
        { to: '/attendance/monthly', icon: '📅', label: 'Chấm công tháng' },
        { to: '/leave', icon: '🏖️', label: 'Nghỉ phép' },
        { to: '/overtime', icon: '⏰', label: 'Tăng ca' },
        { to: '/correction', icon: '🛠️', label: 'Yêu cầu điều chỉnh' },
        { to: '/advance', icon: '💵', label: 'Ứng lương' },
        { to: '/payslips', icon: '🧾', label: 'Phiếu lương' },
        { to: '/profile', icon: '👤', label: 'Hồ sơ' },
      ],
    })
  }

  // Manager (Line Manager)
  if (isManager.value || isAdmin.value) {
    sections.push({
      title: 'Quản lý',
      items: [
        { to: '/team/today', icon: '👥', label: 'Team hôm nay' },
        { to: '/approvals', icon: '✅', label: 'Duyệt yêu cầu', badge: pendingApprovalCount.value },
        { to: '/team/schedule', icon: '🗓️', label: 'Lịch team' },
        { to: '/team/attendance', icon: '📋', label: 'Chấm công team' },
      ],
    })
  }

  // HR Admin
  if (isHrUser.value || isHrManager.value || isAdmin.value) {
    sections.push({
      title: 'HR Admin',
      items: [
        { to: '/hr/employees', icon: '🧑‍💼', label: 'Nhân viên' },
        { to: '/hr/users', icon: '🔐', label: 'Người dùng' },
        { to: '/hr/shifts', icon: '⏱️', label: 'Ca làm việc' },
        { to: '/hr/attendance', icon: '🕘', label: 'Chấm công' },
        { to: '/hr/devices', icon: '🖨️', label: 'Thiết bị' },
        { to: '/hr/exceptions', icon: '⚠️', label: 'Ngoại lệ' },
        ...(isHrManager.value || isAdmin.value ? [{ to: '/hr/lock', icon: '🔒', label: 'Khóa kỳ' }] : []),
        { to: '/hr/reports', icon: '📈', label: 'Báo cáo' },
        ...(isHrManager.value || isAdmin.value ? [{ to: '/hr/settings', icon: '⚙️', label: 'Cài đặt' }] : []),
      ],
    })
  }

  // Payroll
  if (isPayrollUser.value || isPayrollManager.value || isAdmin.value) {
    sections.push({
      title: 'Payroll',
      items: [
        { to: '/payroll/periods', icon: '📆', label: 'Kỳ lương' },
        { to: '/payroll/review', icon: '🔍', label: 'Duyệt lương' },
        { to: '/payroll/export', icon: '📤', label: 'Xuất lương' },
      ],
    })
  }

  return sections
})

// ── Mobile bottom tab bar (plan v5 §18.2) ───────────────────────────────
// 4 primary tabs per persona; the 5th "Thêm" always opens the full sidebar.
const bottomTabs = computed(() => {
  if (isEmployee.value) {
    return [
      { to: '/attendance', icon: '📍', label: 'Chấm công' },
      { to: '/attendance/monthly', icon: '📅', label: 'Lịch sử' },
      { to: '/payslips', icon: '🧾', label: 'Lương' },
    ]
  }
  if (isManager.value) {
    return [
      { to: '/team/today', icon: '👥', label: 'Team' },
      { to: '/approvals', icon: '✅', label: 'Duyệt' },
      { to: '/team/attendance', icon: '📋', label: 'Lịch sử' },
    ]
  }
  if (isHrUser.value || isHrManager.value) {
    return [
      { to: '/hr/employees', icon: '🧑‍💼', label: 'Nhân viên' },
      { to: '/hr/attendance', icon: '🕘', label: 'Chấm công' },
      { to: '/hr/exceptions', icon: '⚠️', label: 'Ngoại lệ' },
    ]
  }
  if (isPayrollUser.value || isPayrollManager.value) {
    return [
      { to: '/payroll/periods', icon: '📆', label: 'Kỳ lương' },
      { to: '/payroll/review', icon: '🔍', label: 'Duyệt' },
      { to: '/payroll/export', icon: '📤', label: 'Xuất' },
    ]
  }
  return [{ to: '/dashboard', icon: '📊', label: 'Tổng quan' }]
})

const displayName = computed(() => {
  if (!user.value) return ''
  const name = user.value.split('@')[0]
  return name.charAt(0).toUpperCase() + name.slice(1)
})

const initials = computed(() => {
  if (!user.value) return '?'
  return user.value.split('@')[0].slice(0, 2).toUpperCase()
})

const primaryRoleLabel = computed(() => {
  if (isAdmin.value) return 'System Manager'
  if (isHrManager.value) return 'HR Manager'
  if (isHrUser.value) return 'HR User'
  if (isPayrollManager.value) return 'Payroll Manager'
  if (isPayrollUser.value) return 'Payroll User'
  if (isManager.value) return 'Line Manager'
  if (isEmployee.value) return 'Employee'
  return roles.value[0] || ''
})

onMounted(async () => {
  await fetchUser()
  // Pull the pending-approval count for the sidebar badge (managers/admins).
  refreshBadges()
  // Live notification refresh: subscribe the personal realtime channel for
  // employees (plan v5 §14). Non-employee users (Admin/IT) have no channel.
  const employeeId = employee.value && (employee.value.name || employee.value.employee || '')
  if (employeeId) subscribeRealtime(employeeId)
  // Live approvals badge refresh for Line Managers / Admins (plan v5 §14):
  // a new pending request bumps the sidebar badge even when the inbox view
  // is not open. Non-managers have no approvals channel.
  if ((isManager.value || isAdmin.value) && employeeId) {
    const channel = HR_CHANNELS.approvals(employeeId)
    const handler = () => { refreshBadges() }
    realtime.on(channel, handler)
    _approvalsRt = { channel, handler }
  }
})

async function handleLogout() {
  resetNotifications() // detach realtime + clear the inbox for the next user
  // Detach the manager approvals channel so the next user rebinds cleanly.
  if (_approvalsRt) {
    try { realtime.off(_approvalsRt.channel, _approvalsRt.handler) } catch (_) { /* socket gone */ }
    _approvalsRt = null
  }
  await logout()
  router.push('/login')
}
</script>
