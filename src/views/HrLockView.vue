<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🔒"
      title="Chốt công tháng"
      subtitle="Khóa / mở khóa kỳ chấm công"
    />

    <div class="mt-4 flex-1 max-w-4xl mx-auto w-full space-y-4">
      <!-- Header actions -->
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <label class="text-xs text-app-text-muted">Năm</label>
          <select
            v-model="yearFilter"
            class="bg-app-surface border border-app-border rounded-xl px-2 py-1.5 text-sm text-app-text-primary"
            @change="reload"
          >
            <option
              v-for="y in yearOptions"
              :key="y"
              :value="y"
            >
              {{ y }}
            </option>
          </select>
        </div>
        <div class="flex items-center gap-2">
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="loading"
            @click="reload"
          >
            <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
          </AppButton>
          <AppButton
            variant="primary"
            size="sm"
            @click="openGenerate"
          >
            <span class="mr-1">➕</span>Tạo kỳ
          </AppButton>
        </div>
      </div>

      <!-- Summary tiles -->
      <div
        v-if="periods.length"
        class="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        <StatTile
          label="Tổng kỳ"
          :value="periods.length"
        />
        <StatTile
          label="Đã chốt"
          :value="countBy('Locked')"
        />
        <StatTile
          label="Chờ chốt"
          :value="countBy('Generated') + countBy('Unlocked')"
        />
        <StatTile
          label="Cần xử lý"
          :value="totalNeedReview"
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
        v-else-if="error && !periods.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ error }}
      </p>

      <EmptyState
        v-else-if="!periods.length"
        icon="🗓️"
        text="Chưa có kỳ công nào"
        subtext="Tạo kỳ chấm công cho tháng cần chốt công."
      />

      <!-- Period cards -->
      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="p in sortedPeriods"
          :key="p.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-center gap-3 flex-wrap">
            <div class="flex flex-col">
              <span class="font-semibold text-app-text-primary text-sm">
                {{ p.period_name || `Công tháng ${monthLabel(p)}` }}
              </span>
              <span class="text-[11px] text-app-text-muted">
                {{ formatDate(p.from_date) }} – {{ formatDate(p.to_date) }}
              </span>
            </div>

            <StatusBadge :status="periodBadgeStatus(p)" />

            <div class="ml-auto flex items-center gap-3 text-right">
              <div>
                <p class="text-[11px] text-app-text-muted">
                  Nhân viên
                </p>
                <p class="text-sm font-semibold text-app-text-primary">
                  {{ formatQty(p.total_employees || 0) }}
                </p>
              </div>
              <div>
                <p class="text-[11px] text-app-text-muted">
                  Cần xem
                </p>
                <p class="text-sm font-semibold text-app-text-primary">
                  {{ formatQty(p.total_need_review || 0) }}
                </p>
              </div>
            </div>
          </div>

          <div class="mt-2 flex flex-wrap items-center gap-2">
            <span
              v-if="p.locked_by"
              class="text-[11px] text-app-text-muted"
            >
              Chốt bởi {{ p.locked_by }}{{ p.locked_at ? ' · ' + formatDate(p.locked_at) : '' }}
            </span>
            <div class="ml-auto flex flex-wrap gap-2">
              <AppButton
                variant="ghost"
                size="sm"
                :disabled="loadingDetail"
                @click="toggleDetail(p)"
              >
                {{ isDetailOpen(p) ? 'Ẩn dòng' : 'Xem dòng' }}
              </AppButton>
              <AppButton
                v-if="canPeriodAction(p.status, 'lock')"
                variant="primary"
                size="sm"
                :disabled="locking"
                @click="onLock(p)"
              >
                {{ locking ? 'Đang khóa…' : '🔒 Chốt công' }}
              </AppButton>
              <AppButton
                v-if="canPeriodAction(p.status, 'unlock')"
                variant="danger"
                size="sm"
                :disabled="unlocking"
                @click="onUnlock(p)"
              >
                {{ unlocking ? 'Đang mở…' : '🔓 Mở khóa' }}
              </AppButton>
            </div>
          </div>

          <!-- Inline per-employee lines -->
          <div
            v-if="isDetailOpen(p) && detailFor(p)"
            class="mt-3 border-t border-app-border pt-3"
          >
            <p
              v-if="detailErrorFor(p)"
              class="text-xs text-amber-500"
            >
              {{ detailErrorFor(p) }}
            </p>
            <p
              v-else-if="!detailFor(p).lines.length"
              class="text-xs text-app-text-muted"
            >
              Chưa có dòng công nhân viên.
            </p>
            <ul
              v-else
              class="space-y-1 max-h-72 overflow-auto"
            >
              <li
                v-for="line in detailFor(p).lines"
                :key="line.name || line.employee"
                class="flex items-center gap-2 text-xs py-1"
              >
                <span class="flex-1 truncate text-app-text-primary">
                  {{ line.employee_name || line.employee }}
                </span>
                <StatusBadge :status="line.status || 'Draft'" />
                <span class="text-app-text-muted w-16 text-right">{{ formatQty(line.payable_days ?? line.worked_days ?? 0) }} công</span>
              </li>
            </ul>
          </div>
        </li>
      </ul>
    </div>

    <!-- Generate dialog -->
    <ModalWrapper
      v-model="showGenerate"
      size="sm"
    >
      <template #header>
        <div class="px-6 pt-6 pb-3">
          <h3 class="text-sm font-bold text-app-text-primary">
            Tạo kỳ chấm công
          </h3>
        </div>
      </template>
      <form
        class="space-y-3 px-6 pb-6"
        @submit.prevent="onGenerate"
      >
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs text-app-text-muted mb-1">Tháng</label>
            <select
              v-model="gen.month"
              required
              class="w-full bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary"
            >
              <option
                v-for="m in months"
                :key="m"
                :value="m"
              >
                {{ String(m).padStart(2, '0') }}
              </option>
            </select>
          </div>
          <div>
            <label class="block text-xs text-app-text-muted mb-1">Năm</label>
            <input
              v-model.number="gen.year"
              type="number"
              required
              class="w-full bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary"
            >
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs text-app-text-muted mb-1">Từ ngày</label>
            <input
              v-model="gen.from_date"
              type="date"
              required
              class="w-full bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary"
            >
          </div>
          <div>
            <label class="block text-xs text-app-text-muted mb-1">Đến ngày</label>
            <input
              v-model="gen.to_date"
              type="date"
              required
              class="w-full bg-app-surface border border-app-border rounded-xl px-3 py-2 text-sm text-app-text-primary"
            >
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <AppButton
            variant="ghost"
            type="button"
            @click="closeGenerate"
          >
            Hủy
          </AppButton>
          <AppButton
            variant="primary"
            type="submit"
            :disabled="generating"
          >
            {{ generating ? 'Đang tạo…' : 'Tạo kỳ' }}
          </AppButton>
        </div>
      </form>
    </ModalWrapper>
  </div>
