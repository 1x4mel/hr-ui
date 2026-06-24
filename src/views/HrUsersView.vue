<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🔐"
      title="Người dùng"
      subtitle="Quản lý người dùng & vai trò"
    >
      <template #actions>
        <AppButton
          variant="primary"
          size="sm"
          @click="openCreate"
        >
          ＋ Thêm người dùng
        </AppButton>
      </template>
    </PageHeader>

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Filters -->
      <div class="flex items-center gap-2 flex-wrap">
        <input
          v-model="searchInput"
          type="search"
          placeholder="Tìm theo tên / email…"
          class="flex-1 min-w-[160px] bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary placeholder:text-app-text-muted"
          @keyup.enter="reload"
        >
        <select
          v-model="enabledFilter"
          class="bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary"
          @change="reload"
        >
          <option value="">
            Tất cả
          </option>
          <option value="true">
            Đang hoạt động
          </option>
          <option value="false">
            Đã khoá
          </option>
        </select>
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="loading"
          @click="reload"
        >
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
      </div>

      <!-- Summary tiles -->
      <div
        v-if="users.length || loading"
        class="grid grid-cols-3 gap-2"
      >
        <StatTile
          label="Tổng"
          :value="users.length"
        />
        <StatTile
          label="Hoạt động"
          :value="countActive()"
        />
        <StatTile
          label="Đã khoá"
          :value="countActive(false)"
        />
      </div>

      <!-- States -->
      <div
        v-if="loading"
        class="flex justify-center py-10"
      >
        <LoadingSpinner />
      </div>

      <p
        v-else-if="error && !users.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ error }}
      </p>

      <EmptyState
        v-else-if="!users.length"
        icon="🔐"
        text="Không có người dùng"
        subtext="Chưa có người dùng nào hoặc bạn không có quyền truy cập."
      />

      <!-- User list -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="u in users"
          :key="u.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-full bg-indigo-600/15 text-indigo-400 flex items-center justify-center text-sm font-black shrink-0">
              {{ initials(u.full_name || u.name) }}
            </div>
            <div
              class="flex-1 min-w-0 cursor-pointer"
              @click="toggleRoles(u)"
            >
              <p class="text-sm font-semibold text-app-text-primary truncate">
                {{ u.full_name || u.name }}
              </p>
              <p class="text-[11px] text-app-text-muted truncate">
                {{ u.email || u.name }}
              </p>
            </div>
            <span
              class="text-[9px] px-2 py-0.5 rounded-full border border-black/5"
              :class="userStatusBadge(!!u.enabled)"
            >
              {{ userStatusLabel(!!u.enabled) }}
            </span>
            <AppButton
              variant="ghost"
              size="sm"
              :loading="toggling === u.name"
              @click.stop="onToggle(u)"
            >
              {{ u.enabled ? 'Khoá' : 'Mở' }}
            </AppButton>
          </div>

          <!-- Roles (lazy-expanded) with inline assign/remove -->
          <div
            v-if="expandedRoles[u.name]"
            class="mt-3 pt-3 border-t border-app-border"
          >
            <p
              v-if="rolesError[u.name]"
              class="text-[11px] text-amber-500"
            >
              {{ rolesError[u.name] }}
            </p>
            <div
              v-else-if="roles[u.name]"
              class="space-y-2"
            >
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="r in ASSIGNABLE_ROLES"
                  :key="r"
                  type="button"
                  class="text-[10px] px-2 py-0.5 rounded-full border transition-colors"
                  :class="hasRole(u.name, r)
                    ? 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
                    : 'bg-app-bg text-app-text-muted border-app-border hover:border-indigo-500/40'"
                  :disabled="roleBusy === r"
                  @click="onToggleRole(u, r)"
                >
                  {{ r }}{{ hasRole(u.name, r) ? ' ✕' : ' ＋' }}
                </button>
              </div>
              <p
                v-if="!roles[u.name].length"
                class="text-[11px] text-app-text-muted"
              >
                Chưa có vai trò nào. Nhấn để gán.
              </p>
            </div>
            <div
              v-else
              class="flex justify-center py-1"
            >
              <LoadingSpinner />
            </div>
          </div>
        </li>
      </ul>
    </div>

    <!-- Create user modal -->
    <ModalWrapper
      v-model="createOpen"
      size="md"
      :persistent="creatingUser"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            Thêm người dùng
          </h3>
          <p class="text-[11px] text-app-text-muted mt-0.5">
            Tạo tài khoản và gán vai trò (cần quyền HR Manager)
          </p>
        </div>
      </template>
      <form
        class="px-6 pb-6 space-y-4"
        @submit.prevent="onCreate"
      >
        <p
          v-if="createError"
          class="text-xs text-amber-500"
        >
          {{ createError }}
        </p>
        <Field label="Email">
          <input
            v-model="createForm.email"
            type="email"
            required
            class="hr-input"
            placeholder="nhanvien@congty.vn"
          >
        </Field>
        <Field label="Họ và tên">
          <input
            v-model="createForm.full_name"
            required
            class="hr-input"
            placeholder="Nguyễn Văn A"
          >
        </Field>
        <div>
          <p class="text-[11px] font-bold text-app-text-secondary uppercase tracking-wider mb-2">
            Vai trò
          </p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="r in ASSIGNABLE_ROLES"
              :key="r"
              type="button"
              class="text-[11px] px-3 py-1 rounded-full border transition-colors"
              :class="createForm.roles.includes(r)
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-app-bg text-app-text-muted border-app-border hover:border-indigo-500/40'"
              @click="toggleCreateRole(r)"
            >
              {{ r }}
            </button>
          </div>
        </div>
        <label class="flex items-center gap-2 text-xs text-app-text-secondary">
          <input
            v-model="createForm.send_welcome_email"
            type="checkbox"
            class="accent-indigo-600"
          > Gửi email chào mừng (kèm link đặt mật khẩu)
        </label>
        <div class="flex justify-end gap-2 pt-1">
          <AppButton
            variant="ghost"
            type="button"
            :disabled="creatingUser"
            @click="createOpen = false"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="success"
            type="submit"
            :loading="creatingUser"
          >
            {{ creatingUser ? 'Đang tạo…' : 'Tạo tài khoản' }}
          </AppButton>
        </div>
      </form>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrUsersView — HR admin "Người dùng" (plan v5 §11 /hr/users).
 *
 * Lists Frappe Users (excludes Guest/Administrator), search by name/email +
 * enabled filter. Each card shows the account's roles (lazy-expanded via
 * Has Role child table) and an enable/disable toggle. Backed by the standard
 * Frappe User DocType via useAdmin. Degrades gracefully on permission/404.
 */
