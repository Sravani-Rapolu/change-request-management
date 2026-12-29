import React from "react";
import { render, screen } from "@testing-library/react";
import AgentCatalogLayout from "../layout";

const mockUseAuth = jest.fn();
const mockReplace = jest.fn();

jest.mock("@disconnect/utils/auth-context", () => ({
  useAuth: () => mockUseAuth(),
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("@shared/components/Header", () => function MockHeader() {
  return <header data-testid="header" />;
});
jest.mock("@shared/components/Breadcrumbs", () => function MockBreadcrumbs() {
  return <div data-testid="breadcrumbs" />;
});

describe("AgentCatalogLayout", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    mockUseAuth.mockReturnValue({ status: "authenticated", login: jest.fn() });
  });

  it("allows authenticated users without Disconnect selections", () => {
    render(<AgentCatalogLayout><div>Catalog content</div></AgentCatalogLayout>);

    expect(screen.getByText("Catalog content")).toBeInTheDocument();
    expect(screen.getByTestId("header")).toBeInTheDocument();
    expect(screen.getByTestId("breadcrumbs")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("selectedRole")).toBeNull();
    expect(sessionStorage.getItem("selectedNetwork")).toBeNull();
  });

  it("preserves existing non-order-entry selections", () => {
    sessionStorage.setItem("selectedRole", "design");
    sessionStorage.setItem("selectedNetwork", "BLUE");
    render(<AgentCatalogLayout><div>Catalog content</div></AgentCatalogLayout>);

    expect(screen.getByText("Catalog content")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("selectedRole")).toBe("design");
    expect(sessionStorage.getItem("selectedNetwork")).toBe("BLUE");
  });

  it("requires SSO authentication before displaying the catalog", () => {
    const login = jest.fn();
    mockUseAuth.mockReturnValue({ status: "unauthenticated", login });
    render(<AgentCatalogLayout><div>Catalog content</div></AgentCatalogLayout>);

    expect(screen.queryByText("Catalog content")).not.toBeInTheDocument();
    expect(login).toHaveBeenCalledTimes(1);
  });
});