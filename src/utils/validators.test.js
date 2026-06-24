import { describe, it, expect } from 'vitest'
import {
  required,
  positiveNumber,
  nonNegativeNumber,
  minLength,
  dateAfter,
  dateBefore,
  email,
  validateForm,
} from './validators.js'

describe('required', () => {
  it('rejects null/undefined/empty string', () => {
    expect(required(null)).toBe(false)
    expect(required(undefined)).toBe(false)
    expect(required('')).toBe(false)
    expect(required('   ')).toBe(false)
  })
  it('accepts non-empty string', () => {
    expect(required('a')).toBe(true)
    expect(required(' abc ')).toBe(true)
  })
  it('treats arrays by length', () => {
    expect(required([])).toBe(false)
    expect(required([1])).toBe(true)
  })
  it('accepts numbers and booleans', () => {
    expect(required(0)).toBe(true)
    expect(required(false)).toBe(true)
  })
})

describe('positiveNumber / nonNegativeNumber', () => {
  it('positiveNumber rejects zero, negative, NaN, non-finite', () => {
    expect(positiveNumber(0)).toBe(false)
    expect(positiveNumber(-1)).toBe(false)
    expect(positiveNumber(NaN)).toBe(false)
    expect(positiveNumber(Infinity)).toBe(false)
    expect(positiveNumber('abc')).toBe(false)
  })
  it('positiveNumber accepts positive numeric strings', () => {
    expect(positiveNumber(1)).toBe(true)
    expect(positiveNumber('3.5')).toBe(true)
  })
  it('nonNegativeNumber accepts zero', () => {
    expect(nonNegativeNumber(0)).toBe(true)
    expect(nonNegativeNumber('0')).toBe(true)
    expect(nonNegativeNumber(-0.1)).toBe(false)
  })
})

describe('minLength', () => {
  it('respects trimmed length threshold', () => {
    expect(minLength('abc', 3)).toBe(true)
    expect(minLength('ab', 3)).toBe(false)
    expect(minLength('  ab  ', 2)).toBe(true)
    expect(minLength(null, 1)).toBe(false)
  })
})

describe('dateAfter / dateBefore', () => {
  it('returns false when either date missing', () => {
    expect(dateAfter('2026-01-01', null)).toBe(false)
    expect(dateBefore(null, '2026-01-01')).toBe(false)
  })
  it('compares dates strictly', () => {
    expect(dateAfter('2026-06-02', '2026-06-01')).toBe(true)
    expect(dateAfter('2026-06-01', '2026-06-01')).toBe(false)
    expect(dateBefore('2026-06-01', '2026-06-02')).toBe(true)
    expect(dateBefore('2026-06-02', '2026-06-02')).toBe(false)
  })
})

describe('email', () => {
  it.each([
    ['a@b.com', true],
    ['user.name+tag@sub.domain.org', true],
    ['', false],
    ['no-at-sign', false],
    ['missing@tld', false],
    ['space in@x.com', false],
  ])('email(%s) === %s', (value, expected) => {
    expect(email(value)).toBe(expected)
  })
})

describe('validateForm', () => {
  it('is valid when no field has a message', () => {
    expect(validateForm({})).toBe(true)
    expect(validateForm({ a: '', b: undefined })).toBe(true)
  })
  it('is invalid when any field has a message', () => {
    expect(validateForm({ a: 'Bắt buộc' })).toBe(false)
    expect(validateForm({ a: '', b: 'Sai định dạng' })).toBe(false)
  })
  it('handles null input', () => {
    expect(validateForm(null)).toBe(true)
  })
})
