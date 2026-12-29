import React from "react";
import { render, screen } from "@testing-library/react";
import KPICards from "../KPICards";

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn(() => ({ kpiData: {} })),
}));

describe("KPICards", () => {
  it("renders KPI values when apiData is an object (nonprod-compatible behavior)", () => {
    render(
      <KPICards
        apiData={{
          total_tickets: 12,
          completion_rate: 75.5,
          nested: { exception: 3 },
        }}
      />
    );

    expect(screen.getByText("Total Orders")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("Completion Rate")).toBeInTheDocument();
    expect(screen.getByText("75.5%")).toBeInTheDocument();
    expect(screen.getByText("Exceptions")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("renders KPI values when apiData is an array", () => {
    render(
      <KPICards
        apiData={[
          { awaiting_approval: 8 },
          { metrics: { completed: 5 } },
        ]}
      />
    );

    expect(screen.getByText("Awaiting Approval")).toBeInTheDocument();
    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
  });
});
