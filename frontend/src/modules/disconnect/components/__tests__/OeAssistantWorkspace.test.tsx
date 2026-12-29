import { render, screen } from "@testing-library/react";
import OeAssistantWorkspace from "../OeAssistantWorkspace";

jest.mock("@disconnect/components/ValidationChat", () => ({
  __esModule: true,
  default: ({ useCopilotApi, open }: { useCopilotApi: boolean; open: boolean }) => (
    <div data-testid="validation-chat">{`${useCopilotApi}-${open}`}</div>
  ),
}));

jest.mock("@disconnect/components/ValidationPipeline", () => ({
  __esModule: true,
  default: ({ result }: { result: { steps: unknown[] } }) => (
    <div data-testid="validation-pipeline">{result.steps.length}</div>
  ),
}));

jest.mock("@disconnect/components/AtomicActionsPanel", () => ({
  __esModule: true,
  default: () => <div data-testid="atomic-actions" />,
}));

describe("OeAssistantWorkspace", () => {
  it("renders the atomic actions, pipeline, and open Copilot chat areas", () => {
    render(<OeAssistantWorkspace />);

    expect(screen.getByTestId("atomic-actions")).toBeInTheDocument();
    expect(screen.getByTestId("validation-pipeline")).toHaveTextContent("0");
    expect(screen.getByTestId("validation-chat")).toHaveTextContent("true-true");
  });
});
