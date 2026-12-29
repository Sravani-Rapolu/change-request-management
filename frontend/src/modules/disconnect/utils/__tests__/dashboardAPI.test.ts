jest.mock("../httpClient", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));
jest.mock("../developmentUtils", () => ({
  devLog: { warn: jest.fn(), error: jest.fn(), log: jest.fn() },
}));
jest.mock("../getUserEmail", () => ({
  getUserEmail: jest.fn().mockResolvedValue("user@example.com"),
}));

import httpClient from "../httpClient";
import dashboardAPI, { mapTicketDetailsToOrder } from "../dashboardAPI";
import type { DisconnectOrder, TicketDetails } from "@disconnect/types";

const mockedHttpClient = httpClient as unknown as { get: jest.Mock; post: jest.Mock };

const baseOrder: DisconnectOrder = {
  id: "TKT-1",
  circuitId: "CID-1",
  status: "in_progress",
} as DisconnectOrder;

describe("mapTicketDetailsToOrder", () => {
  it("merges ticket data onto the base order", () => {
    const details = {
      ticket_id: "TKT-2",
      ticket_status: "completed",
      customer_name: "Acme Corp",
      updated_at: "2026-01-01",
      last_validation_nodes_result: {
        retrieve_ticket: {
          data: {
            service_id: "ETH123",
            customer_name: "Acme Corp",
            billing_account_number: "ACC-1",
            dispatched_date: "2025-12-01",
            disconnect_billing_stop_date: "2026-01-15",
            severity: "critical",
            priority: "low",
          },
        },
      },
    } as unknown as TicketDetails;

    const result = mapTicketDetailsToOrder(baseOrder, details);

    expect(result.id).toBe("TKT-2");
    expect(result.circuitId).toBe("ETH123");
    expect(result.circuit_type).toBe("Ethernet");
    expect(result.customer_name).toBe("Acme Corp");
    expect(result.customerAccountId).toBe("ACC-1");
    expect(result.orderDate).toBe("2025-12-01");
    expect(result.requestedDisconnectDate).toBe("2026-01-15");
    expect(result.priority).toBe("critical");
    expect(result.status).toBe("completed");
    expect(result.ticketDetails).toBe(details);
  });

  it("falls back to base order fields when ticket data is missing", () => {
    const details = { ticket_id: undefined } as unknown as TicketDetails;
    const result = mapTicketDetailsToOrder(baseOrder, details);
    expect(result.id).toBe(baseOrder.id);
    expect(result.circuitId).toBe(baseOrder.circuitId);
    expect(result.status).toBe(baseOrder.status);
  });

  it("falls back to casper circuit_id when no service_id is present", () => {
    const details = {
      last_validation_nodes_result: {
        validate_casper: { data: { circuit_id: "CASPER-1" } },
      },
    } as unknown as TicketDetails;
    const result = mapTicketDetailsToOrder(baseOrder, details);
    expect(result.circuitId).toBe("CASPER-1");
  });
});

