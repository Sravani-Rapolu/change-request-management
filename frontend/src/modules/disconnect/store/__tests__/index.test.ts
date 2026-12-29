import { useAppStore } from "../index";
import type { DisconnectOrder } from "@disconnect/types";

const resetStore = () => {
  useAppStore.setState({
    currentUser: null,
    orders: [],
    selectedOrder: null,
    activityLog: [],
    sidebarOpen: true,
    activeQueue: "all",
    toolPipelines: [],
    pipelineGeneration: 0,
    pipelineSteps: [],
    pipelineToolName: null,
    pipelineVisible: true,
    validatingTicketId: null,
    coreStageFailedTicketId: null,
    completedWorkflowSnapshots: {},
    isLoading: false,
    submittedFeedbackTicketIds: [],
    copilotSessionKey: 0,
    streamErrorActive: false,
    streamErrorMessage: null,
  });
};

function makeOrder(overrides: Partial<DisconnectOrder> = {}): DisconnectOrder {
  return {
    id: "TKT-1",
    status: "in_progress",
    queue: "exception",
    ...overrides,
  } as DisconnectOrder;
}

describe("useAppStore auth", () => {
  beforeEach(resetStore);

  it("login sets currentUser based on role", () => {
    useAppStore.getState().login("admin");
    expect(useAppStore.getState().currentUser?.role).toBe("admin");
    expect(useAppStore.getState().currentUser?.team).toBe("Operations");
  });

  it("logout clears currentUser", () => {
    useAppStore.getState().login("order-entry");
    useAppStore.getState().logout();
    expect(useAppStore.getState().currentUser).toBeNull();
  });

  it("setCurrentUser sets the user directly", () => {
    const user = { id: "u1", name: "Test", email: "t@x.com", role: "admin", team: "Ops", avatar: "T" } as any;
    useAppStore.getState().setCurrentUser(user);
    expect(useAppStore.getState().currentUser).toEqual(user);
  });
});

describe("useAppStore orders", () => {
  beforeEach(resetStore);

  it("setSelectedOrder updates selectedOrder", () => {
    const order = makeOrder();
    useAppStore.getState().setSelectedOrder(order);
    expect(useAppStore.getState().selectedOrder).toEqual(order);
  });

  it("getOrdersByQueue filters by queue", () => {
    useAppStore.setState({ orders: [makeOrder({ id: "a", queue: "exception" }), makeOrder({ id: "b", queue: "completed" })] });
    expect(useAppStore.getState().getOrdersByQueue("exception" as any)).toHaveLength(1);
  });

  it("updateOrderStatus merges updates into the matching order", () => {
    useAppStore.setState({ orders: [makeOrder({ id: "a" })] });
    useAppStore.getState().updateOrderStatus("a", { status: "completed" as any });
    expect(useAppStore.getState().orders[0].status).toBe("completed");
  });

  it("approveOrder sets status=approved and queue=completed", () => {
    useAppStore.setState({ orders: [makeOrder({ id: "a" })] });
    useAppStore.getState().approveOrder("a");
    const order = useAppStore.getState().orders[0];
    expect(order.status).toBe("approved");
    expect(order.queue).toBe("completed");
  });

  it("rejectOrder sets status=rejected and queue=exception", () => {
    useAppStore.setState({ orders: [makeOrder({ id: "a", queue: "completed" })] });
    useAppStore.getState().rejectOrder("a");
    const order = useAppStore.getState().orders[0];
    expect(order.status).toBe("rejected");
    expect(order.queue).toBe("exception");
  });

  it("retryValidation is a no-op", () => {
    expect(() => useAppStore.getState().retryValidation("a")).not.toThrow();
  });
});

describe("useAppStore activity/ui", () => {
  beforeEach(() => {
    resetStore();
    (global.fetch as any) = jest.fn();
  });

  it("loadActivityData sets activityLog on success", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => [{ id: 1 }] });
    await useAppStore.getState().loadActivityData();
    expect(useAppStore.getState().activityLog).toEqual([{ id: 1 }]);
  });

  it("loadActivityData logs an error when fetch throws", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    (global.fetch as jest.Mock).mockRejectedValue(new Error("network down"));
    await useAppStore.getState().loadActivityData();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("toggleSidebar flips sidebarOpen", () => {
    const initial = useAppStore.getState().sidebarOpen;
    useAppStore.getState().toggleSidebar();
    expect(useAppStore.getState().sidebarOpen).toBe(!initial);
  });

  it("setActiveQueue updates activeQueue", () => {
    useAppStore.getState().setActiveQueue("completed" as any);
    expect(useAppStore.getState().activeQueue).toBe("completed");
  });
});

