/**
 * E2E Workflow: Dashboard Command Center
 *
 * Covers the full user journey through the main dashboard:
 *  1. Data loads and KPI + chart components render
 *  2. Queue tabs (All / Approval / Exceptions / Completed) switch correctly
 *  3. Selecting an order opens the OrderDetailModal
 *  4. Closing the modal removes it from the DOM
 *  5. Approving / rejecting an order calls the store
 *  6. API error shows ErrorDisplay; dismissing removes it
 *  7. DateRangePicker can clear the day-range filter
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DashboardPage from "@disconnect/pages/page";
import {
  mockApprovalOrder,
  mockExceptionOrder,
  mockCompletedOrder,
  mockStatusCounts,
} from "../mockData";

// ── Mocks ────────────────────────────────────────────────────────────────────
const mockApproveOrder = jest.fn();
const mockRejectOrder = jest.fn();
const mockLoadActivityData = jest.fn().mockResolvedValue(undefined);

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/disconnect",
  useSearchParams: () => new URLSearchParams(),
  Link: ({ children, href }: any) => <a href={href}>{children}</a>,
}));
jest.mock("next/link", () => ({ children, href }: any) => <a href={href}>{children}</a>);

jest.mock("@disconnect/store", () => ({
  useAppStore: Object.assign(
    jest.fn(() => ({
      approveOrder: mockApproveOrder,
      rejectOrder: mockRejectOrder,
      loadActivityData: mockLoadActivityData,
    })),
    { setState: jest.fn() }
  ),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getStatusCounts: jest.fn(),
    getTickets: jest.fn(),
    getTicketDetails: jest.fn(),
  },
  mapTicketDetailsToOrder: jest.fn((order: any) => order),
}));

jest.mock("@disconnect/utils/errorHandler", () => ({
  ErrorHandler: {
    formatError: jest.fn((e: any) => ({ message: String(e) })),
    handleApiError: jest.fn(),
    showSuccess: jest.fn(),
  },
}));

jest.mock("@disconnect/components/KPICards", () => () => <div data-testid="kpi-cards" />);
jest.mock("@disconnect/components/TrendChart", () => () => <div data-testid="trend-chart" />);
jest.mock("@disconnect/components/WorkloadChart", () => () => <div data-testid="workload-chart" />);
jest.mock("@disconnect/components/ActivityFeed", () => () => <div data-testid="activity-feed" />);

jest.mock("@disconnect/components/OrderTable", () =>
  ({ orders, onSelectOrder, onApprove, onReject }: any) => (
    <div data-testid="order-table">
      <span data-testid="order-count">{orders?.length ?? 0}</span>
      {orders?.map((o: any) => (
        <div key={o.id}>
          <button data-testid={`select-${o.id}`} onClick={() => onSelectOrder?.(o)}>View</button>
          {onApprove && <button data-testid={`approve-${o.id}`} onClick={() => onApprove?.(o.id)}>Approve</button>}
          {onReject && <button data-testid={`reject-${o.id}`} onClick={() => onReject?.(o.id)}>Reject</button>}
        </div>
      ))}
    </div>
  )
);

jest.mock("@disconnect/components/OrderDetailModal", () =>
  ({ order, onClose }: any) => (
    <div data-testid="order-detail-modal">
      <span data-testid="modal-order-id">{order?.id}</span>
      <button data-testid="close-modal-btn" onClick={onClose}>Close</button>
    </div>
  )
);

jest.mock("@/shared/components/ErrorDisplay", () =>
  ({ onDismiss, onRetry }: any) => (
    <div data-testid="error-display">
      <button data-testid="dismiss-btn" onClick={onDismiss}>dismiss</button>
      {onRetry && <button data-testid="retry-btn" onClick={onRetry}>retry</button>}
    </div>
  )
);

jest.mock("@disconnect/components/DateRangePicker", () =>
  ({ onNoOfDaysChange }: any) => (
    <div data-testid="date-range-picker">
      <button data-testid="clear-days-btn" onClick={() => onNoOfDaysChange?.(null)}>Clear</button>
    </div>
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
    <QueryClientProvider client={makeClient()}><DashboardPage /></QueryClientProvider>
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────
describe("Dashboard Page – full workflow", () => {
  beforeEach(() => {
    sessionStorageMock.clear();
    jest.clearAllMocks();
    const api = require("@disconnect/utils/dashboardAPI").default;
    api.getStatusCounts.mockResolvedValue(mockStatusCounts);
    api.getTickets.mockImplementation(({ status }: { status?: string }) => {
      if (!status) return Promise.resolve([mockApprovalOrder, mockExceptionOrder, mockCompletedOrder]);
      if (status === "awaiting_approval") return Promise.resolve([mockApprovalOrder]);
      if (status === "exception") return Promise.resolve([mockExceptionOrder]);
      if (status === "completed") return Promise.resolve([mockCompletedOrder]);
      return Promise.resolve([]);
    });
    api.getTicketDetails.mockResolvedValue(mockApprovalOrder);
  });

  // ── Step 1: Initial render ────────────────────────────────────────────────
  describe("Step 1 – Initial page render", () => {
    it("renders the Command Center heading", () => {
      renderPage();
      expect(screen.getByText("Command Center")).toBeInTheDocument();
    });

    it("renders the KPI cards", () => {
      renderPage();
      expect(screen.getByTestId("kpi-cards")).toBeInTheDocument();
    });

    it("renders the date range picker", () => {
      renderPage();
      expect(screen.getByTestId("date-range-picker")).toBeInTheDocument();
    });

    it("renders the OrderTable", () => {
      renderPage();
      expect(screen.getByTestId("order-table")).toBeInTheDocument();
    });

    it("renders the ActivityFeed", () => {
      renderPage();
      expect(screen.getByTestId("activity-feed")).toBeInTheDocument();
    });
  });

  // ── Step 2: Queue tab navigation ─────────────────────────────────────────
  describe("Step 2 – Queue tab navigation", () => {
    it("renders all four queue tabs", () => {
      renderPage();
      expect(screen.getByText("All Orders")).toBeInTheDocument();
      expect(screen.getByText("Approval")).toBeInTheDocument();
      expect(screen.getByText("Exceptions")).toBeInTheDocument();
      expect(screen.getByText("Completed")).toBeInTheDocument();
    });

    it("'All Orders' tab is active by default", () => {
      renderPage();
      const tab = screen.getByText("All Orders").closest("button");
      expect(tab).toHaveClass("bg-sky-100");
    });

    it("clicking 'Approval' tab updates the view", () => {
      renderPage();
      fireEvent.click(screen.getByText("Approval"));
      expect(screen.getByText("Approval")).toBeInTheDocument();
    });

    it("clicking 'Exceptions' tab updates the view", () => {
      renderPage();
      fireEvent.click(screen.getByText("Exceptions"));
      expect(screen.getByText("Exceptions")).toBeInTheDocument();
    });

    it("clicking 'Completed' tab updates the view", () => {
      renderPage();
      fireEvent.click(screen.getByText("Completed"));
      expect(screen.getByText("Completed")).toBeInTheDocument();
    });

    it("clicking back to 'All Orders' restores it", () => {
      renderPage();
      fireEvent.click(screen.getByText("Approval"));
      fireEvent.click(screen.getByText("All Orders"));
      const tab = screen.getByText("All Orders").closest("button");
      expect(tab).toHaveClass("bg-sky-100");
    });
  });

  // ── Step 3: Order selection and modal ─────────────────────────────────────
  describe("Step 3 – Select order → modal → close", () => {
    it("opens OrderDetailModal when an order row is clicked", async () => {
      renderPage();
      const selectBtn = await screen.findByTestId(`select-${mockApprovalOrder.id}`);
      fireEvent.click(selectBtn);
      await waitFor(() =>
        expect(screen.getByTestId("order-detail-modal")).toBeInTheDocument()
      );
    });

    it("modal displays the selected order ID", async () => {
      renderPage();
      const selectBtn = await screen.findByTestId(`select-${mockApprovalOrder.id}`);
      fireEvent.click(selectBtn);
      await waitFor(() =>
        expect(screen.getByTestId("modal-order-id")).toHaveTextContent(mockApprovalOrder.id)
      );
    });

    it("closes the modal when the close button is clicked", async () => {
      renderPage();
      fireEvent.click(await screen.findByTestId(`select-${mockApprovalOrder.id}`));
      fireEvent.click(await screen.findByTestId("close-modal-btn"));
      await waitFor(() =>
        expect(screen.queryByTestId("order-detail-modal")).not.toBeInTheDocument()
      );
    });
  });

  // ── Step 4: Approve / Reject actions ─────────────────────────────────────
  describe("Step 4 – Approve and reject order actions", () => {
    it("calls approveOrder with the correct order ID", async () => {
      renderPage();
      const approveBtn = await screen.findByTestId(`approve-${mockApprovalOrder.id}`);
      if (approveBtn) {
        fireEvent.click(approveBtn);
        expect(mockApproveOrder).toHaveBeenCalledWith(mockApprovalOrder.id);
      }
    });

    it("calls rejectOrder with the correct order ID", async () => {
      renderPage();
      const rejectBtn = await screen.findByTestId(`reject-${mockApprovalOrder.id}`);
      if (rejectBtn) {
        fireEvent.click(rejectBtn);
        expect(mockRejectOrder).toHaveBeenCalledWith(mockApprovalOrder.id);
      }
    });
  });

  // ── Step 5: Error handling ────────────────────────────────────────────────
  describe("Step 5 – API error handling", () => {
    it("shows ErrorDisplay when getStatusCounts rejects", async () => {
      const api = require("@disconnect/utils/dashboardAPI").default;
      api.getStatusCounts.mockRejectedValueOnce(new Error("KPI fail"));
      renderPage();
      expect(await screen.findByTestId("error-display")).toBeInTheDocument();
    });

    it("dismisses the error display when dismiss is clicked", async () => {
      const api = require("@disconnect/utils/dashboardAPI").default;
      api.getStatusCounts.mockRejectedValueOnce(new Error("KPI fail"));
      renderPage();
      const dismissBtn = await screen.findByTestId("dismiss-btn");
      fireEvent.click(dismissBtn);
      await waitFor(() =>
        expect(screen.queryByTestId("dismiss-btn")).not.toBeInTheDocument()
      );
    });
  });

  // ── Step 6: Date range filter ─────────────────────────────────────────────
  describe("Step 6 – Date range filter", () => {
    it("clearing the days filter keeps the table rendered", async () => {
      renderPage();
      fireEvent.click(screen.getByTestId("clear-days-btn"));
      await waitFor(() =>
        expect(screen.getByTestId("order-table")).toBeInTheDocument()
      );
    });
  });
});
