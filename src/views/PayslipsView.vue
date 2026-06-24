<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="💵"
      title="Phiếu lương"
      subtitle="Lịch sử phiếu lương của bạn"
    />

    <!-- Account not linked to an employee (plan §16 edge case) -->
    <div
      v-if="!employee"
      class="mt-4"
    >
      <EmptyState
        icon="👤"
        text="Tài khoản chưa liên kết nhân viên"
        subtext="Vui lòng liên hệ HR để được gán Employee."
      />
    </div>

    <template v-else>
      <div class="mt-4 flex-1 max-w-3xl mx-auto w-full space-y-4">
        <!-- Header actions -->
        <div class="flex items-center justify-between gap-2">
          <div class="text-sm text-app-text-secondary">
            <span class="text-app-text-muted">Nhân viên:</span>
            <span class="font-semibold text-app-text-primary">{{ employee?.employee_name || employee?.name }}</span>
          </div>
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="loading"
            @click="reload"
          >
            <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
          </AppButton>
        </div>

        <div
          v-if="loading"
          class="flex justify-center py-10"
        >
          <LoadingSpinner />
        </div>

        <p
          v-else-if="error && !payslips.length"
          class="text-xs text-amber-500 text-center px-4 py-2"
        >
          {{ error }}
        </p>

        <EmptyState
          v-else-if="!payslips.length"
          icon="📭"
          text="Chưa có phiếu lương"
          subtext="Khi HR phát hành payslip, bạn sẽ thấy tại đây."
        />

        <ul
          v-else
          class="space-y-2"
        >
          <li
            v-for="ps in payslips"
            :key="ps.name"
            class="bg-app-surface border border-app-border rounded-2xl px-4 py-3 hover:border-indigo-500/40 transition-colors cursor-pointer"
            @click="open(ps)"
          >
            <div class="flex items-center gap-3">
              <span class="text-xl">🧾</span>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-semibold text-app-text-primary text-sm">
                    Kỳ {{ monthLabel(ps) }}
                  </span>
                  <StatusBadge
                    v-if="ps.status"
                    :status="payslipBadge(ps.status)"
                  />
                </div>
                <p class="mt-0.5 text-[11px] text-app-text-muted">
                  {{ formatDate(ps.start_date) }} – {{ formatDate(ps.end_date) }}
                </p>
              </div>
              <div class="text-right">
                <p class="text-[11px] text-app-text-muted">
                  Thực lĩnh
                </p>
                <p class="text-base font-bold text-emerald-400">
                  {{ formatMoney(ps.net_pay) }}
                </p>
              </div>
            </div>

            <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-app-text-secondary">
              <span v-if="ps.vn_payable_days != null">Công: {{ formatQty(ps.vn_payable_days) }}</span>
              <span v-if="ps.vn_regular_hours != null">Giờ làm: {{ formatQty(ps.vn_regular_hours) }}</span>
              <span v-if="ps.vn_overtime_hours != null">OT: {{ formatQty(ps.vn_overtime_hours) }}h</span>
              <span>Thu nhập: {{ formatMoney(ps.gross_pay) }}</span>
              <span class="text-red-400">Khấu trừ: {{ formatMoney(ps.total_deduction) }}</span>
            </div>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<script setup>
/**
 * PayslipsView — Employee "Phiếu lương" (plan v5 §10.8 / Milestone-3).
 *
 * Lists the employee's published payslips with month, status and net pay, and
 * links to the detailed payslip. Degrades gracefully when the gege_hr payroll
 * backend is not shipped yet.
 */
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { usePayroll } from '../composables/usePayroll.js'
import { formatQty, formatMoney, formatDate } from '../utils/format.js'
import { payslipBadgeStatus } from '../utils/hrStatus.js'

const router = useRouter()
const { employee } = useHrAuth()
const {
  payslips,
  loadingPayslips: loading,
  payslipsError: error,
  loadPayslips,
} = usePayroll()

const emp = computed(() => employee.value)

function monthLabel(ps) {
  if (ps.payroll_month && ps.payroll_year) return `${ps.payroll_month}/${ps.payroll_year}`
  if (ps.posting_date) return formatDate(ps.posting_date)
  return '—'
}
function payslipBadge(s) { return payslipBadgeStatus(s) }
function open(ps) {
  router.push({ name: 'PayslipDetailView', params: { name: ps.name } })
}

async function reload() {
  if (!emp.value) return
  try { await loadPayslips(emp.value) }
  catch { /* surfaced via payslipsError */ }
}

onMounted(reload)
</script>
