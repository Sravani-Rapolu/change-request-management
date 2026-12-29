import React from "react";
import { render, screen } from "@testing-library/react";
import HomePage from "../page";

jest.mock("../../askops/page", () => ({
  __esModule: true,
  default: () => <div data-testid="askops-page">AskOps Page</div>,
}));

describe("HomePage", () => {
  it("renders AskOpsPage as the /home route content", () => {
    render(<HomePage />);
    expect(screen.getByTestId("askops-page")).toBeInTheDocument();
  });
});
