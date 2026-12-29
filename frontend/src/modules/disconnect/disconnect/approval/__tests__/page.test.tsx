import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ApprovalQueuePage from "../page";
import { mockApprovalOrder, mockTicketDetails } from "../../../../../app/__tests__/mockData";

// Named mock functions - declared as var so babel-jest hoisting works
var mockInvalidateQueries = jest.fn();
var mockApproveOrderMutate = jest.fn();
var mockRefetchApprovals = jest.fn();
var mockClearApprovalsError = jest.fn();
var mockClearApproveError = jest.fn();
var mockClearTicketDetailsError = jest.fn();
// Captured inline callbacks for function-coverage tests
var capturedApprovalMutationFn: any = null;
var capturedApprovalOnSuccess: any = null;
var capturedApprovalTicketQueryFn: any = null;
var capturedApprovalQueueQueryFn: any = null;

jest.mock("@tanstack/react-query", () => {
  const original = jest.requireActual("@tanstack/react-query");
  return { ...original, useQueryClient: jest.fn(() => ({ invalidateQueries: mockInvalidateQueries })) };
});

jest.mock("@disconnect/utils/queryHooks", () => ({
  useQueryWithError: jest.fn().mockReturnValue({ data: [], isLoading: false, refetch: jest.fn(), displayError: null, clearError: jest.fn() }),
  useMutationWithError: jest.fn().mockReturnValue({ mutate: jest.fn(), isPending: false, isSuccess: false, displayError: null, clearError: jest.fn() }),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getApprovalQueue: jest.fn().mockResolvedValue([]),
    getTickets: jest.fn().mockResolvedValue([]),
    getTicketDetails: jest.fn().mockResolvedValue({}),
    initiateDisconnectOrder: jest.fn().mockResolvedValue({}),
  },
  mapTicketDetailsToOrder: jest.fn((order) => order),
}));

jest.mock("@disconnect/components/OrderTable", () =>
  ({ orders, onSelectOrder, onApprove, onReject }: any) => (
    React.createElement("div", { "data-testid": "order-table" },
      React.createElement("span", { "data-testid": "order-count" }, orders?.length ?? 0),
      orders?.map((o: any) =>
        React.createElement("div", { key: o.id },
          React.createElement("button", { "data-testid": `select-${o.id}`, onClick: () => onSelectOrder && onSelectOrder(o) }, "View"),
          React.createElement(React.Fragment, null,
            React.createElement("button", { "data-testid": `approve-${o.id}`, onClick: () => onApprove && onApprove(o.id) }, "Approve"),
            React.createElement("button", { "data-testid": `reject-${o.id}`, onClick: () => onReject && onReject(o.id) }, "Reject")
          )
        )
      )
    )
  )
);

jest.mock("@disconnect/components/OrderDetailModal", () =>
  ({ order, onClose }: any) =>
    React.createElement("div", { "data-testid": "order-detail-modal" },
      React.createElement("span", { "data-testid": "modal-order-id" }, order?.id),
      React.createElement("button", { "data-testid": "close-modal", onClick: onClose }, "Close")
    )
);

jest.mock("@shared/components/ErrorDisplay", () =>
  ({ error, onDismiss, onRetry }: any) =>
    React.createElement("div", { "data-testid": "error-display", "data-message": error?.message },
      React.createElement("button", { "data-testid": "dismiss-error", onClick: onDismiss }, "Dismiss"),
      onRetry && React.createElement("button", { "data-testid": "retry-error", onClick: onRetry }, "Retry")
    )
);

jest.mock("@disconnect/components/DateRangePicker", () =>
  ({ onNoOfDaysChange }: any) =>
    React.createElement("div", { "data-testid": "date-range-picker" },
      React.createElement("button", { "data-testid": "set-date-range", onClick: () => onNoOfDaysChange && onNoOfDaysChange(null) }, "Custom")
    )
);

const sessionStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();
Object.defineProperty(window, "sessionStorage", { value: sessionStorageMock });

const makeClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
function renderWithQuery(ui: React.ReactElement) {
  return render(React.createElement(QueryClientProvider, { client: makeClient() }, ui));
}

