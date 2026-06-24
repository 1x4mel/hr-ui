<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="✅"
      title="Duyệt yêu cầu"
      subtitle="Hộp thư duyệt — nghỉ phép, tăng ca, điều chỉnh, ứng lương"
    />

    <div class="mt-4 flex-1 max-w-3xl mx-auto w-full space-y-4">
      <!-- Header actions -->
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-sm text-app-text-secondary">
          <span class="text-app-text-muted">Chờ duyệt:</span>
          <span class="font-bold text-app-text-primary">{{ pendingCount }}</span>
          <span class="text-app-text-muted">yêu cầu</span>
        </div>
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="loading"
          @click="refresh"
        >
          <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
      </div>

      <!-- Type filter -->
      <div
        v-if="visibleTypes.length"
        class="flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        <button
          v-for="opt in typeFilterOptions"
          :key="opt.value || 'all'"
          class="shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition"
          :class="activeType === opt.value
            ? 'bg-indigo-600 text-white border-indigo-600'
            : 'bg-app-surface text-app-text-secondary border-app-border hover:border-indigo-500/50'"
          @click="activeType = opt.value"
        >
          {{ opt.icon }} {{ opt.label }}
          <span
            v-if="opt.count"
            class="ml-1 opacity-75"
          >({{ opt.count }})</span>
        </button>
      </div>

      <!-- Loading -->
      <div
        v-if="loading"
        class="flex justify-center py-12"
      >
        <LoadingSpinner />
      </div>

      <!-- Backend-not-shipped -->
      <p
        v-else-if="lastError && !hasRequests"
        class="text-xs text-amber-500 text-center px-4 py-3"
      >
        {{ lastError }}
      </p>

      <!-- Empty -->
      <EmptyState
        v-else-if="!hasRequests"
        icon="📭"
        text="Không có yêu cầu chờ duyệt"
        subtext="Khi nhân viên gửi yêu cầu, danh sách sẽ xuất hiện tại đây."
      />

      <!-- Inbox groups -->
      <template v-else>
        <!-- Bulk action bar (floating) -->
        <div
          v-if="selectedCount > 0"
          class="sticky top-0 z-20 -mx-1 flex items-center justify-between gap-2 bg-app-surface/95 backdrop-blur border border-app-border rounded-2xl px-3 py-2 shadow-lg"
        >
          <span class="text-sm text-app-text-primary font-medium">
            Đã chọn {{ selectedCount }}
          </span>
          <div class="flex gap-2">
            <AppButton
              variant="ghost"
              size="sm"
              @click="clearSelection"
            >
              Bỏ chọn
            </AppButton>
            <AppButton
              variant="danger"
              size="sm"
              :disabled="acting"
              @click="onBulkReject"
            >
              <span class="mr-1">✕</span>Từ chối tất cả
            </AppButton>
            <AppButton
              variant="primary"
              size="sm"
              :disabled="acting"
              @click="onBulkApprove"
            >
              <span class="mr-1">✓</span>Duyệt tất cả
            </AppButton>
          </div>
        </div>

        <section
          v-for="g in filteredGroups"
          :key="g.request_type"
          class="space-y-2"
        >
          <!-- Group header -->
          <div class="flex items-center justify-between gap-2 pt-1">
            <div class="flex items-center gap-2">
              <label class="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  class="w-4 h-4 accent-indigo-600"
                  :checked="isGroupSelected(g)"
                  @change="toggleGroup(g, $event.target.checked)"
                >
                <span class="text-base">{{ g.icon }}</span>
                <h2 class="text-sm font-semibold text-app-text-primary">{{ g.label }}</h2>
              </label>
              <span class="text-[11px] text-app-text-muted">({{ g.count }})</span>
            </div>
            <div
              v-if="g.count"
              class="flex gap-1.5"
            >
              <AppButton
                variant="ghost"
                size="sm"
                :disabled="acting"
                @click="onGroupReject(g)"
              >
                Từ chối loạt
              </AppButton>
              <AppButton
                variant="ghost"
                size="sm"
                :disabled="acting"
                @click="onGroupApprove(g)"
              >
                Duyệt loạt
              </AppButton>
            </div>
          </div>

          <!-- Request cards -->
          <ul class="space-y-2">
            <li
              v-for="req in g.requests"
              :key="req.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3 transition"
              :class="isSelected(req) ? 'ring-1 ring-indigo-500/60' : ''"
            >
              <div class="flex items-start gap-3">
                <!-- Selection checkbox -->
                <label class="pt-0.5 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    class="w-4 h-4 accent-indigo-600"
                    :checked="isSelected(req)"
                    @change="toggleOne(req, $event.target.checked)"
                  >
                </label>

                <!-- Avatar -->
                <div class="w-9 h-9 shrink-0 rounded-full bg-indigo-600/15 text-indigo-600 flex items-center justify-center text-xs font-bold">
                  {{ initialsOf(req) }}
                </div>

                <!-- Body -->
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-app-text-primary text-sm truncate">
                      {{ req.employee_name || req.employee || '—' }}
                    </span>
                    <StatusBadge
                      v-if="statusOf(req)"
                      :status="statusOf(req)"
                    />
                  </div>

                  <p class="mt-1 text-xs text-app-text-secondary">
                    {{ summaryOf(req) }}
                  </p>

                  <p
                    v-if="req.reason"
                    class="mt-1 text-[11px] text-app-text-muted line-clamp-2"
                  >
                    “{{ req.reason }}”
                  </p>

                  <p
                    v-if="req.submitted_on"
                    class="mt-1 text-[10px] text-app-text-muted"
                  >
                    Gửi lúc {{ formatDate(req.submitted_on) }}
                  </p>
                </div>

                <!-- Actions -->
                <div class="shrink-0 flex flex-col gap-1.5">
                  <AppButton
                    variant="primary"
                    size="sm"
                    :disabled="acting"
                    @click="onApprove(req)"
                  >
                    Duyệt
                  </AppButton>
                  <AppButton
                    variant="ghost"
                    size="sm"
                    :disabled="acting"
                    @click="onReject(req)"
                  >
                    Từ chối
                  </AppButton>
                </div>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup>
