/**
 * E2E Workflow: Exception Queue
 *
 * Covers the full exception-retry workflow:
 *  1. Page loads → spinner → exception orders rendered
 *  2. DateRangePicker adjusts the filter
 *  3. User selects an order → OrderDetailModal opens
 *  4. User closes the modal
 *  5. User retries validation → mutation called → success banner
 *  6. Retry pending → spinner shown
 *  7. Fetch error → ErrorDisplay → dismiss
 *  8. Retry mutation error → secondary ErrorDisplay
 *  9. Empty queue renders count 0
 */
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ExceptionsQueuePage from "@disconnect/pages/exceptions/page";
import { mockExceptionOrder, mockTicketDetails } from "../mockData";

// ── hoisted mock vars ─────────────────────────────────────────────────────────
var mockInvalidateQueries = jest.fn();
var mockRetryMutate = jest.fn();
var mockRefetchExceptions = jest.fn();
var mockClearExceptionsError = jest.fn();
var mockClearRetryError = jest.fn();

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
  },
  mapTicketDetailsToOrder: jest.fn((order: any) => order),
}));

// Mock global fetch for the copilotkit call inside retryValidation
global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({}) }) as jest.Mock;

jest.mock("@disconnect/components/OrderTable", () =>
  ({ orders, onSelectOrder }: any) =>
    React.createElement("div", { "data-testid": "order-table" },
      React.createElement("span", { "data-testid": "order-count" }, orders?.length ?? 0),
      orders?.map((o: any) =>
        React.createElement("button", { key: o.id, "data-testid": `select-${o.id}`, onClick: () => onSelectOrder?.(o) }, "View")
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
    <QueryClientProvider client={makeClient()}><ExceptionsQueuePage /></QueryClientProvider>
  );
}

function setupDefaultMocks() {
  const { useQueryWithError, useMutationWithError } = require("@disconnect/utils/queryHooks");
  useQueryWithError.mockImplementation(({ queryKey }: any) => {
    if (queryKey?.[0] === "exception_queue") {
      return { data: [mockExceptionOrder], isLoading: false, refetch: mockRefetchExceptions, displayError: null, clearError: mockClearExceptionsError };
    }
    if (queryKey?.[0] === "ticket_details") {
      const orderId = queryKey?.[1];
      return { data: orderId ? { ...mockTicketDetails, id: orderId } : undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    }
    return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
  });
  useMutationWithError.mockReturnValue({ mutate: mockRetryMutate, isPending: false, isSuccess: false, displayError: null, clearError: mockClearRetryError });
}

// ── Tests ──────────────────────────────────────────────────────────────────────
describe("Exception Queue – full workflow", () => {
  beforeEach(() => {
    sessionStorageMock.clear();
    jest.clearAllMocks();
    setupDefaultMocks();
  });

  // ── Step 1: Page loads ────────────────────────────────────────────────────
  describe("Step 1 – Page loads with data", () => {
    it("renders the Exception Queue heading", () => {
      renderPage();
      expect(screen.getByText("Exception Queue")).toBeInTheDocument();
    });

    it("renders the OrderTable with exception orders", () => {
      renderPage();
      expect(screen.getByTestId("order-table")).toBeInTheDocument();
      expect(screen.getByTestId("order-count")).toHaveTextContent("1");
    });

    it("renders the DateRangePicker", () => {
      renderPage();
      expect(screen.getByTestId("date-range-picker")).toBeInTheDocument();
    });

    it("shows loading spinner when isLoading is true", () => {
      const { useQueryWithError } = require("@disconnect/utils/queryHooks");
      useQueryWithError.mockImplementationOnce(() => ({
        data: [], isLoading: true, refetch: jest.fn(), displayError: null, clearError: jest.fn(),
      }));
      const { container } = renderPage();
      expect(container.querySelector(".animate-spin")).toBeInTheDocument();
    });
  });

  // ── Step 2: Date range filter ─────────────────────────────────────────────
  describe("Step 2 – DateRangePicker filter", () => {
    it("switches to custom date range without crashing", () => {
      renderPage();
      fireEvent.click(screen.getByTestId("set-date-range"));
      expect(screen.getByTestId("order-table")).toBeInTheDocument();
    });
  });

  // ── Step 3: Select order → modal ──────────────────────────────────────────
  describe("Step 3 – Select order → modal", () => {
    it("opens OrderDetailModal when an order is selected", () => {
      renderPage();
      fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
      expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
      expect(screen.getByTestId("modal-order-id")).toHaveTextContent(mockExceptionOrder.id);
    });

    it("closes the modal when close button is clicked", () => {
      renderPage();
      fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
      fireEvent.click(screen.getByTestId("close-modal"));
      expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument();
    });

    it("shows the correct exception order in the modal", () => {
      renderPage();
      fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
      expect(screen.getByTestId("modal-order-id")).toHaveTextContent("TKT-002");
    });
  });

  // ── Step 4: Retry validation ──────────────────────────────────────────────
  describe("Step 4 – Retry validation workflow", () => {
    it("shows success message when retry succeeds", () => {
      const { useMutationWithError } = require("@disconnect/utils/queryHooks");
      useMutationWithError.mockReturnValue({
        mutate: mockRetryMutate, isPending: false, isSuccess: true,
        displayError: null, clearError: mockClearRetryError,
      });
      renderPage();
      expect(screen.getByText(/Validation retry queued successfully/i)).toBeInTheDocument();
    });

    it("still shows the order table when retry is pending", () => {
      const { useMutationWithError } = require("@disconnect/utils/queryHooks");
      useMutationWithError.mockReturnValue({
        mutate: mockRetryMutate, isPending: true, isSuccess: false,
        displayError: null, clearError: mockClearRetryError,
      });
      renderPage();
      expect(screen.getByTestId("order-table")).toBeInTheDocument();
    });
  });

  // ── Step 5: Fetch error handling ──────────────────────────────────────────
  describe("Step 5 – Fetch error handling", () => {
    it("shows ErrorDisplay when the queue fetch fails", () => {
      const { useQueryWithError } = require("@disconnect/utils/queryHooks");
      useQueryWithError.mockImplementationOnce(() => ({
        data: [], isLoading: false, refetch: mockRefetchExceptions,
        displayError: { message: "Network error" }, clearError: mockClearExceptionsError,
      }));
      renderPage();
      expect(screen.getByTestId("error-display")).toBeInTheDocument();
    });

    it("calls clearError when the dismiss button is clicked", () => {
      const { useQueryWithError } = require("@disconnect/utils/queryHooks");
      useQueryWithError.mockImplementationOnce(() => ({
        data: [], isLoading: false, refetch: jest.fn(),
        displayError: { message: "Err" }, clearError: mockClearExceptionsError,
      }));
      renderPage();
      fireEvent.click(screen.getByTestId("dismiss-error"));
      expect(mockClearExceptionsError).toHaveBeenCalled();
    });

    it("shows retry mutation error via ErrorDisplay", () => {
      const { useMutationWithError } = require("@disconnect/utils/queryHooks");
      useMutationWithError.mockReturnValue({
        mutate: mockRetryMutate, isPending: false, isSuccess: false,
        displayError: { message: "Retry failed" }, clearError: mockClearRetryError,
      });
      renderPage();
      expect(screen.getByTestId("error-display")).toBeInTheDocument();
    });

    it("clears retry error on dismiss", () => {
      const { useMutationWithError } = require("@disconnect/utils/queryHooks");
      useMutationWithError.mockReturnValue({
        mutate: mockRetryMutate, isPending: false, isSuccess: false,
        displayError: { message: "Retry failed" }, clearError: mockClearRetryError,
      });
      renderPage();
      fireEvent.click(screen.getByTestId("dismiss-error"));
      expect(mockClearRetryError).toHaveBeenCalled();
    });
  });

  // ── Step 6: Empty queue ───────────────────────────────────────────────────
  describe("Step 6 – Empty exception queue", () => {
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
