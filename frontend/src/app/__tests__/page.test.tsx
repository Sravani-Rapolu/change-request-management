import React from "react";
import { render } from "@testing-library/react";
import { redirect } from "next/navigation";
import RootPage from "../page";

jest.mock("next/navigation", () => ({
  redirect: jest.fn(),
}));

describe("RootPage", () => {
  const mockRedirect = redirect as unknown as jest.Mock;

  it("calls redirect to /home on render", () => {
    render(<RootPage />);
    expect(redirect).toHaveBeenCalledWith("/home");
  });

  it("calls redirect exactly once", () => {
    mockRedirect.mockClear();
    render(<RootPage />);
    expect(redirect).toHaveBeenCalledTimes(1);
  });
});
