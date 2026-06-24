/**
 * useApprovals — Unified approval-inbox orchestration (plan v5 §10.6, Milestone-2).
 *
 * Singleton composable fronting the gege_hr approval endpoints. Responsibilities:
 *  - Load pending approvals (optionally filtered by request_type) returned
 *    grouped by type from `approval.get_pending_approvals`.
 *  - Approve / reject a single request.
 *  - Bulk-approve many requests of the same type.
 *  - Keep a live total pending count (consumed by useBadgeCounts / layout badge).
 *
 * The backend may return either the grouped shape { groups: [...] } or a flat
 * list. We normalise both into `groups` and `allRequests`. Each group has
 * { request_type, label, icon, count, requests: [] }.
 *
 * Degrades gracefully: if the gege_hr approval endpoints are not shipped yet,
 * the loader rejects with a friendly message and the UI shows the "backend
 * pending" state — mirroring useLeave / useOvertime.
 */
import { ref, readonly, computed } from 'vue'
import {
  fetchPendingApprovals,
  approveRequest,
  rejectRequest,
  bulkApprove,
  bulkReject,
} from '../api/index.js'
import {
  approvalTypeLabel,
  approvalTypeIcon,
} from '../utils/hrStatus.js'

// ---- singleton state -------------------------------------------------------
const groups = ref([])          // [{ request_type, label, icon, count, requests: [] }]
const loading = ref(false)
const acting = ref(false)       // approve / reject / bulk in-flight
const lastError = ref('')

/** All requests flattened (for totals / selection across the inbox). */
const allRequests = computed(() => groups.value.flatMap(g => g.requests || []))

/** Total number of pending requests across every type. */
const totalCount = computed(() => allRequests.value.length)

export function useApprovals() {
  /**
   * Load pending approvals. `approver` is the Line Manager user/email.
   * @param {object} opts { approver, requestType?, date? }
   */
  async function load(opts = {}) {
    if (!opts.approver) return
    loading.value = true
    lastError.value = ''
    try {
      const raw = await fetchPendingApprovals(opts)
      groups.value = normalise(raw)
    } catch (err) {
      lastError.value = err?.message || 'Không tải được danh sách yêu cầu duyệt'
      groups.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  /**
   * Approve a single request. Returns { name, status, message }.
   * @param {object} p { name, request_type, comment? }
   */
  async function approve(p) {
    acting.value = true
    try {
      const res = await approveRequest(p)
      // Remove the resolved request from local state for instant feedback.
      removeOne(p.name)
      return res
    } finally {
      acting.value = false
    }
  }

  /**
   * Reject a single request. Returns { name, status, message }.
   * @param {object} p { name, request_type, comment? }
   */
  async function reject(p) {
    acting.value = true
    try {
      const res = await rejectRequest(p)
      removeOne(p.name)
      return res
    } finally {
      acting.value = false
    }
  }

  /**
   * Bulk-approve many requests of one type. Returns
   * { approved, failed, message }. After success we re-load so the inbox
   * reflects the backend's authoritative state.
   * @param {object} p { names: string[], request_type: string, comment?, approver }
   */
  async function bulkApproveMany(p) {
    acting.value = true
    try {
      const res = await bulkApprove(p)
      if (p?.approver) {
        await load({ approver: p.approver }).catch(() => {})
      }
      return res
    } finally {
      acting.value = false
    }
  }

  /**
   * Bulk-reject many requests of one type. Returns
   * { rejected, failed, message }. After success we re-load so the inbox
   * reflects the backend's authoritative state.
   * @param {object} p { names: string[], request_type: string, comment?, approver }
   */
  async function bulkRejectMany(p) {
    acting.value = true
    try {
      const res = await bulkReject(p)
      if (p?.approver) {
        await load({ approver: p.approver }).catch(() => {})
      }
      return res
    } finally {
      acting.value = false
    }
  }

  /** Remove a single request from local groups (after approve/reject). */
  function removeOne(name) {
    for (const g of groups.value) {
      g.requests = (g.requests || []).filter(r => r.name !== name)
      g.count = g.requests.length
    }
    groups.value = groups.value.filter(g => g.count > 0)
  }

  return {
    // state
    groups,
    allRequests,
    totalCount,
    loading: readonly(loading),
    acting: readonly(acting),
    lastError,
    // actions
    load,
    approve,
    reject,
    bulkApproveMany,
    bulkRejectMany,
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Normalise the backend payload into a stable grouped shape. */
function normalise(raw) {
  // Grouped payload.
  if (raw && Array.isArray(raw.groups)) {
    return raw.groups
      .filter(g => Array.isArray(g.requests) && g.requests.length > 0)
      .map(g => ({
        request_type: g.request_type,
        label: g.label || approvalTypeLabel(g.request_type),
        icon: approvalTypeIcon(g.request_type),
        count: g.count ?? (g.requests ? g.requests.length : 0),
        requests: g.requests,
      }))
  }
  // Flat list payload — bucket by request_type client-side.
  if (Array.isArray(raw)) {
    const buckets = {}
    for (const r of raw) {
      const t = r.request_type || 'Other'
      if (!buckets[t]) buckets[t] = []
      buckets[t].push(r)
    }
    return Object.entries(buckets).map(([type, reqs]) => ({
      request_type: type,
      label: approvalTypeLabel(type),
      icon: approvalTypeIcon(type),
      count: reqs.length,
      requests: reqs,
    }))
  }
  // Single-object payload with counts only (no rows) — show as empty.
  return []
}
