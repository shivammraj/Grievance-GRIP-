"use client";

import { ReactNode } from "react";
import { ArrowUpDown } from "lucide-react";

export interface TableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  render: (row: T) => ReactNode;
}

/**
 * Accessible data table with caption, th scope="col", aria-sort, and pagination controls.
 */
export function DataTable<T extends { id: string }>({
  caption,
  columns,
  rows,
  sortKey,
  sortDir,
  onSort,
  page,
  totalPages,
  onPageChange,
}: {
  caption: string;
  columns: Array<TableColumn<T>>;
  rows: T[];
  sortKey?: string;
  sortDir?: "asc" | "desc";
  onSort?: (key: string) => void;
  page?: number;
  totalPages?: number;
  onPageChange?: (nextPage: number) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto bg-white rounded-xl border border-[#E7E5E4]">
        <table className="w-full text-xs text-left">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-[#FAFAF9] text-[#525252] border-b border-[#E7E5E4]">
            <tr>
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                const ariaSort = isSorted
                  ? sortDir === "asc"
                    ? "ascending"
                    : "descending"
                  : "none";
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={col.sortable ? ariaSort : undefined}
                    className="px-3 py-2.5 font-semibold"
                  >
                    {col.sortable && onSort ? (
                      <button
                        type="button"
                        onClick={() => onSort(col.key)}
                        className="inline-flex items-center gap-1 min-h-6 hover:text-[#252525] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] rounded"
                      >
                        <span>{col.header}</span>
                        <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className="border-b border-[#E7E5E4] last:border-0 hover:bg-[#FFF7F0]/40"
              >
                {columns.map((col) => (
                  <td key={col.key} className="px-3 py-2.5">
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {page !== undefined && totalPages !== undefined && onPageChange && totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#525252]">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="px-3 py-1.5 min-h-7 rounded-lg border border-[#E7E5E4] bg-white hover:bg-[#FFF7F0] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="px-3 py-1.5 min-h-7 rounded-lg border border-[#E7E5E4] bg-white hover:bg-[#FFF7F0] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
