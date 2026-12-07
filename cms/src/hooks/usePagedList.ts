import { useEffect, useMemo, useState } from "react";

/**
 * Client-side paging for lists that are already fully loaded and small by nature
 * (roles, initiatives, budgets…). Resets to page 1 whenever `resetKey` changes
 * (e.g. a filter or search term), and clamps if the list shrinks.
 */
export function usePagedList<T>(items: T[], pageSize = 12, resetKey?: unknown) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);

  const pageItems = useMemo(
    () => items.slice((page - 1) * pageSize, page * pageSize),
    [items, page, pageSize]
  );

  return { page, pages, setPage, pageItems, total: items.length, limit: pageSize };
}