/**
 * ApprovalInboxView — Manager "Duyệt yêu cầu" (plan v5 §10.6, Milestone-2).
 *
 * Unified inbox: the Line Manager sees every pending request (leave, overtime,
 * correction, advance) grouped by type, with approve/reject per request and
 * bulk-approve per group. Selection checkboxes enable cross-type bulk approve.
 * Degrades gracefully if the gege_hr approval backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import { useHrRealtime } from '../composables/useHrRealtime.js'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useApprovals } from '../composables/useApprovals.js'
import { useBadgeCounts } from '../composables/useBadgeCounts.js'
import { useNotify } from '../composables/useNotify.js'
import { formatDate } from '../utils/format.js'
import {
  APPROVAL_TYPE_OPTIONS,
  approvalRequestStatus,
  approvalRequestSummary,
} from '../utils/hrStatus.js'

const { user, employee } = useHrAuth()
const { onApprovals } = useHrRealtime()
const notify = useNotify()
const {
  groups,
  allRequests,
  totalCount,
  loading,
  acting,
  lastError,
  load,
  approve,
  reject,
  bulkApproveMany,
  bulkRejectMany,
} = useApprovals()
const { refresh: refreshBadge } = useBadgeCounts()

const activeType = ref('')          // '' = all types
const selected = ref(new Set())     // request names

const pendingCount = computed(() => totalCount.value)
const hasRequests = computed(() => allRequests.value.length > 0)
const visibleTypes = computed(() => groups.value.map(g => g.request_type))

/** Filter chips: "Tất cả" + one per present type, each with a live count. */
const typeFilterOptions = computed(() => {
  const counts = {}
  for (const g of groups.value) counts[g.request_type] = g.count
  return [
    { value: '', label: 'Tất cả', icon: '🗂️', count: totalCount.value },
    ...APPROVAL_TYPE_OPTIONS
      .filter(opt => counts[opt.value])
      .map(opt => ({ ...opt, count: counts[opt.value] })),
  ]
})

const filteredGroups = computed(() =>
  activeType.value
    ? groups.value.filter(g => g.request_type === activeType.value)
    : groups.value,
)

const selectedCount = computed(() => selected.value.size)

// ---- helpers ---------------------------------------------------------------
function initialsOf(req) {
  const name = req.employee_name || req.employee || ''
  return name.trim().slice(0, 2).toUpperCase() || 'NV'
}
function statusOf(req) {
  return approvalRequestStatus(req)
}
function summaryOf(req) {
  return approvalRequestSummary(req)
}

function isSelected(req) {
  return selected.value.has(req.name)
}
function isGroupSelected(g) {
  return g.requests.length > 0 && g.requests.every(r => selected.value.has(r.name))
}
function toggleOne(req, checked) {
  const next = new Set(selected.value)
  if (checked) next.add(req.name)
  else next.delete(req.name)
  selected.value = next
}
function toggleGroup(g, checked) {
  const next = new Set(selected.value)
  for (const r of g.requests) {
    if (checked) next.add(r.name)
    else next.delete(r.name)
  }
  selected.value = next
}
function clearSelection() {
  selected.value = new Set()
}

// ---- actions ---------------------------------------------------------------
async function refresh() {
  if (!user.value) return
  await load({ approver: user.value }).catch(() => {})
}

async function onApprove(req) {
  try {
    await approve({ name: req.name, request_type: req.request_type })
    notify.success('Đã duyệt yêu cầu')
    selected.value.delete(req.name)
    await refreshBadge()
  } catch (err) {
    notify.error(err?.message || 'Không duyệt được yêu cầu')
  }
}

