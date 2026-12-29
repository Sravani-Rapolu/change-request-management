import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

jest.mock("../WorkflowStreamingLoader.css", () => ({}), { virtual: true });

const mockStoreState = {
  setValidatingTicketId: jest.fn(),
  saveCompletedWorkflowSnapshot: jest.fn(),
  toolPipelines: [] as { toolName: string; steps: { id: string; label: string; status: string }[] }[],
  validatingTicketId: null as string | null,
  completedWorkflowSnapshots: {} as Record<string, { steps: unknown[]; ticketId: string | null }>,
  submittedFeedbackTicketIds: [] as string[],
};

jest.mock("@disconnect/store", () => ({
  useAppStore: Object.assign(
    jest.fn((selector: (s: typeof mockStoreState) => unknown) => selector(mockStoreState)),
    { getState: () => mockStoreState }
  ),
}));

import { WorkflowStreamingLoader, WorkflowCompleteCard, WorkflowFeedbackCard } from "../WorkflowStreamingLoader";

describe("WorkflowStreamingLoader", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStoreState.toolPipelines = [];
    mockStoreState.validatingTicketId = null;
    mockStoreState.completedWorkflowSnapshots = {};
  });

  it("renders the in-progress 'Validation Workflow' title with no steps", () => {
    render(<WorkflowStreamingLoader ticketId="TKT-1" />);
    expect(screen.getByText(/Validation Workflow/)).toBeInTheDocument();
  });

  it("renders live pipeline steps from the store while running", () => {
    mockStoreState.toolPipelines = [
      { toolName: "agent_validation_1", steps: [{ id: "s1", label: "Validate Dates", status: "processing" }] },
    ];
    render(<WorkflowStreamingLoader ticketId="TKT-1" />);
    expect(screen.getByText("Validate Dates")).toBeInTheDocument();
    expect(screen.getByText("Running")).toBeInTheDocument();
  });

  it("shows 'Disconnect Workflow' title for the disconnect tool prefix", () => {
    render(<WorkflowStreamingLoader toolPrefix="agent_disconnect" />);
    expect(screen.getByText(/Disconnect Workflow/)).toBeInTheDocument();
  });

  it("shows 'Validation Complete' when isComplete with no failures", () => {
    render(<WorkflowStreamingLoader isComplete ticketId="TKT-1" result="Node 1: Validate Dates\nStatus: Passed" />);
    expect(screen.getByText(/Validation Complete/)).toBeInTheDocument();
  });

  it("shows 'Validation Failed' and failed count when a step failed", () => {
    render(
      <WorkflowStreamingLoader
        isComplete
        ticketId="TKT-1"
        result={"Node 1: Validate Dates\nStatus: Passed\n\nNode 2: Check BSD\nStatus: Failed"}
      />
    );
    expect(screen.getByText(/Validation Failed/)).toBeInTheDocument();
    expect(screen.getByText("1 failed")).toBeInTheDocument();
  });

  it("saves a completed workflow snapshot once for a given toolCallId", () => {
    mockStoreState.toolPipelines = [
      { toolName: "agent_validation_1", steps: [{ id: "s1", label: "Validate Dates", status: "completed" }] },
    ];
    render(<WorkflowStreamingLoader isComplete toolCallId="call-1" ticketId="TKT-1" />);
    expect(mockStoreState.saveCompletedWorkflowSnapshot).toHaveBeenCalledWith(
      "call-1",
      expect.objectContaining({ ticketId: "TKT-1" })
    );
  });

  it("does not re-save a snapshot if one already exists for the toolCallId", () => {
    mockStoreState.completedWorkflowSnapshots = { "call-2": { steps: [], ticketId: "TKT-2" } };
    render(<WorkflowStreamingLoader isComplete toolCallId="call-2" ticketId="TKT-2" />);
    expect(mockStoreState.saveCompletedWorkflowSnapshot).not.toHaveBeenCalled();
  });
});

describe("WorkflowCompleteCard", () => {
  it("renders a completed WorkflowStreamingLoader", () => {
    render(<WorkflowCompleteCard />);
    expect(screen.getByText(/Validation Complete/)).toBeInTheDocument();
  });
});

describe("WorkflowFeedbackCard", () => {
  it("shows the feedback prompt with thumbs up/down buttons when not submitted", () => {
    const onThumbsUp = jest.fn();
    const onThumbsDown = jest.fn();
    render(
      <WorkflowFeedbackCard
        completedTicketId="TKT-1"
        messageId="msg-1"
        onThumbsUp={onThumbsUp}
        onThumbsDown={onThumbsDown}
      />
    );
    fireEvent.click(screen.getByLabelText("Give thumbs up feedback"));
    expect(onThumbsUp).toHaveBeenCalledWith("TKT-1");
    fireEvent.click(screen.getByLabelText("Give thumbs down feedback"));
    expect(onThumbsDown).toHaveBeenCalledWith("TKT-1");
  });

  it("shows the thank-you state when feedback was already submitted", () => {
    mockStoreState.submittedFeedbackTicketIds = ["TKT-1::msg-1"];
    render(
      <WorkflowFeedbackCard
        completedTicketId="TKT-1"
        messageId="msg-1"
        onThumbsUp={jest.fn()}
        onThumbsDown={jest.fn()}
      />
    );
    expect(screen.getByText("Feedback submitted. Thank you.")).toBeInTheDocument();
  });
});
