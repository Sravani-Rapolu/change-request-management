import React from "react";
import { render, screen } from "@testing-library/react";

const mockAgent = {
  addMessage: jest.fn(),
  subscribe: jest.fn(() => ({ unsubscribe: jest.fn() })),
};

jest.mock("@copilotkit/react-core/v2", () => ({
  useAgent: jest.fn(() => ({ agent: mockAgent })),
  useCopilotKit: jest.fn(() => ({ copilotkit: { runAgent: jest.fn() } })),
  UseAgentUpdate: {
    OnMessagesChanged: "OnMessagesChanged",
    OnRunStatusChanged: "OnRunStatusChanged",
  },
}));

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn((selector: (s: { resetAllPipelines: () => void }) => unknown) =>
    selector({ resetAllPipelines: jest.fn() })
  ),
}));

import AtomicActionsPanel from "../AtomicActionsPanel";

describe("AtomicActionsPanel", () => {
  it("renders the header without crashing", () => {
    render(<AtomicActionsPanel />);
    expect(screen.getByText("Atomic Actions")).toBeInTheDocument();
    expect(screen.getByText("Run primitive operations step-by-step")).toBeInTheDocument();
  });

  it("does not render the expanded body by default (expand toggle is currently disabled)", () => {
    render(<AtomicActionsPanel />);
    expect(screen.queryByPlaceholderText(/Ticket ID/)).not.toBeInTheDocument();
  });
});
