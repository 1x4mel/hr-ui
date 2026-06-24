/**
 * useBlackout — VN Leave Blackout Period admin (plan v5 §11.4 / doctype-design §31).
 *
 * Singleton composable that fronts the gege_hr blackout endpoints:
 *   - blackout_periods        → list rules (active-only by default)
 *   - evaluate_leave_blackout → decide block/require-approval/warn for a window
 *   - create_blackout         → mint a rule (HR Manager)
 *   - update_blackout         → edit fields (HR Manager)
 *   - delete_blackout         → remove (HR Manager)
 *
 * Degrades gracefully: if the gege_hr blackout backend / VN Leave Blackout
 * Period DocType is not shipped yet (404 / "does not exist" / permission /
 * not installed), the list stays empty and `unavailable` becomes true —
 * HrBlackoutView renders a friendly "tính năng chưa khả dụng" state instead of
 * erroring (mirroring useAudit / useHandover / useDevice).
 */
import { ref } from 'vue'
import {
  fetchBlackouts,
  createBlackout,
  updateBlackout,
  deleteBlackout,
  evaluateLeaveBlackout,
} from '../api/index.js'

// ── Singleton state ────────────────────────────────────────────────────────
const blackouts = ref([])
const loading = ref(false)
const error = ref('')
const unavailable = ref(false)        // backend not shipped / not permitted
const saving = ref(false)             // create/update/delete in flight
const evaluating = ref(false)         // leave-preview decision in flight
const lastDecision = ref(null)        // last evaluate result (for the leave form)

/** Friendly network/permission detection → "backend not shipped yet". */
function looksUnavailable(err) {
  const m = String(err && err.message ? err.message : err).toLowerCase()
  return (
    m.includes('not found') ||
    m.includes('does not exist') ||
    m.includes('not exist') ||
    m.includes('permission') ||
    m.includes('forbidden') ||
    m.includes('not installed') ||
    m.includes('chưa được cài đặt') ||
    m.includes('404') ||
    m.includes('403')
  )
}

function friendly(msg, fallback) {
  return (msg && String(msg).replace(/<[^>]*>/g, '').slice(0, 300)) || fallback
}

/** Normalise a list payload (array / {message:[...]} / {data:[...]}) into rows. */
function normalizeRows(payload) {
  if (!payload) return []
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload.message)) return payload.message
  if (Array.isArray(payload.data)) return payload.data
  return []
}

export function useBlackout() {
  /**
   * Reload the rule list. By default returns active rules only (the calendar
   * / leave-preview consumer does not care about inactive ones); pass
   * `{ isActive: null }` to fetch everything for the admin table.
   */
  async function load({ isActive = true, company = '', appliesToLeaveType = '' } = {}) {
    loading.value = true
    error.value = ''
    try {
      const rows = normalizeRows(
        await fetchBlackouts({ company, appliesToLeaveType, isActive })
      )
      blackouts.value = rows
      unavailable.value = false
      return rows
    } catch (err) {
      if (looksUnavailable(err)) {
        unavailable.value = true
        blackouts.value = []
      } else {
        error.value = friendly(err && err.message, 'Không tải được danh sách kỳ cấm nghỉ.')
      }
      return []
    } finally {
      loading.value = false
    }
  }

  /** Create a new rule then refresh the list. */
  async function create(payload) {
    saving.value = true
    try {
      const res = await createBlackout(payload)
      await load()
      return res
    } finally {
      saving.value = false
    }
  }

  /**
   * Update an existing rule. Optimistically patches the matching row, reverts on
   * failure, then reloads the list on success.
   */
  async function update({ name, fields }) {
    const row = blackouts.value.find(r => r.name === name)
    const snapshot = row ? { ...row } : null
    if (row) Object.entries(fields).forEach(([k, v]) => { row[k] = v })
    saving.value = true
    try {
      const res = await updateBlackout({ name, fields })
      await load()
      return res
    } catch (err) {
      // Revert optimistic patch.
      if (row && snapshot) {
        const idx = blackouts.value.indexOf(row)
        blackouts.value[idx] = snapshot
      }
      throw new Error(friendly(err && err.message, 'Không cập nhật được kỳ cấm nghỉ.'))
    } finally {
      saving.value = false
    }
  }

  /** Delete a rule then refresh the list (optimistic removal). */
  async function remove({ name }) {
    const prev = blackouts.value.slice()
    blackouts.value = blackouts.value.filter(r => r.name !== name)
    saving.value = true
    try {
      const res = await deleteBlackout({ name })
      return res
    } catch (err) {
      blackouts.value = prev          // restore
      throw new Error(friendly(err && err.message, 'Không xóa được kỳ cấm nghỉ.'))
    } finally {
      saving.value = false
    }
  }

  /**
   * Evaluate the active blackout rules against a leave window — the leave form
   * consults this during preview. Returns the decision dict
   * `{ blocked, requires_approval, warnings, matched }`, or `null` when the
   * blackout backend is not shipped / not permitted so the caller can skip
   * blackout enforcement gracefully (the leave preview must never break on a
   * blackout lookup failure).
   */
  async function evaluate({ fromDate = '', toDate = '', leaveType = '', company = '', employee = '' } = {}) {
    evaluating.value = true
    try {
      const res = await evaluateLeaveBlackout({ fromDate, toDate, leaveType, company, employee })
      lastDecision.value = res
      unavailable.value = false
      return res || null
    } catch (err) {
      if (looksUnavailable(err)) {
        unavailable.value = true
      }
      return null
    } finally {
      evaluating.value = false
    }
  }

  async function refresh() {
    await load()
  }

  return {
    // state
    blackouts,
    loading,
    error,
    unavailable,
    saving,
    evaluating,
    lastDecision,
    // actions
    load,
    create,
    update,
    remove,
    evaluate,
    refresh,
  }
}
