/**
 * Shared formatting utilities for HR-UI (generic subset copied from trader-ui).
 * HR-specific status colors live in hrStatus.js (not here).
 */

export function formatQty(n) {
  if (!n) return '0'
  return Number(n).toLocaleString('vi-VN')
}

const CURRENCY_LABELS = { VND: ' VND', USD: ' USD', CNY: ' CNY' }
export function formatMoney(n, currency = 'VND') {
  if (!n) return '—'
  const num = Number(n)
  const symbol = CURRENCY_LABELS[currency] || currency
  const formatted = num.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 6 })
  return `${formatted}${symbol}`
}

export function formatDate(d) {
  if (!d) return ''
  let str = String(d)
  if (str.includes(' ') && !str.includes('Z') && !str.includes('+')) {
    str = str.replace(' ', 'T')
  }
  const dt = new Date(str)
  const pad = v => String(v).padStart(2, '0')
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

export function formatDateFull(d) {
  if (!d) return ''
  let str = String(d)
  if (str.includes(' ') && !str.includes('Z') && !str.includes('+')) {
    str = str.replace(' ', 'T')
  }
  const dt = new Date(str)
  const pad = v => String(v).padStart(2, '0')
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`
}

/** Format a datetime/iso/date+time value as HH:mm (portal local time). */
export function formatTime(d) {
  if (!d) return ''
  let str = String(d)
  if (str.includes(' ') && !str.includes('Z') && !str.includes('+')) {
    str = str.replace(' ', 'T')
  }
  const dt = new Date(str)
  if (Number.isNaN(dt.getTime())) return ''
  const pad = v => String(v).padStart(2, '0')
  return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

export function userName(email) {
  if (!email) return ''
  return email.split('@')[0]
}

export function isImage(url) {
  if (!url) return false
  if (url.startsWith('data:image/')) return true
  return /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(url)
}

export function isVideo(url) {
  if (!url) return false
  if (url.startsWith('data:video/')) return true
  return /\.(mp4|webm|mov)(\?|$)/i.test(url)
}

export function formatTimeAgo(d) {
  if (!d) return ''
  // Handle Frappe's timezone format
  const dt = (typeof d === 'string' && !d.includes('Z') && !d.includes('+')) ? d + '+07:00' : d
  const diff = Date.now() - new Date(dt).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'vừa xong'
  if (m < 60) return `${m} phút trước`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} giờ trước`
  return `${Math.floor(h / 24)} ngày trước`
}

export function normalizeName(str) {
  return (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

export function stripHtml(html) {
  if (!html) return ''
  return html.replace(/<[^>]*>?/gm, '').trim()
}

export function linkify(text) {
  if (!text) return ''
  const urlRe = /(https?:\/\/[^\s<>"')\]]+)/g
  const parts = text.split(urlRe)
  return parts.map(p => urlRe.test(p) ? `<a href="${p}" target="_blank" rel="noopener noreferrer" class="text-indigo-500 underline hover:text-indigo-400">${p}</a>` : p).join('')
}
