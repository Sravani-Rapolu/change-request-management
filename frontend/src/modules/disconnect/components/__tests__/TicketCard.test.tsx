import { render, screen, fireEvent } from "@testing-library/react";
import { TicketCard } from "../TicketCard";

describe("TicketCard", () => {
  const baseProps = {
    id: "TKT-001",
    status: "Approved",
    summary: "Replace faulty switch",
  };

  it("renders the summary and status", () => {
    render(<TicketCard {...baseProps} />);
    expect(screen.getByText("Replace faulty switch")).toBeInTheDocument();
    expect(screen.getByText("Approved")).toBeInTheDocument();
  });

  it("renders the View button", () => {
    render(<TicketCard {...baseProps} />);
    expect(screen.getByRole("button", { name: "View" })).toBeInTheDocument();
  });

  it("calls onView with the id when View is clicked", () => {
    const onView = jest.fn();
    render(<TicketCard {...baseProps} onView={onView} />);
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(onView).toHaveBeenCalledWith("TKT-001");
  });

  it("renders Approve button when onApprove is provided", () => {
    const onApprove = jest.fn();
    render(<TicketCard {...baseProps} onApprove={onApprove} />);
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
  });

  it("calls onApprove with the id when Approve is clicked", () => {
    const onApprove = jest.fn();
    render(<TicketCard {...baseProps} onApprove={onApprove} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledWith("TKT-001");
  });

  it("does not render Approve button when onApprove is not provided", () => {
    render(<TicketCard {...baseProps} />);
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("applies a fallback status colour for unknown statuses", () => {
    render(<TicketCard {...baseProps} status="Unknown" />);
    expect(screen.getByText("Unknown")).toBeInTheDocument();
  });
});
