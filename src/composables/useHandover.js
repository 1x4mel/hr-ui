/**
 * useHandover — VN Leave Handover Task inbox (plan v5 §11.5 / doctype-design §32).
 *
 * Singleton composable that fronts the gege_hr handover endpoints:
 *   - my_handovers        → tasks handed *to* the caller (receiver drives lifecycle)
 *   - leave_handovers     → manager list (HR sees all; non-HR scoped to own rows)
 *   - create_handover     → mint a Pending task
 *   - update_handover_status → drive Pending → In Progress → Completed/Cancelled
 *
 * Degrades gracefully: if the gege_hr handover backend / VN Leave Handover Task
 * DocType is not shipped yet (404 / "does not exist" / permission / not installed),
 * the lists stay empty and `unavailable` becomes true — HandoverView renders a
 * friendly "tính năng chưa khả dụng" state instead of erroring (mirroring
 * useAudit / useDevice / useNotification).
 */
import { ref } from 'vue'
import {
  fetchMyHandovers,
  fetchAllHandovers,
  createHandover,
  updateHandoverStatus,
  suggestHandoverReceivers,
} from '../api/index.js'

// ── Singleton state ────────────────────────────────────────────────────────
const myHandovers = ref([])
const allHandovers = ref([])
const loadingMine = ref(false)
const loadingAll = ref(false)
const error = ref('')
const unavailable = ref(false)        // backend not shipped / not permitted
const busyName = ref('')              // row currently being transitioned
const creating = ref(false)           // a create-handover submission is in flight
const receiverSuggestions = ref([])   // ranked to_employee quick-picks
const loadingSuggestions = ref(false) // suggestions fetch in flight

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

export function useHandover() {
  async function loadMine(status = '') {
    loadingMine.value = true
    error.value = ''
    try {
      const rows = normalizeRows(await fetchMyHandovers({ status }))
      myHandovers.value = rows
      unavailable.value = false
      return rows
    } catch (err) {
      if (looksUnavailable(err)) {
        unavailable.value = true
        myHandovers.value = []
      } else {
        error.value = friendly(err && err.message, 'Không tải được nhiệm vụ bàn giao.')
      }
      return []
    } finally {
      loadingMine.value = false
    }
  }

  async function loadAll({ status = '' } = {}) {
    loadingAll.value = true
    try {
      const rows = normalizeRows(await fetchAllHandovers({ status }))
      allHandovers.value = rows
      return rows
    } catch {
      // Non-HR callers get an empty manager list — not an error worth surfacing.
      allHandovers.value = []
      return []
    } finally {
      loadingAll.value = false
    }
  }

  async function create(payload) {
    creating.value = true
    try {
      const res = await createHandover(payload)
      // Refresh both lists so the new task appears immediately.
      await Promise.all([loadMine(), loadAll()])
      return res
    } finally {
      creating.value = false
    }
  }

  /** Load ranked to_employee suggestions for the create-form quick-pick.
   *  Degrades to an empty list when the backend is not shipped. */
  async function loadReceiverSuggestions(employee = '') {
    loadingSuggestions.value = true
    try {
      const rows = normalizeRows(await suggestHandoverReceivers({ employee }))
      receiverSuggestions.value = rows
      return rows
    } catch {
      // Auto-suggest is a convenience — never surface an error to the user.
      receiverSuggestions.value = []
      return []
    } finally {
      loadingSuggestions.value = false
    }
  }

  /** Optimistically patch the row then call the backend; reverts on failure. */
  async function transition({ name, status, note = '' }) {
    const prevMine = myHandovers.value.find(r => r.name === name)
    const prevAll = allHandovers.value.find(r => r.name === name)
    const oldMine = prevMine ? prevMine.status : null
    const oldAll = prevAll ? prevAll.status : null
    if (prevMine) prevMine.status = status
    if (prevAll) prevAll.status = status
    busyName.value = name
    try {
      const res = await updateHandoverStatus({ name, status, note })
      return res
    } catch (err) {
      // Revert optimistic patch.
      if (prevMine) prevMine.status = oldMine
      if (prevAll) prevAll.status = oldAll
      throw new Error(friendly(err && err.message, 'Không cập nhật được trạng thái.'))
    } finally {
      busyName.value = ''
    }
  }

  async function refresh({ all = true } = {}) {
    const jobs = [loadMine()]
    if (all) jobs.push(loadAll())
    await Promise.all(jobs)
  }

  return {
    // state
    myHandovers,
    allHandovers,
    loadingMine,
    loadingAll,
    error,
    unavailable,
    busyName,
    creating,
    receiverSuggestions,
    loadingSuggestions,
    // actions
    loadMine,
    loadAll,
    create,
    transition,
    refresh,
    loadReceiverSuggestions,
  }
}
