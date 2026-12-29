import React from "react";
import { render, screen } from "@testing-library/react";
import RootLayout from "../layout";

jest.mock("@/shared/components/Loader", () => () => <div data-testid="loader" />);
jest.mock("@/shared/components/ClientWrapper", () => ({ children }: { children: React.ReactNode }) => (
  <div data-testid="client-wrapper">{children}</div>
));
jest.mock("@/shared/assets/mcp.png", () => ({ src: "/mock-icon.png" }));

describe("RootLayout", () => {
  it("renders children inside the layout", () => {
    render(
      <RootLayout>
        <div data-testid="child-content">Hello</div>
      </RootLayout>
    );
    expect(screen.getByTestId("child-content")).toBeInTheDocument();
  });

  it("renders the Loader component", () => {
    render(
      <RootLayout>
        <span />
      </RootLayout>
    );
    expect(screen.getByTestId("loader")).toBeInTheDocument();
  });

  it("renders the ClientWrapper component", () => {
    render(
      <RootLayout>
        <span />
      </RootLayout>
    );
    expect(screen.getByTestId("client-wrapper")).toBeInTheDocument();
  });
});
