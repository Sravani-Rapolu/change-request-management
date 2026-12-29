import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ExceptionsQueuePage from "../page";
import { mockExceptionOrder, mockTicketDetails } from "../../../../../app/__tests__/mockData";

var mockInvalidateQueries = jest.fn();
var mockRetryMutate = jest.fn();
var mockRefetchExceptions = jest.fn();
var mockClearExceptionsError = jest.fn();
var mockClearRetryError = jest.fn();
var mockClearExceptionTicketDetailsError = jest.fn();
// Captured inline callbacks for function-coverage tests
var capturedRetryMutationFn: any = null;
var capturedRetryOnSuccess: any = null;
var capturedExTicketQueryFn: any = null;
var capturedExceptionQueueQueryFn: any = null;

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
    getExceptionQueue: jest.fn().mockResolvedValue([]),
    getTickets: jest.fn().mockResolvedValue([]),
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

describe("ExceptionsQueuePage", () => {
  beforeEach(() => {
    sessionStorageMock.clear();
    jest.clearAllMocks();
    const { useQueryWithError, useMutationWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey, queryFn, enabled }: any) => {
      if (queryKey?.[0] === "exception_queue") {
        if (queryFn) capturedExceptionQueueQueryFn = queryFn;
        return { data: [mockExceptionOrder], isLoading: false, refetch: mockRefetchExceptions, displayError: null, clearError: mockClearExceptionsError };
      }
      if (queryKey?.[0] === "ticket_details") {
        if (enabled && queryFn) capturedExTicketQueryFn = queryFn;
        return { data: queryKey?.[1] ? mockTicketDetails : undefined, isLoading: false, displayError: null, clearError: mockClearExceptionTicketDetailsError };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    useMutationWithError.mockImplementation(({ mutationFn, onSuccess }: any) => {
      capturedRetryMutationFn = mutationFn;
      capturedRetryOnSuccess = onSuccess;
      return { mutate: mockRetryMutate, isPending: false, isSuccess: false, displayError: null, clearError: mockClearRetryError };
    });
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getExceptionQueue.mockResolvedValue([mockExceptionOrder]);
    api.getTickets.mockResolvedValue([mockExceptionOrder]);
    api.getTicketDetails.mockResolvedValue(mockTicketDetails);
  });

  it("renders the Exception Queue heading", () => {
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    expect(screen.getByText("Exception Queue")).toBeInTheDocument();
  });

  it("renders the OrderTable with fetched orders", () => {
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    expect(screen.getByTestId("order-table")).toBeInTheDocument();
    expect(screen.getByTestId("order-count")).toHaveTextContent("1");
  });

  it("renders the DateRangePicker", () => {
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    expect(screen.getByTestId("date-range-picker")).toBeInTheDocument();
  });

  it("shows loading spinner when isLoading is true", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: true, refetch: jest.fn(), displayError: null, clearError: jest.fn() }));
    const { container } = renderWithQuery(React.createElement(ExceptionsQueuePage));
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("shows ErrorDisplay when there is an exceptionsError", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: jest.fn(), displayError: { message: "Fetch failed" }, clearError: mockClearExceptionsError }));
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    expect(screen.getByTestId("error-display")).toBeInTheDocument();
  });

  it("calls clearError when exceptionsError is dismissed", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: jest.fn(), displayError: { message: "Err" }, clearError: mockClearExceptionsError }));
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearExceptionsError).toHaveBeenCalled();
  });

  it("calls exceptions refetch when exceptions error retry is clicked", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: mockRefetchExceptions, displayError: { message: "Fetch failed" }, clearError: mockClearExceptionsError }));
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByTestId("retry-error"));
    expect(mockRefetchExceptions).toHaveBeenCalled();
  });

  it("shows retry error via ErrorDisplay when retryError is set", () => {
    const { useMutationWithError } = require("@disconnect/utils/queryHooks");
    useMutationWithError.mockReturnValue({ mutate: mockRetryMutate, isPending: false, isSuccess: false, displayError: { message: "Retry failed" }, clearError: mockClearRetryError });
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    expect(screen.getByTestId("error-display")).toBeInTheDocument();
  });

  it("dismisses ticket details error", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey }: any) => {
      if (queryKey?.[0] === "exception_queue") {
        return { data: [mockExceptionOrder], isLoading: false, refetch: mockRefetchExceptions, displayError: null, clearError: mockClearExceptionsError };
      }
      if (queryKey?.[0] === "ticket_details") {
        return { data: undefined, isLoading: false, displayError: { message: "ticket-details-error" }, clearError: mockClearExceptionTicketDetailsError };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearExceptionTicketDetailsError).toHaveBeenCalled();
  });

  it("retries retryError with selected order", () => {
    const { useMutationWithError } = require("@disconnect/utils/queryHooks");
    useMutationWithError.mockReturnValue({ mutate: mockRetryMutate, isPending: false, isSuccess: false, displayError: { message: "Retry failed" }, clearError: mockClearRetryError });
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
    fireEvent.click(screen.getByTestId("retry-error"));
    expect(mockRetryMutate).toHaveBeenCalledWith(mockExceptionOrder.id);
  });

  it("dismisses retry error", () => {
    const { useMutationWithError } = require("@disconnect/utils/queryHooks");
    useMutationWithError.mockReturnValue({ mutate: mockRetryMutate, isPending: false, isSuccess: false, displayError: { message: "Retry failed" }, clearError: mockClearRetryError });
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearRetryError).toHaveBeenCalled();
  });

  it("shows retry success message when isRetrySuccess is true", () => {
    const { useMutationWithError } = require("@disconnect/utils/queryHooks");
    useMutationWithError.mockReturnValue({ mutate: mockRetryMutate, isPending: false, isSuccess: true, displayError: null, clearError: mockClearRetryError });
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    expect(screen.getByText(/Validation retry queued successfully/i)).toBeInTheDocument();
  });

  it("opens OrderDetailModal when an order is selected", () => {
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
    expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
  });

  it("shows Retry Validation button when an order is selected", () => {
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
    const retryBtn = screen.queryByRole("button", { name: /retry validation/i });
    expect(retryBtn).toBeInTheDocument();
  });

  it("calls retryValidation mutate when Retry Validation is clicked", () => {
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
    const retryBtn = screen.queryByRole("button", { name: /retry validation/i });
    if (retryBtn) fireEvent.click(retryBtn);
    expect(mockRetryMutate).toHaveBeenCalledWith(mockExceptionOrder.id);
  });

  it("renders total exceptions count", () => {
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    expect(screen.getByText(/1 exceptions/i)).toBeInTheDocument();
  });

  it("switches to custom date range when noOfDays is cleared", () => {
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByTestId("set-date-range"));
    expect(screen.getByTestId("order-table")).toBeInTheDocument();
  });

  it("shows refresh spinner icon when queue is fetching", () => {
    const { useQueryWithError, useMutationWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryKey }: any) => {
      if (queryKey?.[0] === "exception_queue") {
        return { data: [mockExceptionOrder], isLoading: false, isFetching: true, refetch: mockRefetchExceptions, displayError: null, clearError: mockClearExceptionsError };
      }
      if (queryKey?.[0] === "ticket_details") {
        return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
      }
      return { data: undefined, isLoading: false, displayError: null, clearError: jest.fn() };
    });
    useMutationWithError.mockReturnValue({ mutate: mockRetryMutate, isPending: false, isSuccess: false, displayError: null, clearError: mockClearRetryError });
    const { container } = renderWithQuery(React.createElement(ExceptionsQueuePage));
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("calls refetchExceptions when Refresh button is clicked", () => {
    renderWithQuery(React.createElement(ExceptionsQueuePage));
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(mockRefetchExceptions).toHaveBeenCalled();
  });

  describe("Inline callback coverage", () => {
    it("shows spinner icon when retryPending is true and order is selected", () => {
      const { useMutationWithError } = require("@disconnect/utils/queryHooks");
      useMutationWithError.mockImplementation(({ mutationFn, onSuccess }: any) => {
        capturedRetryMutationFn = mutationFn;
        capturedRetryOnSuccess = onSuccess;
        return { mutate: mockRetryMutate, isPending: true, isSuccess: false, displayError: null, clearError: mockClearRetryError };
      });
      const { container } = renderWithQuery(React.createElement(ExceptionsQueuePage));
      fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
      expect(container.querySelector(".animate-spin")).toBeInTheDocument();
    });

    it("retry onSuccess invalidates exception_queue and status_counts", () => {
      renderWithQuery(React.createElement(ExceptionsQueuePage));
      capturedRetryOnSuccess();
      expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["exception_queue"] });
      expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["status_counts"] });
    });

    it("retry mutationFn posts to /api/copilotkit", async () => {
      const mockFetch = jest.fn().mockResolvedValue({ ok: true });
      global.fetch = mockFetch as any;
      renderWithQuery(React.createElement(ExceptionsQueuePage));
      await capturedRetryMutationFn("TKT-002");
      expect(mockFetch).toHaveBeenCalledWith("/api/copilotkit", expect.objectContaining({ method: "POST" }));
    });

    it("ticket_details queryFn calls getTicketDetails when exception order selected", async () => {
      renderWithQuery(React.createElement(ExceptionsQueuePage));
      fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
      await waitFor(() => expect(capturedExTicketQueryFn).not.toBeNull());
      const api = require("@disconnect/utils/dashboardAPI").default;
      await capturedExTicketQueryFn();
      expect(api.getTicketDetails).toHaveBeenCalledWith(mockExceptionOrder.id);
    });

    it("exception_queue queryFn calls dashboardAPI.getTickets", async () => {
      renderWithQuery(React.createElement(ExceptionsQueuePage));
      const api = require("@disconnect/utils/dashboardAPI").default;
      await capturedExceptionQueueQueryFn();
      expect(api.getTickets).toHaveBeenCalledWith(expect.objectContaining({ status: "exception" }));
    });

    it("closes OrderDetailModal when onClose is called", () => {
      renderWithQuery(React.createElement(ExceptionsQueuePage));
      fireEvent.click(screen.getByTestId(`select-${mockExceptionOrder.id}`));
      expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
      fireEvent.click(screen.getByTestId("close-modal"));
      expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument();
    });
  });
});


