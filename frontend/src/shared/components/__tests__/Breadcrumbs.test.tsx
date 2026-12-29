import { render, screen } from "@testing-library/react";
import Breadcrumbs from "../Breadcrumbs";

let mockPathname = "/disconnect";

jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));

describe("Breadcrumbs", () => {
  beforeEach(() => {
    mockPathname = "/disconnect";
  });

  it("links Disconnect routes back to Disconnect Home", () => {
    render(<Breadcrumbs />);

    expect(screen.getByRole("link", { name: "Disconnect Home" })).toHaveAttribute("href", "/disconnecthome");
    expect(screen.getByText("Command Center")).toBeInTheDocument();
  });

  it("does not duplicate the Disconnect Home crumb on the selector route", () => {
    mockPathname = "/disconnecthome";
    render(<Breadcrumbs />);

    expect(screen.getByText("Disconnect Home")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Disconnect Home" })).not.toBeInTheDocument();
  });
});