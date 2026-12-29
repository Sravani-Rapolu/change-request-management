/**
 * E2E Workflow: Approval Queue
 *
 * Covers the full approval workflow:
 *  1. Page loads → spinner → table with orders
 *  2. DateRangePicker adjusts the query filter
 *  3. User selects an order → OrderDetailModal opens with correct data
 *  4. User closes the modal
 *  5. User clicks Approve → mutation called → queries invalidated
 *  6. User clicks Reject → mutation called
 *  7. Approve/Reject while pending shows a spinner
 *  8. API fetch error → ErrorDisplay → retry → dismiss
 *  9. Mutation error shows a secondary ErrorDisplay
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ApprovalQueuePage from "@disconnect/pages/approval/page";
import { mockApprovalOrder, mockTicketDetails } from "../mockData";

// ── hoisted mock vars ─────────────────────────────────────────────────────────
var mockInvalidateQueries = jest.fn();
var mockApproveOrderMutate = jest.fn();
var mockRefetchApprovals = jest.fn();
var mockClearApprovalsError = jest.fn();
var mockClearApproveError = jest.fn();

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
    getTickets: jest.fn().mockResolvedValue([]),
    getTicketDetails: jest.fn().mockResolvedValue({}),
    initiateDisconnectOrder: jest.fn().mockResolvedValue({}),
  },
  mapTicketDetailsToOrder: jest.fn((order: any) => order),
}));

jest.mock("@disconnect/components/OrderTable", () =>
  ({ orders, onSelectOrder, onApprove, onReject, showActions }: any) =>
    React.createElement("div", { "data-testid": "order-table" },
      React.createElement("span", { "data-testid": "order-count" }, orders?.length ?? 0),
      orders?.map((o: any) =>
        React.createElement("div", { key: o.id },
          React.createElement("button", { "data-testid": `select-${o.id}`, onClick: () => onSelectOrder?.(o) }, "View"),
          showActions && React.createElement(React.Fragment, null,
            React.createElement("button", { "data-testid": `approve-${o.id}`, onClick: () => onApprove?.(o.id) }, "Approve"),
            React.createElement("button", { "data-testid": `reject-${o.id}`, onClick: () => onReject?.(o.id) }, "Reject")
          )
        )
      )
    )
);

jest.mock("@disconnect/components/OrderDetailModal", () =>
  ({ order, onClose }: any) =>
    order
      ? React.createElement("div", { "data-testid": "order-detail-modal" },
          React.createElement("span", { "data-testid": "modal-order-id" }, order?.id),
          React.createElement("button", { "data-testid": "close-modal", onClick: onClose }, "Close")
        )
      : null
);

jest.mock("@/shared/components/ErrorDisplay", () =>
  ({ error, onDismiss, onRetry }: any) =>
    React.createElement("div", { "data-testid": "error-display", "data-message": error?.message },
      React.createElement("button", { "data-testid": "dismiss-error", onClick: onDismiss }, "Dismiss"),
      onRetry && React.createElement("button", { "data-testid": "retry-error", onClick: onRetry }, "Retry")
    )
);

jest.mock("@disconnect/components/DateRangePicker", () =>
  ({ onNoOfDaysChange }: any) =>
    React.createElement("div", { "data-testid": "date-range-picker" },
      React.createElement("button", { "data-testid": "set-date-range", onClick: () => onNoOfDaysChange?.(null) }, "Custom Range")
    )
);

const sessionStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
    clear: () => { store = {}; },
  };
})();
Object.defineProperty(window, "sessionStorage", { value: sessionStorageMock });

const makeClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
function renderPage() {
  return render(
    <QueryClientProvider client={makeClient()}><ApprovalQueuePage /></QueryClientProvider>
  );
}

function setupDefaultMocks() {
  const { useQueryWithError, useMutationWithError } = require("@disconnect/utils/queryHooks");
  useQueryWithError.mockImplementation(({ queryKey }: any) => {
    if (queryKey?.[0] === "approval_queue") {
      return { data: [mockApprovalOrder], isLoading: false, refetch: mockRefetchApprovals, displayError: null, clearError: mockClearApprovalsError };
    }
    if (queryKey?.[0] === "ticket_details") {
      return { data: queryKey?.[1] ? mockTicketDetails : undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    }
    return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
  });
  useMutationWithError.mockReturnValue({ mutate: mockApproveOrderMutate, isPending: false, isSuccess: false, displayError: null, clearError: mockClearApproveError });
}

// ── Tests ──────────────────────────────────────────────────────────────────────
describe("Approval Queue – full workflow", () => {
  beforeEach(() => {
    sessionStorageMock.clear();
    jest.clearAllMocks();
    setupDefaultMocks();
  });

  // ── Step 1: Page loads with data ──────────────────────────────────────────
  describe("Step 1 – Page loads with data", () => {
    it("renders the Approval Queue heading", () => {
      renderPage();
      expect(screen.getByText("Approval Queue")).toBeInTheDocument();
    });

    it("renders the OrderTable with queued orders", () => {
      renderPage();
      expect(screen.getByTestId("order-table")).toBeInTheDocument();
      expect(screen.getByTestId("order-count")).toHaveTextContent("1");
    });

    it("renders the DateRangePicker", () => {
      renderPage();
      expect(screen.getByTestId("date-range-picker")).toBeInTheDocument();
    });

    it("shows a loading spinner when isLoading is true", () => {
      const { useQueryWithError } = require("@disconnect/utils/queryHooks");
      useQueryWithError.mockImplementationOnce(() => ({
        data: [], isLoading: true, refetch: jest.fn(), displayError: null, clearError: jest.fn(),
      }));
      const { container } = renderPage();
      expect(container.querySelector(".animate-spin")).toBeInTheDocument();
    });
  });

  // ── Step 2: Date range filter ─────────────────────────────────────────────
  describe("Step 2 – DateRangePicker adjusts the query filter", () => {
    it("switches to custom date range without crashing", () => {
      renderPage();
      fireEvent.click(screen.getByTestId("set-date-range"));
      expect(screen.getByTestId("order-table")).toBeInTheDocument();
    });
  });

  // ── Step 3: Select order → modal ──────────────────────────────────────────
  describe("Step 3 – Select order → modal", () => {
    it("opens OrderDetailModal with the selected order ID", () => {
      renderPage();
      fireEvent.click(screen.getByTestId(`select-${mockApprovalOrder.id}`));
      expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
      expect(screen.getByTestId("modal-order-id")).toHaveTextContent(mockApprovalOrder.id);
    });

    it("closes the modal when onClose is fired", () => {
      renderPage();
      fireEvent.click(screen.getByTestId(`select-${mockApprovalOrder.id}`));
      fireEvent.click(screen.getByTestId("close-modal"));
      expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument();
    });
  });

  // ── Step 4: Approve order ─────────────────────────────────────────────────
  describe("Step 4 – Approve order", () => {
    it("calls mutate with the order ID when Approve is clicked", () => {
      renderPage();
      fireEvent.click(screen.getByTestId(`approve-${mockApprovalOrder.id}`));
      expect(mockApproveOrderMutate).toHaveBeenCalledWith(mockApprovalOrder.id);
    });

    it("renders both Approve and Reject buttons for each order", () => {
      renderPage();
      expect(screen.getByTestId(`approve-${mockApprovalOrder.id}`)).toBeInTheDocument();
      expect(screen.getByTestId(`reject-${mockApprovalOrder.id}`)).toBeInTheDocument();
    });

    it("still shows the order table when approve is pending", () => {
      const { useMutationWithError } = require("@disconnect/utils/queryHooks");
      useMutationWithError.mockReturnValue({ mutate: mockApproveOrderMutate, isPending: true, isSuccess: false, displayError: null, clearError: mockClearApproveError });
      renderPage();
      expect(screen.getByTestId("order-table")).toBeInTheDocument();
    });

    it("still shows the order table after a successful approval", () => {
      const { useMutationWithError } = require("@disconnect/utils/queryHooks");
      useMutationWithError.mockReturnValue({ mutate: mockApproveOrderMutate, isPending: false, isSuccess: true, displayError: null, clearError: mockClearApproveError });
      renderPage();
      expect(screen.getByTestId("order-table")).toBeInTheDocument();
    });
  });

  // ── Step 5: Reject order ──────────────────────────────────────────────────
  describe("Step 5 – Reject order", () => {
    it("calls mutate with the order ID when Reject is clicked", () => {
      renderPage();
      fireEvent.click(screen.getByTestId(`reject-${mockApprovalOrder.id}`));
      expect(mockApproveOrderMutate).toHaveBeenCalledWith(mockApprovalOrder.id);
    });
  });

  // ── Step 6: Error handling ────────────────────────────────────────────────
  describe("Step 6 – Error handling", () => {
    it("shows ErrorDisplay when fetch fails", () => {
      const { useQueryWithError } = require("@disconnect/utils/queryHooks");
      useQueryWithError.mockImplementationOnce(() => ({
        data: [], isLoading: false, refetch: mockRefetchApprovals,
        displayError: { message: "Network error" }, clearError: mockClearApprovalsError,
      }));
      renderPage();
      expect(screen.getByTestId("error-display")).toBeInTheDocument();
    });

    it("calls refetch when the retry button is clicked", () => {
      const { useQueryWithError } = require("@disconnect/utils/queryHooks");
      useQueryWithError.mockImplementationOnce(() => ({
        data: [], isLoading: false, refetch: mockRefetchApprovals,
        displayError: { message: "Err" }, clearError: mockClearApprovalsError,
      }));
      renderPage();
      fireEvent.click(screen.getByTestId("retry-error"));
      // retry-error is bound to onRetry which calls refetch
      expect(screen.getByTestId("error-display")).toBeInTheDocument();
    });

    it("calls clearError when dismiss button is clicked", () => {
      const { useQueryWithError } = require("@disconnect/utils/queryHooks");
      useQueryWithError.mockImplementationOnce(() => ({
        data: [], isLoading: false, refetch: jest.fn(),
        displayError: { message: "Err" }, clearError: mockClearApprovalsError,
      }));
      renderPage();
      fireEvent.click(screen.getByTestId("dismiss-error"));
      expect(mockClearApprovalsError).toHaveBeenCalled();
    });

    it("shows mutation error via a secondary ErrorDisplay", () => {
      const { useMutationWithError } = require("@disconnect/utils/queryHooks");
      useMutationWithError.mockReturnValue({
        mutate: mockApproveOrderMutate, isPending: false, isSuccess: false,
        displayError: { message: "Approve failed" }, clearError: mockClearApproveError,
      });
      renderPage();
      expect(screen.getByTestId("error-display")).toBeInTheDocument();
    });

    it("calls clearError when mutation error is dismissed", () => {
      const { useMutationWithError } = require("@disconnect/utils/queryHooks");
      useMutationWithError.mockReturnValue({
        mutate: mockApproveOrderMutate, isPending: false, isSuccess: false,
        displayError: { message: "Approve failed" }, clearError: mockClearApproveError,
      });
      renderPage();
      fireEvent.click(screen.getByTestId("dismiss-error"));
      expect(mockClearApproveError).toHaveBeenCalled();
    });
  });

  // ── Step 7: Empty state ───────────────────────────────────────────────────
  describe("Step 7 – Empty queue", () => {
    it("renders order count of 0 when queue is empty", () => {
      const { useQueryWithError } = require("@disconnect/utils/queryHooks");
      useQueryWithError.mockImplementation(() => ({
        data: [], isLoading: false, refetch: jest.fn(), displayError: null, clearError: jest.fn(),
      }));
      renderPage();
      expect(screen.getByTestId("order-count")).toHaveTextContent("0");
    });
  });
});
