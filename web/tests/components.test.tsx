import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { axe } from "jest-axe";
import { HypothesisChip, StatusBadge } from "@/components/StatusBadge";
import { RiskBadge } from "@/components/RiskBadge";
import { HypothesisCard } from "@/components/HypothesisCard";
import { FilterBar } from "@/components/FilterBar";
import { DataTable } from "@/components/DataTable";
import { AccessibleChartCard } from "@/components/AccessibleChartCard";
import { AppShell } from "@/components/AppShell";
import ClusterDetailPage from "@/app/clusters/[id]/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useParams: () => ({ id: "CL-001" }),
}));

describe("GRIP Accessible UI Components", () => {
  it("StatusBadge and RiskBadge render icons + text without axe violations", async () => {
    const { container } = render(
      <div>
        <StatusBadge status="Active" />
        <StatusBadge status="Closed" />
        <StatusBadge status="Emerging" />
        <StatusBadge status="Rejected" />
        <StatusBadge status="Proposed" />
        <HypothesisChip />
        <RiskBadge score={82.4} />
        <RiskBadge score={51.0} />
        <RiskBadge score={25.0} />
      </div>
    );
    expect(screen.getByText("High (82.4)")).toBeInTheDocument();
    expect(screen.getByText("Medium (51.0)")).toBeInTheDocument();
    expect(screen.getByText("Lower (25.0)")).toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("HypothesisCard supports Accept, Edit & Accept, Reject and marks Hindi text", async () => {
    const onDecision = vi.fn();
    const onCite = vi.fn();
    const { container } = render(
      <HypothesisCard
        saving={false}
        onDecision={onDecision}
        onSelectCitation={onCite}
        hypothesis={{
          id: "HYP-0001",
          label: "Missed collection on Tuesdays",
          evidence_tags: ["weekday_gap"],
          supporting_count: 14,
          total_count: 20,
          cited_complaint_ids: ["CMP-001", "CMP-002"],
          summary_en: "Complaints peak every Tuesday after route delays.",
          summary_hi: "मंगलवार को कचरा गाड़ी देरी से आने के कारण शिकायतें बढ़ती हैं।",
          verify_checklist: ["verify: GPS route log"],
          officer_decision: "pending",
          officer_note: null,
        }}
      />
    );

    expect(screen.getByText("supported by 14 of 20 complaints")).toBeInTheDocument();
    const hiPara = screen.getByText(/मंगलवार को कचरा गाड़ी/);
    expect(hiPara).toHaveAttribute("lang", "hi");

    fireEvent.click(screen.getByRole("button", { name: "CMP-001" }));
    expect(onCite).toHaveBeenCalledWith("CMP-001");

    fireEvent.click(screen.getByRole("button", { name: /^Accept$/i }));
    expect(onDecision).toHaveBeenCalledWith("HYP-0001", "accepted");

    const input = screen.getByLabelText("Edit hypothesis label for HYP-0001");
    fireEvent.change(input, { target: { value: "Updated hypothesis label" } });
    fireEvent.click(screen.getByRole("button", { name: /Edit & Accept/i }));
    expect(onDecision).toHaveBeenCalledWith("HYP-0001", "edited", "Updated hypothesis label");

    fireEvent.click(screen.getByRole("button", { name: /Reject/i }));
    expect(onDecision).toHaveBeenCalledWith("HYP-0001", "rejected");

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("FilterBar updates filters and passes axe", async () => {
    const handlers = {
      onSearchChange: vi.fn(),
      onCategoryChange: vi.fn(),
      onRiskChange: vi.fn(),
      onStatusChange: vi.fn(),
      onReset: vi.fn(),
    };
    const { container } = render(
      <FilterBar search="" category="all" risk="all" status="all" {...handlers} />
    );

    fireEvent.change(screen.getByLabelText("Search clusters, wards, or IDs"), {
      target: { value: "Ward 12" },
    });
    expect(handlers.onSearchChange).toHaveBeenCalledWith("Ward 12");

    fireEvent.change(screen.getByLabelText("Filter by category"), {
      target: { value: "Water" },
    });
    expect(handlers.onCategoryChange).toHaveBeenCalledWith("Water");

    fireEvent.change(screen.getByLabelText("Filter by risk level"), {
      target: { value: "critical" },
    });
    expect(handlers.onRiskChange).toHaveBeenCalledWith("critical");

    fireEvent.change(screen.getByLabelText("Filter by status"), {
      target: { value: "emerging" },
    });
    expect(handlers.onStatusChange).toHaveBeenCalledWith("emerging");

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(handlers.onReset).toHaveBeenCalled();

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("DataTable renders caption, th scope, aria-sort, and pagination cleanly", async () => {
    const onSort = vi.fn();
    const onPageChange = vi.fn();
    const { container } = render(
      <DataTable
        caption="Cluster table"
        sortKey="risk"
        sortDir="asc"
        onSort={onSort}
        page={2}
        totalPages={3}
        onPageChange={onPageChange}
        columns={[
          { key: "id", header: "ID", render: (r: { id: string; risk: number }) => r.id },
          {
            key: "risk",
            header: "Risk",
            sortable: true,
            render: (r: { id: string; risk: number }) => r.risk,
          },
        ]}
        rows={[
          { id: "CL-001", risk: 92 },
          { id: "CL-002", risk: 74 },
        ]}
      />
    );

    const riskHeader = screen.getByRole("columnheader", { name: /Risk/ });
    expect(riskHeader).toHaveAttribute("aria-sort", "ascending");
    fireEvent.click(screen.getByRole("button", { name: /Risk/ }));
    expect(onSort).toHaveBeenCalledWith("risk");

    fireEvent.click(screen.getByRole("button", { name: "Prev" }));
    expect(onPageChange).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPageChange).toHaveBeenCalledWith(3);

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("AccessibleChartCard toggles between chart role=img and data table fallback", async () => {
    const { container } = render(
      <AccessibleChartCard
        title="Trend"
        ariaLabel="Complaint trend chart"
        columns={["Date", "Total"]}
        rows={[{ label: "2026-11-30", values: [24] }]}
      >
        <div>Chart Canvas</div>
      </AccessibleChartCard>
    );

    expect(screen.getByRole("img", { name: "Complaint trend chart" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Data table/i }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("2026-11-30")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Chart view/i }));
    expect(screen.getByRole("img", { name: "Complaint trend chart" })).toBeInTheDocument();

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("AppShell passes axe in EN & HI and supports Logout / Sign In", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ settings: { shadow_mode_enabled: true } }),
      })
    );
    const { container } = render(
      <AppShell>
        <div>Overview Body</div>
      </AppShell>
    );

    expect(screen.getByText("Skip to main content")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    const sidebar = container.querySelector("#primary-sidebar");
    expect(sidebar).not.toHaveClass("hidden");
    fireEvent.click(screen.getByRole("link", { name: "Repeat Intelligence" }));
    expect(sidebar).toHaveClass("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Show navigation sidebar" }));
    expect(sidebar).not.toHaveClass("hidden");

    fireEvent.click(screen.getByRole("button", { name: /Toggle language/i }));
    expect(document.documentElement.lang).toBe("hi");
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("link", { name: "हस्तक्षेप" }));
    expect(sidebar).toHaveClass("hidden");
    fireEvent.click(screen.getByRole("button", { name: "नेविगेशन साइडबार दिखाएं" }));
    expect(sidebar).not.toHaveClass("hidden");

    fireEvent.click(screen.getByRole("button", { name: /लॉग आउट|Logout/i }));
    expect(screen.getByRole("button", { name: /पायलट कार्यक्षेत्र/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /पायलट कार्यक्षेत्र/i }));
    expect(screen.getByText("Overview Body")).toBeInTheDocument();

    vi.unstubAllGlobals();
  });

  it("ClusterDetailPage keeps Create Intervention disabled until a hypothesis is accepted", async () => {
    const baseDetail = {
      cluster: {
        id: "CL-001",
        title: "Garbage: missed collection",
        category: "Garbage",
        district: "Bhopal",
        grid_cell_ids: ["CELL_23.22_77.43"],
        complaint_count: 10,
        unique_count: 8,
        reopened_count: 3,
        repeat_after_closure_count: 2,
        reopen_rate: 0.3,
        first_seen: "2026-11-01T10:00:00Z",
        last_seen: "2026-11-28T10:00:00Z",
        risk_score: 78.5,
        risk_breakdown: {
          volume: 20,
          reopen_rate: 20,
          repeat_after_closure: 15,
          recency: 14,
          duration: 9.5,
          duration_days: 27,
        },
        status: "active",
      },
      complaints: [],
      hypotheses: [
        {
          id: "HYP-1",
          label: "Route gap on Mondays",
          evidence_tags: ["weekday_gap"],
          supporting_count: 6,
          total_count: 10,
          cited_complaint_ids: ["CMP-1"],
          summary_en: "Route missed on Mondays.",
          summary_hi: "सोमवार को गाड़ी नहीं आई।",
          verify_checklist: ["verify: log"],
          officer_decision: "pending",
          officer_note: null,
        },
      ],
      grouping_rationale: {
        category: "Garbage",
        grid_cell_ids: ["CELL_23.22_77.43"],
        matching_radius_km: 1,
        repeat_window_days: 30,
        similarity_threshold: 0.75,
      },
      resolution_quality: {
        reopen_rate_pct: 30,
        repeat_after_closure_pct: 20,
        generic_closure_pct: 40,
        median_close_days: 3,
        closed_not_solved_flag: true,
      },
      responsible_chain: {
        department: "Urban Administration",
        district: "Bhopal",
        zone_office: "Bhopal Municipal Corporation",
        field_unit: "Zone 4",
        escalation_path: ["Field Unit", "Zonal Officer"],
      },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => baseDetail,
      })
    );

    render(<ClusterDetailPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Create Intervention/i })).toBeDisabled();
    });

    vi.unstubAllGlobals();
  });
});
