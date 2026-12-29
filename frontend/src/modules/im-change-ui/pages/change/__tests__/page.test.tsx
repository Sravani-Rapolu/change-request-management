import { render, screen } from "@testing-library/react";
import ChangePage from "../page";

jest.mock("@im-change-ui/components/ChangeRequestUI", () => ({
  __esModule: true,
  default: () => <div>Mocked Change Request UI</div>,
}));

describe("im-change-ui change page", () => {
  it("renders change request UI", () => {
    render(<ChangePage />);
    expect(screen.getByText("Mocked Change Request UI")).toBeInTheDocument();
  });
});