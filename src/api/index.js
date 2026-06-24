function getCookie(name) {
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'))
  return match ? match[2] : null
}

function parseServerMessage(raw) {
  if (!raw) return ''
  try {
    const msgs = JSON.parse(raw)
    const first = typeof msgs[0] === 'string' ? JSON.parse(msgs[0]) : msgs[0]
    return (first.message || '').replace(/<[^>]*>/g, '').trim()
  } catch {
    return ''
  }
}

let _csrfToken = null

const sessionExpiredListeners = []

export function onSessionExpired(fn) {
  sessionExpiredListeners.push(fn)
}

export function offSessionExpired(fn) {
  const idx = sessionExpiredListeners.indexOf(fn)
  if (idx !== -1) sessionExpiredListeners.splice(idx, 1)
}

function notifySessionExpired() {
  sessionExpiredListeners.forEach(fn => fn())
}

export async function initCsrfToken() {
  try {
    // NOTE: the live endpoint is gege_hr.api.auth.get_csrf_token (whitelisted
    // allow_guest) — the old path `utils.get_session_csrf_token` never existed
    // and 417'd on every bootstrap, leaving the in-memory token null.
    const res = await fetch('/api/method/gege_hr.gege_hr.api.auth.get_csrf_token', {
      credentials: 'include',
    })
    const data = await res.json()
    const token = data?.message?.csrf_token
    if (token) {
      _csrfToken = token
      return _csrfToken
    }
  } catch (e) {
    console.error('Failed to init CSRF token', e)
  }
  return null
}

export function csrfToken() {
  // 1. Prioritize In-memory token (reliable for SPAs)
  if (_csrfToken) return _csrfToken
  // 2. Fallback to cookie
  const fromCookie = getCookie('csrf_token')
  if (fromCookie) return fromCookie
  // 3. Fallback to Frappe window
  if (window.frappe && window.frappe.csrf_token) return window.frappe.csrf_token
  // 4. Default fallback
  return 'fetch'
}

/**
 * Internal wrapper for fetch that handles CSRF and retries once on 403
 */
async function authedFetch(url, options = {}) {
  const method = options.method || 'GET'
  
  if (['POST', 'PUT', 'DELETE'].includes(method.toUpperCase())) {
    // Ensure we have a token before making a modifying request
    if (!_csrfToken) await initCsrfToken()
    
    options.headers = {
      ...options.headers,
      'X-Frappe-CSRF-Token': csrfToken(),
    }
  }
  
  options.credentials = 'include'
  
  let res = await fetch(url, options)

  // If 403 or CSRF error, try to refresh token and retry once
  if (!options._isRetry && (res.status === 403 || res.status === 400)) {
    const cloned = res.clone()
    try {
      const body = await cloned.json()
      // PermissionError — not a session issue, just return the response
      if (body.exc_type === 'PermissionError' || (body._error_message && body._error_message.includes('No permission'))) {
        return res
      }
      if (body.exc_type === 'CSRFTokenError' || (body.exc && body.exc.includes('CSRFTokenError'))) {
        console.warn('CSRF error, refreshing token and retrying...')
        _csrfToken = null
        await initCsrfToken()
        return authedFetch(url, { ...options, _isRetry: true, headers: { ...options.headers, 'X-Frappe-CSRF-Token': csrfToken() } })
      }
    } catch {}
    if (res.status === 403) {
      const user = await getLoggedInUser()
      if (user === 'Guest') return res
      console.warn('Received 403, attempting CSRF refresh and retry...')
      await initCsrfToken()
      const retryRes = await authedFetch(url, { ...options, _isRetry: true })
      if (retryRes.status === 403) {
        notifySessionExpired()
      }
      return retryRes
    }
  }

  return res
}

export async function login(usr, pwd) {
  const res = await fetch('/api/method/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ usr, pwd }),
  })
  const data = await res.json()
  // Store token from login response if provided
  if (data.csrf_token) {
    _csrfToken = data.csrf_token
  } else {
    // Otherwise fetch it
    await initCsrfToken()
  }
  return data
}

export async function logout() {
  await authedFetch('/api/method/logout', { method: 'POST' })
  _csrfToken = null
}

export async function getLoggedInUser() {
  try {
    const res = await fetch('/api/method/frappe.auth.get_logged_user', {
      credentials: 'include',
    })
    if (!res.ok) return 'Guest'
    const data = await res.json()
    return data.message || 'Guest'
  } catch {
    return 'Guest'
  }
}

export async function frappeCall(method, args = {}, _retry = false) {
  if (!_csrfToken) await initCsrfToken()
  const res = await authedFetch(`/api/method/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  const data = await res.json()
  if (data.exc) {
    // If CSRF error and haven't retried yet, refresh token and retry
    if (!_retry && (data.exc.includes('CSRFTokenError') || data.exc.includes('Invalid Request'))) {
      _csrfToken = null
      await initCsrfToken()
      return frappeCall(method, args, true)
    }
    const cleanMsg = parseServerMessage(data._server_messages) || data._error_message
    if (cleanMsg) {
      throw new Error(cleanMsg)
    }
    // Fallback: strip traceback, keep only last line
    const lastLine = (data.exc || '').split('\n').filter(l => l.trim()).pop() || ''
    const stripped = lastLine.replace(/^(frappe\.\w+\.\w+:\s*)/, '').replace(/<[^>]*>/g, '').trim()
    throw new Error(stripped || 'Có lỗi xảy ra, vui lòng thử lại')
  }
  return data.message
}

export async function getList(doctype, { fields = ['name'], filters = [], or_filters = null, limit = 50, offset = 0, order_by = 'modified desc', parent = null } = {}) {
  const params = new URLSearchParams({
    fields: JSON.stringify(fields),
    filters: JSON.stringify(filters),
    limit_page_length: limit,
    order_by,
  })
  if (or_filters) params.set('or_filters', JSON.stringify(or_filters))
  if (offset) params.set('limit_start', offset)
  if (parent) params.set('parent', parent)
  const url = `/api/resource/${encodeURIComponent(doctype)}?${params}`
  if (url.length > 4000) {
    const body = { fields, filters, limit_page_length: limit, order_by }
    if (or_filters) body.or_filters = or_filters
    if (offset) body.limit_start = offset
    if (parent) body.parent = parent
    const res = await authedFetch(`/api/resource/${encodeURIComponent(doctype)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-HTTP-Method-Override': 'GET' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    return data.data || []
  }
  const res = await authedFetch(url)
  const data = await res.json()
  return data.data || []
}

export async function getDoc(doctype, name) {
  if (!name || name === 'undefined') return null
  const res = await authedFetch(`/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`)
  const data = await res.json()
  if (data.exc) throw new Error(parseServerMessage(data._server_messages) || `${doctype} ${name} not found`)
  return data.data
}

export async function setValue(doctype, name, fieldname, value) {
  const res = await authedFetch(
    `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [fieldname]: value }),
    }
  )
  const data = await res.json()
  return data.data
}

export async function createDoc(doctype, values) {
  const res = await authedFetch(
    `/api/resource/${encodeURIComponent(doctype)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    }
  )
  const text = await res.text()
  let data
  try { data = JSON.parse(text) } catch { throw new Error(`HTTP ${res.status}: ${text.slice(0, 500)}`) }
  if (data.exc) throw new Error(parseServerMessage(data._server_messages) || data.exc.replace(/<[^>]*>/g, '').slice(0, 300))
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 500)}`)
  return data.data
}

export async function updateDoc(doctype, name, values) {
  const res = await authedFetch(
    `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    }
  )
  const data = await res.json()
  if (data.exc) throw new Error(data._server_messages || data.exc)
  return data.data
}

