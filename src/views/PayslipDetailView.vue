<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🧾"
      title="Chi tiết phiếu lương"
      :subtitle="subtitle"
    />

    <div class="mt-4 flex-1 max-w-2xl mx-auto w-full space-y-4">
      <div
        v-if="loading"
        class="flex justify-center py-10"
      >
        <LoadingSpinner />
      </div>

      <EmptyState
        v-else-if="!payslip"
        icon="📭"
        text="Không tìm thấy phiếu lương"
        subtext="Phiếu có thể chưa được phát hành hoặc bạn không có quyền xem."
      />

      <template v-else>
        <!-- Header card -->
        <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3">
          <div class="flex items-center gap-3 flex-wrap">
            <div>
              <p class="font-semibold text-app-text-primary text-sm">
                {{ payslip.employee_name || payslip.employee }}
              </p>
              <p class="text-[11px] text-app-text-muted">
                Kỳ {{ formatDate(payslip.start_date) }} – {{ formatDate(payslip.end_date) }}
              </p>
            </div>
            <StatusBadge
              v-if="payslip.status"
              :status="payslipBadge(payslip.status)"
              class="ml-auto"
            />
          </div>

          <!-- Net pay highlight -->
          <div class="mt-3 text-center">
            <p class="text-[11px] text-app-text-muted uppercase tracking-widest">
              Thực lĩnh
            </p>
            <p class="text-3xl font-black text-emerald-400 font-mono">
              {{ formatMoney(payslip.net_pay) }}
            </p>
          </div>
        </div>

        <!-- VN breakdown -->
        <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3">
          <h3 class="text-xs font-bold text-app-text-muted uppercase tracking-widest mb-2">
            Công & giờ
          </h3>
          <div class="grid grid-cols-2 gap-y-2 text-sm">
            <InfoRow
              label="Công trả lương"
              :value="formatQty(payslip.vn_payable_days)"
            />
            <InfoRow
              label="Giờ làm thường"
              :value="formatQty(payslip.vn_regular_hours)"
            />
            <InfoRow
              label="Giờ OT"
              :value="formatQty(payslip.vn_overtime_hours)"
            />
            <InfoRow
              label="Giờ OT đêm"
              :value="formatQty(payslip.vn_night_overtime_hours)"
            />
          </div>
        </div>

        <!-- Earnings -->
        <div
          v-if="earnings.length"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <h3 class="text-xs font-bold text-app-text-muted uppercase tracking-widest mb-2">
            Thu nhập
          </h3>
          <ul class="space-y-1 text-sm">
            <li
              v-for="(e, i) in earnings"
              :key="i"
              class="flex items-center justify-between"
            >
              <span class="text-app-text-secondary">{{ e.salary_component || e.name || '—' }}</span>
              <span class="text-app-text-primary">{{ formatMoney(e.amount) }}</span>
            </li>
          </ul>
          <div
            v-if="payslip.vn_overtime_amount"
            class="mt-1 flex items-center justify-between text-sm"
          >
            <span class="text-app-text-secondary">Tiền OT (VN)</span>
            <span class="text-app-text-primary">{{ formatMoney(payslip.vn_overtime_amount) }}</span>
          </div>
        </div>

        <!-- Deductions -->
        <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3">
          <h3 class="text-xs font-bold text-app-text-muted uppercase tracking-widest mb-2">
            Khấu trừ
          </h3>
          <ul
            v-if="deductions.length"
            class="space-y-1 text-sm"
          >
            <li
              v-for="(d, i) in deductions"
              :key="i"
              class="flex items-center justify-between"
            >
              <span class="text-app-text-secondary">{{ d.salary_component || d.name || '—' }}</span>
              <span class="text-red-400">{{ formatMoney(d.amount) }}</span>
            </li>
          </ul>
          <div
            v-if="payslip.vn_late_penalty_amount"
            class="mt-1 flex items-center justify-between text-sm"
          >
            <span class="text-app-text-secondary">Phạt đi muộn</span>
            <span class="text-red-400">{{ formatMoney(payslip.vn_late_penalty_amount) }}</span>
          </div>
          <div
            v-if="payslip.vn_salary_advance_deduction"
            class="mt-1 flex items-center justify-between text-sm"
          >
            <span class="text-app-text-secondary">Trừ ứng lương</span>
            <span class="text-red-400">{{ formatMoney(payslip.vn_salary_advance_deduction) }}</span>
          </div>
          <p
            v-if="!deductions.length && !payslip.vn_late_penalty_amount && !payslip.vn_salary_advance_deduction"
            class="text-xs text-app-text-muted"
          >
            Không có khấu trừ.
          </p>
        </div>

        <!-- Totals -->
        <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3 space-y-1 text-sm">
          <div class="flex items-center justify-between">
            <span class="text-app-text-secondary">Tổng thu nhập</span>
            <span class="text-app-text-primary">{{ formatMoney(payslip.gross_pay) }}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-app-text-secondary">Tổng khấu trừ</span>
            <span class="text-red-400">{{ formatMoney(payslip.total_deduction) }}</span>
          </div>
          <div class="flex items-center justify-between border-t border-app-border pt-1 mt-1">
            <span class="font-semibold text-app-text-primary">Thực lĩnh</span>
            <span class="font-bold text-emerald-400">{{ formatMoney(payslip.net_pay) }}</span>
          </div>
        </div>

        <div class="flex justify-center">
          <AppButton
            variant="ghost"
            size="sm"
            @click="back"
          >
            ← Quay lại
          </AppButton>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
/**
 * PayslipDetailView — Employee payslip detail (plan v5 §10.8 / Milestone-3).
 *
 * Shows the VN breakdown of a single published Salary Slip: VN payable days /
 * hours, OT, earnings, deductions (incl. VN late penalty + salary-advance
 * deduction), and the net-pay highlight. Degrades gracefully when the backend
 * is not shipped yet or the payslip is not visible to the employee.
 */
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import InfoRow from '../components/InfoRow.vue'
import { usePayroll } from '../composables/usePayroll.js'
import { formatQty, formatMoney, formatDate } from '../utils/format.js'
import { payslipBadgeStatus } from '../utils/hrStatus.js'

const route = useRoute()
const router = useRouter()
const { payslip, loadingPayslip: loading, loadPayslip } = usePayroll()

const subtitle = computed(() =>
  payslip.value ? `${formatDate(payslip.value.start_date)} – ${formatDate(payslip.value.end_date)}` : '',
)
const earnings = computed(() => Array.isArray(payslip.value?.earnings) ? payslip.value.earnings : [])
const deductions = computed(() => Array.isArray(payslip.value?.deductions) ? payslip.value.deductions : [])

function payslipBadge(s) { return payslipBadgeStatus(s) }
function back() { router.push({ name: 'PayslipsView' }) }

async function reload() {
  const name = route.params.name
  if (!name) return
  try { await loadPayslip(name) }
  catch { /* payslip stays null → empty state */ }
}

onMounted(reload)
</script>
