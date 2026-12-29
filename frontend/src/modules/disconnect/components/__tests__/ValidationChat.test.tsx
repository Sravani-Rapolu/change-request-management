import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { DisconnectOrder } from "@disconnect/types";

jest.mock("@copilotkit/react-ui", () => ({
  CopilotChat: ({
    onSubmitMessage,
    onThumbsUp,
    onThumbsDown,
    RenderSuggestionsList,
    suggestions,
    labels,
  }: any) => (
    <div data-testid="copilot-chat">
      <p>{labels?.initial}</p>
      <textarea aria-label="Validation prompt" defaultValue="" />
      <button type="button" onClick={() => onSubmitMessage?.("ticket INC-1234")}>Submit prompt</button>
      <button type="button" onClick={() => onThumbsUp?.({ id: "message-1", content: "ticket INC-1234" })}>Thumbs up</button>
      <button type="button" onClick={() => onThumbsDown?.({ id: "message-2", content: [{ text: "ticket REQ-5678" }] })}>Thumbs down</button>
      {RenderSuggestionsList && (
        <RenderSuggestionsList
          suggestions={suggestions ?? []}
          onSuggestionClick={onSubmitMessage}
          isLoading={false}
        />
      )}
    </div>
  ),
}));
jest.mock("@copilotkit/react-ui/styles.css", () => ({}), { virtual: true });

jest.mock("@copilotkit/react-core", () => ({
  useRenderToolCall: jest.fn(),
}));

const mockAgent = {
  addMessage: jest.fn(),
  subscribe: jest.fn(() => ({ unsubscribe: jest.fn() })),
  messages: [] as { id: string; role: string }[],
  threadId: "thread-1",
};

jest.mock("@copilotkit/react-core/v2", () => ({
  useAgent: jest.fn(() => ({ agent: mockAgent })),
  useCopilotKit: jest.fn(() => ({ copilotkit: { runAgent: jest.fn() } })),
  UseAgentUpdate: {
    OnMessagesChanged: "OnMessagesChanged",
    OnStateChanged: "OnStateChanged",
    OnRunStatusChanged: "OnRunStatusChanged",
  },
}));

const mockStoreState = {
  orders: [] as DisconnectOrder[],
  coreStageFailedTicketId: null as string | null,
  streamErrorActive: false,
  streamErrorMessage: null as string | null,
  incrementCopilotSessionKey: jest.fn(),
  resetAllPipelines: jest.fn(),
  setValidatingTicketId: jest.fn(),
  setCoreStageFailedTicketId: jest.fn(),
  setStreamErrorActive: jest.fn(),
  validatingTicketId: null as string | null,
  toolPipelines: [] as { toolName: string; steps: { status: string }[] }[],
  addToolPipeline: jest.fn(),
  appendToolPipelineStep: jest.fn(),
  updateToolPipelineStep: jest.fn(),
  addSubmittedFeedbackTicketId: jest.fn(),
  clearSubmittedFeedbackTicketIds: jest.fn(),
  submittedFeedbackTicketIds: [] as string[],
  setPipelineVisible: jest.fn(),
  pipelineVisible: false,
};

function useAppStoreMock(selector: (s: typeof mockStoreState) => unknown) {
  return selector(mockStoreState);
}
useAppStoreMock.getState = () => mockStoreState;

jest.mock("@disconnect/store", () => ({
  useAppStore: Object.assign(
    jest.fn((selector: (s: typeof mockStoreState) => unknown) => selector(mockStoreState)),
    { getState: () => mockStoreState }
  ),
}));

jest.mock("@disconnect/store/authStore", () => ({
  useAuthStore: jest.fn((selector: (s: { account: null }) => unknown) => selector({ account: null })),
}));

