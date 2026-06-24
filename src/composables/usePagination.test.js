import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ref, nextTick, effectScope } from 'vue'
import { usePagination } from './usePagination.js'

let scope
beforeEach(() => { scope = effectScope(true) })
afterEach(() => { scope.stop() })

function setup(list, size = 20) {
  const source = ref(list)
  const sizeRef = ref(size)
  const pagination = scope.run(() => usePagination(source, sizeRef))
  return { source, sizeRef, ...pagination }
}

describe('usePagination — totalPages', () => {
  it('is at least 1', () => {
    const { totalPages } = setup([])
    expect(totalPages.value).toBe(1)
  })
  it('rounds up', () => {
    const { totalPages } = setup(Array.from({ length: 45 }, (_, i) => i), 20)
    expect(totalPages.value).toBe(3)
  })
  it('reacts to page-size change', async () => {
    const { totalPages, sizeRef } = setup(Array.from({ length: 10 }, (_, i) => i), 5)
    expect(totalPages.value).toBe(2)
    sizeRef.value = 10
    await nextTick()
    expect(totalPages.value).toBe(1)
  })
})

describe('usePagination — paginatedItems slicing', () => {
  it('returns the first page slice', () => {
    const { paginatedItems } = setup([1, 2, 3, 4, 5], 2)
    expect(paginatedItems.value).toEqual([1, 2])
  })
  it('returns subsequent pages after goToPage', () => {
    const { paginatedItems, goToPage } = setup([1, 2, 3, 4, 5], 2)
    goToPage(3)
    expect(paginatedItems.value).toEqual([5])
  })
})

describe('usePagination — navigation & clamping', () => {
  it('goToPage clamps above max', () => {
    const { currentPage, goToPage } = setup([1, 2, 3], 2)
    goToPage(99)
    expect(currentPage.value).toBe(2)
  })
  it('goToPage clamps below 1', () => {
    const { currentPage, goToPage } = setup([1, 2, 3], 2)
    goToPage(-5)
    expect(currentPage.value).toBe(1)
  })
  it('nextPage / prevPage step within bounds', () => {
    const { currentPage, nextPage, prevPage } = setup([1, 2, 3, 4], 2)
    expect(currentPage.value).toBe(1)
    nextPage()
    expect(currentPage.value).toBe(2)
    nextPage() // already last page
    expect(currentPage.value).toBe(2)
    prevPage()
    expect(currentPage.value).toBe(1)
    prevPage() // already first page
    expect(currentPage.value).toBe(1)
  })
})

describe('usePagination — resets & self-heal', () => {
  it('resets to page 1 when list is cleared', async () => {
    const { source, currentPage, goToPage } = setup([1, 2, 3, 4, 5, 6], 2)
    goToPage(3)
    expect(currentPage.value).toBe(3)
    source.value = []
    await nextTick()
    expect(currentPage.value).toBe(1)
  })
  it('self-heals currentPage that exceeds totalPages', async () => {
    const { source, currentPage, goToPage } = setup([1, 2, 3, 4, 5, 6], 2)
    goToPage(3)
    source.value = [1, 2, 3] // shrinks to 2 pages
    await nextTick()
    expect(currentPage.value).toBe(2)
  })
})

describe('usePagination — does NOT reset on in-place mutation', () => {
  it('keeps current page when an item is spliced in (realtime update)', async () => {
    const { source, currentPage, goToPage } = setup([1, 2, 3, 4, 5, 6], 2)
    goToPage(2)
    source.value.unshift(0) // realtime in-place-ish: length grew by 1
    await nextTick()
    expect(currentPage.value).toBe(2)
  })
})