describe("dashboardAPI", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("getTickets returns all_tickets from the response", async () => {
    mockedHttpClient.get.mockResolvedValueOnce({ data: { all_tickets: [{ id: 1 }] } });
    const result = await dashboardAPI.getTickets({ view: "all" });
    expect(result).toEqual([{ id: 1 }]);
  });

  it("getTickets returns an empty array when all_tickets is missing", async () => {
    mockedHttpClient.get.mockResolvedValueOnce({ data: {} });
    const result = await dashboardAPI.getTickets({ view: "mine" });
    expect(result).toEqual([]);
  });

  it("getStatusCounts returns status_counts from the response", async () => {
    mockedHttpClient.get.mockResolvedValueOnce({ data: { status_counts: { total: 5 } } });
    const result = await dashboardAPI.getStatusCounts();
    expect(result).toEqual({ total: 5 });
  });

  it("updates a ticket status", async () => {
    mockedHttpClient.post.mockResolvedValueOnce({ data: { success: true } });
    await expect(dashboardAPI.updateTicketStatus("TKT-9", "hold")).resolves.toEqual({ success: true });
    expect(mockedHttpClient.post).toHaveBeenCalledWith(
      expect.any(String),
      { ticket_id: "TKT-9", target_status: "hold" }
    );
  });

  it("submitFeedback posts the payload and returns response data", async () => {
    mockedHttpClient.post.mockResolvedValueOnce({ data: { ok: true } });
    const result = await dashboardAPI.submitFeedback({
      feedback_type: "like",
      feedback_text: "great",
      product_line: "Green QCC",
    });
    expect(result).toEqual({ ok: true });
  });

  it("submitFeedback rethrows and logs on failure", async () => {
    mockedHttpClient.post.mockRejectedValueOnce(new Error("network down"));
    await expect(
      dashboardAPI.submitFeedback({
        feedback_type: "bug",
        feedback_text: "oops",
        product_line: "Green QCC",
      })
    ).rejects.toThrow("network down");
  });

  it("getValidationPerformance returns an empty array on 404", async () => {
    mockedHttpClient.get.mockRejectedValueOnce({ response: { status: 404 } });
    expect(await dashboardAPI.getValidationPerformance()).toEqual([]);
  });

  it("getValidationPerformance rethrows non-404 errors", async () => {
    mockedHttpClient.get.mockRejectedValueOnce({ response: { status: 500 } });
    await expect(dashboardAPI.getValidationPerformance()).rejects.toBeDefined();
  });

  it("getSeverityDistribution returns an empty array on 404", async () => {
    mockedHttpClient.get.mockRejectedValueOnce({ response: { status: 404 } });
    expect(await dashboardAPI.getSeverityDistribution()).toEqual([]);
  });

  it("getAnalyticKpi returns an empty KPI payload on 404", async () => {
    mockedHttpClient.get.mockRejectedValueOnce({ response: { status: 404 } });
    const result = await dashboardAPI.getAnalyticKpi();
    expect(result.total_tickets).toBe(0);
    expect(result.completion_rate).toBe(0);
  });

  it("getAnalyticKpi returns the kpi payload when present", async () => {
    mockedHttpClient.get.mockResolvedValueOnce({ data: { kpi: { total_tickets: 10 } } });
    const result = await dashboardAPI.getAnalyticKpi();
    expect(result).toEqual({ total_tickets: 10 });
  });

  it("getActivityFeed clamps last_hours/limit and extracts a nested array", async () => {
    mockedHttpClient.get.mockResolvedValueOnce({ data: { nested: { activity_feed: [1, 2, 3] } } });
    const result = await dashboardAPI.getActivityFeed({ last_hours: 999, limit: 0 });
    expect(result).toEqual([1, 2, 3]);
    expect(mockedHttpClient.get).toHaveBeenCalledWith(
      expect.any(String),
      { params: { last_hours: 168, limit: 1 } }
    );
  });

  it("getActivityFeed returns an empty array on 404", async () => {
    mockedHttpClient.get.mockRejectedValueOnce({ response: { status: 404 } });
    expect(await dashboardAPI.getActivityFeed()).toEqual([]);
  });

  it("getOrderTrend/getWorkLoadDistribution return their data arrays", async () => {
    mockedHttpClient.get
      .mockResolvedValueOnce({ data: { trend_data: [1] } })
      .mockResolvedValueOnce({ data: { workload_data: [{ name: "Team A", ticket_count: 2 }] } });
    expect(await dashboardAPI.getOrderTrend()).toEqual([1]);
    expect(await dashboardAPI.getWorkLoadDistribution()).toEqual([
      {
        name: "Team A",
        ticket_count: 2,
        team: "Team A",
        active_orders: 2,
        ticketCount: 2,
        statusCounts: {},
      },
    ]);
  });

  it("initiateDisconnectOrder posts with resolved user email", async () => {
    mockedHttpClient.post.mockResolvedValueOnce({ data: { ok: true } });
    const result = await dashboardAPI.initiateDisconnectOrder("TKT-9");
    expect(result).toEqual({ ok: true });
    expect(mockedHttpClient.post).toHaveBeenCalledWith(
      expect.any(String),
      { ticket_id: "TKT-9", user_id: "user@example.com" }
    );
  });

  it("getTicketDetails returns response data", async () => {
    mockedHttpClient.get.mockResolvedValueOnce({ data: { ticket_id: "TKT-9" } });
    expect(await dashboardAPI.getTicketDetails("TKT-9")).toEqual({ ticket_id: "TKT-9" });
  });

  it("getTicketDetails rethrows on failure", async () => {
    mockedHttpClient.get.mockRejectedValueOnce(new Error("boom"));
    await expect(dashboardAPI.getTicketDetails("TKT-9")).rejects.toThrow("boom");
  });

  it("downloadScrubTemplate returns the full response", async () => {
    const fakeResponse = { data: new Blob() };
    mockedHttpClient.get.mockResolvedValueOnce(fakeResponse);
    expect(await dashboardAPI.downloadScrubTemplate("TKT-9")).toBe(fakeResponse);
  });

  it("updateDfocInfo posts the payload and returns response data", async () => {
    mockedHttpClient.post.mockResolvedValueOnce({ data: { ok: true } });
    const result = await dashboardAPI.updateDfocInfo({
      ticket_id: "TKT-9",
      dfoc_data: { data: "x" },
    });
    expect(result).toEqual({ ok: true });
  });

  it("updates date validation and ticket assignment endpoints", async () => {
    mockedHttpClient.post
      .mockResolvedValueOnce({ data: { ok: true } })
      .mockResolvedValueOnce({ data: { ok: true } })
      .mockResolvedValueOnce({ data: { ok: true } });
    mockedHttpClient.get.mockResolvedValueOnce({ data: { users: [{ id: "u1", name: "User One" }] } });

    await expect(dashboardAPI.updateDateValidationOverride({ ticket_id: "TKT-9" })).resolves.toEqual({ ok: true });
    await expect(dashboardAPI.getAssignableUsers()).resolves.toEqual([{ id: "u1", name: "User One", email: undefined }]);
    await expect(dashboardAPI.assignTicket("TKT-9", "u1")).resolves.toEqual({ ok: true });
    await expect(dashboardAPI.releaseTicket("TKT-9", "reason")).resolves.toEqual({ ok: true });
  });
});
