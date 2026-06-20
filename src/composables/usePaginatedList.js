import { ref } from 'vue'
import { usePageSize } from '../components/PaginatedListLayout.vue'
import { usePagination } from './usePagination.js'
import { useScrollMemory } from './useScrollMemory.js'

/**
 * Client-side pagination for already-loaded lists.
 * Adapted from trader-ui: removed goToDetail() + getOrderType import (HR-specific
 * navigation belongs in the view, not the generic composable).
 */
export function usePaginatedList(viewKey, sourceList, { defaultSize = 20 } = {}) {
  const { pageSize, setPageSize } = usePageSize(viewKey, defaultSize)
  const { currentPage, totalPages, paginatedItems, goToPage } = usePagination(sourceList, pageSize)
  const { setLastViewed, handleScrollRestoration } = useScrollMemory()

  const listLayout = ref(null)
  function getScrollContainer() {
    return listLayout.value?.scrollContainer || null
  }

  return {
    pageSize, setPageSize,
    currentPage, totalPages, paginatedItems, goToPage,
    listLayout, getScrollContainer,
    setLastViewed, handleScrollRestoration,
  }
}
