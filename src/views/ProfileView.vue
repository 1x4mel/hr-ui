<template>
  <div>
    <PageHeader
      icon="👤"
      title="Hồ sơ"
      subtitle="Thông tin cá nhân & số dư nghỉ phép"
    />

    <!-- Non-employee user (Admin / IT / pure System Manager) -->
    <EmptyState
      v-if="!employee"
      icon="👤"
      text="Không có hồ sơ nhân viên"
      subtext="Tài khoản của bạn không liên kết với bản ghi Employee, nên không có hồ sơ nhân sự."
    />

    <template v-else>
      <!-- Identity card -->
      <div class="bg-app-surface rounded-xl border border-app-border p-5 flex items-center gap-4">
        <div
          class="shrink-0 w-16 h-16 rounded-full bg-indigo-600 text-white grid place-items-center text-2xl font-black uppercase"
        >
          {{ initials }}
        </div>
        <div class="min-w-0">
          <h2 class="text-lg font-black text-app-text-primary truncate">
            {{ employee.employee_name || employee.name }}
          </h2>
          <p class="text-sm text-app-text-secondary truncate">
            {{ employee.designation || '—' }}
            <span
              v-if="employee.department"
              class="text-app-text-muted"
            >· {{ employee.department }}</span>
          </p>
          <div class="mt-1.5 flex flex-wrap gap-1.5">
            <span
              v-if="employee.status"
              class="px-2 py-0.5 rounded text-[11px] font-bold"
              :class="employee.status === 'Active'
                ? 'bg-emerald-500/15 text-emerald-600'
                : 'bg-app-bg text-app-text-muted'"
            >
              {{ employee.status === 'Active' ? 'Đang làm việc' : employee.status }}
            </span>
            <span
              v-if="employee.employment_type"
              class="px-2 py-0.5 rounded text-[11px] font-bold bg-app-bg text-app-text-secondary"
            >
              {{ employee.employment_type }}
            </span>
          </div>
        </div>
      </div>

      <!-- Personal / work info -->
      <div class="mt-4 bg-app-surface rounded-xl border border-app-border p-5">
        <h3 class="text-xs font-black uppercase tracking-widest text-app-text-muted mb-4">
          Thông tin nhân sự
        </h3>
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <InfoRow
            label="Mã NV"
            :value="employee.name || employee.employee_number"
          />
          <InfoRow
            label="Công ty"
            :value="employee.company"
          />
          <InfoRow
            label="Phòng ban"
            :value="employee.department"
          />
          <InfoRow
            label="Chi nhánh"
            :value="employee.branch"
          />
          <InfoRow
            label="Chức vụ"
            :value="employee.designation"
          />
          <InfoRow
            label="Loại HĐ"
            :value="employee.employment_type"
          />
          <InfoRow
            label="Giới tính"
            :value="genderLabel"
          />
          <InfoRow
            label="Ngày sinh"
            :value="formatDate(employee.date_of_birth)"
          />
          <InfoRow
            label="Ngày vào làm"
            :value="formatDate(employee.date_of_joining)"
          />
          <InfoRow
            label="Điện thoại"
            :value="employee.cell_number"
          />
          <InfoRow
            label="Quản lý trực tiếp"
            :value="employee.reports_to"
          />
          <InfoRow
            label="Mã nhân viên"
            :value="employee.employee_number"
          />
        </div>
      </div>

      <!-- Leave balances -->
      <div class="mt-4 bg-app-surface rounded-xl border border-app-border p-5">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-xs font-black uppercase tracking-widest text-app-text-muted">
            Số dư nghỉ phép
          </h3>
          <LoadingSpinner
            v-if="loadingBalance"
            class="w-4 h-4"
          />
        </div>

        <!-- Backend not shipped / no data -->
        <p
          v-if="balanceError"
          class="text-sm text-app-text-muted"
        >
          {{ balanceError }}
        </p>

        <div
          v-else-if="!balances.length && !loadingBalance"
          class="text-sm text-app-text-muted"
        >
          Chưa có dữ liệu số dư nghỉ phép.
        </div>

        <div
          v-else
          class="grid grid-cols-2 sm:grid-cols-3 gap-3"
        >
          <div
            v-for="b in balances"
            :key="b.leave_type"
            class="rounded-lg border border-app-border bg-app-bg p-3"
          >
            <p class="text-[11px] font-black uppercase tracking-wide text-app-text-muted truncate">
              {{ b.leave_type_name || b.leave_type }}
            </p>
            <p class="mt-1 text-xl font-black text-app-text-primary">
              {{ formatQty(b.balance_leaves) }}
              <span class="text-xs font-bold text-app-text-muted">/ {{ formatQty(b.total_leaves) }} ngày</span>
            </p>
            <p class="mt-1 text-[11px] text-app-text-secondary">
              Đã nghỉ {{ formatQty(b.leaves_taken) }}
              <span
                v-if="Number(b.leaves_pending_approval) > 0"
                class="text-amber-600 font-bold"
              >
                · {{ formatQty(b.leaves_pending_approval) }} chờ duyệt
              </span>
            </p>
          </div>
        </div>
      </div>

      <!-- Account info -->
      <div class="mt-4 bg-app-surface rounded-xl border border-app-border p-5">
        <h3 class="text-xs font-black uppercase tracking-widest text-app-text-muted mb-4">
          Tài khoản hệ thống
        </h3>
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <InfoRow
            label="Tên đăng nhập"
            :value="user"
          />
          <InfoRow
            label="Múi giờ"
            :value="portalTimezone"
          />
          <InfoRow
            label="Vai trò"
            :value="roles.length ? roles.join(', ') : '—'"
          />
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useLeave } from '../composables/useLeave.js'
import { formatDate, formatQty, normalizeName } from '../utils/format.js'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import InfoRow from '../components/InfoRow.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'

const { user, roles, employee, portalTimezone } = useHrAuth()
const { balances, loadingBalance, ensureMetadata } = useLeave()
const balanceError = ref('')

const initials = computed(() => {
  const name = normalizeName(employee.value?.employee_name || employee.value?.name || '')
  if (!name) return '?'
  return name.split(/\s+/).slice(-2).map(w => w[0]).join('').slice(0, 2).toUpperCase()
})

const genderLabel = computed(() => {
  const g = (employee.value?.gender || '').toLowerCase()
  if (g === 'male' || g === 'nam') return 'Nam'
  if (g === 'female' || g === 'nữ' || g === 'nu') return 'Nữ'
  return employee.value?.gender || ''
})

onMounted(async () => {
  balanceError.value = ''
  try {
    await ensureMetadata(employee.value?.name)
  } catch {
    // Leave backend not shipped yet — degrade gracefully.
    balanceError.value = 'Số dư nghỉ phép sẽ hiển thị khi backend gege_hr sẵn sàng.'
  }
})
</script>
