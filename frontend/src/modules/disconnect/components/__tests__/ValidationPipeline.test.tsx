import { fireEvent, render, screen } from "@testing-library/react";
import type { PipelineStepState } from "@disconnect/store";
import ValidationPipeline from "../ValidationPipeline";

jest.mock("../TicketStepper", () => ({
  TicketStepper: ({ steps }: { steps: Array<{ label: string }> }) => (
    <div data-testid="ticket-stepper">{steps.map((step) => step.label).join(",")}</div>
  ),
}));

jest.mock("../TicketCard", () => ({
  TicketCard: ({ id, status, summary }: { id: string; status: string; summary: string }) => (
    <div data-testid="ticket-card">{id}:{status}:{summary}</div>
  ),
}));

const storeState = {
  resetAllPipelines: jest.fn(),
  setPipelineSteps: jest.fn(),
  toolPipelines: [] as Array<{ toolName: string; steps: Array<{ id: string; label: string; status: string; data?: unknown; timestamp?: string }> }>,
  pipelineVisible: true,
};

jest.mock("@disconnect/store", () => ({
  useAppStore: Object.assign(
    jest.fn((selector: (state: typeof storeState) => unknown) => selector(storeState)),
    { getState: jest.fn(() => storeState) }
  ),
}));

describe("ValidationPipeline", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    storeState.toolPipelines = [];
    storeState.pipelineVisible = true;
  });

  it("renders supplied validation steps directly", () => {
    const steps = [
      { id: "validate_dates", label: "Validate Dates", status: "completed" },
      { id: "validate_casper", label: "Validate CASPER", status: "processing" },
    ] as PipelineStepState[];

    render(<ValidationPipeline steps={steps} pipelineToolName="agent_validation" />);

    expect(screen.getByText("OE Assistant")).toBeInTheDocument();
    expect(screen.getByText("Live Validation Pipeline")).toBeInTheDocument();
    expect(screen.getByTestId("ticket-stepper")).toHaveTextContent("Validate Dates,Validate CASPER");
    expect(storeState.resetAllPipelines).not.toHaveBeenCalled();
  });

  it("uses the disconnect subtitle for supplied disconnect steps", () => {
    const steps = [{ id: "create_order", label: "Create Order", status: "completed" }] as PipelineStepState[];
    render(<ValidationPipeline steps={steps} pipelineToolName="agent_disconnect" />);

    expect(screen.getByText("Live Disconnect Pipeline")).toBeInTheDocument();
    expect(screen.getByText("Initiate Disconnect Order")).toBeInTheDocument();
  });

  it("renders awaiting trigger when hidden or no pipelines exist", () => {
    storeState.pipelineVisible = false;
    const { rerender } = render(<ValidationPipeline />);
    expect(screen.getByText("Awaiting trigger")).toBeInTheDocument();

    storeState.pipelineVisible = true;
    rerender(<ValidationPipeline />);
    expect(screen.getByText("Awaiting trigger")).toBeInTheDocument();
  });

  it("builds a fallback pipeline from validation node data", () => {
    render(
      <ValidationPipeline
        validationNodes={{
          validate_dates: { status: "completed", timestamp: "2026-01-01" },
          validate_casper: { status: "failed", data: { error: "bad" } },
          pending_step: {},
        }}
      />
    );

    expect(screen.getByText("Validation Pipeline")).toBeInTheDocument();
    expect(screen.getByTestId("ticket-stepper")).toHaveTextContent("Validate Dates,Validate CASPER,Pending Step");
  });

  it("resets and stores result steps when no direct steps are supplied", () => {
    const result = { steps: [{ id: "step-1", label: "Step One", status: "completed" }] };
    render(<ValidationPipeline result={result} />);

    expect(storeState.resetAllPipelines).toHaveBeenCalledTimes(1);
    expect(storeState.setPipelineSteps).toHaveBeenCalledWith(result.steps);
  });

  it("renders check-status tickets and pipeline status text", () => {
    storeState.toolPipelines = [
      {
        toolName: "check_status",
        steps: [
          { id: "status", label: "Status", status: "completed" },
        ],
      },
    ];

    render(
      <ValidationPipeline
        result={{ check_status: { tickets: [{ id: "TKT-1", status: "completed", summary: "Ready" }] } }}
      />
    );

    expect(screen.getByText("Checking Status")).toBeInTheDocument();
    expect(screen.getByText("Complete")).toBeInTheDocument();
    expect(screen.getByTestId("ticket-card")).toHaveTextContent("TKT-1:completed:Ready");
  });

  it("renders validation and disconnect tool labels with ticket context", () => {
    storeState.toolPipelines = [
      {
        toolName: "agent_validation_green",
        steps: [{ id: "step", label: "Step", status: "processing" }],
      },
      {
        toolName: "agent_disconnect_green",
        steps: [{ id: "disconnect", label: "Disconnect", status: "completed", data: { ticket_id: "TKT-9" } }],
      },
    ];

    render(<ValidationPipeline />);

    expect(screen.getByText(/Running Validation/)).toBeInTheDocument();
    expect(screen.getByText(/Initiate Disconnect Order — Ticket #TKT-9/)).toBeInTheDocument();
    expect(screen.getByText("2 tools")).toBeInTheDocument();
  });

  it("collapses and reopens expanded pipelines", () => {
    storeState.toolPipelines = [
      { toolName: "custom_tool", steps: [{ id: "one", label: "One", status: "waiting" }] },
    ];
    render(<ValidationPipeline />);

    const header = screen.getByRole("button", { name: /OE Assistant/ });
    fireEvent.click(header);
    expect(screen.queryByTestId("ticket-stepper")).not.toBeInTheDocument();

    fireEvent.click(header);
    expect(screen.getByTestId("ticket-stepper")).toBeInTheDocument();
  });
});
