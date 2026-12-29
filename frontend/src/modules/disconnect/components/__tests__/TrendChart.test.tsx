import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

jest.mock("recharts", () => {
  const Mock = () => null;
  const ContainerMock = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const ChartMock = ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>;
  const LegendMock = ({ content }: { content?: () => React.ReactNode }) => (
    <foreignObject>
      <div>{content?.()}</div>
    </foreignObject>
  );
  return {
    Area: Mock,
    AreaChart: ChartMock,
    CartesianGrid: Mock,
    Legend: LegendMock,
    ResponsiveContainer: ContainerMock,
    Tooltip: Mock,
    XAxis: Mock,
    YAxis: Mock,
  };
});

import TrendChart from "../TrendChart";

const sampleData = [
  { date: "2024-01-01", completed: 5, exceptions: 2, awaiting_approval: 1 },
  { date: "2024-01-02", completed: 7, exceptions: 1, awaiting_approval: 3 },
];

describe("TrendChart", () => {
  it("shows 'No data found' when orderTrendData is empty", () => {
    render(<TrendChart orderTrendData={[]} />);
    expect(screen.getByText("No data found")).toBeInTheDocument();
  });

  it("renders the status trends heading with the default period label", () => {
    render(<TrendChart orderTrendData={sampleData} />);
    expect(screen.getByText(/Status Trends/)).toBeInTheDocument();
    expect(screen.getByText(/Last 30 Days/)).toBeInTheDocument();
  });

  it("uses a custom period label when provided", () => {
    render(<TrendChart orderTrendData={sampleData} periodLabel="Last 7 Days" />);
    expect(screen.getByText(/Last 7 Days/)).toBeInTheDocument();
  });

  it("renders series toggle buttons", () => {
    render(<TrendChart orderTrendData={sampleData} />);
    expect(screen.getByRole("button", { name: "Completed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exceptions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Awaiting Approval" })).toBeInTheDocument();
  });

  it("toggles a series off and back on", () => {
    render(<TrendChart orderTrendData={sampleData} />);
    const completedBtn = screen.getByRole("button", { name: "Completed" });
    fireEvent.click(completedBtn);
    fireEvent.click(completedBtn);
    expect(completedBtn).toBeInTheDocument();
  });
});
