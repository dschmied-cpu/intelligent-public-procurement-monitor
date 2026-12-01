export const PAGE_SIZE = 50;
export const MAX_PAGES = 10;

/**
 * Return the number of pages required for a complete result set.
 * Throw instead of publishing a silently truncated feed when the API
 * reports more results than the configured safe per-run budget.
 */
export function resolvePageCount(total, pageSize = PAGE_SIZE, maxPages = MAX_PAGES) {
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new TypeError('pageSize must be a positive integer');
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > MAX_PAGES) throw new RangeError(`maxPages must be between 1 and ${MAX_PAGES}`);
  if (total == null) return maxPages;
  if (!Number.isFinite(total) || total < 0) throw new TypeError('total must be a non-negative finite number');
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages > maxPages) {
    throw new RangeError(`API reports ${total} results (${pages} pages), exceeding the safe limit of ${maxPages} pages. Feed was not updated.`);
  }
  return pages;
}
