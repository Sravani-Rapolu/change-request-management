import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AnalyticsPage from "../page";
import { mockApprovalOrder, mockExceptionOrder, mockCompletedOrder, mockStatusCounts } from "../../../../../app/__tests__/mockData";

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn(() => ({ orders: [] })),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getAnalyticKpi: jest.fn().mockResolvedValue({}),
    getTickets: jest.fn().mockResolvedValue([]),
    getApprovalQueue: jest.fn().mockResolvedValue([]),
    getExceptionQueue: jest.fn().mockResolvedValue([]),
    getCompletedTickets: jest.fn().mockResolvedValue([]),
    getActivityFeed: jest.fn().mockResolvedValue([]),
    getOrderTrend: jest.fn().mockResolvedValue([]),
    getWorkLoadDistribution: jest.fn().mockResolvedValue([]),
    getValidationPerformance: jest.fn().mockResolvedValue([]),
    getSeverityDistribution: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock("@disconnect/utils/errorHandler", () => ({
  ErrorHandler: {
    formatError: jest.fn((e) => ({ message: String(e) })),
    handleApiError: jest.fn(),
    showSuccess: jest.fn(),
  },
}));

jest.mock("@disconnect/components/KPICards", () => () => React.createElement("div", { "data-testid": "kpi-cards" }));
jest.mock("@disconnect/components/TrendChart", () => () => React.createElement("div", { "data-testid": "trend-chart" }));
jest.mock("@disconnect/components/WorkloadChart", () => () => React.createElement("div", { "data-testid": "workload-chart" }));
jest.mock("@disconnect/components/ActivityFeed", () =>
  ({ entries, isLoading, selectedLimit, onLimitChange }: any) =>
    React.createElement("div", {
      "data-testid": "activity-feed",
      "data-loading": String(Boolean(isLoading)),
      "data-limit": String(selectedLimit),
      "data-count": String(entries?.length ?? 0),
    },
      React.createElement("button", {
        "data-testid": "activity-limit-change",
        onClick: () => onLimitChange?.((selectedLimit ?? 0) + 10),
      }, "Change Limit")
    )
);
jest.mock("@disconnect/components/DateRangePicker", () =>
  ({ onNoOfDaysChange }: any) =>
    React.createElement("div", { "data-testid": "date-range-picker" },
      React.createElement("button", {
        "data-testid": "set-custom-range",
        onClick: () => onNoOfDaysChange?.(null),
      }, "Custom")
    )
);
jest.mock("@shared/components/ErrorDisplay", () =>
  ({ error, onDismiss, onRetry }: any) =>
    React.createElement("div", { "data-testid": "error-display", "data-message": error?.message },
      React.createElement("button", { "data-testid": "dismiss-error", onClick: onDismiss }, "Dismiss"),
      React.createElement("button", { "data-testid": "retry-error", onClick: onRetry }, "Retry")
    )
);

const makeClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
function renderWithQuery(ui: React.ReactElement) {
  return render(React.createElement(QueryClientProvider, { client: makeClient() }, ui));
}