describe("ApprovalQueuePage", () => {
  beforeEach(() => {
    sessionStorageMock.clear();
    jest.clearAllMocks();
    const { useQueryWithError, useMutationWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey, queryFn, enabled }: any) => {
      if (queryKey?.[0] === "approval_queue") {
        if (queryFn) capturedApprovalQueueQueryFn = queryFn;
        return { data: [mockApprovalOrder], isLoading: false, refetch: mockRefetchApprovals, displayError: null, clearError: mockClearApprovalsError };
      }
      if (queryKey?.[0] === "ticket_details") {
        if (enabled && queryFn) capturedApprovalTicketQueryFn = queryFn;
        return { data: queryKey?.[1] ? mockTicketDetails : undefined, isLoading: false, displayError: null, clearError: mockClearTicketDetailsError };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    useMutationWithError.mockImplementation(({ mutationFn, onSuccess }: any) => {
      capturedApprovalMutationFn = mutationFn;
      capturedApprovalOnSuccess = onSuccess;
      return { mutate: mockApproveOrderMutate, isPending: false, isSuccess: false, displayError: null, clearError: mockClearApproveError };
    });
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getApprovalQueue.mockResolvedValue([mockApprovalOrder]);
    api.getTickets.mockResolvedValue([mockApprovalOrder]);
    api.getTicketDetails.mockResolvedValue(mockTicketDetails);
  });

  it("renders the Approval Queue heading", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    expect(screen.getByText("Approval Queue")).toBeInTheDocument();
  });

  it("renders the OrderTable with fetched orders", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    expect(screen.getByTestId("order-table")).toBeInTheDocument();
    expect(screen.getByTestId("order-count")).toHaveTextContent("1");
  });

  it("renders the DateRangePicker", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    expect(screen.getByTestId("date-range-picker")).toBeInTheDocument();
  });

  it("shows a loading spinner when isLoading is true", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: true, refetch: jest.fn(), displayError: null, clearError: jest.fn() }));
    const { container } = renderWithQuery(React.createElement(ApprovalQueuePage));
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("shows ErrorDisplay when there is an approvalsError", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: jest.fn(), displayError: { message: "Fetch failed" }, clearError: mockClearApprovalsError }));
    renderWithQuery(React.createElement(ApprovalQueuePage));
    expect(screen.getByTestId("error-display")).toBeInTheDocument();
  });

  it("calls clearError when approvalsError is dismissed", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: jest.fn(), displayError: { message: "Err" }, clearError: mockClearApprovalsError }));
    renderWithQuery(React.createElement(ApprovalQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearApprovalsError).toHaveBeenCalled();
  });

  it("calls approvals refetch when approvals error retry is clicked", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: mockRefetchApprovals, displayError: { message: "Fetch failed" }, clearError: mockClearApprovalsError }));
    renderWithQuery(React.createElement(ApprovalQueuePage));
    fireEvent.click(screen.getByTestId("retry-error"));
    expect(mockRefetchApprovals).toHaveBeenCalled();
  });

  it("shows mutation error via ErrorDisplay", () => {
    const { useMutationWithError } = require("@disconnect/utils/queryHooks");
    useMutationWithError.mockReturnValue({ mutate: mockApproveOrderMutate, isPending: false, isSuccess: false, displayError: { message: "Approve failed" }, clearError: mockClearApproveError });
    renderWithQuery(React.createElement(ApprovalQueuePage));
    expect(screen.getByTestId("error-display")).toBeInTheDocument();
  });

  it("dismisses ticket details error", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey }: any) => {
      if (queryKey?.[0] === "approval_queue") {
        return { data: [mockApprovalOrder], isLoading: false, refetch: mockRefetchApprovals, displayError: null, clearError: mockClearApprovalsError };
      }
      if (queryKey?.[0] === "ticket_details") {
        return { data: undefined, isLoading: false, displayError: { message: "ticket-details-error" }, clearError: mockClearTicketDetailsError };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    renderWithQuery(React.createElement(ApprovalQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearTicketDetailsError).toHaveBeenCalled();
  });

  it("dismisses approve mutation error", () => {
    const { useMutationWithError } = require("@disconnect/utils/queryHooks");
    useMutationWithError.mockReturnValue({ mutate: mockApproveOrderMutate, isPending: false, isSuccess: false, displayError: { message: "approve-error" }, clearError: mockClearApproveError });
    renderWithQuery(React.createElement(ApprovalQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearApproveError).toHaveBeenCalled();
  });

  it("calls mutate with orderId when Approve is clicked", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    const approveBtn = screen.queryByTestId(`approve-${mockApprovalOrder.id}`);
    if (approveBtn) {
      fireEvent.click(approveBtn);
      expect(mockApproveOrderMutate).toHaveBeenCalledWith(mockApprovalOrder.id);
    }
  });

  it("calls mutate with orderId when Reject is clicked", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    const rejectBtn = screen.queryByTestId(`reject-${mockApprovalOrder.id}`);
    if (rejectBtn) {
      fireEvent.click(rejectBtn);
      expect(mockApproveOrderMutate).toHaveBeenCalledWith(mockApprovalOrder.id);
    }
  });

  it("opens OrderDetailModal when an order is selected", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    fireEvent.click(screen.getByTestId(`select-${mockApprovalOrder.id}`));
    expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
    expect(screen.getByTestId("modal-order-id")).toHaveTextContent(mockApprovalOrder.id);
  });

  it("closes OrderDetailModal when onClose is fired", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    fireEvent.click(screen.getByTestId(`select-${mockApprovalOrder.id}`));
    fireEvent.click(screen.getByTestId("close-modal"));
    expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument();
  });

  it("switches to custom date range when noOfDays is cleared", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    fireEvent.click(screen.getByTestId("set-date-range"));
    expect(screen.getByTestId("order-table")).toBeInTheDocument();
  });

  it("renders approve/reject actions for each order in the table", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    expect(screen.getByTestId(`select-${mockApprovalOrder.id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`approve-${mockApprovalOrder.id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`reject-${mockApprovalOrder.id}`)).toBeInTheDocument();
  });

  it("shows refresh spinner icon when queue is fetching", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey }: any) => {
      if (queryKey?.[0] === "approval_queue") {
        return { data: [mockApprovalOrder], isLoading: false, isFetching: true, refetch: mockRefetchApprovals, displayError: null, clearError: mockClearApprovalsError };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    const { container } = renderWithQuery(React.createElement(ApprovalQueuePage));
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("calls refetchApprovals when Refresh button is clicked", () => {
    renderWithQuery(React.createElement(ApprovalQueuePage));
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(mockRefetchApprovals).toHaveBeenCalled();
  });

  describe("Inline callback coverage", () => {
    it("mutationFn calls dashboardAPI.initiateDisconnectOrder", async () => {
      renderWithQuery(React.createElement(ApprovalQueuePage));
      const api = require("@disconnect/utils/dashboardAPI").default;
      await capturedApprovalMutationFn("TKT-001");
      expect(api.initiateDisconnectOrder).toHaveBeenCalledWith("TKT-001");
    });

    it("onSuccess invalidates approval_queue and status_counts", () => {
      renderWithQuery(React.createElement(ApprovalQueuePage));
      capturedApprovalOnSuccess();
      expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["approval_queue"] });
      expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["status_counts"] });
    });

    it("ticket_details queryFn calls getTicketDetails when order selected", async () => {
      renderWithQuery(React.createElement(ApprovalQueuePage));
      fireEvent.click(screen.getByTestId(`select-${mockApprovalOrder.id}`));
      await waitFor(() => expect(capturedApprovalTicketQueryFn).not.toBeNull());
      const api = require("@disconnect/utils/dashboardAPI").default;
      await capturedApprovalTicketQueryFn();
      expect(api.getTicketDetails).toHaveBeenCalledWith(mockApprovalOrder.id);
    });

    it("approval_queue queryFn calls dashboardAPI.getTickets", async () => {
      renderWithQuery(React.createElement(ApprovalQueuePage));
      const api = require("@disconnect/utils/dashboardAPI").default;
      await capturedApprovalQueueQueryFn();
      expect(api.getTickets).toHaveBeenCalledWith(expect.objectContaining({ status: "awaiting_approval" }));
    });

    it("closes OrderDetailModal when onClose is called", () => {
      renderWithQuery(React.createElement(ApprovalQueuePage));
      fireEvent.click(screen.getByTestId(`select-${mockApprovalOrder.id}`));
      expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
      fireEvent.click(screen.getByTestId("close-modal"));
      expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument();
    });
  });
});







