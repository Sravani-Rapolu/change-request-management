import { render, screen } from "@testing-library/react";
import AskOpsPage from "../page";

jest.mock("../AskOpsContent", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => (
    <div data-testid="askops-content" data-agent={String(props.config && (props.config as any).agent)} />
  ),
}));

describe("AskOpsPage", () => {
  it("renders AskOpsContent with the default askops config", () => {
    render(<AskOpsPage />);
    const content = screen.getByTestId("askops-content");
    expect(content).toBeInTheDocument();
    expect(content).toHaveAttribute("data-agent", "askops-agent");
  });
});
