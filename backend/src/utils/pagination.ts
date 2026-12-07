import type { Request } from "express";

export interface PageParams {
  page: number;
  limit: number;
  skip: number;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

/**
 * Reads ?page= & ?limit= for list endpoints.
 *
 * Paging is opt-in: when the caller sends neither, this returns null and the
 * endpoint keeps its previous full-list behaviour (the public site relies on that).
 * The CMS always sends ?page=, so admin lists are fetched one page at a time.
 */
export function readPagination(
  req: Request,
  { defaultLimit = 20, maxLimit = 100 }: { defaultLimit?: number; maxLimit?: number } = {}
): PageParams | null {
  const rawPage = req.query.page;
  const rawLimit = req.query.limit;
  if (rawPage === undefined && rawLimit === undefined) return null;

  const page = Math.max(1, parseInt(String(rawPage ?? "1"), 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(String(rawLimit ?? defaultLimit), 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export function paginationMeta(params: PageParams, total: number): PaginationMeta {
  return {
    total,
    page: params.page,
    limit: params.limit,
    pages: Math.max(1, Math.ceil(total / params.limit)),
  };
}
