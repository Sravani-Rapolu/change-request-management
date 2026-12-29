import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { DisconnectOrder } from "@disconnect/types";

const mockInvalidateQueries = jest.fn();
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
}));

const mockAgent = {
  addMessage: jest.fn(),
  subscribe: jest.fn(() => ({ unsubscribe: jest.fn() })),
  threadId: "thread-1",
  messages: [],
};
const subscribedCallbacks: Array<Record<string, (...args: any[]) => void>> = [];
mockAgent.subscribe = jest.fn((callbacks: Record<string, (...args: any[]) => void>) => {
  subscribedCallbacks.push(callbacks);
  return { unsubscribe: jest.fn() };
}) as unknown as typeof mockAgent.subscribe;

jest.mock("@copilotkit/react-core", () => ({
  useRenderToolCall: jest.fn(),
}));

jest.mock("@copilotkit/react-core/v2", () => ({
  useAgent: jest.fn(() => ({ agent: mockAgent })),
  useCopilotKit: jest.fn(() => ({ copilotkit: { runAgent: jest.fn() } })),
  UseAgentUpdate: {
    OnMessagesChanged: "OnMessagesChanged",
    OnStateChanged: "OnStateChanged",
    OnRunStatusChanged: "OnRunStatusChanged",
  },
}));

jest.mock("@disconnect/store", () => ({
  useAppStore: (() => {
    const state = {
      addToolPipeline: jest.fn(),
      appendToolPipelineStep: jest.fn(),
      updateToolPipelineStep: jest.fn(),
      resetAllPipelines: jest.fn(),
      toolPipelines: [] as { toolName: string; steps: { status: string }[] }[],
    };
    const store = Object.assign(
      jest.fn((selector: (s: typeof state) => unknown) => selector(state)),
      { getState: jest.fn(() => state) }
    );
    return store;
  })(),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getTicketDetails: jest.fn().mockResolvedValue({}),
    downloadScrubTemplate: jest.fn().mockResolvedValue({ data: new Blob(), headers: {} }),
    updateDfocInfo: jest.fn().mockResolvedValue({}),
    getAssignableUsers: jest.fn().mockResolvedValue([]),
    assignTicket: jest.fn().mockResolvedValue({}),
    releaseTicket: jest.fn().mockResolvedValue({}),
    getTransitionReasons: jest.fn().mockResolvedValue(["Configured reason"]),
    updateTicketStatus: jest.fn().mockResolvedValue({ success: true }),
  },
}));

jest.mock("@disconnect/components/ConfirmationModal", () => ({
  __esModule: true,
  default: ({ message, onConfirm, onCancel }: { message: string; onConfirm: () => void; onCancel: () => void }) => (
    <div role="dialog">
      <p>{message}</p>
      <button type="button" onClick={onConfirm}>Confirm</button>
      <button type="button" onClick={onCancel}>Cancel</button>
    </div>
  ),
}));
jest.mock("@disconnect/components/ValidationPipeline", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@disconnect/components/FeedbackModal", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@disconnect/hooks/useIsAdmin", () => ({
  useCheckRole: () => ({ role: "user" }),
}));

import OrderDetailModal from "../OrderDetailModal";
import dashboardAPI from "@disconnect/utils/dashboardAPI";

function makeOrder(overrides: Partial<DisconnectOrder> = {}): DisconnectOrder {
  return {
    id: "TKT-100",
    status: "in_progress",
    customer_name: "Acme Corp",
    customerAccountId: "ACC-1",
    ...overrides,
  } as DisconnectOrder;
}

