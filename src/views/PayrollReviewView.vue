<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🧮"
      title="Tính lương"
      subtitle="Tổng hợp & duyệt bảng lương kỳ"
    />

    <div class="mt-4 flex-1 max-w-5xl mx-auto w-full space-y-4">
      <!-- No period selected -->
      <EmptyState
        v-if="!periodName"
        icon="🔎"
        text="Chưa chọn kỳ lương"
        subtext="Mở «Kỳ lương» và chọn một kỳ để tính lương."
      />

      <template v-else>
        <!-- Period header -->
        <div class="bg-app-surface border border-app-border rounded-2xl px-4 py-3">
          <div class="flex items-center gap-3 flex-wrap">
            <div>
              <p class="font-semibold text-app-text-primary text-sm">
                Tháng {{ monthLabel }} <span class="text-app-text-muted">·</span>
                {{ period ? formatDate(period.from_date) : '' }} – {{ period ? formatDate(period.to_date) : '' }}
              </p>
              <p
                v-if="period?.company"
                class="text-[11px] text-app-text-muted"
              >
                {{ period.company }}
              </p>
            </div>
            <StatusBadge
              v-if="period"
              :status="periodBadge(period.status)"
              class="ml-auto"
            />
          </div>

          <!-- Action bar gated by status -->
          <div
            v-if="period"
            class="mt-3 flex flex-wrap gap-2"
          >
            <AppButton
              variant="primary"
              size="sm"
              :disabled="!can('calculate') || calculating"
              @click="onCalculate"
            >
              {{ calculating ? 'Đang tính…' : 'Tính lương' }}
            </AppButton>
            <AppButton
              variant="primary"
              size="sm"
              :disabled="!can('approve') || approving"
              @click="onApprove"
            >
              {{ approving ? 'Đang duyệt…' : 'Duyệt bảng lương' }}
            </AppButton>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="!can('generate') || generating"
              @click="onGenerate"
            >
              {{ generating ? 'Đang tạo…' : 'Tạo phiếu lương' }}
            </AppButton>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="!can('publish') || publishing"
              @click="onPublish"
            >
              {{ publishing ? 'Đang phát hành…' : 'Phát hành payslip' }}
            </AppButton>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="!can('export')"
              @click="goExport"
            >
              Export ngân hàng
            </AppButton>
          </div>
        </div>

        <!-- Totals -->
        <div
          v-if="period"
          class="grid grid-cols-2 sm:grid-cols-4 gap-2"
        >
          <StatTile
            label="Nhân viên"
            :value="formatQty(period.total_employees || 0)"
          />
          <SummaryCard
            label="Tổng thu nhập"
            :value="period.total_gross_pay"
          />
          <SummaryCard
            label="Tổng khấu trừ"
            :value="period.total_deductions"
            color="text-red-400"
          />
          <SummaryCard
            label="Tổng thực lĩnh"
            :value="period.total_net_pay"
            color="text-emerald-400"
          />
        </div>

        <!-- Lines -->
        <div
          v-if="loadingReview"
          class="flex justify-center py-10"
        >
          <LoadingSpinner />
        </div>

        <p
          v-else-if="reviewError"
          class="text-xs text-amber-500 text-center px-4 py-2"
        >
          {{ reviewError }}
        </p>

        <EmptyState
          v-else-if="!lines.length"
          icon="📭"
          text="Chưa có dòng lương"
          subtext="Nhấn «Tính lương» để tạo các dòng cho nhân viên trong kỳ."
        />

        <div
          v-else
          class="bg-app-surface border border-app-border rounded-2xl overflow-hidden"
        >
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="bg-app-bg text-app-text-muted text-[11px] uppercase">
                <tr>
                  <th class="text-left px-3 py-2">
                    Nhân viên
                  </th>
                  <th class="text-right px-3 py-2">
                    Công
                  </th>
                  <th class="text-right px-3 py-2">
                    Giờ OT
                  </th>
                  <th class="text-right px-3 py-2">
                    Tổng thu nhập
                  </th>
                  <th class="text-right px-3 py-2">
                    Khấu trừ
                  </th>
                  <th class="text-right px-3 py-2">
                    Thực lĩnh
                  </th>
                  <th class="text-center px-3 py-2">
                    Trạng thái
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="ln in lines"
                  :key="ln.name || ln.employee"
                  class="border-t border-app-border"
                >
                  <td class="px-3 py-2">
                    <p class="font-medium text-app-text-primary truncate max-w-[180px]">
                      {{ ln.employee_name || ln.employee }}
                    </p>
                    <p
                      v-if="ln.department"
                      class="text-[11px] text-app-text-muted truncate"
                    >
                      {{ ln.department }}
                    </p>
                  </td>
                  <td class="px-3 py-2 text-right text-app-text-secondary">
                    {{ formatQty(ln.payable_days) }}
                  </td>
                  <td class="px-3 py-2 text-right text-app-text-secondary">
                    {{ formatQty(ln.overtime_hours) }}
                  </td>
                  <td class="px-3 py-2 text-right text-app-text-secondary">
                    {{ formatMoney(ln.gross_pay) }}
                  </td>
                  <td class="px-3 py-2 text-right text-red-400">
                    {{ formatMoney(ln.total_deduction) }}
                  </td>
                  <td class="px-3 py-2 text-right font-semibold text-app-text-primary">
                    {{ formatMoney(ln.net_pay) }}
                  </td>
                  <td class="px-3 py-2 text-center">
                    <StatusBadge :status="lineBadge(ln.status)" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
