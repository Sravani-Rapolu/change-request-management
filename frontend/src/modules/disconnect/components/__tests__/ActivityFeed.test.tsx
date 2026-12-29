import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

const mockStoreState = {
  activityLog: [] as Record<string, unknown>[],
};

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn((selector: (s: typeof mockStoreState) => unknown) => selector(mockStoreState)),
}));

import ActivityFeed from "../ActivityFeed";

describe("ActivityFeed", () => {
  beforeEach(() => {
    mockStoreState.activityLog = [];
  });

  it("shows the empty state when there are no entries and not loading", () => {
    render(<ActivityFeed />);
    expect(screen.getByText(/No activity feed data available/)).toBeInTheDocument();
  });

  it("shows skeleton placeholders while loading with no entries", () => {
    const { container } = render(<ActivityFeed isLoading entries={[]} />);
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });

  it("renders provided entries with action/status/performer info", () => {
    const entries = [
      {
        audit_id: "A-1",
        event_type: "validation_completed",
        action: "Validation completed",
        performed_by: "Jane",
        actor_type: "human",
        timestamp: "2026-01-01T00:00:00Z",
        order_id: "TKT-1",
        status: "completed",
      },
    ];
    render(<ActivityFeed entries={entries} />);
    expect(screen.getByText("Validation completed")).toBeInTheDocument();
    expect(screen.getByText(/Jane/)).toBeInTheDocument();
  });

  it("falls back to the store's activityLog when no entries prop is given", () => {
    mockStoreState.activityLog = [{ action: "Store Event", order_id: "TKT-2" }];
    render(<ActivityFeed />);
    expect(screen.getAllByText("Store Event").length).toBeGreaterThan(0);
  });

  it("respects the limit prop", () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({ action: `Event ${i}`, order_id: `TKT-${i}` }));
    render(<ActivityFeed entries={entries} limit={2} />);
    expect(screen.getAllByText("Event 0").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Event 1").length).toBeGreaterThan(0);
    expect(screen.queryByText("Event 2")).not.toBeInTheDocument();
  });

  it("renders the feed window label when provided", () => {
    render(<ActivityFeed entries={[]} feedWindowLabel="Last 24 hours" />);
    expect(screen.getByText("Last 24 hours")).toBeInTheDocument();
  });

  it("shows a limit selector and calls onLimitChange", () => {
    const onLimitChange = jest.fn();
    render(<ActivityFeed entries={[]} selectedLimit={50} onLimitChange={onLimitChange} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "100" } });
    expect(onLimitChange).toHaveBeenCalledWith(100);
  });

  it("expands an entry to show additional details when clicked", () => {
    const entries = [
      {
        action: "Validation completed",
        order_id: "TKT-1",
        details: "Some extra detail text",
        timestamp: "2026-01-01T00:00:00Z",
      },
    ];
    render(<ActivityFeed entries={entries} />);
    fireEvent.click(screen.getByText("View details"));
    expect(screen.getByText("Some extra detail text")).toBeInTheDocument();
  });
});
