import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ReasonConfigPanel from "../ReasonConfigPanel";

const getTransitionDestinations = jest.fn();
const getTransitionReasons = jest.fn();
const createTransitionReason = jest.fn();
const updateTransitionReason = jest.fn();
const deleteTransitionReason = jest.fn();

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    getTransitionDestinations: (...args: unknown[]) => getTransitionDestinations(...args),
    getTransitionReasons: (...args: unknown[]) => getTransitionReasons(...args),
    createTransitionReason: (...args: unknown[]) => createTransitionReason(...args),
    updateTransitionReason: (...args: unknown[]) => updateTransitionReason(...args),
    deleteTransitionReason: (...args: unknown[]) => deleteTransitionReason(...args),
  },
}));

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ReasonConfigPanel />
    </QueryClientProvider>,
  );
}

describe("ReasonConfigPanel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getTransitionDestinations.mockResolvedValue(["hold", "rejected", "completed"]);
    getTransitionReasons.mockResolvedValue(["Billing hold", "Awaiting customer"]);
    createTransitionReason.mockResolvedValue({ success: true });
    updateTransitionReason.mockResolvedValue({ success: true });
    deleteTransitionReason.mockResolvedValue({ success: true });
  });

  it("lists reasons for the default hold destination", async () => {
    renderPanel();

    expect(await screen.findByText("Billing hold")).toBeInTheDocument();
    expect(getTransitionReasons).toHaveBeenCalledWith("hold");
  });

  it("exposes hold, rejected, and completed destinations", async () => {
    renderPanel();
    await screen.findByText("Billing hold");

    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getByRole("tab", { name: /Completed/ })).toBeInTheDocument();
    expect(getTransitionDestinations).toHaveBeenCalledTimes(1);
  });

  it("only renders returned destinations and uses the first as the default", async () => {
    getTransitionDestinations.mockResolvedValue(["completed"]);
    renderPanel();

    await screen.findByText("Billing hold");
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(screen.queryByRole("tab", { name: /On Hold/ })).not.toBeInTheDocument();
    expect(getTransitionReasons).toHaveBeenCalledWith("completed");
  });

  it("supports new backend destinations for listing and reason mutations", async () => {
    getTransitionDestinations.mockResolvedValue(["pending_review"]);
    renderPanel();

    await screen.findByText("Billing hold");
    expect(screen.getByRole("tab", { name: /Pending Review/ })).toBeInTheDocument();
    expect(getTransitionReasons).toHaveBeenCalledWith("pending_review");
    fireEvent.change(screen.getByPlaceholderText(/Awaiting customer confirmation/), {
      target: { value: "Review required" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add reason/ }));
    await waitFor(() =>
      expect(createTransitionReason).toHaveBeenCalledWith("pending_review", "Review required"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit Billing hold" }));
    fireEvent.change(screen.getByLabelText("Edit reason Billing hold"), {
      target: { value: "Revised review" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save/ }));
    await waitFor(() =>
      expect(updateTransitionReason).toHaveBeenCalledWith(
        "pending_review", "Billing hold", "Revised review",
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete Billing hold" }));
    fireEvent.click(screen.getByRole("button", { name: /^Delete$/ }));
    await waitFor(() =>
      expect(deleteTransitionReason).toHaveBeenCalledWith("pending_review", "Billing hold"),
    );
  });

  it("refreshes destinations and resets forms when the selected destination is removed", async () => {
    renderPanel();
    await screen.findByText("Billing hold");
    fireEvent.change(screen.getByPlaceholderText(/Awaiting customer confirmation/), {
      target: { value: "Unsaved hold reason" },
    });
    getTransitionDestinations.mockResolvedValue(["rejected", "pending_review"]);
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));

    await waitFor(() => {
      expect(screen.queryByRole("tab", { name: /On Hold/ })).not.toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /Rejected/ })).toHaveAttribute("aria-selected", "true");
    });
    expect(screen.getByRole("tab", { name: /Pending Review/ })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Awaiting customer confirmation/)).toHaveValue("");
    await waitFor(() => expect(getTransitionReasons).toHaveBeenCalledWith("rejected"));
  });

  it("preserves the selection when refreshing adds another destination", async () => {
    renderPanel();
    await screen.findByText("Billing hold");
    fireEvent.click(screen.getByRole("tab", { name: /Completed/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Refresh/ })).toBeEnabled());
    getTransitionDestinations.mockResolvedValue(["hold", "completed", "pending_review"]);
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));

    await screen.findByRole("tab", { name: /Pending Review/ });
    expect(screen.getByRole("tab", { name: /Completed/ })).toHaveAttribute("aria-selected", "true");
  });

  it("shows loading without static tabs or fetching reasons", () => {
    getTransitionDestinations.mockReturnValue(new Promise(() => {}));
    renderPanel();

    expect(screen.getByRole("status")).toHaveTextContent("Loading status destinations");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(getTransitionReasons).not.toHaveBeenCalled();
  });

  it("reloads backend destinations when the window regains focus", async () => {
    renderPanel();
    await screen.findByText("Billing hold");
    getTransitionDestinations.mockResolvedValue(["completed", "pending_review"]);

    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await screen.findByRole("tab", { name: /Pending Review/ });
    expect(screen.queryByRole("tab", { name: /On Hold/ })).not.toBeInTheDocument();
    act(() => focusManager.setFocused(undefined));
  });

  it("removes reason management when refresh returns no destinations", async () => {
    renderPanel();
    await screen.findByText("Billing hold");
    getTransitionDestinations.mockResolvedValue([]);
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));

    await screen.findByText("No status destinations are configured.");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add reason/ })).not.toBeInTheDocument();
  });

  it("does not offer reason management for an empty destinations list", async () => {
    getTransitionDestinations.mockResolvedValue([]);
    renderPanel();

    expect(await screen.findByText("No status destinations are configured.")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add reason/ })).not.toBeInTheDocument();
    expect(getTransitionReasons).not.toHaveBeenCalled();
  });

  it("surfaces destination errors and supports retry without static fallback", async () => {
    getTransitionDestinations.mockRejectedValueOnce(new Error("Destinations unavailable"));
    renderPanel();

    expect(await screen.findByText("Destinations unavailable", { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(getTransitionReasons).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByRole("tab", { name: /On Hold/ })).toBeInTheDocument();
  });

  it.each(["rejected", "completed"])("loads reasons for %s", async (destination) => {
    renderPanel();
    await screen.findByText("Billing hold");

    fireEvent.click(screen.getByRole("tab", { name: new RegExp(destination, "i") }));

    await waitFor(() => expect(getTransitionReasons).toHaveBeenCalledWith(destination));
  });

  it.each(["hold", "rejected", "completed"])("creates a %s reason", async (destination) => {
    renderPanel();
    await screen.findByText("Billing hold");
    fireEvent.click(screen.getByRole("tab", {
      name: new RegExp(destination === "hold" ? "On Hold" : destination, "i"),
    }));
    await waitFor(() => expect(getTransitionReasons).toHaveBeenCalledWith(destination));

    fireEvent.change(screen.getByPlaceholderText(/Awaiting customer confirmation/), {
      target: { value: "Pending survey" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add reason/ }));

    await waitFor(() =>
      expect(createTransitionReason).toHaveBeenCalledWith(destination, "Pending survey"),
    );
  });

  it("blocks duplicate reasons before calling the API", async () => {
    renderPanel();
    await screen.findByText("Billing hold");

    fireEvent.change(screen.getByPlaceholderText(/Awaiting customer confirmation/), {
      target: { value: "billing hold" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add reason/ }));

    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
    expect(createTransitionReason).not.toHaveBeenCalled();
  });

  it.each(["hold", "rejected", "completed"])("renames a %s reason", async (destination) => {
    renderPanel();
    await screen.findByText("Billing hold");
    fireEvent.click(screen.getByRole("tab", {
      name: new RegExp(destination === "hold" ? "On Hold" : destination, "i"),
    }));
    await screen.findByRole("button", { name: "Edit Billing hold" });

    fireEvent.click(screen.getByRole("button", { name: "Edit Billing hold" }));
    fireEvent.change(screen.getByLabelText("Edit reason Billing hold"), {
      target: { value: "Billing hold - revised" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() =>
      expect(updateTransitionReason).toHaveBeenCalledWith(
        destination,
        "Billing hold",
        "Billing hold - revised",
      ),
    );
  });

  it.each(["hold", "rejected", "completed"])("deletes a %s reason after confirmation", async (destination) => {
    renderPanel();
    await screen.findByText("Billing hold");
    fireEvent.click(screen.getByRole("tab", {
      name: new RegExp(destination === "hold" ? "On Hold" : destination, "i"),
    }));
    await screen.findByRole("button", { name: "Delete Billing hold" });

    fireEvent.click(screen.getByRole("button", { name: "Delete Billing hold" }));
    fireEvent.click(screen.getByRole("button", { name: /^Delete$/ }));

    await waitFor(() =>
      expect(deleteTransitionReason).toHaveBeenCalledWith(destination, "Billing hold"),
    );
  });

  it("surfaces a duplicate error returned by the API", async () => {
    createTransitionReason.mockRejectedValue({ response: { status: 409 } });
    renderPanel();
    await screen.findByText("Billing hold");

    fireEvent.change(screen.getByPlaceholderText(/Awaiting customer confirmation/), {
      target: { value: "Brand new reason" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add reason/ }));

    expect(await screen.findByText(/already exists for this status/i)).toBeInTheDocument();
  });
});
