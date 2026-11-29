"use client";

import * as React from "react";

interface UseFilteredPaginationOptions<T> {
  items: T[];
  pageSize?: number;
  filterFn: (item: T) => boolean;
}

export function useFilteredPagination<T>({
  items,
  pageSize = 4,
  filterFn,
}: UseFilteredPaginationOptions<T>) {
  const [page, setPage] = React.useState(1);

  const filteredItems = React.useMemo(
    () => items.filter(filterFn),
    [items, filterFn]
  );

  const totalItems = filteredItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  const startIndex = (safePage - 1) * pageSize;
  const paginatedItems = filteredItems.slice(startIndex, startIndex + pageSize);

  const resetPage = React.useCallback(() => setPage(1), []);

  return {
    page: safePage,
    setPage,
    resetPage,
    totalPages,
    totalItems,
    pageSize,
    startItem: totalItems === 0 ? 0 : startIndex + 1,
    endItem: Math.min(startIndex + pageSize, totalItems),
    filteredItems,
    paginatedItems,
  };
}