async function onReject(req) {
  const comment = window.prompt('Lý do từ chối (không bắt buộc):') || ''
  try {
    await reject({ name: req.name, request_type: req.request_type, comment })
    notify.success('Đã từ chối yêu cầu')
    selected.value.delete(req.name)
    await refreshBadge()
  } catch (err) {
    notify.error(err?.message || 'Không từ chối được yêu cầu')
  }
}

async function onGroupApprove(g) {
  const ok = await notify.confirm(`Duyệt toàn bộ ${g.count} yêu cầu "${g.label}"?`)
  if (!ok) return
  const names = g.requests.map(r => r.name)
  try {
    const res = await bulkApproveMany({
      names,
      request_type: g.request_type,
      approver: user.value,
    })
    const approved = res?.approved ?? names.length
    const failed = res?.failed ?? 0
    if (failed > 0) {
      notify.warn(`Đã duyệt ${approved}, thất bại ${failed}`)
    } else {
      notify.success(`Đã duyệt ${approved} yêu cầu`)
    }
    clearSelection()
    await refreshBadge()
  } catch (err) {
    notify.error(err?.message || 'Không duyệt loạt được')
  }
}

async function onGroupReject(g) {
  const reason = window.prompt(`Lý do từ chối ${g.count} yêu cầu "${g.label}" (không bắt buộc):`) || ''
  const ok = await notify.confirm(`Từ chối toàn bộ ${g.count} yêu cầu "${g.label}"?`)
  if (!ok) return
  const names = g.requests.map(r => r.name)
  try {
    const res = await bulkRejectMany({
      names,
      request_type: g.request_type,
      comment: reason,
      approver: user.value,
    })
    const rejected = res?.rejected ?? names.length
    const failed = res?.failed ?? 0
    if (failed > 0) {
      notify.warn(`Đã từ chối ${rejected}, thất bại ${failed}`)
    } else {
      notify.success(`Đã từ chối ${rejected} yêu cầu`)
    }
    clearSelection()
    await refreshBadge()
  } catch (err) {
    notify.error(err?.message || 'Không từ chối loạt được')
  }
}

async function onBulkApprove() {
  if (selectedCount.value === 0) return
  const ok = await notify.confirm(`Duyệt ${selectedCount.value} yêu cầu đã chọn?`)
  if (!ok) return
  // Bulk-approve runs per type (the backend groups by request_type).
  const byType = new Map()
  for (const r of allRequests.value) {
    if (!selected.value.has(r.name)) continue
    const t = r.request_type || 'Other'
    if (!byType.has(t)) byType.set(t, [])
    byType.get(t).push(r.name)
  }
  let totalApproved = 0
  let totalFailed = 0
  for (const [type, names] of byType) {
    try {
      const res = await bulkApproveMany({
        names,
        request_type: type,
        approver: user.value,
      })
      totalApproved += res?.approved ?? names.length
      totalFailed += res?.failed ?? 0
    } catch {
      totalFailed += names.length
    }
  }
  if (totalFailed > 0) notify.warn(`Đã duyệt ${totalApproved}, thất bại ${totalFailed}`)
  else notify.success(`Đã duyệt ${totalApproved} yêu cầu`)
  clearSelection()
  await refreshBadge()
}

async function onBulkReject() {
  if (selectedCount.value === 0) return
  const reason = window.prompt(`Lý do từ chối ${selectedCount.value} yêu cầu đã chọn (không bắt buộc):`) || ''
  const ok = await notify.confirm(`Từ chối ${selectedCount.value} yêu cầu đã chọn?`)
  if (!ok) return
  // Bulk-reject runs per type (the backend groups by request_type).
  const byType = new Map()
  for (const r of allRequests.value) {
    if (!selected.value.has(r.name)) continue
    const t = r.request_type || 'Other'
    if (!byType.has(t)) byType.set(t, [])
    byType.get(t).push(r.name)
  }
  let totalRejected = 0
  let totalFailed = 0
  for (const [type, names] of byType) {
    try {
      const res = await bulkRejectMany({
        names,
        request_type: type,
        comment: reason,
        approver: user.value,
      })
      totalRejected += res?.rejected ?? names.length
      totalFailed += res?.failed ?? 0
    } catch {
      totalFailed += names.length
    }
  }
  if (totalFailed > 0) notify.warn(`Đã từ chối ${totalRejected}, thất bại ${totalFailed}`)
  else notify.success(`Đã từ chối ${totalRejected} yêu cầu`)
  clearSelection()
  await refreshBadge()
}

// Live refresh: when a new request lands for this manager, reload the inbox
// and the shell badge (plan v5 §14). No-op if the manager has no employee id.
onApprovals(employee.value?.name, () => {
  refresh()
  refreshBadge()
})

onMounted(() => {
  refresh()
})
</script>
