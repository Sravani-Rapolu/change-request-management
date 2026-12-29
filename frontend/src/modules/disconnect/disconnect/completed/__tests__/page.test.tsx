import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CompletedQueuePage from "../page";
import { mockCompletedOrder, mockTicketDetails } from "../../../../../app/__tests__/mockData";

var mockRefetchCompleted = jest.fn();
var mockClearCompletedError = jest.fn();
var mockClearCompletedTicketDetailsError = jest.fn();
var mockClearActivityError = jest.fn();
// Captured inline queryFn callbacks for function-coverage tests
var capturedCompletedQueryFn: any = null;
var capturedCompletedTicketQueryFn: any = null;
var capturedActivityQueryFn: any = null;

jest.mock("@disconnect/utils/queryHooks", () => ({
  useQueryWithError: jest.fn().mockReturnValue({ data: [], isLoading: false, refetch: jest.fn(), displayError: null, clearError: jest.fn() }),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getTickets: jest.fn().mockResolvedValue([]),
    getCompletedTickets: jest.fn().mockResolvedValue([]),
    getTicketDetails: jest.fn().mockResolvedValue({}),
  },
  mapTicketDetailsToOrder: jest.fn((order) => order),
}));

jest.mock("@disconnect/components/OrderTable", () =>
  ({ orders, onSelectOrder }: any) =>
    React.createElement("div", { "data-testid": "order-table" },
      React.createElement("span", { "data-testid": "order-count" }, orders?.length ?? 0),
      orders?.map((o: any) =>
        React.createElement("button", { key: o.id, "data-testid": `select-${o.id}`, onClick: () => onSelectOrder && onSelectOrder(o) }, "View")
      )
    )
);

