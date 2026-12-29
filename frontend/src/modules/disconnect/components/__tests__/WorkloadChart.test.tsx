import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import type { DisconnectOrder, WorkloadDistribution } from "@disconnect/types";

jest.mock("recharts", () => {
  const Mock = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    Bar: Mock,
    BarChart: Mock,
    CartesianGrid: Mock,
    Legend: Mock,
    ResponsiveContainer: Mock,
    Tooltip: Mock,
    XAxis: Mock,
    YAxis: Mock,
  };
});

const mockStoreState = {
  workloadData: [] as WorkloadDistribution[],
};

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn((selector: (s: typeof mockStoreState) => unknown) => selector(mockStoreState)),
}));

import WorkloadChart from "../WorkloadChart";

describe("WorkloadChart", () => {
  beforeEach(() => {
    mockStoreState.workloadData = [];
  });

  it("shows 'No data found' when there is no data", () => {
    render(<WorkloadChart />);
    expect(screen.getByText("No data found")).toBeInTheDocument();
  });

  it("renders team workload data from the store", () => {
    mockStoreState.workloadData = [{ team: "Team A", ticketCount: 2, statusCounts: { exception: 1, completed: 1 } }];
    render(<WorkloadChart />);
    expect(screen.getByText("Team Workload Distribution")).toBeInTheDocument();
    expect(screen.queryByText("No data found")).not.toBeInTheDocument();
  });

  it("prefers the workloadData prop over the store", () => {
    mockStoreState.workloadData = [{ team: "Store Team", ticketCount: 1, statusCounts: { awaiting_approval: 1 } }];
    render(<WorkloadChart workloadData={[{ team: "Prop Team", ticketCount: 3, statusCounts: { completed: 3 } }]} />);
    expect(screen.getByText("Team Workload Distribution")).toBeInTheDocument();
  });

  it("computes workload distribution from an orders array when provided", () => {
    const orders: DisconnectOrder[] = [
      { id: "1", status: "exception", ticket_status: "exception", assignedTeam: undefined } as DisconnectOrder,
    ];
    render(<WorkloadChart orders={orders} />);
    expect(screen.getByText("Team Workload Distribution")).toBeInTheDocument();
  });

  it("toggles between grouped and stacked chart view modes", () => {
    mockStoreState.workloadData = [{ team: "Team A", ticketCount: 2, statusCounts: { awaiting_approval: 1, completed: 1 } }];
    render(<WorkloadChart />);
    fireEvent.click(screen.getByText("Stacked"));
    fireEvent.click(screen.getByText("Grouped"));
    expect(screen.getByText("Team Workload Distribution")).toBeInTheDocument();
  });

  it("shows a 'View All' toggle when there are more than 5 teams", () => {
    mockStoreState.workloadData = Array.from({ length: 6 }, (_, i) => ({
      team: `Team ${i}`,
      ticketCount: 1,
      statusCounts: { awaiting_approval: 1 },
    }));
    render(<WorkloadChart />);
    const toggle = screen.getByRole("button", { name: "View All (6)" });
    fireEvent.click(toggle);
    const collapseToggle = screen.getByRole("button", { name: "Show Top 8" });
    expect(collapseToggle).toBeInTheDocument();
    fireEvent.click(collapseToggle);
    expect(screen.getByRole("button", { name: "View All (6)" })).toBeInTheDocument();
  });
});
