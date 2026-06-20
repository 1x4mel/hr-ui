import { ref } from 'vue'
import { getList, frappeCall } from '../api/index.js'

/**
 * HR metadata cache (plan v5 §8.4). Singleton.
 * Phase 1 STUB: caches are empty + fetchMetadata is a guarded no-op so the app
 * boots cleanly before the gege_hr backend ships.
 *
 * Phase 2 will:
 *  - populate branches, departments, shiftTypes, workLocations, leaveTypes, employees
 *    via getList on the relevant DocTypes (VN Work Location, Shift Type, Leave Type, …)
 *  - 10-minute TTL
 *  - invalidate on realtime event 'hr-portal:metadata_changed'
 */
const branches = ref([])
const departments = ref([])
const shiftTypes = ref([])
const workLocations = ref([])
const leaveTypes = ref([])
const employees = ref([])
const isLoading = ref(false)
const lastFetched = ref(0)
const CACHE_TTL = 1000 * 60 * 10 // 10 minutes
let fetchPromise = null

export function useHrMetadata() {
  async function fetchMetadata(force = false) {
    const now = Date.now()
    if (!force && lastFetched.value && (now - lastFetched.value < CACHE_TTL)) {
      return
    }
    if (!force && fetchPromise) {
      return fetchPromise
    }

    fetchPromise = (async () => {
      isLoading.value = true
      try {
        // Phase 2: real getList() calls go here.
        // Guarded so a missing backend just leaves caches empty.
        lastFetched.value = Date.now()
      } catch (e) {
        console.warn('[useHrMetadata] fetch skipped (backend not ready):', e)
      } finally {
        isLoading.value = false
        fetchPromise = null
      }
    })()

    return fetchPromise
  }

  /** Generic Link-field search backed by Frappe's search_link. */
  async function searchLink(doctype, txt, pageLength = 20, searchfields = null) {
    const params = { doctype, txt, page_length: pageLength }
    if (searchfields) params.searchfields = searchfields.join('\n')
    return (await frappeCall('frappe.desk.search.search_link', params) || []).map(r => ({
      label: (r.description || r.value).split(',')[0].trim(),
      value: r.value,
    }))
  }

  return {
    // state
    branches,
    departments,
    shiftTypes,
    workLocations,
    leaveTypes,
    employees,
    isLoading,
    // actions
    fetchMetadata,
    searchLink,
  }
}
