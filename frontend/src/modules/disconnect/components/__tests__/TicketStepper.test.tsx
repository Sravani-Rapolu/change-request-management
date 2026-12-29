import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { TicketStepper, TicketStepperStep } from "../TicketStepper";

beforeAll(() => {
  // jsdom doesn't implement scrollTo
  Element.prototype.scrollTo = jest.fn();
});

describe("TicketStepper", () => {
  it("renders a step per entry with its label", () => {
    const steps: TicketStepperStep[] = [
      { id: "validate_dates", label: "Validate Dates", status: "completed" },
      { id: "check_bsd", label: "Check BSD", status: "waiting" },
    ];
    render(<TicketStepper steps={steps} />);
    expect(screen.getByText("Validate Dates")).toBeInTheDocument();
    expect(screen.getByText("Check BSD")).toBeInTheDocument();
  });

  it("shows 'Passed' for a completed step with no failure indicator", () => {
    const steps: TicketStepperStep[] = [{ id: "s1", label: "Step 1", status: "completed" }];
    render(<TicketStepper steps={steps} />);
    expect(screen.getByText("Passed")).toBeInTheDocument();
  });

  it("shows 'Failed (Validation Result)' when data indicates failure", () => {
    const steps: TicketStepperStep[] = [
      { id: "s1", label: "Step 1", status: "completed", data: { validation_result: "FAILED" } },
    ];
    render(<TicketStepper steps={steps} />);
    expect(screen.getByText("Failed (Validation Result)")).toBeInTheDocument();
  });

  it("opens the StepDetailModal when a clickable step (with data) is clicked", () => {
    const steps: TicketStepperStep[] = [
      { id: "s1", label: "Step 1", status: "completed", data: { foo: "bar" } },
    ];
    render(<TicketStepper steps={steps} />);
    fireEvent.click(screen.getByText("Step 1"));
    expect(screen.getAllByText("Step 1 Details").length).toBeGreaterThan(0);
  });

  it("closes the modal via the close button", () => {
    const steps: TicketStepperStep[] = [
      { id: "s1", label: "Step 1", status: "completed", data: { foo: "bar" } },
    ];
    render(<TicketStepper steps={steps} />);
    fireEvent.click(screen.getByText("Step 1"));
    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(screen.queryByText("Step 1 Details")).not.toBeInTheDocument();
  });

  it("does not open modal for a non-clickable waiting step with no data", () => {
    const steps: TicketStepperStep[] = [{ id: "s1", label: "Step 1", status: "waiting" }];
    render(<TicketStepper steps={steps} />);
    fireEvent.click(screen.getByText("Step 1"));
    expect(screen.queryByText("Step 1 Details")).not.toBeInTheDocument();
  });

  it("uses stepDataMap data over the step's own data when opening details", () => {
    const steps: TicketStepperStep[] = [{ id: "s1", label: "Step 1", status: "processing" }];
    render(
      <TicketStepper
        steps={steps}
        stepDataMap={{ s1: { data: { from: "map" }, timestamp: "2026-01-01T00:00:00Z" } }}
      />
    );
    fireEvent.click(screen.getByText("Step 1"));
    expect(screen.getByText(/Last updated:/)).toBeInTheDocument();
  });

  it("renders an arrow between steps but not after the last one", () => {
    const steps: TicketStepperStep[] = [
      { id: "s1", label: "Step 1", status: "waiting" },
      { id: "s2", label: "Step 2", status: "waiting" },
    ];
    const { container } = render(<TicketStepper steps={steps} />);
    expect(container.querySelectorAll(".lucide-arrow-right")).toHaveLength(1);
  });
});
