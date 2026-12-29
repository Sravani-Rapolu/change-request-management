import { render, screen } from "@testing-library/react";
import RootPage from "../page";

jest.mock("@im-change-ui/App", () => ({
  __esModule: true,
  default: () => <div>Mocked IM Change App</div>,
}));

describe("im-change-ui root page", () => {
  it("renders the module root app", () => {
    render(<RootPage />);
    expect(screen.getByText("Mocked IM Change App")).toBeInTheDocument();
  });
});