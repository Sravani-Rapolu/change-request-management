import React from "react";
import { render, screen } from "@testing-library/react";
import AskDisconnectAccessGate from "../AskDisconnectAccessGate";
import * as useIsAdminModule from "@disconnect/hooks/useIsAdmin";

// Mock the useCheckRole hook
jest.mock("@disconnect/hooks/useIsAdmin");

describe("AskDisconnectAccessGate", () => {
  const mockUseCheckRole = useIsAdminModule.useCheckRole as jest.Mock;

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("renders children when user has 'user' role", () => {
    mockUseCheckRole.mockReturnValue({ role: "user" });

    render(
      <AskDisconnectAccessGate>
        <p>Protected content</p>
      </AskDisconnectAccessGate>
    );

    expect(screen.getByText("Protected content")).toBeInTheDocument();
  });

  it("renders children when user has 'admin' role", () => {
    mockUseCheckRole.mockReturnValue({ role: "admin" });

    render(
      <AskDisconnectAccessGate>
        <p>Protected content</p>
      </AskDisconnectAccessGate>
    );

    expect(screen.getByText("Protected content")).toBeInTheDocument();
  });

  it("shows access denied message when user has no role", () => {
    mockUseCheckRole.mockReturnValue({ role: "" });

    render(
      <AskDisconnectAccessGate>
        <p>Protected content</p>
      </AskDisconnectAccessGate>
    );

    expect(screen.getByText("AskDisconnect access required")).toBeInTheDocument();
    expect(screen.getByText(/Your account does not have access to this AskDisconnect page/)).toBeInTheDocument();
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });

  it("renders with embedded styling when embedded prop is true", () => {
    mockUseCheckRole.mockReturnValue({ role: "" });

    const { container } = render(
      <AskDisconnectAccessGate embedded>
        <p>Protected content</p>
      </AskDisconnectAccessGate>
    );

    const main = container.querySelector("main");
    expect(main).toHaveClass("min-h-full");
  });

  it("renders with full screen styling when embedded prop is false", () => {
    mockUseCheckRole.mockReturnValue({ role: "" });

    const { container } = render(
      <AskDisconnectAccessGate embedded={false}>
        <p>Protected content</p>
      </AskDisconnectAccessGate>
    );

    const main = container.querySelector("main");
    expect(main).toHaveClass("min-h-screen");
    expect(main).toHaveClass("bg-sky-50");
  });
});
