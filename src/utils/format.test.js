import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  formatQty,
  formatMoney,
  formatDate,
  formatDateFull,
  formatTime,
  userName,
  isImage,
  isVideo,
  formatTimeAgo,
  normalizeName,
  stripHtml,
  linkify,
} from './format.js'

describe('formatQty', () => {
  it('returns 0 for falsy', () => {
    expect(formatQty(0)).toBe('0')
    expect(formatQty(null)).toBe('0')
  })
  it('formats with vi-VN grouping', () => {
    expect(formatQty(1234567)).toBe('1.234.567')
  })
})

describe('formatMoney', () => {
  it('returns dash for falsy', () => {
    expect(formatMoney(0)).toBe('—')
    expect(formatMoney(null)).toBe('—')
  })
  it('appends currency symbol', () => {
    const out = formatMoney(1000000, 'VND')
    expect(out.endsWith(' VND')).toBe(true)
    expect(out).toContain('1.000.000')
  })
  it('supports custom currency code', () => {
    expect(formatMoney(5, 'USD')).toMatch(/USD$/)
  })
})

describe('formatDate / formatDateFull / formatTime', () => {
  // System TZ is UTC; assert against UTC-derived values.
  it('formatDate renders dd/MM/yyyy HH:mm', () => {
    expect(formatDate('2026-06-01T08:30:00Z')).toBe('01/06/2026 08:30')
  })
  it('normalizes space-separated datetime (Frappe naive)', () => {
    // 'YYYY-MM-DD HH:MM:SS' without tz → treated as local (UTC here)
    expect(formatDate('2026-06-01 08:30:00')).toBe('01/06/2026 08:30')
  })
  it('returns empty for falsy', () => {
    expect(formatDate('')).toBe('')
    expect(formatDate(null)).toBe('')
  })
  it('formatDateFull includes seconds', () => {
    expect(formatDateFull('2026-06-01T08:30:45Z')).toBe('01/06/2026 08:30:45')
  })
  it('formatTime renders HH:mm', () => {
    expect(formatTime('2026-06-01T08:30:00Z')).toBe('08:30')
  })
  it('formatTime returns empty for invalid date', () => {
    expect(formatTime('not-a-date')).toBe('')
    expect(formatTime('')).toBe('')
  })
})

describe('userName', () => {
  it('extracts local part of email', () => {
    expect(userName('hr.manager@company.vn')).toBe('hr.manager')
  })
  it('returns empty for falsy', () => {
    expect(userName('')).toBe('')
    expect(userName(null)).toBe('')
  })
})

describe('isImage / isVideo', () => {
  it.each([
    ['photo.jpg', true],
    ['photo.JPEG?x=1', true],
    ['data:image/png;base64,AAAA', true],
    ['doc.pdf', false],
    ['', false],
  ])('isImage(%s)', (url, expected) => {
    expect(isImage(url)).toBe(expected)
  })
  it.each([
    ['clip.mp4', true],
    ['clip.webm', true],
    ['data:video/mp4,xx', true],
    ['song.mp3', false],
    ['', false],
  ])('isVideo(%s)', (url, expected) => {
    expect(isVideo(url)).toBe(expected)
  })
})

describe('formatTimeAgo', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('returns just-now within a minute', () => {
    vi.setSystemTime(new Date('2026-06-23T06:00:00Z').getTime())
    const now = new Date('2026-06-23T06:00:30Z').toISOString()
    expect(formatTimeAgo(now)).toBe('vừa xong')
  })
  it('returns minutes ago', () => {
    vi.setSystemTime(new Date('2026-06-23T06:00:00Z').getTime())
    const ts = new Date('2026-06-23T05:55:00Z').toISOString()
    expect(formatTimeAgo(ts)).toBe('5 phút trước')
  })
  it('returns hours ago', () => {
    vi.setSystemTime(new Date('2026-06-23T06:00:00Z').getTime())
    const ts = new Date('2026-06-23T04:00:00Z').toISOString()
    expect(formatTimeAgo(ts)).toBe('2 giờ trước')
  })
  it('returns days ago', () => {
    vi.setSystemTime(new Date('2026-06-23T06:00:00Z').getTime())
    const ts = new Date('2026-06-20T06:00:00Z').toISOString()
    expect(formatTimeAgo(ts)).toBe('3 ngày trước')
  })
  it('returns empty for falsy', () => {
    expect(formatTimeAgo('')).toBe('')
  })
})

describe('normalizeName', () => {
  it('strips Vietnamese diacritics and lowercases', () => {
    expect(normalizeName('Nguyễn Văn An')).toBe('nguyen van an')
  })
  it('handles null/undefined', () => {
    expect(normalizeName(null)).toBe('')
    expect(normalizeName(undefined)).toBe('')
  })
})

describe('stripHtml', () => {
  it('removes tags and trims', () => {
    expect(stripHtml('<p>Hello <b>world</b></p>')).toBe('Hello world')
  })
  it('returns empty for falsy', () => {
    expect(stripHtml('')).toBe('')
    expect(stripHtml(null)).toBe('')
  })
})

describe('linkify', () => {
  it('wraps bare URLs in anchor tags', () => {
    const out = linkify('Visit https://example.com now')
    expect(out).toContain('<a href="https://example.com"')
    expect(out).toContain('Visit ')
    expect(out).toContain(' now')
  })
  it('returns empty for falsy', () => {
    expect(linkify('')).toBe('')
  })
  it('leaves plain text unchanged when no URL', () => {
    expect(linkify('Không có link')).toBe('Không có link')
  })
})