/**
 * PayrollReviewView — Payroll "Tính lương" (plan v5 §10.8 / Milestone-3).
 *
 * Loads a VN Payroll Review Period (from `?period=`), shows its totals + the
 * per-employee VN Payroll Review Lines, and drives the status flow:
 * Draft → Calculated → Approved → Slips Generated → Published.
 * Degrades gracefully when the gege_hr payroll backend is not shipped yet.
 */
import { computed, onMounted, watch } from 'vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useHrRealtime } from '../composables/useHrRealtime.js'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import SummaryCard from '../components/SummaryCard.vue'
import { usePayroll } from '../composables/usePayroll.js'
import { useNotify } from '../composables/useNotify.js'
import { formatQty, formatMoney, formatDate } from '../utils/format.js'
import {
  payrollMonthLabel,
  payrollPeriodBadgeStatus,
  payrollLineBadgeStatus,
  canReviewAction,
} from '../utils/hrStatus.js'

const route = useRoute()
const router = useRouter()
const notify = useNotify()
const { employee } = useHrAuth()
const { onPayroll } = useHrRealtime()
const {
  review,
  loadingReview,
  reviewError,
  calculating,
  approving,
  generating,
  publishing,
  loadReview,
  calculate,
  approve,
  generateSlips,
  publish,
} = usePayroll()

const periodName = computed(() => route.query.period || '')
const period = computed(() => review.value?.period || null)
const lines = computed(() => review.value?.lines || [])
const monthLabel = computed(() => (period.value ? payrollMonthLabel(period.value) : ''))

function periodBadge(s) { return payrollPeriodBadgeStatus(s) }
function lineBadge(s) { return payrollLineBadgeStatus(s) }
function can(action) { return canReviewAction(period.value?.status, action) }

async function onCalculate() {
  try { const r = await calculate(periodName.value); notify.success(r?.message || 'Đã tính lương xong.') }
  catch (e) { notify.error(e?.message || 'Tính lương thất bại.') }
}
async function onApprove() {
  try { const r = await approve(periodName.value); notify.success(r?.message || 'Đã duyệt bảng lương.') }
  catch (e) { notify.error(e?.message || 'Duyệt thất bại.') }
}
async function onGenerate() {
  try { const r = await generateSlips(periodName.value); notify.success(r?.message || 'Đã tạo phiếu lương.') }
  catch (e) { notify.error(e?.message || 'Tạo phiếu lương thất bại.') }
}
async function onPublish() {
  try { const r = await publish(periodName.value); notify.success(r?.message || 'Đã phát hành payslip.') }
  catch (e) { notify.error(e?.message || 'Phát hành thất bại.') }
}
function goExport() {
  router.push({ name: 'PayrollExportView', query: { period: periodName.value } })
}

async function refresh() {
  if (!periodName.value) return
  try { await loadReview(periodName.value) }
  catch { /* surfaced via reviewError */ }
}

// Live refresh: payroll period status changes (calculate/approve/publish) reload
// the review (plan v5 §14). Company comes from the reviewer's Employee doc.
onPayroll(employee.value?.company, () => refresh())

watch(periodName, refresh)
onMounted(refresh)
</script>