function createDeferred() {
  let resolve: (value?: unknown) => void = () => {};
  let reject: (reason?: unknown) => void = () => {};
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("AnalyticsPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getAnalyticKpi.mockResolvedValue(mockStatusCounts);
    api.getTickets.mockResolvedValue([mockApprovalOrder, mockExceptionOrder, mockCompletedOrder]);
    api.getApprovalQueue.mockResolvedValue([mockApprovalOrder]);
    api.getExceptionQueue.mockResolvedValue([mockExceptionOrder]);
    api.getCompletedTickets.mockResolvedValue([mockCompletedOrder]);
    api.getActivityFeed.mockResolvedValue([]);
    api.getOrderTrend.mockResolvedValue([]);
    api.getWorkLoadDistribution.mockResolvedValue([]);
    api.getValidationPerformance.mockResolvedValue([]);
    api.getSeverityDistribution.mockResolvedValue([]);
  });

  it("renders loading spinner initially", () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getTickets.mockReturnValueOnce(new Promise(() => {}));
    const { container } = renderWithQuery(React.createElement(AnalyticsPage));
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("renders the Analytics Dashboard heading", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    expect(await screen.findByText("Analytics Dashboard")).toBeInTheDocument();
  });

  it("renders KPI cards after loading", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");
    expect(screen.getByTestId("kpi-cards")).toBeInTheDocument();
  });

  it("renders TrendChart after loading", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");
    expect(screen.getByTestId("trend-chart")).toBeInTheDocument();
  });

  it("renders WorkloadChart after loading", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");
    expect(screen.getByTestId("workload-chart")).toBeInTheDocument();
  });

  it("renders ActivityFeed after loading", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");
    expect(screen.getByTestId("activity-feed")).toBeInTheDocument();
  });

  it("shows total orders analyzed in description", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");
    expect(screen.getByText(/total orders analyzed/i)).toBeInTheDocument();
  });

  it("renders severity distribution section", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");
    expect(screen.getByRole("heading", { name: /severity distribution/i })).toBeInTheDocument();
  });

  it("renders validation performance section", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");
    expect(screen.getByText(/system validation performance/i)).toBeInTheDocument();
  });

  it("shows ErrorDisplay when API call fails", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getAnalyticKpi.mockRejectedValueOnce(new Error("Network Error"));
    renderWithQuery(React.createElement(AnalyticsPage));
    expect(await screen.findByTestId("error-display")).toBeInTheDocument();
  });

  it("dismisses error when dismiss button is clicked", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getAnalyticKpi.mockRejectedValueOnce(new Error("Network Error"));
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByTestId("error-display");
    fireEvent.click(screen.getByTestId("dismiss-error"));
    await waitFor(() => expect(screen.queryByTestId("error-display")).not.toBeInTheDocument());
  });

  it("retries fetch when retry button is clicked", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getAnalyticKpi.mockRejectedValueOnce(new Error("Network Error"));
    api.getAnalyticKpi.mockResolvedValue(mockStatusCounts);
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByTestId("error-display");
    fireEvent.click(screen.getByTestId("retry-error"));
    await waitFor(() => expect(api.getAnalyticKpi).toHaveBeenCalledTimes(2));
  });

  it("calls expected analytics APIs on mount", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");
    const api = require("@disconnect/utils/dashboardAPI").default;
    expect(api.getAnalyticKpi).toHaveBeenCalled();
    expect(api.getTickets).toHaveBeenCalled();
    expect(api.getValidationPerformance).toHaveBeenCalled();
    expect(api.getSeverityDistribution).toHaveBeenCalled();
  });

  it("renders severity fallback message when no severity buckets are returned", async () => {
    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");
    expect(screen.getByText(/no severity distribution data available/i)).toBeInTheDocument();
  });

  it("renders severity distribution and validation performance items when APIs return data", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getSeverityDistribution.mockResolvedValue([
      { severity: "critical", count: 2 },
      { severity: "mystery", count: 1 },
    ]);
    api.getValidationPerformance.mockResolvedValue([
      { system: "ASRI", pass: 8, fail: 2, pass_rate: 80 },
    ]);

    renderWithQuery(React.createElement(AnalyticsPage));

    expect(await screen.findByText("Critical")).toBeInTheDocument();
    expect(screen.getByText("Mystery")).toBeInTheDocument();
    expect(screen.getByText("ASRI")).toBeInTheDocument();
    expect(screen.getByText("80%")) .toBeInTheDocument();
    expect(screen.getByText("8 passed")).toBeInTheDocument();
    expect(screen.getByText("2 failed")).toBeInTheDocument();
  });

  it("shows refresh spinner and refetches analytics data when refresh is clicked", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    const refreshDeferred = createDeferred();
    api.getAnalyticKpi.mockResolvedValueOnce(mockStatusCounts);
    api.getAnalyticKpi.mockReturnValueOnce(refreshDeferred.promise);

    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");

    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));

    expect(document.querySelector(".animate-spin")).toBeInTheDocument();

    refreshDeferred.resolve(mockStatusCounts);
    await waitFor(() => expect(api.getAnalyticKpi).toHaveBeenCalledTimes(2));
  });

  it("refreshes only activity feed when limit changes after initial load", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getActivityFeed.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 1 }]);

    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");

    fireEvent.click(screen.getByTestId("activity-limit-change"));

    await waitFor(() => expect(api.getActivityFeed).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("activity-feed")).toHaveAttribute("data-count", "1");
  });

  it("shows refresh activity feed error when limit change fetch fails", async () => {
    const api = require("@disconnect/utils/dashboardAPI").default;
    const { ErrorHandler } = require("@disconnect/utils/errorHandler");
    api.getActivityFeed.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("feed failed"));

    renderWithQuery(React.createElement(AnalyticsPage));
    await screen.findByText("Analytics Dashboard");

    fireEvent.click(screen.getByTestId("activity-limit-change"));

    await waitFor(() =>
      expect(ErrorHandler.handleApiError).toHaveBeenCalledWith(expect.any(Error), "Failed to refresh activity feed")
    );
    expect(screen.getByTestId("error-display")).toBeInTheDocument();
  });
});