import { ref, reactive, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import Field from '../components/Field.vue'
import { useAdmin } from '../composables/useAdmin.js'
import { useNotify } from '../composables/useNotify.js'
import { normalizeName } from '../utils/format.js'
import { userStatusBadge, userStatusLabel } from '../utils/hrStatus.js'

const notify = useNotify()
const {
  users, loading, error, loadUsers, loadUserRoles, setUserEnabled,
  ASSIGNABLE_ROLES, creatingUser, createUser, assignRoles, removeRoles,
} = useAdmin()

const searchInput = ref('')
const enabledFilter = ref('')
const toggling = ref('')
const expandedRoles = reactive({})
const roles = reactive({})
const rolesError = reactive({})
const roleBusy = ref('')

// ---- Create user modal ----
const createOpen = ref(false)
const createError = ref('')
const createForm = ref({ email: '', full_name: '', roles: ['Employee'], send_welcome_email: true })

function openCreate() {
  createForm.value = { email: '', full_name: '', roles: ['Employee'], send_welcome_email: true }
  createError.value = ''
  createOpen.value = true
}

function toggleCreateRole(r) {
  const idx = createForm.value.roles.indexOf(r)
  if (idx === -1) createForm.value.roles.push(r)
  else createForm.value.roles.splice(idx, 1)
}

async function onCreate() {
  createError.value = ''
  if (!createForm.value.email.trim()) { createError.value = 'Nhập email.'; return }
  if (!createForm.value.full_name.trim()) { createError.value = 'Nhập họ tên.'; return }
  try {
    await createUser(createForm.value)
    notify.success('Đã tạo tài khoản người dùng')
    createOpen.value = false
    await reload()
  } catch (err) {
    createError.value = err?.message || 'Không tạo được tài khoản.'
  }
}

function hasRole(userName, role) {
  const list = roles[userName]
  return Array.isArray(list) && list.includes(role)
}

async function onToggleRole(u, role) {
  roleBusy.value = role
  try {
    if (hasRole(u.name, role)) {
      await removeRoles(u.name, [role])
      roles[u.name] = (roles[u.name] || []).filter(r => r !== role)
      notify.success(`Đã gỡ vai trò ${role}`)
    } else {
      await assignRoles(u.name, [role])
      roles[u.name] = [...(roles[u.name] || []), role]
      notify.success(`Đã gán vai trò ${role}`)
    }
  } catch (err) {
    notify.error(err?.message || 'Không đổi được vai trò.')
    // Re-fetch to stay in sync on failure.
    roles[u.name] = await loadUserRoles(u.name).catch(() => roles[u.name])
  } finally {
    roleBusy.value = ''
  }
}

async function reload() {
  try {
    await loadUsers({ search: searchInput.value.trim(), enabled: enabledFilter.value })
  } catch { /* friendly error already in `error` */ }
}

function countActive(active = true) {
  return users.value.filter(u => !!u.enabled === active).length
}

function initials(name) {
  return (normalizeName(name || '').split(/\s+/).slice(-2).map(w => w[0] || '').join('') || '?').toUpperCase()
}

async function toggleRoles(u) {
  if (expandedRoles[u.name]) {
    expandedRoles[u.name] = false
    return
  }
  expandedRoles[u.name] = true
  if (roles[u.name]) return
  try {
    roles[u.name] = await loadUserRoles(u.name)
  } catch (err) {
    rolesError[u.name] = err.message
  }
}

async function onToggle(u) {
  toggling.value = u.name
  try {
    await setUserEnabled(u.name, !u.enabled)
    notify.success(!u.enabled ? 'Đã mở khoá người dùng' : 'Đã khoá người dùng')
  } catch (err) {
    notify.error(err.message)
  } finally {
    toggling.value = ''
  }
}

onMounted(reload)
</script>
