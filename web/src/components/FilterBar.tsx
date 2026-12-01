"use client";

import { Search } from "lucide-react";

/**
 * Accessible URL-synced filter bar for repeat cluster exploration.
 */
export function FilterBar({
  search,
  onSearchChange,
  category,
  onCategoryChange,
  risk,
  onRiskChange,
  status,
  onStatusChange,
  onReset,
}: {
  search: string;
  onSearchChange: (v: string) => void;
  category: string;
  onCategoryChange: (v: string) => void;
  risk: string;
  onRiskChange: (v: string) => void;
  status: string;
  onStatusChange: (v: string) => void;
  onReset: () => void;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="search"
      aria-label="Filter repeat clusters"
    >
      <div className="relative flex-1 min-w-[200px]">
        <Search
          className="h-3.5 w-3.5 text-[#525252] absolute left-3 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search clusters, wards, IDs..."
          aria-label="Search clusters, wards, or IDs"
          className="w-full pl-8 pr-3 py-1.5 min-h-8 text-xs border border-[#E7E5E4] rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
        />
      </div>

      <select
        aria-label="Filter by category"
        value={category}
        onChange={(e) => onCategoryChange(e.target.value)}
        className="px-2.5 py-1.5 min-h-8 text-xs border border-[#E7E5E4] rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
      >
        <option value="all">All Categories</option>
        <option value="Garbage">Garbage</option>
        <option value="Water">Water</option>
        <option value="Drainage">Drainage</option>
        <option value="Streetlight">Streetlight</option>
      </select>

      <select
        aria-label="Filter by risk level"
        value={risk}
        onChange={(e) => onRiskChange(e.target.value)}
        className="px-2.5 py-1.5 min-h-8 text-xs border border-[#E7E5E4] rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
      >
        <option value="all">All Risk Levels</option>
        <option value="critical">High Risk (≥65)</option>
        <option value="warning">Medium (40–64)</option>
        <option value="normal">Lower (&lt;40)</option>
      </select>

      <select
        aria-label="Filter by status"
        value={status}
        onChange={(e) => onStatusChange(e.target.value)}
        className="px-2.5 py-1.5 min-h-8 text-xs border border-[#E7E5E4] rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
      >
        <option value="all">All Statuses</option>
        <option value="active">Active</option>
        <option value="emerging">Emerging</option>
      </select>

      <button
        type="button"
        onClick={onReset}
        className="px-3 py-1.5 min-h-8 text-xs font-medium rounded-lg border border-[#E7E5E4] bg-white hover:bg-[#FFF7F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
      >
        Reset
      </button>
    </div>
  );
}