export async function deleteDoc(doctype, name) {
  const res = await authedFetch(
    `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
    {
      method: 'DELETE',
    }
  )
  const data = await res.json()
  if (data.exc) throw new Error(data._server_messages || data.exc)
  return data.data
}

export async function uploadFile(file, { doctype, docname, fieldname, isPrivate = 1 } = {}) {
  const fd = new FormData()
  fd.append('file', file)
  if (doctype) fd.append('doctype', doctype)
  if (docname) fd.append('docname', docname)
  if (fieldname) fd.append('fieldname', fieldname)
  fd.append('is_private', isPrivate)

  if (!_csrfToken) await initCsrfToken()

  const res = await authedFetch('/api/method/upload_file', {
    method: 'POST',
    body: fd,
  })
  const data = await res.json()
  if (data.exc) throw new Error(data._server_messages || data.exc)
  return data.message
}

export async function getRoles() {
  try {
    const user = await getLoggedInUser()
    if (!user || user === 'Guest') return []
    // Vanilla Frappe fallback: read "Has Role" child table of the User doc.
    // Works against any Frappe site even before the gege_hr backend ships.
    const rows = await getList('Has Role', {
      fields: ['role'],
      filters: [['parent', '=', user], ['parenttype', '=', 'User']],
      limit: 200,
    })
    return rows.map(r => r.role).filter(Boolean)
  } catch {
    return []
  }
}

// Initial pull on library load (optional, but helps avoid delay on first POST)
initCsrfToken()

// ---------------------------------------------------------------------------
// gege_hr attendance API (plan v5 §10.2).
// Each function maps 1:1 to a whitelisted backend method
// `gege_hr.gege_hr.api.attendance.<fn>`. They degrade gracefully: callers
// should treat network/PermissionError as "endpoint not shipped yet".
// ---------------------------------------------------------------------------

const ATT = 'gege_hr.gege_hr.api.attendance'

/** GET today_status → { button_state, work_date, shift, times, geo, locked, message } */
export function fetchTodayStatus(employee) {
  return frappeCall(`${ATT}.today_status`, { employee })
}

/**
 * POST mobile_checkin (plan v5 §8.6 / §5.3).
 * Server enforces GPS anti-spoof, rate limit (1/3s/employee) and idempotency
 * via `client_request_id`.
 * @param {object} p
 * @param {string} p.employee
 * @param {number} p.latitude
 * @param {number} p.longitude
 * @param {number} p.gps_accuracy
 * @param {string} p.client_request_id  UUID v4 for idempotency
 * @param {string} [p.checkin_type]     'IN' | 'OUT' (omitted → server infers)
 * @param {string} [p.work_location]
 * @param {number} [p.distance_from_location]
 * @param {string} [p.device_id]
 * @param {string} [p.client_timestamp] ISO ms — used when syncing offline attempts
 */
export function mobileCheckin(p) {
  return frappeCall(`${ATT}.mobile_checkin`, p)
}

/** GET my_logs(from, to) → list of attendance rows for the employee. */
export function fetchMyLogs(employee, fromDate, toDate) {
  return frappeCall(`${ATT}.my_logs`, { employee, from_date: fromDate, to_date: toDate })
}

/** GET my_monthly_summary(month) → { worked_days, late_count, overtime_hours, ... }. */
export function fetchMyMonthlySummary(employee, month) {
  return frappeCall(`${ATT}.my_monthly_summary`, { employee, month })
}

// ----- Correction requests (plan v5 §10.2 / doctype-design §12) -------------

/**
 * GET my_correction_requests(employee, from_date?, to_date?) → list of
 * VN Attendance Correction Request rows. Row shape: { name, employee,
 * employee_name, work_date, shift_instance, work_session, correction_type,
 * current_checkin_time, current_checkout_time, requested_checkin_time,
 * requested_checkout_time, reason, workflow_state, approver, approved_at }.
 */
export function fetchMyCorrectionRequests(employee, fromDate, toDate) {
  return frappeCall(`${ATT}.my_correction_requests`, {
    employee,
    from_date: fromDate || '',
    to_date: toDate || '',
  })
}

/**
 * POST submit_correction_request → { name, status, message }.
 * @param {object} p { employee, work_date, correction_type, reason,
 *                     shift_instance?, work_session?,
 *                     current_checkin_time?, current_checkout_time?,
 *                     requested_checkin_time?, requested_checkout_time?, attachment? }
 */
export function submitCorrectionRequest(p) {
  return frappeCall(`${ATT}.submit_correction_request`, p)
}

/**
 * POST cancel_correction_request(name) → { name, status, message }.
 * Cancels a Draft/Pending correction request server-side (Rejected + audit
 * trail). Approved requests cannot be cancelled by the employee.
 */
export function cancelCorrectionRequest(name) {
  return frappeCall(`${ATT}.cancel_correction_request`, { name })
}

// ---------------------------------------------------------------------------
// gege_hr leave API (plan v5 §10.5).
// Each function maps 1:1 to a whitelisted backend method
// `gege_hr.gege_hr.api.leave.<fn>`. They degrade gracefully: callers
// should treat network/PermissionError as "endpoint not shipped yet".
// ---------------------------------------------------------------------------

const LEAVE = 'gege_hr.gege_hr.api.leave'

/** GET leave_type_options → [{ leave_type, leave_type_name, is_paid, description }] */
export function fetchLeaveTypeOptions(employee) {
  return frappeCall(`${LEAVE}.leave_type_options`, { employee })
}

/** GET my_leave_balance(employee) → [{ leave_type, leave_type_name, total_leaves, leaves_taken, leaves_pending_approval, balance_leaves }] */
export function fetchMyLeaveBalance(employee) {
  return frappeCall(`${LEAVE}.my_leave_balance`, { employee })
}

/** GET my_applications(employee, from_date?, to_date?) → list of leave applications */
export function fetchMyLeaveApplications(employee, fromDate, toDate) {
  return frappeCall(`${LEAVE}.my_applications`, {
    employee,
    from_date: fromDate || null,
    to_date: toDate || null,
  })
}

/**
 * POST preview_leave → { leave_hours, leave_days, balance_before, balance_after,
 *                        balance_impact, warnings: [], is_blocker }.
 * @param {object} p { employee, leave_type, from_date, to_date, half_day?, half_day_date?, description? }
 */
export function previewLeave(p) {
  return frappeCall(`${LEAVE}.preview_leave`, p)
}

/** POST apply → { name, status, message } */
export function applyLeave(p) {
  return frappeCall(`${LEAVE}.apply`, p)
}

/** POST cancel_draft_or_pending({ name }) → { name, status } */
export function cancelLeaveDraftOrPending(name) {
  return frappeCall(`${LEAVE}.cancel_draft_or_pending`, { name })
}

/** POST request_cancellation({ name, reason }) → { name, cancellation_request, status } */
export function requestLeaveCancellation(name, reason) {
  return frappeCall(`${LEAVE}.request_cancellation`, { name, reason })
}

/** GET my_cancellation_requests(employee, from_date?, to_date?) → list of cancellation requests */
export function fetchMyLeaveCancellations(employee, fromDate, toDate) {
  return frappeCall(`${LEAVE}.my_cancellation_requests`, {
    employee,
    from_date: fromDate,
    to_date: toDate,
  })
}

/**
 * GET all_cancellation_requests(status?, employee?, department?, from_date?, to_date?)
 * → list (HR/Manager). `department` narrows the inbox to a team (resolved into
 * a roster server-side — the cancellation DocType has no department column).
 */
export function fetchAllLeaveCancellations({ status, employee, department, fromDate, toDate } = {}) {
  return frappeCall(`${LEAVE}.all_cancellation_requests`, {
    status: status || '',
    employee: employee || '',
    department: department || '',
    from_date: fromDate || '',
    to_date: toDate || '',
  })
}

/**
 * GET cancellation_options() → { employees:[{value,label}], departments:[{value,label}] }
 * Distinct employees + departments in the current non-terminal cancellation
 * queue, so the SPA can populate the inbox filters (HR/Manager). Department is
 * resolved per employee server-side.
 */
export function fetchCancellationOptions() {
  return frappeCall(`${LEAVE}.cancellation_options`)
}

/** POST approve_cancellation({ name }) → { name, status, leave_cancelled } (HR/Manager) */
export function approveLeaveCancellation(name) {
  return frappeCall(`${LEAVE}.approve_cancellation`, { name })
}

/** POST reject_cancellation({ name, rejection_reason }) → { name, status } (HR/Manager) */
export function rejectLeaveCancellation(name, rejectionReason) {
  return frappeCall(`${LEAVE}.reject_cancellation`, {
    name,
    rejection_reason: rejectionReason,
  })
}

/**
 * POST bulk_approve_cancellations(names) → { total, succeeded, failed, counts }
 * Approve many cancellation requests in one HR action. Each request is handled
 * independently — one failure does not abort the rest (HR/Manager).
 */
export function bulkApproveLeaveCancellations(names) {
  return frappeCall(`${LEAVE}.bulk_approve_cancellations`, { names })
}

/**
 * POST bulk_reject_cancellations(names, rejection_reason) → { total, succeeded, failed, counts }
 * Reject many cancellation requests with the same reason; each handled
 * independently (HR/Manager).
 */
export function bulkRejectLeaveCancellations(names, rejectionReason) {
  return frappeCall(`${LEAVE}.bulk_reject_cancellations`, {
    names,
    rejection_reason: rejectionReason || '',
  })
}

/**
 * GET pending_leave_approvals(blackout_only?, employee?, from_date?, to_date?)
 * → list of Open Leave Applications for the HR approval inbox (HR/Manager).
 * Row shape matches fetchMyLeaveApplications, plus the blackout custom fields
 * (vn_requires_blackout_approval, vn_blackout_decision) when migrated.
 */
export function fetchPendingLeaveApprovals({ blackoutOnly = false, employee, department, fromDate, toDate } = {}) {
  return frappeCall(`${LEAVE}.pending_leave_approvals`, {
    blackout_only: blackoutOnly ? 1 : 0,
    employee: employee || '',
    department: department || '',
    from_date: fromDate || '',
    to_date: toDate || '',
  })
}

/** POST approve_leave_application({ name }) → { name, status } (HR/Manager) */
export function approveLeaveApplication(name) {
  return frappeCall(`${LEAVE}.approve_leave_application`, { name })
}

/** POST reject_leave_application({ name, rejection_reason }) → { name, status } (HR/Manager) */
export function rejectLeaveApplication(name, rejectionReason) {
  return frappeCall(`${LEAVE}.reject_leave_application`, {
    name,
    rejection_reason: rejectionReason,
  })
}

/**
 * GET leave_approval_options() → { employees:[{value,label}], departments:[{value,label}] }
 * Distinct employees + departments present in the current Open leave queue, so
 * the SPA can populate the inbox filters (HR/Manager).
 */
export function fetchLeaveApprovalOptions() {
  return frappeCall(`${LEAVE}.leave_approval_options`)
}

/**
 * POST bulk_approve_leave_applications({ names }) → { total, succeeded, failed, counts }
 * Approve many Open Leave Applications in one HR action; a single failure is
 * recorded in `failed` and does not abort the rest (HR/Manager).
 */
export function bulkApproveLeaveApplications(names) {
  return frappeCall(`${LEAVE}.bulk_approve_leave_applications`, { names })
}

/**
 * POST bulk_reject_leave_applications({ names, rejection_reason }) → { total, succeeded, failed, counts }
 * Reject many Open Leave Applications in one HR action (HR/Manager).
 */
export function bulkRejectLeaveApplications(names, rejectionReason) {
  return frappeCall(`${LEAVE}.bulk_reject_leave_applications`, {
    names,
    rejection_reason: rejectionReason || '',
  })
}

// ---------------------------------------------------------------------------
// gege_hr overtime API (plan v5 §10.4).
// Each function maps 1:1 to a whitelisted backend method
// `gege_hr.gege_hr.api.overtime.<fn>`. They degrade gracefully: callers
// should treat network/PermissionError as "endpoint not shipped yet".
// ---------------------------------------------------------------------------

const OVERTIME = 'gege_hr.gege_hr.api.overtime'

/**
 * GET my_overtime_requests(employee, from_date?, to_date?) → list of OT requests.
 * Row shape (VN Overtime Request, doctype-design §13): { name, employee,
 * employee_name, work_date, overtime_type, from_datetime, to_datetime,
 * requested_hours, approved_hours, actual_hours, workflow_state, reason }.
 */
export function fetchMyOvertimeRequests(employee, fromDate, toDate) {
  return frappeCall(`${OVERTIME}.my_overtime_requests`, {
    employee,
    from_date: fromDate || '',
    to_date: toDate || '',
  })
}

/**
 * POST submit_overtime_request → { name, status, message }.
 * @param {object} p { employee, work_date, overtime_type, from_datetime,
 *                     to_datetime, requested_hours, reason?, shift_instance?, work_session? }
 */
export function submitOvertimeRequest(p) {
  return frappeCall(`${OVERTIME}.submit_overtime_request`, p)
}

/**
 * POST cancel_overtime_request(name) → { name, status, message }.
 * Cancels a Draft/Pending OT request server-side (Rejected + audit trail).
 * Approved/Confirmed requests cannot be cancelled by the employee.
 */
export function cancelOvertimeRequest(name) {
  return frappeCall(`${OVERTIME}.cancel_overtime_request`, { name })
}

// ---------------------------------------------------------------------------
// gege_hr advance API (plan v5 §10.5 / doctype-design §23).
// Each function maps 1:1 to a whitelisted backend method
// `gege_hr.gege_hr.api.advance.<fn>`. They degrade gracefully: callers
// should treat network/PermissionError as "endpoint not shipped yet".
// ---------------------------------------------------------------------------

const ADVANCE = 'gege_hr.gege_hr.api.advance'

/**
 * GET my_advance_requests(employee, from_date?, to_date?) → list of VN Salary
 * Advance Request rows (doctype-design §23). Row shape: { name, employee,
 * employee_name, company, posting_date, requested_amount, eligible_amount,
 * approved_amount, repayment_plan, workflow_state, payment_status, reason }.
 */
export function fetchMyAdvanceRequests(employee, fromDate, toDate) {
  return frappeCall(`${ADVANCE}.my_advance_requests`, {
    employee,
    from_date: fromDate || '',
    to_date: toDate || '',
  })
}

/**
 * GET preview_eligibility(employee, requested_amount) → { policy, eligible_amount,
 * within_limit }. Live eligible-amount preview for the SPA form (no row created).
 */
export function previewAdvanceEligibility(employee, requestedAmount) {
  return frappeCall(`${ADVANCE}.preview_eligibility`, {
    employee,
    requested_amount: requestedAmount || 0,
  })
}

/**
 * POST submit_advance_request → { name, status, eligible_amount, message }.
 * @param {object} p { employee, posting_date, requested_amount, reason?,
 *                     repayment_plan?, salary_advance_policy?, payroll_period? }
 */
export function submitAdvanceRequest(p) {
  return frappeCall(`${ADVANCE}.submit_advance_request`, p)
}

/**
 * POST cancel_advance_request(name) → { name, status, message }.
 * Cancels a Draft/Pending advance request server-side (Rejected + audit trail).
 * Approved/Paid requests cannot be cancelled by the employee.
 */
export function cancelAdvanceRequest(name) {
  return frappeCall(`${ADVANCE}.cancel_advance_request`, { name })
}

/**
 * GET all_advance_requests(status?, from_date?, to_date?) → list of VN Salary
 * Advance Request rows across ALL employees. Manager-only (HR/Payroll Manager).
 * Drives the SPA "Mark Paid / Reverse" admin panel. Optional `status` filters
 * workflow_state (e.g. 'Approved'/'Paid'); optional date window on posting_date.
 */
export function fetchAllAdvanceRequests(status = '', fromDate = '', toDate = '') {
  return frappeCall(`${ADVANCE}.all_advance_requests`, {
    status: status || undefined,
    from_date: fromDate || undefined,
    to_date: toDate || undefined,
  })
}

/**
 * POST mark_paid(name, payment_entry?) → { name, status, additional_salary,
 * payment_status, message }.
 * HR/Payroll Manager only: records that an approved advance has been paid out,
 * transitioning it to `Paid` and materialising the linked ERPNext Additional
 * Salary deduction (via the DocType on_update hook).
 */
export function markAdvancePaid(name, paymentEntry = '') {
  return frappeCall(`${ADVANCE}.mark_paid`, {
    name,
    payment_entry: paymentEntry || undefined,
  })
}

/**
 * POST reverse_advance_payment(name, cancel_request=false) →
 * { name, status, additional_salary, payment_status, reversed, message }.
 * HR/Payroll Manager only: undoes a Paid advance — cancels its linked
 * ERPNext Additional Salary deduction and returns the request to `Approved`
 * (or fully `Cancelled` when cancel_request=true).
 */
export function reverseAdvancePayment(name, cancelRequest = false) {
  return frappeCall(`${ADVANCE}.reverse_advance_payment`, {
    name,
    cancel_request: cancelRequest || undefined,
  })
}

// ---------------------------------------------------------------------------
// gege_hr shift API (plan v5 §10.3).
// Each function maps 1:1 to a whitelisted backend method
// `gege_hr.gege_hr.api.shift.<fn>`. They degrade gracefully: callers
// should treat network/PermissionError as "endpoint not shipped yet".
// ---------------------------------------------------------------------------

const SHIFT = 'gege_hr.gege_hr.api.shift'

/**
 * GET my_schedule(employee, from_date?, to_date?) → list of VN Employee Shift
 * Instance rows (doctype-design §6.3). Row shape: { name, employee,
 * employee_name, work_date, shift_type, shift_type_name, planned_start,
 * planned_end, status, vn_is_overnight_shift, vn_shift_duration_hours }.
 * `status` ∈ Scheduled/Active/Completed/Cancelled/Skipped.
 */
export function fetchMySchedule(employee, fromDate, toDate) {
  return frappeCall(`${SHIFT}.my_schedule`, {
    employee,
    from_date: fromDate || '',
    to_date: toDate || '',
  })
}

/**
 * GET shift_type_options(employee?) → [{ name, shift_type_name, start_time,
 *   end_time, vn_is_overnight_shift, vn_shift_duration_hours }].
 * Used by schedule display + (later) shift-swap / preference forms.
 */
export function fetchShiftTypeOptions(employee) {
  return frappeCall(`${SHIFT}.shift_type_options`, { employee: employee || '' })
}

/**
 * GET attendance.team_daily_status (plan v5 §10.2 / §13) → the manager's team
 * attendance snapshot for a given work date.
 * @returns { total, present, late, absent, on_leave, not_checked_in, members: [] }
 *   members[]: { name, employee_name, shift_type_name, status, checkin_time,
 *                checkout_time, late_minutes, early_leave_minutes, work_date }
 */
export function fetchTeamDailyStatus(manager, date) {
  return frappeCall(`${ATT}.team_daily_status`, {
    manager: manager || '',
    date: date || '',
  })
}

/**
 * GET attendance.team_attendance (plan v5 §10.2 / §13) → the manager's team
 * attendance across a date range (typically a month/period). Each member row
 * carries per-day presence so the manager can review the whole period at once.
 * @returns {{ from_date, to_date, members: Array<{ name, employee_name,
 *   days: Array<{ work_date, status, shift_type_name?, checkin_time?,
 *   checkout_time?, late_minutes?, early_leave_minutes? }> }>,
 *   summary: { present, late, absent, on_leave } }}
 */
export function fetchTeamAttendance(manager, fromDate, toDate) {
  return frappeCall(`${ATT}.team_attendance`, {
    manager: manager || '',
    from_date: fromDate || '',
    to_date: toDate || '',
  })
}

/**
 * GET shift.team_schedule (plan v5 §10.3 / §13) → the manager's team shift
 * instances across a date range, grouped by member.
 * @returns {{ from_date, to_date, members: Array<{ name, employee_name,
 *   shifts: Array<{ work_date, shift_type_name, planned_start, planned_end,
 *   status, is_overnight, work_location? }> }> }}
 */
export function fetchTeamSchedule(manager, fromDate, toDate) {
  return frappeCall(`${SHIFT}.team_schedule`, {
    manager: manager || '',
    from_date: fromDate || '',
    to_date: toDate || '',
  })
}

// ---------------------------------------------------------------------------
// gege_hr approval API (plan v5 §10.6 — unified inbox).
// Each function maps 1:1 to a whitelisted backend method
// `gege_hr.gege_hr.api.approval.<fn>`. They degrade gracefully: callers
// should treat network/PermissionError as "endpoint not shipped yet".
// ---------------------------------------------------------------------------

const APPROVAL = 'gege_hr.gege_hr.api.approval'

/**
 * GET approval.get_pending_approvals → pending requests grouped by type
 * (plan v5 §10.6). When `request_type` is empty the backend returns ALL types.
 *
 * @param {object} p { approver, request_type?, date? }
 *   request_type ∈ 'Leave Application' | 'Overtime Request' |
 *                  'Attendance Correction Request' | 'Salary Advance' | '' (all)
 * @returns {{ groups: Array<{ request_type, label, count, requests: [] }> }}
 *   Each request row carries a normalised shape: { name, request_type,
 *   employee, employee_name, work_date, from_date?, to_date?, leave_type?,
 *   overtime_type?, correction_type?, requested_hours?, total_leave_days?,
 *   reason, submitted_on, workflow_state, approver }.
 */
export function fetchPendingApprovals({ approver, requestType = '', date = '' } = {}) {
  return frappeCall(`${APPROVAL}.get_pending_approvals`, {
    approver: approver || '',
    request_type: requestType || '',
    date: date || '',
  })
}

/**
 * POST approval.approve_request → { name, request_type, status, message }.
 * @param {object} p { name, request_type, comment? }
 */
export function approveRequest(p) {
  return frappeCall(`${APPROVAL}.approve_request`, p)
}

/**
 * POST approval.reject_request → { name, request_type, status, message }.
 * @param {object} p { name, request_type, comment? }
 */
export function rejectRequest(p) {
  return frappeCall(`${APPROVAL}.reject_request`, p)
}

/**
 * POST approval.bulk_approve (plan v5 §10.6) →
 *   { approved: Number, failed: Number, message }.
 * @param {object} p { names: string[], request_type: string, comment? }
 */
export function bulkApprove(p) {
  return frappeCall(`${APPROVAL}.bulk_approve`, p)
}

/**
 * POST approval.bulk_reject (plan v5 §10.6) →
 *   { rejected: Number, failed: Number, message }.
 * @param {object} p { names: string[], request_type: string, comment? }
 */
export function bulkReject(p) {
  return frappeCall(`${APPROVAL}.bulk_reject`, p)
}

// ---------------------------------------------------------------------------
// gege_hr payroll API (plan v5 §10.8 — Milestone-3 Closing & Payroll).
// Each function maps 1:1 to a whitelisted backend method
// `gege_hr.gege_hr.api.payroll.<fn>`. They degrade gracefully: callers
// should treat network/PermissionError as "endpoint not shipped yet".
// ---------------------------------------------------------------------------

const PAYROLL = 'gege_hr.gege_hr.api.payroll'

/**
 * GET payroll.periods (plan v5 §10.8) → list of VN Payroll Review Period rows.
 * Row shape (doctype-design §20): { name, company, payroll_month, payroll_year,
 *   from_date, to_date, attendance_period, status, total_employees,
 *   total_gross_pay, total_deductions, total_net_pay, payroll_entry }.
 * `status` ∈ Draft/Calculated/Approved/Slips Generated/Published/Cancelled.
 * @param {object} p { company?, year? }
 */
export function fetchPayrollPeriods({ company = '', year = '' } = {}) {
  return frappeCall(`${PAYROLL}.periods`, { company: company || '', year: year || '' })
}

/**
 * POST payroll.create_payroll_review → { name, status, message }.
 * Creates a Draft VN Payroll Review Period from a locked attendance period.
 * @param {object} p { company, payroll_month, payroll_year, from_date, to_date, attendance_period }
 */
export function createPayrollReview(p) {
  return frappeCall(`${PAYROLL}.create_payroll_review`, p)
}

/**
 * POST payroll.calculate_payroll_review → { name, status, total_employees,
 *   total_gross_pay, total_deductions, total_net_pay, message }.
 * Computes each VN Payroll Review Line (status → Calculated).
 * @param {object} p { name }
 */
export function calculatePayrollReview(name) {
  return frappeCall(`${PAYROLL}.calculate_payroll_review`, { name })
}

/**
 * GET payroll.review_detail (plan v5 §10.8) → full review for a period.
 * @param {object} p { name }
 * @returns {{ period: object, lines: Array }} where `period` is the
 *   VN Payroll Review Period row and `lines` are VN Payroll Review Line rows
 *   (doctype-design §21): { name, employee, employee_name, department, branch,
 *   company, status, base_salary, payable_days, regular_hours, overtime_hours,
 *   overtime_amount, night_allowance_amount, allowance_amount, late_penalty_amount,
 *   unpaid_leave_deduction, salary_advance_deduction, other_deduction,
 *   gross_pay, total_deduction, net_pay, salary_slip }.
 */
export function fetchPayrollReviewDetail(name) {
  return frappeCall(`${PAYROLL}.review_detail`, { name })
}

/**
 * POST payroll.approve_review → { name, status, message }.
 * Approves the review (all lines must be Confirmed/Approved first).
 * @param {object} p { name, comment? }
 */
export function approvePayrollReview(p) {
  return frappeCall(`${PAYROLL}.approve_review`, p)
}

/**
 * POST payroll.generate_salary_slips → { generated: Number, message }.
 * @param {object} p { name }
 */
export function generateSalarySlips(name) {
  return frappeCall(`${PAYROLL}.generate_salary_slips`, { name })
}

/**
 * POST payroll.publish_payslips → { published: Number, message }.
 * Marks payslips vn_employee_visible + fires `payroll_published` event.
 * @param {object} p { name }
 */
export function publishPayslips(name) {
  return frappeCall(`${PAYROLL}.publish_payslips`, { name })
}

/**
 * GET payroll.my_payslips (plan v5 §10.8) → the employee's published payslips.
 * @param {object} p { employee, from_date?, to_date? }
 * @returns Array of payslip rows: { name, start_date, end_date, posting_date,
 *   gross_pay, total_deduction, net_pay, payroll_month, payroll_year,
 *   vn_payable_days, vn_regular_hours, vn_overtime_hours, status }.
 */
export function fetchMyPayslips(employee, fromDate, toDate) {
  return frappeCall(`${PAYROLL}.my_payslips`, {
    employee,
    from_date: fromDate || '',
    to_date: toDate || '',
  })
}

// ---------------------------------------------------------------------------
// gege_hr attendance closing API (plan v5 §10.2 — Monthly Period & Exceptions).
// Each function maps 1:1 to a whitelisted backend method under
// `gege_hr.gege_hr.api.attendance`. They degrade gracefully: callers should
// treat network/PermissionError as "endpoint not shipped yet".
// ---------------------------------------------------------------------------

/**
 * GET attendance.get_monthly_period_list (plan v5 §10.2) → VN Monthly
 * Attendance Period rows (doctype-design §16).
 * Row shape: { name, period_name, company, from_date, to_date, payroll_month,
 *   payroll_year, attendance_policy, status, total_employees,
 *   total_present_days, total_absent_days, total_overtime_hours,
 *   total_late_minutes, total_need_review, locked_by, locked_at }.
 * `status` ∈ Draft/Generated/Locked/Unlocked.
 * @param {object} p { company?, year? }
 */
export function fetchMonthlyPeriods({ company = '', year = '' } = {}) {
  return frappeCall(`${ATT}.get_monthly_period_list`, {
    company: company || '',
    year: year || '',
  })
}

/**
 * GET attendance.get_monthly_period_detail (plan v5 §10.2) → a period plus its
 * VN Monthly Attendance Line rows (doctype-design §17).
 * @returns {{ period: object, lines: Array }}
 */
export function fetchMonthlyPeriodDetail(name) {
  return frappeCall(`${ATT}.get_monthly_period_detail`, { name })
}

/**
 * POST attendance.generate_monthly_period (plan v5 §10.2) → generates a period
 * + its per-employee VN Monthly Attendance Lines.
 * @param {object} p { company, payroll_month, payroll_year, from_date, to_date, attendance_policy? }
 * @returns {{ name, status, total_employees, message }}
 */
export function generateMonthlyPeriod(p) {
  return frappeCall(`${ATT}.generate_monthly_period`, p)
}

/**
 * POST attendance.lock_monthly_period (plan v5 §10.2) → locks the period.
 * Lock is only allowed once every VN Monthly Attendance Line is Confirmed.
 * @param {object} p { name }
 */
export function lockMonthlyPeriod(name) {
  return frappeCall(`${ATT}.lock_monthly_period`, { name })
}

/**
 * POST attendance.unlock_monthly_period (plan v5 §10.2) → unlocks the period
 * (HR Manager only, creates a VN Attendance Lock Log).
 * @param {object} p { name, reason? }
 */
export function unlockMonthlyPeriod(name, reason = '') {
  return frappeCall(`${ATT}.unlock_monthly_period`, { name, reason: reason || '' })
}

/**
 * GET attendance.get_exceptions (plan v5 §2.6.7 / doctype-design §11) → VN
 * Attendance Exception rows. Lifecycle: Open → In Progress → Resolved/Ignored.
 * @param {object} p { status?, employee?, work_date?, from_date?, to_date?, limit? }
 * @returns Array of { name, employee, employee_name, work_date, shift_instance,
 *   work_session, attendance, exception_type, severity, description, status,
 *   assigned_to, resolution_type, resolution_note, resolved_by, resolved_at }.
 */
export function fetchExceptions({ status = '', employee = '', workDate = '', fromDate = '', toDate = '', limit = 200 } = {}) {
  return frappeCall(`${ATT}.get_exceptions`, {
    status: status || '',
    employee: employee || '',
    work_date: workDate || '',
    from_date: fromDate || '',
    to_date: toDate || '',
    limit,
  })
}

/**
 * POST attendance.resolve_exception (plan v5 §2.6.7 / doctype-design §11) →
 * resolves/ignores an exception. `resolution_type` ∈ Auto Correct / Correction
 * Request / Manual Override / Recalculate / Ignore.
 * @param {object} p { name, status, resolution_type?, resolution_note? }
 */
export function resolveException(p) {
  return frappeCall(`${ATT}.resolve_exception`, p)
}

// ---------------------------------------------------------------------------
// gege_hr dashboard API (plan v5 §10.9 — HR KPIs / reports aggregates).
// ---------------------------------------------------------------------------

/**
 * GET dashboard.get_employee_dashboard (plan v5 §10.9 / §13) → KPI aggregates
 * scoped to the caller's role. Used by HrReportsView for the company overview.
 * @param {object} p { company?, period_month?, period_year? }
 * @returns { total_employees, present_today, absent_today, late_today,
 *   on_leave_today, company_attendance_rate, total_exceptions, locked_periods }
 */
export function fetchHrDashboard({ company = '', month = '', year = '' } = {}) {
  return frappeCall('gege_hr.gege_hr.api.dashboard.get_employee_dashboard', {
    company: company || '',
    period_month: month || '',
    period_year: year || '',
  })
}

/**
 * GET dashboard.get_attendance_report (plan v5 §10.9 / §13) → per-employee
 * attendance / OT / leave report for a calendar month. HR-User+ scoped.
 * @param {object} p { company?, month, year }
 * @returns { company, period_month, period_year, from_date, to_date,
 *   employees: [{ employee, employee_name, department, branch, company,
 *     present_days, absent_days, paid_leave_days, unpaid_leave_days,
 *     holiday_days, leave_days, regular_hours, overtime_hours,
 *     overtime_night_hours, late_count, late_minutes, early_leave_minutes,
 *     payable_days, need_review_count }],
 *   totals: { total_employees, total_present_days, total_absent_days,
 *     total_leave_days, total_paid_leave_days, total_unpaid_leave_days,
 *     total_overtime_hours, total_late_minutes, total_need_review,
 *     total_payable_days } }
 */
export function fetchAttendanceReport({ company = '', month = '', year = '' } = {}) {
  return frappeCall('gege_hr.gege_hr.api.dashboard.get_attendance_report', {
    company: company || '',
    period_month: month || '',
    period_year: year || '',
  })
}

/**
 * GET payroll.payslip_detail (plan v5 §10.8) → one payslip with VN breakdown.
 * @param {object} p { name }
 * @returns { name, employee, employee_name, start_date, end_date, gross_pay,
 *   total_deduction, net_pay, status, earnings: [], deductions: [],
 *   vn_payable_days, vn_regular_hours, vn_overtime_hours, vn_night_overtime_hours,
 *   vn_late_penalty_amount, vn_overtime_amount, vn_salary_advance_deduction }
 */
export function fetchPayslipDetail(name) {
  return frappeCall(`${PAYROLL}.payslip_detail`, { name })
}

/**
 * POST attendance.recalculate_work_session (plan v5 §10.2) → re-runs the
 * calculation engine for a single VN Work Session. HR-admin manual override.
 * @param {object} p { work_session }
 */
export function recalculateWorkSession(workSession) {
  return frappeCall(`${ATT}.recalculate_work_session`, { work_session: workSession })
}

// ---------------------------------------------------------------------------
// gege_hr notification API (plan v5 §10.9 / doctype-design §25 — VN Notification).
// Same resilience contract as the other sections: treat network/PermissionError
// as "endpoint not shipped yet" (the composable degrades gracefully).
// ---------------------------------------------------------------------------

const NOTIFICATION = 'gege_hr.gege_hr.api.notification'

/**
 * GET notification.get_notifications → VN Notification rows for the caller's
 * user/employee. Each row (doctype-design §25): { name, employee, employee_name,
 * user, notification_type, title, message, reference_doctype, reference_name,
 * read, read_at, action_url, creation }.
 * @param {object} p { unread_only?, limit?, offset? }
 */
export function fetchNotifications({ unreadOnly = false, limit = 50, offset = 0 } = {}) {
  return frappeCall(`${NOTIFICATION}.get_notifications`, {
    unread_only: unreadOnly ? 1 : 0,
    limit,
    offset,
  })
}

/**
 * POST notification.mark_read → marks one notification read (sets read=1,
 * read_at=now). Returns the updated doc (or a { name, read } ack).
 * @param {object} p { name }
 */
export function markNotificationRead(name) {
  return frappeCall(`${NOTIFICATION}.mark_read`, { name })
}

/**
 * POST notification.mark_all_read → marks every unread notification of the
 * caller as read. Returns { marked: Number }.
 */
export function markAllNotificationsRead() {
  return frappeCall(`${NOTIFICATION}.mark_all_read`, {})
}

// ---------------------------------------------------------------------------
// gege_hr device sync API (plan v5 §10.10 — Manual Upload / Triggered Sync).
// Fronts the VN Attendance Device DocType (doctype-design §24 group).
// ---------------------------------------------------------------------------

const DEVICE = 'gege_hr.gege_hr.api.device'

/**
 * POST device.upload_logs ← Manual Upload: array of raw punch logs.
 * @param {object} p { logs: Array<{ employee?, user?, log_time, device_id?, punch_type? }> }
 * @returns {{ accepted: Number, rejected: Number, message: String }}
 */
export function uploadDeviceLogs(logs) {
  return frappeCall(`${DEVICE}.upload_logs`, { logs: logs || [] })
}

/**
 * POST device.sync_device ← Trigger a sync for a specific device.
 * @param {object} p { device_id }
 */
export function syncDevice(deviceId) {
  return frappeCall(`${DEVICE}.sync_device`, { device_id: deviceId })
}

/**
 * GET device.sync_status ← Last sync status of device(s).
 * @param {object} p { device_id? } (omit for all devices)
 */
export function fetchDeviceSyncStatus({ deviceId = '' } = {}) {
  return frappeCall(`${DEVICE}.sync_status`, { device_id: deviceId || '' })
}

/**
 * GET device.list_devices ← Device list + status (doctype-design §24).
 * @returns { device_id, device_name, location, sync_method, last_sync_at,
 *   status, last_log_time, employee_count? }[]
 */
export function listDevices() {
  return frappeCall(`${DEVICE}.list_devices`, {})
}

// ---------------------------------------------------------------------------
// gege_hr audit log API (plan v5 §13.5 / doctype-design §26).
// Fronts the VN Audit Event DocType. Rows are written programmatically by the
// sensitive flows (leave/OT/correction/advance submit/approve, monthly lock,
// payroll calculate/approve/publish, work-session recalc) and read here.
// ---------------------------------------------------------------------------

const AUDIT = 'gege_hr.gege_hr.api.audit'

/**
 * GET audit.audit_events → VN Audit Event rows (doctype-design §26). HR/System
 * read-only. Row shape: { name, audit_type, company, employee, work_date,
 *   actor, actor_ip, reference_doctype, reference_name, description,
 *   old_value, new_value, created_at }.
 * @param {object} p { company?, employee?, audit_type?, category?, from_date?, to_date?, limit? }
 */
export function fetchAuditEvents({
  company = '',
  employee = '',
  audit_type = '',
  category = '',
  from_date = '',
  to_date = '',
  limit = 200,
} = {}) {
  return frappeCall(`${AUDIT}.audit_events`, {
    company,
    employee,
    audit_type,
    category,
    from_date,
    to_date,
    limit,
  })
}

/**
 * GET audit.audit_categories → coarse category → types map for the filter UI.
 * @returns {{ categories: Object<string,string[]>, types: string[] }}
 */
export function fetchAuditCategories() {
  return frappeCall(`${AUDIT}.audit_categories`, {})
}

// ---------------------------------------------------------------------------
// gege_hr leave handover API (plan v5 §11.5 / doctype-design §32 — Post-MVP).
// Fronts the VN Leave Handover Task DocType. A departing employee (from_employee)
// hands in-flight work to to_employee, who drives Pending → In Progress →
// Completed (or Cancelled). Notification is pushed on create + on terminal
// transitions by the backend (best-effort).
// ---------------------------------------------------------------------------

const HANDOVER = 'gege_hr.gege_hr.api.handover'

/**
 * GET handover.my_handovers → tasks handed *to* the caller (the receiver must
 * action them). Empty list if the caller has no Employee record or the table
 * is missing. Row shape: { name, leave_application, from_employee, to_employee,
 *   handover_date, status, description, attachment, completed_at, completed_by,
 *   note, docstatus, owner, modified }.
 * @param {object} p { status? } (Pending / In Progress / Completed / Cancelled)
 */
export function fetchMyHandovers({ status = '' } = {}) {
  return frappeCall(`${HANDOVER}.my_handovers`, { status })
}

/**
 * GET handover.leave_handovers → manager list (HR sees all; otherwise scoped to
 * the caller's involvement as from/to employee). Same row shape as above.
 * @param {object} p { leave_application?, employee?, status? }
 */
export function fetchAllHandovers({ leaveApplication = '', employee = '', status = '' } = {}) {
  return frappeCall(`${HANDOVER}.leave_handovers`, {
    leave_application: leaveApplication,
    employee,
    status,
  })
}

/**
 * POST handover.create_handover → mint a Pending task (manager or the departing
 * employee themselves). @returns {{ name, status, message }}
 * @param {object} p { leave_application, from_employee, to_employee, handover_date,
 *   description, attachment?, note?, status? }
 */
export function createHandover({
  leaveApplication = '',
  fromEmployee = '',
  toEmployee = '',
  handoverDate = '',
  description = '',
  attachment = '',
  note = '',
  status = 'Pending',
} = {}) {
  return frappeCall(`${HANDOVER}.create_handover`, {
    leave_application: leaveApplication,
    from_employee: fromEmployee,
    to_employee: toEmployee,
    handover_date: handoverDate,
    description,
    attachment: attachment || undefined,
    note: note || undefined,
    status,
  })
}

/**
 * POST handover.update_handover_status → drive the lifecycle. Completing stamps
 * completed_at/by. @returns {{ name, status, message }}
 * @param {object} p { name, status, note? }
 */
export function updateHandoverStatus({ name = '', status = '', note = '' } = {}) {
  return frappeCall(`${HANDOVER}.update_handover_status`, {
    name,
    status,
    note: note || undefined,
  })
}

/**
 * GET handover.suggest_handover_receivers → ranked candidate receivers for a
 * handover (direct reports → same-department peers → manager), excluding self.
 * Powers the auto-suggest quick-pick in the Handover create form. Empty list
 * when the backend is not shipped or the employee has no colleagues.
 * @param {object} p { employee? } — defaults to the caller's employee on the server
 * @returns {Promise<Array<{ name, label, reason }>>}
 */
export function suggestHandoverReceivers({ employee = '' } = {}) {
  return frappeCall(`${HANDOVER}.suggest_handover_receivers`, { employee })
}

// ---------------------------------------------------------------------------
// gege_hr leave blackout API (plan v5 §11.4 / doctype-design §31 — Post-MVP).
// Fronts the VN Leave Blackout Period DocType. HR Manager can mint/edit/delete
// date windows during which leave of a given type (or all) is restricted:
// Warning (allow + flag), Block (hard reject) or Require HR Approval. The leave
// preview/apply flow consults evaluate_leave_blackout via the same backend.
// ---------------------------------------------------------------------------

const BLACKOUT = 'gege_hr.gege_hr.api.leave_blackout'

/**
 * GET leave_blackout.blackout_periods → list of rules. Row shape:
 * { name, blackout_name, company, branch, department, from_date, to_date,
 *   applies_to_leave_type, is_active, action, reason, modified }.
 * @param {object} p { company?, appliesToLeaveType?, isActive? }
 */
export function fetchBlackouts({ company = '', appliesToLeaveType = '', isActive = null } = {}) {
  return frappeCall(`${BLACKOUT}.blackout_periods`, {
    company: company || undefined,
    applies_to_leave_type: appliesToLeaveType || undefined,
    is_active: isActive,
  })
}

/**
 * POST leave_blackout.evaluate_leave_blackout → decide for a leave window.
 * @returns {{ blocked, requires_approval, warnings: string[], matched: object[] }}
 * @param {object} p { fromDate, toDate, leaveType?, company?, employee? }
 *
 * The leave form knows the employee (not the company); pass `employee` and the
 * backend resolves the company from the Employee record so the decision is
 * scoped to the right company's rules.
 */
export function evaluateLeaveBlackout({ fromDate = '', toDate = '', leaveType = '', company = '', employee = '' } = {}) {
  return frappeCall(`${BLACKOUT}.evaluate_leave_blackout`, {
    from_date: fromDate,
    to_date: toDate,
    leave_type: leaveType || undefined,
    company: company || undefined,
    employee: employee || undefined,
  })
}

/**
 * POST leave_blackout.create_blackout → mint a rule (HR Manager only).
 * @returns {{ name, action, message }}
 * @param {object} p { blackoutName, company, fromDate, toDate, reason,
 *   branch?, department?, appliesToLeaveType?, isActive?, action? }
 */
export function createBlackout({
  blackoutName = '',
  company = '',
  fromDate = '',
  toDate = '',
  reason = '',
  branch = '',
  department = '',
  appliesToLeaveType = '',
  isActive = true,
  action = 'Warning',
} = {}) {
  return frappeCall(`${BLACKOUT}.create_blackout`, {
    blackout_name: blackoutName,
    company,
    from_date: fromDate,
    to_date: toDate,
    reason,
    branch: branch || undefined,
    department: department || undefined,
    applies_to_leave_type: appliesToLeaveType || undefined,
    is_active: isActive,
    action,
  })
}

/**
 * POST leave_blackout.update_blackout → edit an existing rule (HR Manager).
 * Sends only the supported mutable fields alongside `name`.
 * @returns {{ name, message }}
 * @param {object} p { name, fields: {...} }
 */
export function updateBlackout({ name = '', fields = {} } = {}) {
  return frappeCall(`${BLACKOUT}.update_blackout`, {
    name,
    ...fields,
  })
}

/**
 * POST leave_blackout.delete_blackout → remove a rule (HR Manager).
 * @returns {{ name, deleted, message? }}
 */
export function deleteBlackout({ name = '' } = {}) {
  return frappeCall(`${BLACKOUT}.delete_blackout`, { name })
}

// ---------------------------------------------------------------------------
// gege_hr leave calendar API (plan v5 §11.3 / doctype-design §29 — Post-MVP).
// Fronts the VN Leave Calendar Cache DocType. Builds / fetches / invalidates a
// month of Approved leave data as JSON so the SPA calendar renders in one
// read. HR can scope by company / branch / department and force a refresh.
// ---------------------------------------------------------------------------

const CALENDAR = 'gege_hr.gege_hr.api.leave_calendar'

/**
 * GET leave_calendar.get_leave_calendar → month of Approved leave rows.
 * Serves the cached row when fresh; otherwise builds (and stores) a new one.
 * @returns {{ cache_key, data: Array<{name, employee, employee_name,
 *   leave_type, from_date, to_date, total_leave_days}>, generated_at,
 *   from_cache: boolean }}
 * @param {object} p { company, year, month, branch?, department?, forceRefresh? }
 */
export function getLeaveCalendar({
  company = '',
  year = '',
  month = '',
  branch = '',
  department = '',
  forceRefresh = false,
} = {}) {
  return frappeCall(`${CALENDAR}.get_leave_calendar`, {
    company,
    year,
    month,
    branch: branch || undefined,
    department: department || undefined,
    force_refresh: forceRefresh,
  })
}

/**
 * POST leave_calendar.build_leave_calendar → force a (re)build of the cache
 * row for the scope (HR only).
 * @returns {{ cache_key, data, generated_at, from_cache: false }}
 * @param {object} p { company, year, month, branch?, department? }
 */
export function buildLeaveCalendar({
  company = '',
  year = '',
  month = '',
  branch = '',
  department = '',
} = {}) {
  return frappeCall(`${CALENDAR}.build_leave_calendar`, {
    company,
    year,
    month,
    branch: branch || undefined,
    department: department || undefined,
  })
}

/**
 * POST leave_calendar.invalidate_leave_calendar → drop a cache row so the
 * next read rebuilds it (HR only).
 * @returns {{ cache_key, invalidated: boolean, message? }}
 * @param {object} p { company, year, month, branch?, department? }
 */
export function invalidateLeaveCalendar({
  company = '',
  year = '',
  month = '',
  branch = '',
  department = '',
} = {}) {
  return frappeCall(`${CALENDAR}.invalidate_leave_calendar`, {
    company,
    year,
    month,
    branch: branch || undefined,
    department: department || undefined,
  })
}
