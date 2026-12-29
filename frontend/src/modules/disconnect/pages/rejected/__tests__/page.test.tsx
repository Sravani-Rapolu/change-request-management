import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RejectedQueuePage from "../page";
import { mockCompletedOrder, mockTicketDetails } from "../../../../../app/__tests__/mockData";

var mockRefetchRejected = jest.fn();
var mockClearRejectedError = jest.fn();
var mockClearTicketDetailsError = jest.fn();
var capturedRejectedQueryFn: any = null;

jest.mock("@disconnect/utils/queryHooks", () => ({
  useQueryWithError: jest.fn().mockReturnValue({ data: [], isLoading: false, refetch: jest.fn(), displayError: null, clearError: jest.fn() }),
}));

jest.mock("@disconnect/hooks/useTicketDetails", () => ({
  useTicketDetails: jest.fn().mockReturnValue({ data: undefined, displayError: null, clearError: jest.fn() }),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getTickets: jest.fn().mockResolvedValue([]),
  },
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

const makeClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
function renderWithQuery(ui: React.ReactElement) {
  return render(React.createElement(QueryClientProvider, { client: makeClient() }, ui));
}

describe("RejectedQueuePage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementation(({ queryFn }: any) => {
      if (queryFn) capturedRejectedQueryFn = queryFn;
      return { data: [mockCompletedOrder], isLoading: false, isFetching: false, refetch: mockRefetchRejected, displayError: null, clearError: mockClearRejectedError };
    });
    const { useTicketDetails } = require("@disconnect/hooks/useTicketDetails");
    useTicketDetails.mockReturnValue({ data: undefined, displayError: null, clearError: mockClearTicketDetailsError });
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getTickets.mockResolvedValue([mockCompletedOrder]);
  });

  it("renders the Rejected Queue heading", () => {
    renderWithQuery(React.createElement(RejectedQueuePage));
    expect(screen.getByText("Rejected Queue")).toBeInTheDocument();
  });

  it("renders the OrderTable with fetched orders", () => {
    renderWithQuery(React.createElement(RejectedQueuePage));
    expect(screen.getByTestId("order-table")).toBeInTheDocument();
    expect(screen.getByTestId("order-count")).toHaveTextContent("1");
  });

  it("renders the DateRangePicker", () => {
    renderWithQuery(React.createElement(RejectedQueuePage));
    expect(screen.getByTestId("date-range-picker")).toBeInTheDocument();
  });

  it("shows a loading spinner when isLoading is true", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: true, refetch: jest.fn(), displayError: null, clearError: jest.fn() }));
    const { container } = renderWithQuery(React.createElement(RejectedQueuePage));
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("shows ErrorDisplay when the queue errors", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: jest.fn(), displayError: { message: "Load failed" }, clearError: mockClearRejectedError }));
    renderWithQuery(React.createElement(RejectedQueuePage));
    expect(screen.getByTestId("error-display")).toBeInTheDocument();
  });

  it("calls clearError when the queue error is dismissed", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: jest.fn(), displayError: { message: "Err" }, clearError: mockClearRejectedError }));
    renderWithQuery(React.createElement(RejectedQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearRejectedError).toHaveBeenCalled();
  });

  it("calls refetch when the queue error retry is clicked", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [], isLoading: false, refetch: mockRefetchRejected, displayError: { message: "Load failed" }, clearError: mockClearRejectedError }));
    renderWithQuery(React.createElement(RejectedQueuePage));
    fireEvent.click(screen.getByTestId("retry-error"));
    expect(mockRefetchRejected).toHaveBeenCalled();
  });

  it("shows ErrorDisplay and dismisses ticket details error", () => {
    const { useTicketDetails } = require("@disconnect/hooks/useTicketDetails");
    useTicketDetails.mockReturnValue({ data: undefined, displayError: { message: "ticket-details-error" }, clearError: mockClearTicketDetailsError });
    renderWithQuery(React.createElement(RejectedQueuePage));
    fireEvent.click(screen.getByTestId("dismiss-error"));
    expect(mockClearTicketDetailsError).toHaveBeenCalled();
  });

  it("opens OrderDetailModal when an order is selected", () => {
    renderWithQuery(React.createElement(RejectedQueuePage));
    fireEvent.click(screen.getByTestId(`select-${mockCompletedOrder.id}`));
    expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
    expect(screen.getByTestId("modal-order-id")).toHaveTextContent(mockCompletedOrder.id);
  });

  it("opens OrderDetailModal using ticketDetails data when available", () => {
    const { useTicketDetails } = require("@disconnect/hooks/useTicketDetails");
    useTicketDetails.mockReturnValue({ data: mockTicketDetails, displayError: null, clearError: mockClearTicketDetailsError });
    renderWithQuery(React.createElement(RejectedQueuePage));
    fireEvent.click(screen.getByTestId(`select-${mockCompletedOrder.id}`));
    expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument();
  });

  it("closes OrderDetailModal when onClose is fired", () => {
    const { useTicketDetails } = require("@disconnect/hooks/useTicketDetails");
    useTicketDetails.mockReturnValue({ data: mockTicketDetails, displayError: null, clearError: mockClearTicketDetailsError });
    renderWithQuery(React.createElement(RejectedQueuePage));
    expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`select-${mockCompletedOrder.id}`));
    fireEvent.click(screen.getByTestId("close-modal"));
    expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument();
  });

  it("switches to custom date range when noOfDays is cleared", () => {
    renderWithQuery(React.createElement(RejectedQueuePage));
    fireEvent.click(screen.getByTestId("set-date-range"));
    expect(screen.getByTestId("order-table")).toBeInTheDocument();
  });

  it("shows refresh spinner icon when queue is fetching", () => {
    const { useQueryWithError } = require("@disconnect/utils/queryHooks");
    useQueryWithError.mockImplementationOnce(() => ({ data: [mockCompletedOrder], isLoading: false, isFetching: true, refetch: mockRefetchRejected, displayError: null, clearError: mockClearRejectedError }));
    const { container } = renderWithQuery(React.createElement(RejectedQueuePage));
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("calls refetch when Refresh button is clicked", () => {
    renderWithQuery(React.createElement(RejectedQueuePage));
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(mockRefetchRejected).toHaveBeenCalled();
  });

  it("renders total rejected orders count label", () => {
    renderWithQuery(React.createElement(RejectedQueuePage));
    expect(screen.getByText(/1 rejected/i)).toBeInTheDocument();
  });

  it("queryFn calls dashboardAPI.getTickets with rejected status", async () => {
    renderWithQuery(React.createElement(RejectedQueuePage));
    expect(capturedRejectedQueryFn).not.toBeNull();
    const api = require("@disconnect/utils/dashboardAPI").default;
    await capturedRejectedQueryFn();
    expect(api.getTickets).toHaveBeenCalledWith(expect.objectContaining({ status: "rejected" }));
  });
});