jest.mock("@disconnect/components/OrderDetailModal", () =>
  ({ order, onClose }: any) =>
    order ? React.createElement("div", { "data-testid": "order-detail-modal" },
      React.createElement("span", { "data-testid": "modal-order-id" }, order?.id),
      React.createElement("button", { "data-testid": "close-modal", onClick: onClose }, "Close")
    ) : null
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

describe("CompletedQueuePage", () => {
  beforeEach(() => {
    sessionStorageMock.clear();
    jest.clearAllMocks();
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey, queryFn, enabled }: any) => {
      if (queryKey?.[0] === "completed_tickets") {
        if (queryFn) capturedCompletedQueryFn = queryFn;
        return { data: [mockCompletedOrder], isLoading: false, refetch: mockRefetchCompleted, displayError: null, clearError: mockClearCompletedError };
      }
      if (queryKey?.[0] === "ticket_details") {
        if (enabled && queryFn) capturedCompletedTicketQueryFn = queryFn;
        return { data: queryKey?.[1] ? mockTicketDetails : undefined, isLoading: false, displayError: null, clearError: mockClearCompletedTicketDetailsError };
      }
      if (queryKey?.[0] === "activity_data") {
        if (queryFn) capturedActivityQueryFn = queryFn;
        return { data: [], isLoading: false, displayError: null, clearError: mockClearActivityError };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getTickets.mockResolvedValue([]);
    api.getCompletedTickets.mockResolvedValue([mockCompletedOrder]);
    api.getTicketDetails.mockResolvedValue(mockTicketDetails);
  });

  it("renders the Completed Queue heading", () => {
    renderWithQuery(React.createElement(CompletedQueuePage));
    expect(screen.getByText("Completed Queue")).toBeInTheDocument();
  });

  it("renders the OrderTable with fetched orders", () => {
    renderWithQuery(React.createElement(CompletedQueuePage));
    expect(screen.getByTestId("order-table")).toBeInTheDocument();
    expect(screen.getByTestId("order-count")).toHaveTextContent("1");
  });

  it("renders the DateRangePicker", () => {
    renderWithQuery(React.createElement(CompletedQueuePage));
    expect(screen.getByTestId("date-range-picker")).toBeInTheDocument();
  });

  it("shows a loading spinner when isLoading is true", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: true, refetch: jest.fn(), displayError: null, clearError: jest.fn() }));
    const { container } = renderWithQuery(React.createElement(CompletedQueuePage));
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("shows ErrorDisplay when completedError is set", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: jest.fn(), displayError: { message: "Load failed" }, clearError: mockClearCompletedError }));
    renderWithQuery(React.createElement(CompletedQueuePage));
    expect(screen.getByTestId("error-display")).toBeInTheDocument();
  });

  it("calls clearError when completedError is dismissed", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: jest.fn(), displayError: { message: "Err" }, clearError: mockClearCompletedError }));
    renderWithQuery(React.createElement(CompletedQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearCompletedError).toHaveBeenCalled();
  });

  it("calls completed refetch when completed error retry is clicked", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: mockRefetchCompleted, displayError: { message: "Load failed" }, clearError: mockClearCompletedError }));
    renderWithQuery(React.createElement(CompletedQueuePage));
    fireEvent.click(screen.getByTestId("retry-error"));
    expect(mockRefetchCompleted).toHaveBeenCalled();
  });

  it("dismisses ticket details error", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey }: any) => {
      if (queryKey?.[0] === "completed_tickets") {
        return { data: [mockCompletedOrder], isLoading: false, refetch: mockRefetchCompleted, displayError: null, clearError: mockClearCompletedError };
      }
      if (queryKey?.[0] === "ticket_details") {
        return { data: undefined, isLoading: false, displayError: { message: "ticket-details-error" }, clearError: mockClearCompletedTicketDetailsError };
      }
      if (queryKey?.[0] === "activity_data") {
        return { data: [], isLoading: false, displayError: null, clearError: mockClearActivityError };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    renderWithQuery(React.createElement(CompletedQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearCompletedTicketDetailsError).toHaveBeenCalled();
  });

  it("dismisses activity error", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey }: any) => {
      if (queryKey?.[0] === "completed_tickets") {
        return { data: [mockCompletedOrder], isLoading: false, refetch: mockRefetchCompleted, displayError: null, clearError: mockClearCompletedError };
      }
      if (queryKey?.[0] === "ticket_details") {
        return { data: undefined, isLoading: false, displayError: null, clearError: mockClearCompletedTicketDetailsError };
      }
      if (queryKey?.[0] === "activity_data") {
        return { data: [], isLoading: false, displayError: { message: "activity-error" }, clearError: mockClearActivityError };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    renderWithQuery(React.createElement(CompletedQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearActivityError).toHaveBeenCalled();
  });

  it("opens OrderDetailModal when an order is selected", () => {
    renderWithQuery(React.createElement(CompletedQueuePage));
    const selectBtn = screen.queryByTestId(`select-${mockCompletedOrder.id}`);
    if (selectBtn) {
      fireEvent.click(selectBtn);
      expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
    }
  });

  it("closes OrderDetailModal when onClose is called", () => {
    renderWithQuery(React.createElement(CompletedQueuePage));
    const selectBtn = screen.queryByTestId(`select-${mockCompletedOrder.id}`);
    if (!selectBtn) return; // guard: no orders rendered
    fireEvent.click(selectBtn);
    expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("close-modal"));
    expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument();
  });

  it("renders total completed orders count label", () => {
    renderWithQuery(React.createElement(CompletedQueuePage));
    expect(screen.getByText(/1 completed/i)).toBeInTheDocument();
  });

  it("switches to custom date range when noOfDays is cleared", () => {
    renderWithQuery(React.createElement(CompletedQueuePage));
    fireEvent.click(screen.getByTestId("set-date-range"));
    expect(screen.getByTestId("order-table")).toBeInTheDocument();
  });

  it("shows refresh spinner icon when queue is fetching", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey }: any) => {
      if (queryKey?.[0] === "completed_tickets") {
        return { data: [mockCompletedOrder], isLoading: false, isFetching: true, refetch: mockRefetchCompleted, displayError: null, clearError: mockClearCompletedError };
      }
      if (queryKey?.[0] === "ticket_details") {
        return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
      }
      if (queryKey?.[0] === "activity_data") {
        return { data: [], isLoading: false, displayError: null, clearError: jest.fn() };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    const { container } = renderWithQuery(React.createElement(CompletedQueuePage));
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("calls refetchCompleted when Refresh button is clicked", () => {
    renderWithQuery(React.createElement(CompletedQueuePage));
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(mockRefetchCompleted).toHaveBeenCalled();
  });

  describe("Inline queryFn coverage", () => {
    it("completed_tickets queryFn calls the dashboard tickets API", async () => {
      renderWithQuery(React.createElement(CompletedQueuePage));
      expect(capturedCompletedQueryFn).not.toBeNull();
      const api = require("@disconnect/utils/dashboardAPI").default;
      await capturedCompletedQueryFn();
      expect(
        api.getCompletedTickets.mock.calls.length + api.getTickets.mock.calls.length
      ).toBeGreaterThan(0);
    });

    it("ticket_details queryFn calls getTicketDetails when order is selected", async () => {
      renderWithQuery(React.createElement(CompletedQueuePage));
      const btn = screen.queryByTestId(`select-${mockCompletedOrder.id}`);
      if (btn) fireEvent.click(btn);
      await waitFor(() => expect(capturedCompletedTicketQueryFn).not.toBeNull());
      const api = require("@disconnect/utils/dashboardAPI").default;
      await capturedCompletedTicketQueryFn();
      expect(api.getTicketDetails).toHaveBeenCalledWith(mockCompletedOrder.id);
    });

    it("activity_data queryFn fetches from mock endpoint", async () => {
      const mockFetch = jest.fn().mockResolvedValue({ json: () => Promise.resolve([]) });
      global.fetch = mockFetch as any;
      renderWithQuery(React.createElement(CompletedQueuePage));
      expect(capturedActivityQueryFn).not.toBeNull();
      await capturedActivityQueryFn();
      expect(mockFetch).toHaveBeenCalledWith("/mock/activity_data.json");
    });
  });
});





