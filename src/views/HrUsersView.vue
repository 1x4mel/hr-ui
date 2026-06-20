<template>
  <div class="flex flex-col min-h-full">
    <PageHeader icon="🔐" title="Người dùng" subtitle="Quản lý người dùng & vai trò" />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Filters -->
      <div class="flex items-center gap-2 flex-wrap">
        <input
          v-model="searchInput"
          type="search"
          placeholder="Tìm theo tên / email…"
          class="flex-1 min-w-[160px] bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary placeholder:text-app-text-muted"
          @keyup.enter="reload"
        />
        <select v-model="enabledFilter" class="bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary" @change="reload">
          <option value="">Tất cả</option>
          <option value="true">Đang hoạt động</option>
          <option value="false">Đã khoá</option>
        </select>
        <AppButton variant="ghost" size="sm" @click="reload" :disabled="loading">
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
      </div>

      <!-- Summary tiles -->
      <div v-if="users.length || loading" class="grid grid-cols-3 gap-2">
        <StatTile label="Tổng" :value="users.length" />
        <StatTile label="Hoạt động" :value="countActive()" />
        <StatTile label="Đã khoá" :value="countActive(false)" />
      </div>

      <!-- States -->
      <div v-if="loading" class="flex justify-center py-10"><LoadingSpinner /></div>

      <p v-else-if="error && !users.length" class="text-xs text-amber-500 text-center px-4 py-2">{{ error }}</p>

      <EmptyState
        v-else-if="!users.length"
        icon="🔐"
        text="Không có người dùng"
        subtext="Chưa có người dùng nào hoặc bạn không có quyền truy cập."
      />

      <!-- User list -->
      <ul v-else class="space-y-2">
        <li
          v-for="u in users"
          :key="u.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-full bg-indigo-600/15 text-indigo-400 flex items-center justify-center text-sm font-black shrink-0">
              {{ initials(u.full_name || u.name) }}
            </div>
            <div class="flex-1 min-w-0 cursor-pointer" @click="toggleRoles(u)">
              <p class="text-sm font-semibold text-app-text-primary truncate">{{ u.full_name || u.name }}</p>
              <p class="text-[11px] text-app-text-muted truncate">{{ u.email || u.name }}</p>
            </div>
            <span class="text-[9px] px-2 py-0.5 rounded-full border border-black/5" :class="userStatusBadge(!!u.enabled)">
              {{ userStatusLabel(!!u.enabled) }}
            </span>
            <AppButton
              variant="ghost"
              size="sm"
              :loading="toggling === u.name"
              @click.stop="onToggle(u)"
            >{{ u.enabled ? 'Khoá' : 'Mở' }}</AppButton>
          </div>

          <!-- Roles (lazy-expanded) -->
          <div v-if="expandedRoles[u.name]" class="mt-3 pt-3 border-t border-app-border">
            <p v-if="rolesError[u.name]" class="text-[11px] text-amber-500">{{ rolesError[u.name] }}</p>
            <div v-else-if="roles[u.name]" class="flex flex-wrap gap-1.5">
              <span
                v-for="r in roles[u.name]"
                :key="r"
                class="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
              >{{ r }}</span>
              <span v-if="!roles[u.name].length" class="text-[11px] text-app-text-muted">Không có vai trò.</span>
            </div>
            <div v-else class="flex justify-center py-1"><LoadingSpinner /></div>
          </div>
        </li>
      </ul>
    </div>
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
import { useAdmin } from '../composables/useAdmin.js'
import { useNotify } from '../composables/useNotify.js'
import { normalizeName } from '../utils/format.js'
import { userStatusBadge, userStatusLabel } from '../utils/hrStatus.js'

const notify = useNotify()
const { users, loading, error, loadUsers, loadUserRoles, setUserEnabled } = useAdmin()

const searchInput = ref('')
const enabledFilter = ref('')
const toggling = ref('')
const expandedRoles = reactive({})
const roles = reactive({})
const rolesError = reactive({})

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
