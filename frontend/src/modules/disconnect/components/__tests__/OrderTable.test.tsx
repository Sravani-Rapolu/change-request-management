import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { DisconnectOrder } from "@disconnect/types";
import OrderTable from "../OrderTable";

let mockRole = "admin";

jest.mock("@disconnect/hooks/useIsAdmin", () => ({
  useCheckRole: () => ({ role: mockRole }),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getAssignableUsers: jest.fn().mockResolvedValue([]),
    assignTicket: jest.fn(),
    assignTickets: jest.fn(),
    releaseTicket: jest.fn(),
    downloadScrubTemplate: jest.fn(),
    downloadTickets: jest.fn(),
  },
}));

jest.mock("../ConfirmationModal", () => ({ onConfirm }: { onConfirm: () => void }) => (
  <button onClick={onConfirm}>Confirm assignment</button>
));

function makeOrder(overrides: Partial<DisconnectOrder> = {}): DisconnectOrder {
  const id = overrides.id ?? "TKT-1";
  return {
    id,
    ticket_id: id,
    circuitId: "CIR-1",
    circuit_type: "Dark_Fiber",
    customer_name: "Acme Corp",
    customerAccountId: "ACC-1",
    orderDate: "2026-01-01",
    requestedDisconnectDate: "2026-02-01",
    updated_at: "2026-02-01T10:00:00Z",
    status: "pending_approval",
    ticket_status: "pending_approval",
    priority: "high",
    severity: "high",
    queue: "approval",
    location: { aEnd: "A", zEnd: "Z" },
    validations: [],
    notes: [],
    systemReferences: {},
    createdBy: "tester",
    updatedAt: "2026-02-01T10:00:00Z",
    ...overrides,
  };
}

