import { render, screen } from "@testing-library/react";
import IncidentPage from "../page";

jest.mock("@im-change-ui/components/IncidentUI", () => ({
  __esModule: true,
  default: () => <div>Mocked Incident UI</div>,
}));

describe("im-change-ui incident page", () => {
  it("renders incident UI", () => {
    render(<IncidentPage />);
    expect(screen.getByText("Mocked Incident UI")).toBeInTheDocument();
  });
});