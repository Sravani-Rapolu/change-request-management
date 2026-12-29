import React from "react";
import { render } from "@testing-library/react";
import ValidationPage from "../page";

describe("ValidationPage", () => {
  it("returns null because workspace is rendered by dashboard layout", () => {
    const { container } = render(<ValidationPage />);
    expect(container.firstChild).toBeNull();
  });
});
