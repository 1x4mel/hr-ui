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
    const res = await fetch('/api/method/gege_hr.gege_hr.utils.get_session_csrf_token', {
      credentials: 'include',
    })
    const data = await res.json()
    if (data.message) {
      _csrfToken = data.message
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
  } catch (e) {
    return []
  }
}

// Initial pull on library load (optional, but helps avoid delay on first POST)
initCsrfToken();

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
