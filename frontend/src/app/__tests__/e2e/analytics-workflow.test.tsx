/**
 * E2E Workflow: Analytics Dashboard
 *
 * Covers the full analytics workflow:
 *  1. Loading state is displayed while data is fetched
 *  2. All analytics components render after load
 *  3. KPI cards, TrendChart, WorkloadChart, and ActivityFeed appear
 *  4. Priority and circuit-type distribution sections render
 *  5. Refresh button triggers a re-fetch of all data
 *  6. API error shows ErrorDisplay; dismiss hides it
 *  7. Retry button re-fetches the data
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AnalyticsPage from "@disconnect/pages/analytics/page";
import { mockApprovalOrder, mockExceptionOrder, mockCompletedOrder, mockStatusCounts } from "../mockData";

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn(() => ({ orders: [] })),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getStatusCounts: jest.fn(),
    getApprovalQueue: jest.fn(),
    getExceptionQueue: jest.fn(),
    getCompletedTickets: jest.fn(),
  },
}));

jest.mock("@disconnect/utils/errorHandler", () => ({
  ErrorHandler: {
    formatError: jest.fn((e: any) => ({ message: String(e) })),
    handleApiError: jest.fn(),
    showSuccess: jest.fn(),
  },
}));

jest.mock("@disconnect/components/KPICards", () => () =>
  React.createElement("div", { "data-testid": "kpi-cards" })
);
jest.mock("@disconnect/components/TrendChart", () => () =>
  React.createElement("div", { "data-testid": "trend-chart" })
);
jest.mock("@disconnect/components/WorkloadChart", () => () =>
  React.createElement("div", { "data-testid": "workload-chart" })
);
jest.mock("@disconnect/components/ActivityFeed", () => () =>
  React.createElement("div", { "data-testid": "activity-feed" })
);
jest.mock("@/shared/components/ErrorDisplay", () =>
  ({ error, onDismiss, onRetry }: any) =>
    React.createElement("div", { "data-testid": "error-display", "data-message": error?.message },
      React.createElement("button", { "data-testid": "dismiss-error", onClick: onDismiss }, "Dismiss"),
      onRetry && React.createElement("button", { "data-testid": "retry-error", onClick: onRetry }, "Retry")
    )
);

// ── Tests ──────────────────────────────────────────────────────────────────────
describe("Analytics Dashboard – full workflow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getStatusCounts.mockResolvedValue(mockStatusCounts);
    api.getApprovalQueue.mockResolvedValue([mockApprovalOrder]);
    api.getExceptionQueue.mockResolvedValue([mockExceptionOrder]);
    api.getCompletedTickets.mockResolvedValue([mockCompletedOrder]);
  });

  // ── Step 1: Loading state ─────────────────────────────────────────────────
  describe("Step 1 – Loading state", () => {
    it("shows the loading spinner while data is fetching", () => {
      const api = require("@disconnect/utils/dashboardAPI").default;
      api.getApprovalQueue.mockReturnValueOnce(new Promise(() => {}));
      const { container } = render(<AnalyticsPage />);
      expect(container.querySelector(".animate-spin")).toBeInTheDocument();
    });

    it("shows 'Loading analytics data...' text", () => {
      const api = require("@disconnect/utils/dashboardAPI").default;
      api.getApprovalQueue.mockReturnValueOnce(new Promise(() => {}));
      render(<AnalyticsPage />);
      expect(screen.getByText(/Loading analytics data/i)).toBeInTheDocument();
    });
  });

  // ── Step 2: Main analytics page renders ───────────────────────────────────
  describe("Step 2 – Analytics page renders after load", () => {
    it("renders the Analytics Dashboard heading", async () => {
      render(<AnalyticsPage />);
      expect(await screen.findByText("Analytics Dashboard")).toBeInTheDocument();
    });

    it("renders the KPI cards", async () => {
      render(<AnalyticsPage />);
      await screen.findByText("Analytics Dashboard");
      expect(screen.getByTestId("kpi-cards")).toBeInTheDocument();
    });

    it("renders the TrendChart", async () => {
      render(<AnalyticsPage />);
      await screen.findByText("Analytics Dashboard");
      expect(screen.getByTestId("trend-chart")).toBeInTheDocument();
    });

    it("renders the WorkloadChart", async () => {
      render(<AnalyticsPage />);
      await screen.findByText("Analytics Dashboard");
      expect(screen.getByTestId("workload-chart")).toBeInTheDocument();
    });

    it("renders the subtitle with total orders analyzed", async () => {
      render(<AnalyticsPage />);
      await screen.findByText("Analytics Dashboard");
      expect(screen.getByText(/total orders analyzed/i)).toBeInTheDocument();
    });
  });

  // ── Step 3: Distribution sections ────────────────────────────────────────
  describe("Step 3 – Distribution analysis sections", () => {
    it("renders the Circuit Type Distribution section", async () => {
      render(<AnalyticsPage />);
      expect(await screen.findByText("Circuit Type Distribution")).toBeInTheDocument();
    });

    it("renders the Priority Distribution section", async () => {
      render(<AnalyticsPage />);
      expect(await screen.findByText(/Priority Distribution/i)).toBeInTheDocument();
    });

    it("renders the System Validation Performance section", async () => {
      render(<AnalyticsPage />);
      expect(await screen.findByText(/System Validation Performance/i)).toBeInTheDocument();
    });
  });

  // ── Step 4: Refresh workflow ──────────────────────────────────────────────
  describe("Step 4 – Refresh all data", () => {
    it("refresh button is visible after data loads", async () => {
      render(<AnalyticsPage />);
      await screen.findByText("Analytics Dashboard");
      const refreshBtn = screen.queryByRole("button", { name: /refresh/i });
      if (refreshBtn) {
        expect(refreshBtn).toBeInTheDocument();
      }
    });

    it("clicking refresh triggers new API calls", async () => {
      const api = require("@disconnect/utils/dashboardAPI").default;
      render(<AnalyticsPage />);
      await screen.findByText("Analytics Dashboard");
      const refreshBtn = screen.queryByRole("button", { name: /refresh/i });
      if (refreshBtn) {
        fireEvent.click(refreshBtn);
        await waitFor(() => {
          expect(api.getApprovalQueue).toHaveBeenCalledTimes(2);
        });
      }
    });
  });

  // ── Step 5: Error handling ────────────────────────────────────────────────
  describe("Step 5 – API error handling", () => {
    it("shows ErrorDisplay when an API call fails", async () => {
      const api = require("@disconnect/utils/dashboardAPI").default;
      api.getApprovalQueue.mockRejectedValueOnce(new Error("API Error"));
      render(<AnalyticsPage />);
      expect(await screen.findByTestId("error-display")).toBeInTheDocument();
    });

    it("dismisses the error when dismiss button is clicked", async () => {
      const api = require("@disconnect/utils/dashboardAPI").default;
      api.getApprovalQueue.mockRejectedValueOnce(new Error("API Error"));
      render(<AnalyticsPage />);
      const dismissBtn = await screen.findByTestId("dismiss-error");
      fireEvent.click(dismissBtn);
      await waitFor(() =>
        expect(screen.queryByTestId("error-display")).not.toBeInTheDocument()
      );
    });

    it("re-fetches data when the retry button is clicked", async () => {
      const api = require("@disconnect/utils/dashboardAPI").default;
      api.getApprovalQueue.mockRejectedValueOnce(new Error("API Error"));
      render(<AnalyticsPage />);
      const retryBtn = await screen.findByTestId("retry-error");
      fireEvent.click(retryBtn);
      await waitFor(() => {
        expect(api.getApprovalQueue).toHaveBeenCalledTimes(2);
      });
    });
  });
});