</template>

<script setup>
/**
 * HrLockView — HR Manager "Chốt công tháng" (plan v5 §10.2 / doctype-design §16).
 *
 * Lists VN Monthly Attendance Period rows for the selected year with status,
 * totals and per-employee line preview. HR Manager can generate a new period,
 * then lock it (chốt công) or unlock it. Degrades gracefully when the gege_hr
 * attendance-closing backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import StatTile from '../components/StatTile.vue'
import ModalWrapper from '../components/ModalWrapper.vue'
import { useAttendanceClosing } from '../composables/useAttendanceClosing.js'
import { useNotify } from '../composables/useNotify.js'
import { useHrAuth } from '../composables/useHrAuth.js'
import { formatQty, formatDate } from '../utils/format.js'
import { periodBadgeStatus, canPeriodAction } from '../utils/hrStatus.js'

const notify = useNotify()
const { employee } = useHrAuth()
const {
  periods,
  loadingPeriods: loading,
  periodsError: error,
  loadingDetail,
  generating,
  locking,
  unlocking,
  periodDetail,
  detailError,
  loadPeriods,
  loadPeriodDetail,
  generate,
  lock,
  unlock,
} = useAttendanceClosing()

const now = new Date()
const yearFilter = ref(String(now.getFullYear()))
const yearOptions = computed(() => {
  const y = now.getFullYear()
  return [y + 1, y, y - 1, y - 2]
})
const months = Array.from({ length: 12 }, (_, i) => i + 1)

// Inline detail state keyed by period name.
const openDetail = ref(null)

const totalNeedReview = computed(() =>
  periods.value.reduce((sum, p) => sum + (p.total_need_review || 0), 0),
)

const sortedPeriods = computed(() =>
  [...periods.value].sort((a, b) => {
    const ka = `${a.payroll_year || ''}${String(a.payroll_month || '').padStart(2, '0')}`
    const kb = `${b.payroll_year || ''}${String(b.payroll_month || '').padStart(2, '0')}`
    return kb.localeCompare(ka)
  }),
)

function monthLabel(p) {
  const m = p.payroll_month ? String(p.payroll_month).padStart(2, '0') : '—'
  return `${m}/${p.payroll_year || ''}`
}
function countBy(status) {
  return periods.value.filter(p =>
    String(p.status || '').toLowerCase().replace(/[\s_]/g, '') === status.toLowerCase().replace(/[\s_]/g, ''),
  ).length
}

function isDetailOpen(p) {
  return openDetail.value === p.name
}
function detailFor(p) {
  return periodDetail.value && periodDetail.value.period && periodDetail.value.period.name === p.name
    ? periodDetail.value
    : null
}
function detailErrorFor(p) {
  return openDetail.value === p.name ? detailError.value : ''
}

async function toggleDetail(p) {
  if (isDetailOpen(p)) {
    openDetail.value = null
    return
  }
  openDetail.value = p.name
  try {
    await loadPeriodDetail(p.name)
  } catch {
    /* surfaced via detailErrorFor */
  }
}

