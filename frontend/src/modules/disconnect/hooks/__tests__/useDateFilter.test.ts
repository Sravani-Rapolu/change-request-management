import { renderHook, act } from "@testing-library/react";
import { useDateFilter, formatToday } from "../useDateFilter";

jest.mock("@disconnect/utils/validationAndDisconnectConfig", () => ({
  getSelectedWorkflowTypeFromSession: jest.fn().mockReturnValue("standard"),
}));

describe("formatToday", () => {
  it("formats the current date as YYYY-MM-DD", () => {
    expect(formatToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("useDateFilter", () => {
  it("defaults fromDate/toDate to today and noOfDays to 30", () => {
    const { result } = renderHook(() => useDateFilter());
    expect(result.current.fromDate).toBe(formatToday());
    expect(result.current.toDate).toBe(formatToday());
    expect(result.current.noOfDays).toBe(30);
    expect(result.current.workflowType).toBe("standard");
  });

  it("accepts a custom default number of days", () => {
    const { result } = renderHook(() => useDateFilter(7));
    expect(result.current.noOfDays).toBe(7);
  });

  it("computes apiParams from noOfDays when set", () => {
    const { result } = renderHook(() => useDateFilter(14));
    expect(result.current.apiParams).toEqual({ last_no_of_days: 14, validation_workflow_type: "standard" });
  });

  it("computes apiParams from fromDate/toDate when noOfDays is cleared", () => {
    const { result } = renderHook(() => useDateFilter());
    act(() => result.current.setNoOfDays(null));
    expect(result.current.apiParams).toEqual({
      from_date: formatToday(),
      to_date: formatToday(),
      validation_workflow_type: "standard",
    });
  });

  it("updates fromDate and pushes toDate forward if toDate is now earlier", () => {
    const { result } = renderHook(() => useDateFilter());
    act(() => result.current.setToDate("2020-01-01"));
    act(() => result.current.setFromDate("2020-06-01"));
    expect(result.current.fromDate).toBe("2020-06-01");
    expect(result.current.toDate).toBe("2020-06-01");
  });

  it("keeps toDate unchanged when it is already after the new fromDate", () => {
    const { result } = renderHook(() => useDateFilter());
    act(() => result.current.setToDate("2025-12-31"));
    act(() => result.current.setFromDate("2020-01-01"));
    expect(result.current.fromDate).toBe("2020-01-01");
    expect(result.current.toDate).toBe("2025-12-31");
  });
});
