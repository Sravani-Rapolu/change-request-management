import React from "react";
import { render, screen } from "@testing-library/react";
import HomeLayout from "../layout";

jest.mock("@/shared/components/AuthGate", () => ({ children }: { children: React.ReactNode }) => (
  <div data-testid="auth-gate">{children}</div>
));
jest.mock("@/shared/components/AppShell", () => ({ children }: { children: React.ReactNode }) => (
  <div data-testid="app-shell">{children}</div>
));
jest.mock("@/shared/components/Loader", () => () => <div data-testid="loader" />);

describe("HomeLayout", () => {
  it("renders children inside the layout", () => {
    render(
      <HomeLayout>
        <div data-testid="child">Content</div>
      </HomeLayout>
    );
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  it("wraps children in AuthGate", () => {
    render(
      <HomeLayout>
        <span />
      </HomeLayout>
    );
    expect(screen.getByTestId("auth-gate")).toBeInTheDocument();
  });

  it("wraps children in AppShell", () => {
    render(
      <HomeLayout>
        <span />
      </HomeLayout>
    );
    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
  });

  it("renders the Loader component", () => {
    render(
      <HomeLayout>
        <span />
      </HomeLayout>
    );
    expect(screen.getByTestId("loader")).toBeInTheDocument();
  });
});
