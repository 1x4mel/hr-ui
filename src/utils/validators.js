/**
 * Custom form validators (no library). Plan v5 §8.5 + §15.
 * Usage:
 *   const errors = {}
 *   if (!required(form.leaveType)) errors.leaveType = 'Chọn loại nghỉ'
 *   return validateForm(errors)
 */

export function required(value) {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  return true
}

export function positiveNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0
}

export function nonNegativeNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0
}

export function minLength(value, n) {
  return required(value) && String(value).trim().length >= n
}

export function dateAfter(a, b) {
  // a, b: anything Date-parseable. Returns true if a > b.
  if (!a || !b) return false
  return new Date(a).getTime() > new Date(b).getTime()
}

export function dateBefore(a, b) {
  if (!a || !b) return false
  return new Date(a).getTime() < new Date(b).getTime()
}

export function email(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ''))
}

/**
 * Returns true when the errors object is empty (form is valid).
 * @param {Object} errors - map of field -> message; empty message = valid field
 */
export function validateForm(errors) {
  return Object.values(errors || {}).every(msg => !msg)
}