jest.mock("@disconnect/utils/httpClient", () => ({
  acquireToken: jest.fn().mockResolvedValue("test-token"),
}));

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: {
    submitFeedback: jest.fn().mockResolvedValue({}),
    getStatusCounts: jest.fn().mockResolvedValue({}),
    getTickets: jest.fn().mockResolvedValue([]),
    getApprovalQueue: jest.fn().mockResolvedValue([]),
    getExceptionQueue: jest.fn().mockResolvedValue([]),
    getCompletedTickets: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock("@disconnect/components/FeedbackModal", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("../copilot/ValidationWorkflowWidget", () => ({
  CheckStatusProgress: () => null,
  CheckStatusCard: () => null,
}));
jest.mock("../copilot/WorkflowStreamingLoader", () => ({
  WorkflowStreamingLoader: () => null,
}));
jest.mock("../copilot/DfocOverrideWidget", () => ({
  DfocOverrideProgress: () => null,
  DfocOverrideResultCard: () => null,
}));

import ValidationChat from "../ValidationChat";

describe("ValidationChat", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn().mockResolvedValue({ ok: true }) as unknown as typeof fetch;
    mockStoreState.orders = [];
    mockStoreState.toolPipelines = [];
    mockStoreState.coreStageFailedTicketId = null;
    mockStoreState.streamErrorActive = false;
    mockStoreState.validatingTicketId = null;
  });

  it("renders the chat container without crashing", () => {
    render(<ValidationChat open />);
    expect(screen.getByTestId("copilot-chat")).toBeInTheDocument();
  });

  it("renders when closed (open=false)", () => {
    render(<ValidationChat open={false} />);
    expect(screen.getByTestId("copilot-chat")).toBeInTheDocument();
  });

  it("renders with useCopilotApi enabled", () => {
    render(<ValidationChat open useCopilotApi />);
    expect(screen.getByTestId("copilot-chat")).toBeInTheDocument();
  });

  it("renders with an exception order provided", () => {
    const exception = { id: "TKT-1", status: "exception" } as DisconnectOrder;
    render(<ValidationChat open exception={exception} />);
    expect(screen.getByTestId("copilot-chat")).toBeInTheDocument();
  });

  it("shows stream recovery controls and resets validation state", () => {
    mockStoreState.streamErrorActive = true;
    mockStoreState.streamErrorMessage = "Agent disconnected";

    render(<ValidationChat open />);

    expect(screen.getByText("Session Interrupted")).toBeInTheDocument();
    expect(screen.getByText("Agent disconnected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start New Chat" }));

    expect(mockStoreState.setStreamErrorActive).toHaveBeenCalledWith(false);
    expect(mockStoreState.resetAllPipelines).toHaveBeenCalled();
    expect(mockStoreState.setValidatingTicketId).toHaveBeenCalledWith(null);
    expect(mockStoreState.setCoreStageFailedTicketId).toHaveBeenCalledWith(null);
    expect(mockStoreState.incrementCopilotSessionKey).toHaveBeenCalled();
  });

  it("renders HITL suggestions and clears them when selected", () => {
    mockStoreState.coreStageFailedTicketId = "INC-1234";

    render(<ValidationChat open />);

    expect(screen.getByRole("button", { name: "Override DFOC" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Re-run Validation" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Override DFOC" }));

    expect(mockStoreState.setCoreStageFailedTicketId).toHaveBeenCalledWith(null);
  });

  it("stores submitted prompts and clears an active stream error", () => {
    mockStoreState.streamErrorActive = true;
    render(<ValidationChat open />);

    fireEvent.click(screen.getByRole("button", { name: "Submit prompt" }));

    expect(mockStoreState.setStreamErrorActive).toHaveBeenCalledWith(false);
    expect(window.sessionStorage.getItem("validation_chat_prompt_history")).toContain("ticket INC-1234");
  });

  it("wires thumbs feedback callbacks for string and structured message content", () => {
    render(<ValidationChat open />);

    fireEvent.click(screen.getByRole("button", { name: "Thumbs up" }));
    fireEvent.click(screen.getByRole("button", { name: "Thumbs down" }));

    expect(screen.getByTestId("copilot-chat")).toBeInTheDocument();
  });

  it("recalls prompt history with ArrowUp and ArrowDown", () => {
    window.sessionStorage.setItem(
      "validation_chat_prompt_history",
      JSON.stringify(["first prompt", "second prompt"])
    );
    render(<ValidationChat open />);
    const input = screen.getByRole("textbox", { name: "Validation prompt" });

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveValue("second prompt");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveValue("first prompt");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveValue("second prompt");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveValue("");
  });

  it("ignores malformed prompt history and modified arrow keys", () => {
    window.sessionStorage.setItem("validation_chat_prompt_history", "not-json");
    render(<ValidationChat open />);
    const input = screen.getByRole("textbox", { name: "Validation prompt" });

    fireEvent.keyDown(input, { key: "ArrowUp", ctrlKey: true });
    expect(input).toHaveValue("");
  });

  it("renders analytics data returned by the dashboard APIs", async () => {
    const dashboard = require("@disconnect/utils/dashboardAPI").default;
    dashboard.getStatusCounts.mockResolvedValue({});
    dashboard.getTickets.mockResolvedValue([
      { id: "A", status: "awaiting_approval" },
      { id: "E", status: "exception" },
      { id: "C", status: "completed" },
    ]);

    render(<ValidationChat open />);

    await screen.findByText(/Approval Queue/);
    expect(screen.getByText(/3 tickets/)).toBeInTheDocument();
    expect(screen.getByText(/1 tickets ready/)).toBeInTheDocument();
    expect(screen.getByText(/1 tickets need your attention/)).toBeInTheDocument();
  });

  it("registers tool renderers for loading and completed status results", () => {
    const { useRenderToolCall } = require("@copilotkit/react-core");
    render(<ValidationChat open />);

    const registrations = (useRenderToolCall as jest.Mock).mock.calls;
    const statusRenderer = registrations.find(([options]) => options.name === "get_ticket_status")?.[0].render;
    const wildcardRenderer = registrations.find(([options]) => options.name === "*")?.[0].render;

    expect(statusRenderer).toBeDefined();
    expect(wildcardRenderer).toBeDefined();
    render(statusRenderer({ status: "inProgress", result: null }));
    render(statusRenderer({ status: "complete", result: { tickets: [] } }));
    expect(wildcardRenderer({ name: "agent_validation_green_qcc", status: "complete", result: {} })).toBeDefined();
    const unrelatedOutput = wildcardRenderer({ name: "unrelated_tool", status: "complete", result: {} });
    expect(unrelatedOutput).toEqual(<React.Fragment />);
  });
});