describe("OrderDetailModal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    subscribedCallbacks.length = 0;
    Object.defineProperty(window, "crypto", {
      configurable: true,
      value: { randomUUID: () => "msg-1" },
    });
  });

  it("renders the order id and customer info", () => {
    render(<OrderDetailModal order={makeOrder()} onClose={jest.fn()} />);
    expect(screen.getByText("TKT-100")).toBeInTheDocument();
    expect(screen.getByText(/Acme Corp/)).toBeInTheDocument();
  });

  it("loads the configured status reason popup and submits the selected reason", async () => {
    render(<OrderDetailModal order={makeOrder({ status: "exception" })} onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Move to On Hold" }));
    await screen.findByRole("option", { name: "Configured reason" });
    fireEvent.change(screen.getByLabelText("Reason"), {
      target: { value: "Configured reason" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(dashboardAPI.updateTicketStatus).toHaveBeenCalledWith(
        "TKT-100",
        "hold",
        "Configured reason",
      );
    });
  });

  it.each([
    "pending_validation",
    "validating",
    "awaiting_approval",
    "approved",
    "in_progress",
    "completed",
    "exception",
    "rejected",
    "disconnect_exception",
    "disconnect_pending",
  ])("renders without crashing for status=%s", (status) => {
    render(<OrderDetailModal order={makeOrder({ status: status as DisconnectOrder["status"] })} onClose={jest.fn()} />);
    expect(screen.getByText("TKT-100")).toBeInTheDocument();
  });

  it("calls onClose when the close button is clicked and no workflow is running", () => {
    const onClose = jest.fn();
    render(<OrderDetailModal order={makeOrder()} onClose={onClose} />);
    fireEvent.click(screen.getByTitle("Close"));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the Download Scrub Report button only for completed orders", () => {
    const { rerender } = render(<OrderDetailModal order={makeOrder({ status: "completed" })} onClose={jest.fn()} />);
    expect(screen.getByText("Download Scrub Report")).toBeInTheDocument();

    rerender(<OrderDetailModal order={makeOrder({ status: "in_progress" })} onClose={jest.fn()} />);
    expect(screen.queryByText("Download Scrub Report")).not.toBeInTheDocument();
  });

  it("shows the 'no ticket details' message when there is no ticket data", () => {
    render(<OrderDetailModal order={makeOrder()} onClose={jest.fn()} />);
    expect(screen.getByText(/No ticket details are available/)).toBeInTheDocument();
  });

  it("renders top-level ticket fields and mono formatting for IDs", () => {
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {
          retrieve_ticket: {
            data: {
              ticket_id: "TKT-100",
              service_id: "ETH-9",
              customer_name: "Acme Corp",
            },
          },
        },
      },
    } as unknown as Partial<DisconnectOrder>);
    render(<OrderDetailModal order={order} onClose={jest.fn()} />);
    expect(screen.getByText("ETH-9")).toBeInTheDocument();
  });

  it("renders ticket history entries with reason and performer", () => {
    const order = makeOrder({
      ticketDetails: {
        history: [
          {
            action_type: "Status changed",
            action: "Moved ticket to On Hold",
            reason: "Maintenance",
            performed_by: { name: "Alex Smith" },
            performed_at: "2026-11-10T10:00:00Z",
          },
        ],
      },
    } as unknown as Partial<DisconnectOrder>);

    render(<OrderDetailModal order={order} onClose={jest.fn()} />);

    expect(screen.getByText("Status changed")).toBeInTheDocument();
    expect(screen.getByText("Moved ticket to On Hold")).toBeInTheDocument();
    expect(screen.getByText("Maintenance")).toBeInTheDocument();
    expect(screen.getByText("Alex Smith")).toBeInTheDocument();
  });

  it("renders contact fields when present", () => {
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {
          retrieve_ticket: {
            data: {
              primary_contact_name: "Jane Doe",
              primary_contact_email: "jane@example.com",
            },
          },
        },
      },
    } as unknown as Partial<DisconnectOrder>);
    render(<OrderDetailModal order={order} onClose={jest.fn()} />);
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("jane@example.com")).toBeInTheDocument();
  });

  it("renders array fields as individual chips", () => {
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {
          retrieve_ticket: {
            data: {
              related_circuits: ["CID-1", "CID-2"],
            },
          },
        },
      },
    } as unknown as Partial<DisconnectOrder>);
    render(<OrderDetailModal order={order} onClose={jest.fn()} />);
    expect(screen.getByText("CID-1")).toBeInTheDocument();
    expect(screen.getByText("CID-2")).toBeInTheDocument();
  });

  it("renders nested object fields under their own section", () => {
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {
          retrieve_ticket: {
            data: {
              billing_summary: { amount: "100", currency: "USD" },
            },
          },
        },
      },
    } as unknown as Partial<DisconnectOrder>);
    render(<OrderDetailModal order={order} onClose={jest.fn()} />);
    expect(screen.getByText("Billing Summary")).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
  });

  it("renders remaining scalar fields under 'Additional Details'", () => {
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {
          retrieve_ticket: {
            data: {
              some_extra_flag: true,
            },
          },
        },
      },
    } as unknown as Partial<DisconnectOrder>);
    render(<OrderDetailModal order={order} onClose={jest.fn()} />);
    expect(screen.getByText("Additional Details")).toBeInTheDocument();
    expect(screen.getByText("Yes")).toBeInTheDocument();
  });

  it("renders validation progress and failed nodes", () => {
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {},
        last_validation_progress: { validation_status: "FAILED", checked_at: "2026-01-01" },
        failed_at_nodes: ["validate_dates"],
      },
    } as unknown as Partial<DisconnectOrder>);
    render(<OrderDetailModal order={order} onClose={jest.fn()} />);
    expect(screen.getByText("Validation Progress")).toBeInTheDocument();
    expect(screen.getByText("Dates")).toBeInTheDocument();
  });

  it("renders validation node data, nested values, and DFOC action", () => {
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {
          retrieve_ticket: { data: { ticket_id: "TKT-100" } },
          core_validation: {
            status: "PENDING_DFOC",
            timestamp: "2026-01-01T00:00:00.000Z",
            data: {
              result: "PASSED",
              nested: { code: "CORE-1" },
              values: ["one", { key: "two" }],
            },
          },
          failed_step: {
            status: "failed",
            data: { error_message: "Validation failed" },
          },
        },
      },
    } as unknown as Partial<DisconnectOrder>);

    render(<OrderDetailModal order={order} onClose={jest.fn()} />);

    expect(screen.getByText("Core Validation")).toBeInTheDocument();
    expect(screen.getByText("PASSED")).toBeInTheDocument();
    expect(screen.getByText(/Error Message/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update DFOC" })).toBeInTheDocument();
  });

  it("renders disconnect execution node progress and handles close", () => {
    const onClose = jest.fn();
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {},
        disconnect_details: {
          nodes_progress: {
            disconnect_core: {
              status: "completed",
              timestamp: "2026-01-01",
              data: { result: "PASSED", circuit_id: "CIR-1" },
            },
            disconnect_failed: {
              status: "exception",
              data: { error: "Failed" },
            },
          },
        },
      },
    } as unknown as Partial<DisconnectOrder>);

    render(<OrderDetailModal order={order} onClose={onClose} />);

    expect(screen.getByText("Disconnect Execution")).toBeInTheDocument();
    expect(screen.getByText("Disconnect Core")).toBeInTheDocument();
    expect(screen.getByText("Disconnect Failed")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders all primary contact fields and unavailable values safely", () => {
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {
          retrieve_ticket: {
            data: {
              primary_contact_name: "Jane Doe",
              primary_contact_email: "jane@example.com",
              primary_contact_phone: "555-0100",
              secondary_contact_name: "John Doe",
              secondary_contact_email: "john@example.com",
              secondary_contact_phone: "555-0101",
              blank_value: "N/A",
              false_value: false,
              date_value: "2026-02-03",
            },
          },
        },
      },
    } as unknown as Partial<DisconnectOrder>);

    render(<OrderDetailModal order={order} onClose={jest.fn()} />);

    expect(screen.getByText("Primary Contact")).toBeInTheDocument();
    expect(screen.getByText("Secondary Contact")).toBeInTheDocument();
    expect(screen.getByText("555-0100")).toBeInTheDocument();
    expect(screen.getByText("555-0101")).toBeInTheDocument();
    expect(screen.getByText("No")).toBeInTheDocument();
    expect(screen.getByText("2026-02-03")).toBeInTheDocument();
  });

  it("downloads a scrub report and displays success feedback", async () => {
    const dashboard = require("@disconnect/utils/dashboardAPI").default;
    dashboard.downloadScrubTemplate.mockResolvedValueOnce({
      data: "csv",
      headers: { "content-disposition": 'attachment; filename="scrub.csv"' },
    });
    const createObjectURL = jest.fn(() => "blob:url");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    render(<OrderDetailModal order={makeOrder({ status: "completed" })} onClose={jest.fn()} />);
    fireEvent.click(screen.getByText("Download Scrub Report"));

    expect(await screen.findByText(/downloaded successfully/)).toBeInTheDocument();
    expect(dashboard.downloadScrubTemplate).toHaveBeenCalledWith("TKT-100");
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:url");
    click.mockRestore();
  });

  it("shows scrub download failure feedback", async () => {
    const dashboard = require("@disconnect/utils/dashboardAPI").default;
    dashboard.downloadScrubTemplate.mockRejectedValueOnce(new Error("download failed"));

    render(<OrderDetailModal order={makeOrder({ status: "completed" })} onClose={jest.fn()} />);
    fireEvent.click(screen.getByText("Download Scrub Report"));

    expect(await screen.findByText(/Failed to download scrub template/)).toBeInTheDocument();
  });

  it("starts retry validation after confirmation", () => {
    const runAgent = jest.fn();
    require("@copilotkit/react-core/v2").useCopilotKit.mockReturnValue({ copilotkit: { runAgent } });
    render(<OrderDetailModal order={makeOrder({ status: "exception" })} onClose={jest.fn()} />);

    fireEvent.click(screen.getByText("Start Retry Validation"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(mockAgent.addMessage).toHaveBeenCalledWith(expect.objectContaining({
      id: "msg-1",
      content: "Retry validation for ticket TKT-100",
    }));
    expect(runAgent).toHaveBeenCalledWith({ agent: mockAgent });
  });

  it("updates DFOC after confirmation and shows the result", async () => {
    const dashboard = require("@disconnect/utils/dashboardAPI").default;
    dashboard.updateDfocInfo.mockResolvedValueOnce({ success: true, message: "DFOC updated" });
    const order = makeOrder({
      ticketDetails: {
        last_validation_nodes_result: {
          core_validation: { status: "PENDING_DFOC", data: {} },
        },
      },
    } as unknown as Partial<DisconnectOrder>);

    render(<OrderDetailModal order={order} onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Update DFOC" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(dashboard.updateDfocInfo).toHaveBeenCalledWith({
      ticket_id: "TKT-100",
      dfoc_data: { data: "" },
    }));
  });

  it("processes validation subscription events", () => {
    render(<OrderDetailModal order={makeOrder()} onClose={jest.fn()} />);
    const validationEvents = subscribedCallbacks[0];

    validationEvents.onStepStartedEvent({ event: { stepName: "validate_dates" } });
    validationEvents.onStateSnapshotEvent({ event: {
      rawEvent: {
        data: { output: { validate_dates_result: { status: "PASSED", value: "ok" } } },
      },
      snapshot: {},
    } });
    validationEvents.onStepFinishedEvent({ event: { stepName: "validate_dates" } });

    expect(validationEvents.onStepStartedEvent).toBeDefined();
    expect(validationEvents.onStateSnapshotEvent).toBeDefined();
  });

  it("processes disconnect subscription tool events and finalization", async () => {
    const runAgent = jest.fn();
    require("@copilotkit/react-core/v2").useCopilotKit.mockReturnValue({ copilotkit: { runAgent } });
    const order = makeOrder({ status: "disconnect_pending" });
    render(<OrderDetailModal order={order} onClose={jest.fn()} />);
    const disconnectEvents = subscribedCallbacks[1];

    disconnectEvents.onToolCallStartEvent({ event: { toolCallId: "outer", toolCallName: "agent_disconnect_green_qcc" } });
    disconnectEvents.onStepStartedEvent({ event: { stepName: "disconnect_core" } });
    disconnectEvents.onToolCallStartEvent({ event: { toolCallId: "inner", toolCallName: "create_order" } });
    disconnectEvents.onToolCallResultEvent({ event: { toolCallId: "inner", content: JSON.stringify({ status: "SUCCESS" }) } });
    disconnectEvents.onToolCallEndEvent({ event: { toolCallId: "inner" } });
    disconnectEvents.onToolCallResultEvent({ event: { toolCallId: "outer" } });
    disconnectEvents.onRunFinalized();

    expect(require("@disconnect/utils/dashboardAPI").default.getTicketDetails).toHaveBeenCalledWith("TKT-100");
  });
});
