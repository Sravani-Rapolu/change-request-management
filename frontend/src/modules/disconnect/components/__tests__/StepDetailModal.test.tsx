import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import StepDetailModal, { StepDetailData } from "../StepDetailModal";

describe("StepDetailModal", () => {
  it("renders nothing when step is null", () => {
    const { container } = render(<StepDetailModal step={null} onClose={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the step label and calls onClose from the header button", () => {
    const onClose = jest.fn();
    const step: StepDetailData = { id: "validate_dates", label: "Validate Dates", status: "completed" };
    render(<StepDetailModal step={step} onClose={onClose} />);
    expect(screen.getByText("Validate Dates Details")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(onClose).toHaveBeenCalled();
  });

  it("shows 'Passed' for a completed step without failure indicators", () => {
    const step: StepDetailData = { id: "check_bsd", label: "Check BSD", status: "completed", data: { status: "ok" } };
    render(<StepDetailModal step={step} onClose={jest.fn()} />);
    expect(screen.getByText("Passed")).toBeInTheDocument();
  });

  it("shows 'Failed' for a completed step whose validation_result contains 'fail'", () => {
    const step: StepDetailData = {
      id: "check_bsd",
      label: "Check BSD",
      status: "completed",
      data: { validation_result: "FAILED" },
    };
    render(<StepDetailModal step={step} onClose={jest.fn()} />);
    expect(screen.getByText("Failed")).toBeInTheDocument();
  });

  it("shows 'Failed' for a failed step", () => {
    const step: StepDetailData = { id: "check_bsd", label: "Check BSD", status: "failed" };
    render(<StepDetailModal step={step} onClose={jest.fn()} />);
    expect(screen.getByText("Failed")).toBeInTheDocument();
  });

  it("renders the formatted timestamp when provided", () => {
    const step: StepDetailData = {
      id: "check_bsd",
      label: "Check BSD",
      status: "waiting",
      timestamp: "2026-01-01T00:00:00.000Z",
    };
    render(<StepDetailModal step={step} onClose={jest.fn()} />);
    expect(screen.getByText(/Last updated:/)).toBeInTheDocument();
  });

  it("renders the step id in the footer, uppercased", () => {
    const step: StepDetailData = { id: "validate_casper", label: "Validate CASPER", status: "waiting" };
    render(<StepDetailModal step={step} onClose={jest.fn()} />);
    expect(screen.getByText(/VALIDATE_CASPER/)).toBeInTheDocument();
  });

  it("shows request_id and validation_run_id in the footer when present", () => {
    const step: StepDetailData = {
      id: "check_bsd",
      label: "Check BSD",
      status: "waiting",
      data: { request_id: "REQ-1", validation_run_id: "RUN-1234567890" },
    };
    render(<StepDetailModal step={step} onClose={jest.fn()} />);
    expect(screen.getByText(/Ticket: REQ-1/)).toBeInTheDocument();
    expect(screen.getByText(/Run: RUN-1234/)).toBeInTheDocument();
  });

  it("renders primary scalar fields from step data", () => {
    const step: StepDetailData = {
      id: "check_bsd",
      label: "Check BSD",
      status: "waiting",
      data: { bsd_date: "2026-01-01" },
    };
    render(<StepDetailModal step={step} onClose={jest.fn()} />);
    expect(screen.getByText("2026-01-01")).toBeInTheDocument();
  });

  it("renders validation errors when present", () => {
    const step: StepDetailData = {
      id: "check_bsd",
      label: "Check BSD",
      status: "failed",
      data: { validation_errors: ["Missing field X", "Invalid date"] },
    };
    render(<StepDetailModal step={step} onClose={jest.fn()} />);
    expect(screen.getByText(/Missing field X/)).toBeInTheDocument();
    expect(screen.getByText(/Invalid date/)).toBeInTheDocument();
  });

  it("renders nested object/array data blocks", () => {
    const step: StepDetailData = {
      id: "check_bsd",
      label: "Check BSD",
      status: "waiting",
      data: { extra_payload: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9 } },
    };
    render(<StepDetailModal step={step} onClose={jest.fn()} />);
    expect(screen.getByText("Extra Payload")).toBeInTheDocument();
  });
});