describe("OrderTable", () => {
  const createObjectURL = jest.fn(() => "blob:ticket-records");
  const revokeObjectURL = jest.fn();
  const anchorClick = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockRole = "admin";
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    anchorClick.mockClear();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(anchorClick);
    sessionStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("enables disconnect initiation for SDP", () => {
    sessionStorage.setItem("selectedOrderingSystem", "SDP");

    render(
      <OrderTable
        orders={[makeOrder({ status: "awaiting_approval", ticket_status: "awaiting_approval" })]}
        onSelectOrder={jest.fn()}
        onApprove={jest.fn()}
        showActions
      />
    );

    expect(screen.getByRole("button", { name: "Initiate Disconnect Order" })).toBeEnabled();
  });

  it("disables disconnect initiation outside SDP", () => {
    sessionStorage.setItem("selectedOrderingSystem", "SWIFT");

    render(
      <OrderTable
        orders={[makeOrder({ status: "awaiting_approval", ticket_status: "awaiting_approval" })]}
        onSelectOrder={jest.fn()}
        onApprove={jest.fn()}
        showActions
      />
    );

    expect(screen.getByRole("button", { name: "This feature is currently available for SDP only." })).toBeDisabled();
  });

  it("searches tickets by status and current assignee", async () => {
    render(
      <OrderTable
        orders={[
          makeOrder({ id: "TKT-1", assignee_full_name: "Alice Admin" }),
          makeOrder({ id: "TKT-2", ticket_status: "completed", status: "completed", assignee_full_name: "Bob User" }),
        ]}
        onSelectOrder={jest.fn()}
        showUserID
      />
    );

    const search = screen.getByPlaceholderText("Search by Order ID, Circuit ID, or Customer...");
    fireEvent.change(search, { target: { value: "completed" } });

    await waitFor(() => {
      expect(screen.queryByText("TKT-1")).not.toBeInTheDocument();
      expect(screen.getByText("TKT-2")).toBeInTheDocument();
    });

    fireEvent.change(search, { target: { value: "alice admin" } });

    await waitFor(() => {
      expect(screen.getByText("TKT-1")).toBeInTheDocument();
      expect(screen.queryByText("TKT-2")).not.toBeInTheDocument();
    });
  });

  it("filters by unique assignees present in the loaded table data", () => {
    render(
      <OrderTable
        orders={[
          makeOrder({ id: "TKT-1", assignee_full_name: "Alice Admin" }),
          makeOrder({ id: "TKT-2", assignee_full_name: "Bob User" }),
          makeOrder({ id: "TKT-3", assignee_full_name: "Alice Admin" }),
          makeOrder({ id: "TKT-4" }),
        ]}
        onSelectOrder={jest.fn()}
        showUserID
      />
    );

    fireEvent.click(screen.getByLabelText("Filter current assignee"));

    expect(screen.getByLabelText("Alice Admin")).toBeInTheDocument();
    expect(screen.getByLabelText("Bob User")).toBeInTheDocument();
    expect(screen.getByLabelText("Unassigned")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Alice Admin")).toHaveLength(1);

    fireEvent.click(screen.getByLabelText("Alice Admin"));

    expect(screen.getByText("TKT-1")).toBeInTheDocument();
    expect(screen.getByText("TKT-3")).toBeInTheDocument();
    expect(screen.queryByText("TKT-2")).not.toBeInTheDocument();
    expect(screen.queryByText("TKT-4")).not.toBeInTheDocument();
  });

  it("closes the assignee filter when clicking outside the column", () => {
    render(<OrderTable orders={[makeOrder({ assignee_full_name: "Alice Admin" })]} onSelectOrder={jest.fn()} showUserID />);

    fireEvent.click(screen.getByLabelText("Filter current assignee"));
    expect(screen.getByLabelText("Search assignees")).toBeInTheDocument();

    fireEvent.mouseDown(document.body);

    expect(screen.queryByLabelText("Search assignees")).not.toBeInTheDocument();
  });

  it("shows the assignee column filter only to admins", () => {
    mockRole = "user";
    render(<OrderTable orders={[makeOrder({ assignee_full_name: "Alice Admin" })]} onSelectOrder={jest.fn()} showUserID />);

    expect(screen.queryByLabelText("Filter current assignee")).not.toBeInTheDocument();
  });

  it("refreshes data after assigning a ticket", async () => {
    const dashboardAPI = require("@disconnect/utils/dashboardAPI").default;
    dashboardAPI.getAssignableUsers.mockResolvedValue([
      { id: "user-1", name: "Alice Admin", email: "alice@example.com" },
    ]);
    dashboardAPI.assignTicket.mockResolvedValue(undefined);
    const onRefresh = jest.fn().mockResolvedValue(undefined);

    render(<OrderTable orders={[makeOrder()]} onSelectOrder={jest.fn()} showUserID onRefresh={onRefresh} />);

    const assignmentSelect = await screen.findByRole("combobox", { name: "Assign ticket to user" });
    fireEvent.change(assignmentSelect, { target: { value: "user-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm assignment" }));

    await waitFor(() => {
      expect(dashboardAPI.assignTicket).toHaveBeenCalledWith("TKT-1", "user-1");
      expect(onRefresh).toHaveBeenCalledTimes(1);
    });
  });

  it("disables individual assignment only while multiple tickets are selected", async () => {
    const dashboardAPI = require("@disconnect/utils/dashboardAPI").default;
    dashboardAPI.getAssignableUsers.mockResolvedValue([
      { id: "user-1", name: "Alice Admin", email: "alice@example.com" },
    ]);

    render(
      <OrderTable
        orders={[makeOrder({ id: "TKT-1" }), makeOrder({ id: "TKT-2" })]}
        onSelectOrder={jest.fn()}
        showUserID
      />
    );

    const dropdowns = await screen.findAllByRole("combobox", { name: "Assign ticket to user" });
    dropdowns.forEach((dropdown) => expect(dropdown).toBeEnabled());
    expect(screen.queryByRole("combobox", { name: "Assign selected tickets to user" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Select ticket TKT-1"));
    dropdowns.forEach((dropdown) => expect(dropdown).toBeEnabled());
    expect(screen.getByText("Bulk Assign To")).toBeVisible();
    expect(screen.getByText("Bulk Assign To").closest("label")).toContainElement(
      screen.getByRole("combobox", { name: "Assign selected tickets to user" })
    );

    fireEvent.click(screen.getByLabelText("Select ticket TKT-2"));
    dropdowns.forEach((dropdown) => expect(dropdown).toBeDisabled());
    await waitFor(() => {
      expect(screen.getByRole("combobox", { name: "Assign selected tickets to user" })).toBeEnabled();
    });

    fireEvent.click(screen.getByLabelText("Select ticket TKT-2"));
    dropdowns.forEach((dropdown) => expect(dropdown).toBeEnabled());

    fireEvent.click(screen.getByLabelText("Select all tickets on this page"));
    dropdowns.forEach((dropdown) => expect(dropdown).toBeDisabled());

    fireEvent.click(screen.getByLabelText("Select all tickets on this page"));
    dropdowns.forEach((dropdown) => expect(dropdown).toBeEnabled());
    expect(screen.queryByRole("combobox", { name: "Assign selected tickets to user" })).not.toBeInTheDocument();
  });

  it("assigns selected tickets in one request and refreshes once", async () => {
    const dashboardAPI = require("@disconnect/utils/dashboardAPI").default;
    dashboardAPI.getAssignableUsers.mockResolvedValue([
      { id: "user-1", name: "Alice Admin", email: "alice@example.com" },
    ]);
    dashboardAPI.assignTickets.mockResolvedValue(undefined);
    const onRefresh = jest.fn().mockResolvedValue(undefined);

    render(
      <OrderTable
        orders={[makeOrder({ id: "TKT-1" }), makeOrder({ id: "TKT-2" })]}
        onSelectOrder={jest.fn()}
        showUserID
        onRefresh={onRefresh}
      />
    );

    fireEvent.click(screen.getByLabelText("Select all tickets on this page"));
    fireEvent.change(await screen.findByRole("combobox", { name: "Assign selected tickets to user" }), {
      target: { value: "user-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm assignment" }));

    await waitFor(() => {
      expect(dashboardAPI.assignTickets).toHaveBeenCalledTimes(1);
      expect(dashboardAPI.assignTickets).toHaveBeenCalledWith(["TKT-1", "TKT-2"], "user-1");
      expect(dashboardAPI.assignTicket).not.toHaveBeenCalled();
      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Assigned 2 tickets to Alice Admin.")).toBeInTheDocument();
      expect(screen.getAllByRole("combobox", { name: "Assign ticket to user" })).toHaveLength(2);
      screen.getAllByRole("combobox", { name: "Assign ticket to user" }).forEach((dropdown) => {
        expect(dropdown).toHaveValue("user-1");
      });
    });
  });

  it("downloads table records as a CSV", async () => {
    const dashboardAPI = require("@disconnect/utils/dashboardAPI").default;
    dashboardAPI.downloadTickets.mockResolvedValue({
      data: "ticket_id,customer\nTKT-1,Acme Corp\n",
      headers: { "content-disposition": "attachment; filename=tickets-export.csv" },
    });

    render(<OrderTable orders={[makeOrder()]} onSelectOrder={jest.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /download csv/i }));

    await waitFor(() => {
      expect(dashboardAPI.downloadTickets).toHaveBeenCalledTimes(1);
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(anchorClick).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:ticket-records");
      expect(screen.getByText("Ticket records downloaded successfully.")).toBeInTheDocument();
    });
  });
});