describe("useAppStore pipelines", () => {
  beforeEach(resetStore);

  it("addToolPipeline adds a new pipeline without duplicates", () => {
    useAppStore.getState().addToolPipeline("agent_validation_1");
    useAppStore.getState().addToolPipeline("agent_validation_1");
    expect(useAppStore.getState().toolPipelines).toHaveLength(1);
  });

  it("appendToolPipelineStep creates the pipeline if missing, then appends steps without duplicates", () => {
    const step = { id: "s1", label: "Step 1", status: "waiting" as const };
    useAppStore.getState().appendToolPipelineStep("agent_validation_1", step);
    useAppStore.getState().appendToolPipelineStep("agent_validation_1", step);
    expect(useAppStore.getState().toolPipelines[0].steps).toHaveLength(1);
  });

  it("updateToolPipelineStep updates status/data/timestamp for a matching step", () => {
    useAppStore.getState().appendToolPipelineStep("agent_validation_1", { id: "s1", label: "Step 1", status: "waiting" });
    useAppStore.getState().updateToolPipelineStep("agent_validation_1", "s1", "completed", { data: { a: 1 } });
    const step = useAppStore.getState().toolPipelines[0].steps[0];
    expect(step.status).toBe("completed");
    expect(step.data).toEqual({ a: 1 });
  });

  it("setPipelineSteps / updatePipelineStep update pipelineSteps", () => {
    useAppStore.getState().setPipelineSteps([{ id: "a", label: "A", status: "waiting" }]);
    useAppStore.getState().updatePipelineStep("a", "completed");
    expect(useAppStore.getState().pipelineSteps[0].status).toBe("completed");
  });

  it("resetPipeline clears pipelineToolName and resets pipelineSteps", () => {
    useAppStore.setState({ pipelineToolName: "x", pipelineSteps: [{ id: "a", label: "A", status: "completed" }] });
    useAppStore.getState().resetPipeline();
    expect(useAppStore.getState().pipelineToolName).toBeNull();
  });

  it("resetAllPipelines clears pipelines and increments generation", () => {
    useAppStore.getState().addToolPipeline("agent_validation_1");
    const genBefore = useAppStore.getState().pipelineGeneration;
    useAppStore.getState().resetAllPipelines();
    expect(useAppStore.getState().toolPipelines).toEqual([]);
    expect(useAppStore.getState().pipelineGeneration).toBe(genBefore + 1);
    expect(useAppStore.getState().pipelineVisible).toBe(false);
  });

  it("setPipelineToolName/setPipelineVisible/setValidatingTicketId/setCoreStageFailedTicketId update state", () => {
    useAppStore.getState().setPipelineToolName("tool-1");
    useAppStore.getState().setPipelineVisible(false);
    useAppStore.getState().setValidatingTicketId("TKT-1");
    useAppStore.getState().setCoreStageFailedTicketId("TKT-2");
    const state = useAppStore.getState();
    expect(state.pipelineToolName).toBe("tool-1");
    expect(state.pipelineVisible).toBe(false);
    expect(state.validatingTicketId).toBe("TKT-1");
    expect(state.coreStageFailedTicketId).toBe("TKT-2");
  });

  it("saveCompletedWorkflowSnapshot stores a snapshot once per toolCallId", () => {
    useAppStore.getState().saveCompletedWorkflowSnapshot("call-1", { steps: [], ticketId: "TKT-1" });
    useAppStore.getState().saveCompletedWorkflowSnapshot("call-1", { steps: [{ id: "x", label: "X", status: "completed" }], ticketId: "TKT-2" });
    expect(useAppStore.getState().completedWorkflowSnapshots["call-1"].ticketId).toBe("TKT-1");
  });

  it("saveCompletedWorkflowSnapshot ignores empty toolCallId", () => {
    useAppStore.getState().saveCompletedWorkflowSnapshot("", { steps: [], ticketId: null });
    expect(useAppStore.getState().completedWorkflowSnapshots).toEqual({});
  });
});

describe("useAppStore misc", () => {
  beforeEach(resetStore);

  it("setLoading toggles isLoading", () => {
    useAppStore.getState().setLoading(true);
    expect(useAppStore.getState().isLoading).toBe(true);
  });

  it("addSubmittedFeedbackTicketId dedupes ids", () => {
    useAppStore.getState().addSubmittedFeedbackTicketId("TKT-1");
    useAppStore.getState().addSubmittedFeedbackTicketId("TKT-1");
    expect(useAppStore.getState().submittedFeedbackTicketIds).toEqual(["TKT-1"]);
  });

  it("clearSubmittedFeedbackTicketIds empties the list", () => {
    useAppStore.getState().addSubmittedFeedbackTicketId("TKT-1");
    useAppStore.getState().clearSubmittedFeedbackTicketIds();
    expect(useAppStore.getState().submittedFeedbackTicketIds).toEqual([]);
  });

  it("incrementCopilotSessionKey increments the counter", () => {
    useAppStore.getState().incrementCopilotSessionKey();
    expect(useAppStore.getState().copilotSessionKey).toBe(1);
  });

  it("setStreamErrorActive sets/clears the message accordingly", () => {
    useAppStore.getState().setStreamErrorActive(true, "boom");
    expect(useAppStore.getState().streamErrorMessage).toBe("boom");
    useAppStore.getState().setStreamErrorActive(false);
    expect(useAppStore.getState().streamErrorMessage).toBeNull();
  });
});
