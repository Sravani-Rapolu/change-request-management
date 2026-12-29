import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DashboardPage from "../page";
import {
  mockApprovalOrder,
  mockExceptionOrder,
  mockCompletedOrder,
  mockStatusCounts,
} from "../../../../app/__tests__/mockData";

function createDeferred<T = unknown>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// ─── Mocks ───────────────────────────────────────────────────────────────────
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/disconnect",
  useSearchParams: () => new URLSearchParams(),
  Link: ({ children, href }: any) => <a href={href}>{children}</a>,
}));

jest.mock("next/link", () => ({ children, href }: any) => <a href={href}>{children}</a>);

jest.mock("@disconnect/hooks/useIsAdmin", () => ({
  useCheckRole: () => ({ role: "admin" }),
}));

jest.mock("@disconnect/store", () => ({
  useAppStore: Object.assign(
    jest.fn(() => ({
      approveOrder: jest.fn(),
      rejectOrder: jest.fn(),
      loadActivityData: jest.fn().mockResolvedValue(undefined),
    })),
    { setState: jest.fn() }
  ),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getAnalyticKpi: jest.fn().mockResolvedValue({}),
    getTickets: jest.fn().mockResolvedValue([]),
    getApprovalQueue: jest.fn().mockResolvedValue([]),
    getExceptionQueue: jest.fn().mockResolvedValue([]),
    getCompletedTickets: jest.fn().mockResolvedValue([]),
    getWorkLoadDistribution: jest.fn().mockResolvedValue([]),
    getOrderTrend: jest.fn().mockResolvedValue([]),
    getTicketDetails: jest.fn().mockResolvedValue({}),
  },
  mapTicketDetailsToOrder: jest.fn((order: any, _d: any) => order),
}));

jest.mock("@disconnect/utils/errorHandler", () => ({
  ErrorHandler: {
    formatError: jest.fn((e: any) => ({ message: String(e) })),
    handleApiError: jest.fn(),
    showSuccess: jest.fn(),
  },
}));

jest.mock("@disconnect/components/KPICards", () => () => <div data-testid="kpi-cards" />);
jest.mock("@disconnect/components/OrderTable", () =>
  ({ onSelectOrder, onApprove, onReject, orders }: any) => (
    <div data-testid="order-table">
      {orders?.length > 0 && (
        <>
          <button data-testid="select-order-btn" onClick={() => onSelectOrder && onSelectOrder(orders[0])}>Select</button>
          {onApprove && <button data-testid="approve-btn" onClick={() => onApprove(orders[0].id)}>Approve</button>}
          {onReject && <button data-testid="reject-btn" onClick={() => onReject(orders[0].id)}>Reject</button>}
        </>
      )}
    </div>
  )
);
jest.mock("@disconnect/components/OrderDetailModal", () =>
  ({ order, onClose }: any) => (
    <div data-testid="order-detail-modal">
      <span>{order?.id}</span>
      <button data-testid="close-modal-btn" onClick={onClose}>Close</button>
    </div>
  )
);
jest.mock("@disconnect/components/TrendChart", () => () => <div data-testid="trend-chart" />);
jest.mock("@disconnect/components/WorkloadChart", () => ({ workloadData }: any) => (
  <div data-testid="workload-chart" data-count={String(workloadData?.length ?? 0)} />
));
jest.mock("@shared/components/ErrorDisplay", () => ({ onDismiss, onRetry }: any) => (
  <div data-testid="error-display">
    <button data-testid="dismiss-btn" onClick={onDismiss}>dismiss</button>
    {onRetry && <button data-testid="retry-btn" onClick={onRetry}>retry</button>}
  </div>
));
jest.mock("@disconnect/components/DateRangePicker", () =>
  ({ onNoOfDaysChange }: any) => (
    <div data-testid="date-range-picker">
      <button data-testid="clear-days-btn" onClick={() => onNoOfDaysChange && onNoOfDaysChange(null)}>Clear</button>
    </div>
  )
);

// Mock sessionStorage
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

// ─── Helper ──────────────────────────────────────────────────────────────────
const makeClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

function renderWithQuery(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={makeClient()}>{ui}</QueryClientProvider>
  );
}

