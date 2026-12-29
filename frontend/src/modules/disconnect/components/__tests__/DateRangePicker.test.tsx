import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import DateRangePicker, { todayStr, twoMonthsAgoStr } from "../DateRangePicker";

function renderPicker(overrides: Partial<React.ComponentProps<typeof DateRangePicker>> = {}) {
  const props: React.ComponentProps<typeof DateRangePicker> = {
    fromDate: "2026-01-01",
    toDate: "2026-01-10",
    onFromChange: jest.fn(),
    onToChange: jest.fn(),
    noOfDays: null,
    onNoOfDaysChange: jest.fn(),
    ...overrides,
  };
  return { props, ...render(<DateRangePicker {...props} />) };
}

describe("todayStr / twoMonthsAgoStr", () => {
  it("todayStr returns a YYYY-MM-DD string", () => {
    expect(todayStr()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("twoMonthsAgoStr returns a YYYY-MM-DD string in the past", () => {
    expect(twoMonthsAgoStr()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(twoMonthsAgoStr()).getTime()).toBeLessThan(new Date(todayStr()).getTime());
  });
});

describe("DateRangePicker", () => {
  it("renders the trigger button with a formatted label", () => {
    renderPicker();
    expect(screen.getByText(/Jan 1 – Jan 10/)).toBeInTheDocument();
  });

  it("shows the active preset label when noOfDays matches a preset", () => {
    renderPicker({ noOfDays: 7 });
    expect(screen.getByText("Last 7 days")).toBeInTheDocument();
  });

  it("opens the dropdown when the trigger button is clicked", () => {
    renderPicker();
    fireEvent.click(screen.getByText(/Jan 1 – Jan 10/));
    expect(screen.getByText("Relative days")).toBeInTheDocument();
  });

  it("clicking a preset calls the change handlers and closes the dropdown", () => {
    const { props } = renderPicker();
    fireEvent.click(screen.getByText(/Jan 1 – Jan 10/));
    fireEvent.click(screen.getByText("Last 30 days"));
    expect(props.onFromChange).toHaveBeenCalled();
    expect(props.onToChange).toHaveBeenCalled();
    expect(props.onNoOfDaysChange).toHaveBeenCalledWith(30);
    expect(screen.queryByText("Relative days")).not.toBeInTheDocument();
  });

  it("toggles the custom date range section", () => {
    renderPicker();
    fireEvent.click(screen.getByText(/Jan 1 – Jan 10/));
    fireEvent.click(screen.getByText("Custom date range"));
    expect(screen.getByText("From")).toBeInTheDocument();
    expect(screen.getByText("To")).toBeInTheDocument();
  });

  it("closes the dropdown when clicking outside the container", () => {
    renderPicker();
    fireEvent.click(screen.getByText(/Jan 1 – Jan 10/));
    expect(screen.getByText("Relative days")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText("Relative days")).not.toBeInTheDocument();
  });

  it("applies a custom class name", () => {
    const { container } = renderPicker({ className: "my-extra-class" });
    expect(container.querySelector(".my-extra-class")).toBeInTheDocument();
  });
});
