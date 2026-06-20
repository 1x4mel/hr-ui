/**
 * useShift — My Schedule data orchestration (plan v5 §10.3 / Milestone-2).
 *
 * Singleton composable that fronts the gege_hr shift endpoints. Responsibilities:
 *  - Load the employee's shift instances ("my schedule"), optionally filtered by
 *    date range, returned sorted ascending by work_date / planned_start.
 *  - Load the shift-type option list (cached per employee).
 *
 * Degrades gracefully: if the gege_hr shift endpoints are not shipped yet, the
 * loaders reject with a friendly message and the UI shows the "backend pending"
 * state — mirroring useOvertime / useLeave / useCheckIn.
 */
import { ref, readonly } from 'vue'
import {
  fetchMySchedule,
  fetchShiftTypeOptions,
} from '../api/index.js'

// ---- singleton state -------------------------------------------------------
const schedule = ref([])            // list of VN Employee Shift Instance rows
const shiftTypeOptions = ref([])    // list of shift-type option rows

const loading = ref(false)
const lastError = ref('')

// Per-employee cache for the (rarely-changing) shift-type option list.
let _optionsCacheKey = ''
let _optionsPromise = null

export function useShift() {
  /**
   * Load the employee's schedule.
   * @param {string} employee
   * @param {string} [fromDate]  YYYY-MM-DD
   * @param {string} [toDate]    YYYY-MM-DD
   */
  async function loadSchedule(employee, fromDate, toDate) {
    if (!employee) return
    loading.value = true
    lastError.value = ''
    try {
      const rows = await fetchMySchedule(employee, fromDate, toDate)
      schedule.value = Array.isArray(rows) ? rows : []
    } catch (err) {
      lastError.value = err?.message || 'Không tải được lịch làm việc'
      schedule.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  /**
   * Load shift-type options (cached per employee). Safe to call repeatedly.
   * @param {string} [employee]
   */
  async function loadShiftTypeOptions(employee = '') {
    const cacheKey = employee || '__all__'
    if (_optionsCacheKey === cacheKey && shiftTypeOptions.value.length) {
      return shiftTypeOptions.value
    }
    // De-dup concurrent calls.
    if (!_optionsPromise || _optionsCacheKey !== cacheKey) {
      _optionsCacheKey = cacheKey
      _optionsPromise = (async () => {
        try {
          const rows = await fetchShiftTypeOptions(employee)
          shiftTypeOptions.value = Array.isArray(rows) ? rows : []
        } catch (err) {
          // Non-fatal: the schedule list does not depend on options.
          shiftTypeOptions.value = []
        } finally {
          _optionsPromise = null
        }
        return shiftTypeOptions.value
      })()
    }
    return _optionsPromise
  }

  function reset() {
    schedule.value = []
    shiftTypeOptions.value = []
    lastError.value = ''
    _optionsCacheKey = ''
    _optionsPromise = null
  }

  return {
    // state
    schedule,
    shiftTypeOptions,
    loading: readonly(loading),
    lastError,
    // actions
    loadSchedule,
    loadShiftTypeOptions,
    reset,
  }
}
