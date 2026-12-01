"use client";

import { ReactNode, useState } from "react";
import { Table as TableIcon, BarChart2 } from "lucide-react";

export interface ChartFallbackRow {
  label: string;
  values: Array<string | number>;
}

/**
 * Accessible chart container with role="img", aria-label, and a keyboard-accessible
 * visible data-table fallback toggle for screen readers and low-vision users.
 */
export function AccessibleChartCard({
  title,
  ariaLabel,
  columns,
  rows,
  children,
}: {
  title: string;
  ariaLabel: string;
  columns: string[];
  rows: ChartFallbackRow[];
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[#252525]">{title}</h2>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          aria-pressed={showTable}
          className="inline-flex items-center gap-1 px-2.5 py-1 min-h-6 rounded-md border border-[#E7E5E4] text-xs font-medium text-[#252525] hover:bg-[#FFF7F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
        >
          {showTable ? (
            <>
              <BarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chart view</span>
            </>
          ) : (
            <>
              <TableIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Data table</span>
            </>
          )}
        </button>
      </div>

      {showTable ? (
        <div className="overflow-x-auto max-h-64 border border-[#E7E5E4] rounded-lg">
          <table className="w-full text-xs text-left">
            <caption className="sr-only">{ariaLabel}</caption>
            <thead className="bg-[#FAFAF9] text-[#525252] border-b border-[#E7E5E4]">
              <tr>
                {columns.map((col) => (
                  <th key={col} scope="col" className="px-3 py-2 font-medium">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.label}-${i}`} className="border-b border-[#E7E5E4] last:border-0">
                  <td className="px-3 py-1.5 font-medium">{r.label}</td>
                  {r.values.map((v, j) => (
                    <td key={j} className="px-3 py-1.5">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div role="img" aria-label={ariaLabel}>
          {children}
        </div>
      )}
    </div>
  );
}