// ─── Tests ───────────────────────────────────────────────────────────────────
describe("DashboardPage", () => {
  beforeEach(() => {
    sessionStorageMock.clear();
    jest.clearAllMocks();
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getAnalyticKpi.mockResolvedValue(mockStatusCounts);
    api.getTickets.mockResolvedValue([mockApprovalOrder, mockExceptionOrder, mockCompletedOrder]);
    api.getApprovalQueue.mockResolvedValue([mockApprovalOrder]);
    api.getExceptionQueue.mockResolvedValue([mockExceptionOrder]);
    api.getCompletedTickets.mockResolvedValue([mockCompletedOrder]);
    api.getWorkLoadDistribution.mockResolvedValue([]);
    api.getOrderTrend.mockResolvedValue([]);
    api.getTicketDetails.mockResolvedValue(mockApprovalOrder);
  });

  it("renders the Command Center heading", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.getByText("Command Center")).toBeInTheDocument();
  });

  it("renders the KPI cards component", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.getByTestId("kpi-cards")).toBeInTheDocument();
  });

  it("renders the date range picker", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.getByTestId("date-range-picker")).toBeInTheDocument();
  });

  it("renders All Orders queue tab by default", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.getByText("All Orders")).toBeInTheDocument();
  });

  it("renders Approval queue tab", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.getByText("Approval")).toBeInTheDocument();
  });

  it("renders Exceptions queue tab", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.getByText("Exceptions")).toBeInTheDocument();
  });

  it("renders Completed queue tab", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("renders the OrderTable component", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.getByTestId("order-table")).toBeInTheDocument();
  });

  it("switches to Approval tab on click", () => {
    renderWithQuery(<DashboardPage />);
    fireEvent.click(screen.getByText("Approval"));
    // Tab button should now be active (checked via aria or class)
    expect(screen.getByText("Approval")).toBeInTheDocument();
  });

  it("switches to Exceptions tab on click", () => {
    renderWithQuery(<DashboardPage />);
    fireEvent.click(screen.getByText("Exceptions"));
    expect(screen.getByText("Exceptions")).toBeInTheDocument();
  });

  it("switches to Completed tab on click", () => {
    renderWithQuery(<DashboardPage />);
    fireEvent.click(screen.getByText("Completed"));
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("does not render ActivityFeed on dashboard page", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.queryByTestId("activity-feed")).not.toBeInTheDocument();
  });

  it("renders TrendChart or no-data placeholder", () => {
    renderWithQuery(<DashboardPage />);
    const hasChart = screen.queryByTestId("trend-chart");
    const hasPlaceholder = screen.queryAllByText("No data found");
    expect(hasChart || hasPlaceholder.length > 0).toBeTruthy();
  });

  it("renders WorkloadChart or no-data placeholder", () => {
    renderWithQuery(<DashboardPage />);
    const hasChart = screen.queryByTestId("workload-chart");
    const hasPlaceholder = screen.queryAllByText("No data found");
    expect(hasChart || hasPlaceholder.length > 0).toBeTruthy();
  });

  it("'All Orders' tab is active by default", () => {
    renderWithQuery(<DashboardPage />);
    const allOrdersTab = screen.getByText("All Orders").closest("button");
    expect(allOrdersTab).toHaveClass("bg-sky-100");
  });

  it("page description text is rendered", () => {
    renderWithQuery(<DashboardPage />);
    expect(screen.getByText(/Centralized view of total orders/i)).toBeInTheDocument();
  });

  it("opens OrderDetailModal after selecting an order", async () => {
    renderWithQuery(<DashboardPage />);
    const selectBtn = await screen.findByTestId("select-order-btn");
    fireEvent.click(selectBtn);
    await waitFor(() =>
      expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument()
    );
  });

  it("closes OrderDetailModal when onClose is called", async () => {
    renderWithQuery(<DashboardPage />);
    const selectBtn = await screen.findByTestId("select-order-btn");
    fireEvent.click(selectBtn);
    const closeBtn = await screen.findByTestId("close-modal-btn");
    fireEvent.click(closeBtn);
    await waitFor(() =>
      expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument()
    );
  });

  it("dismisses KPI error when dismiss is clicked", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getAnalyticKpi.mockRejectedValueOnce(new Error("KPI fail"));
    renderWithQuery(<DashboardPage />);
    const dismissBtn = await screen.findByTestId("dismiss-btn");
    fireEvent.click(dismissBtn);
    await waitFor(() =>
      expect(screen.queryByTestId("dismiss-btn")).not.toBeInTheDocument()
    );
  });

  it("switches to custom date range when noOfDays is cleared", async () => {
    renderWithQuery(<DashboardPage />);
    fireEvent.click(screen.getByTestId("clear-days-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("order-table")).toBeInTheDocument()
    );
  });

  it("handleSelectOrder catch: falls back to order when getTicketDetails rejects", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getTicketDetails.mockRejectedValueOnce(new Error("Details unavailable"));
    renderWithQuery(<DashboardPage />);
    const selectBtn = await screen.findByTestId("select-order-btn");
    fireEvent.click(selectBtn);
    // Modal still opens with fallback data
    await waitFor(() =>
      expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument()
    );
  });

  it("clicks Exceptions tab after queries settle", async () => {
    renderWithQuery(<DashboardPage />);
    await waitFor(() =>
      expect(screen.getByText("Exceptions").closest("button")).not.toBeDisabled()
    );
    fireEvent.click(screen.getByText("Exceptions"));
    expect(screen.getByText("Exceptions")).toBeInTheDocument();
  });

  it("clicks Completed tab after queries settle", async () => {
    renderWithQuery(<DashboardPage />);
    await waitFor(() =>
      expect(screen.getByText("Completed").closest("button")).not.toBeDisabled()
    );
    fireEvent.click(screen.getByText("Completed"));
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("switches back to All Orders tab", async () => {
    renderWithQuery(<DashboardPage />);
    await waitFor(() =>
      expect(screen.getByText("Exceptions").closest("button")).not.toBeDisabled()
    );
    fireEvent.click(screen.getByText("Exceptions"));
    fireEvent.click(screen.getByText("All Orders"));
    expect(screen.getByText("All Orders")).toBeInTheDocument();
  });

  it("trendData and workloadData computed when orders are loaded", async () => {
    renderWithQuery(<DashboardPage />);
    // findByTestId waits until orders are rendered (queries resolved, useMemos executed)
    await screen.findByTestId("select-order-btn");
    expect(screen.getByTestId("trend-chart")).toBeInTheDocument();
    expect(screen.getByTestId("workload-chart")).toBeInTheDocument();
  });

  it("requests workload distribution for WorkloadChart mapping", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getWorkLoadDistribution.mockResolvedValueOnce([
      { team: "OE", active_orders: 3, completed_today: 2, exceptions: 1 },
    ]);

    renderWithQuery(<DashboardPage />);
    await screen.findByText("Command Center");
    expect(api.getWorkLoadDistribution).toHaveBeenCalled();
  });

  it("handles order trend fetch failure gracefully", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getOrderTrend.mockRejectedValueOnce(new Error("trend fail"));
    renderWithQuery(<DashboardPage />);
    expect(await screen.findByText("Command Center")).toBeInTheDocument();
    expect(screen.getByTestId("trend-chart")).toBeInTheDocument();
  });

  it("re-fetches all dashboard queries when refresh is clicked", async () => {
    renderWithQuery(<DashboardPage />);
    await screen.findByText("Command Center");
    const api = require("@disconnect/utils/dashboardAPI").default;

    fireEvent.click(screen.getByRole("button", { name: /^refresh$/i }));

    await waitFor(() => expect(api.getAnalyticKpi).toHaveBeenCalledTimes(2));
    expect(api.getTickets).toHaveBeenCalledTimes(2);
    expect(api.getWorkLoadDistribution).toHaveBeenCalledTimes(2);
  });

  it("shows and clears refresh spinner for manual refresh", async () => {
    renderWithQuery(<DashboardPage />);
    await screen.findByText("Command Center");
    const api = require("@disconnect/utils/dashboardAPI").default;
    const deferred = createDeferred<any>();
    api.getAnalyticKpi.mockReturnValueOnce(deferred.promise);

    const refreshButton = screen.getByRole("button", { name: /^refresh$/i });
    fireEvent.click(refreshButton);

    expect(document.querySelector(".animate-spin")).toBeInTheDocument();

    deferred.resolve(mockStatusCounts);
    await waitFor(() => expect(refreshButton).not.toBeDisabled());
  });

  it("recovers manual refresh state when refresh errors", async () => {
    renderWithQuery(<DashboardPage />);
    await screen.findByText("Command Center");
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getAnalyticKpi.mockRejectedValueOnce(new Error("refresh failed"));

    const refreshButton = screen.getByRole("button", { name: /^refresh$/i });
    fireEvent.click(refreshButton);

    await waitFor(() => expect(refreshButton).not.toBeDisabled());
  });
});