async function onLock(p) {
  const ok = await notify.confirm(`Chốt công kỳ ${monthLabel(p)}? Sau khi chốt, nhân viên không thể sửa/chấm công lại.`)
  if (!ok) return
  try {
    const res = await lock(p.name)
    notify.success((res && res.message) || `Đã chốt công kỳ ${monthLabel(p)}.`)
  } catch (err) {
    notify.error(err?.message || 'Không chốt được kỳ công.')
  }
}

async function onUnlock(p) {
  const reason = window.prompt(`Lý do mở khóa kỳ ${monthLabel(p)}?`, '')
  if (reason === null) return
  try {
    const res = await unlock(p.name, reason)
    notify.success((res && res.message) || `Đã mở khóa kỳ ${monthLabel(p)}.`)
  } catch (err) {
    notify.error(err?.message || 'Không mở được khóa kỳ công.')
  }
}

// Generate dialog ----------------------------------------------------------
const showGenerate = ref(false)
const gen = ref({ month: now.getMonth() + 1, year: now.getFullYear(), from_date: '', to_date: '' })

function defaultRange(month, year) {
  const from = new Date(Date.UTC(year, month - 1, 1))
  const to = new Date(Date.UTC(year, month, 0))
  const iso = (d) => d.toISOString().slice(0, 10)
  return { from_date: iso(from), to_date: iso(to) }
}

function openGenerate() {
  const r = defaultRange(gen.value.month, gen.value.year)
  gen.value.from_date = r.from_date
  gen.value.to_date = r.to_date
  showGenerate.value = true
}
function closeGenerate() {
  showGenerate.value = false
}

async function onGenerate() {
  const payload = {
    company: (employee.value && employee.value.company) || '',
    payroll_month: String(gen.value.month).padStart(2, '0'),
    payroll_year: gen.value.year,
    from_date: gen.value.from_date,
    to_date: gen.value.to_date,
  }
  try {
    const res = await generate(payload)
    notify.success((res && res.message) || 'Đã tạo kỳ chấm công.')
    closeGenerate()
  } catch (err) {
    notify.error(err?.message || 'Không tạo được kỳ công.')
  }
}

async function reload() {
  try {
    await loadPeriods({ year: yearFilter.value })
  } catch {
    /* error surfaced via periodsError */
  }
}

onMounted(reload)
</script>
