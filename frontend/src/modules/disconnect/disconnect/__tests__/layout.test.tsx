import React from "react";
import { render, screen } from "@testing-library/react";
import DashboardLayout from "../layout";

const mockLogin = jest.fn();
const mockUseAppStore = jest.fn();

jest.mock("@disconnect/store", () => ({
  useAppStore: (selector: (state: { currentUser: unknown; login: typeof mockLogin }) => unknown) =>
    selector(mockUseAppStore()),
}));

jest.mock("next/navigation", () => ({
  usePathname: () => "/disconnect",
}));

jest.mock("@/shared/components/AuthGate", () => ({ children }: { children: React.ReactNode }) => (
  <div data-testid="auth-gate">{children}</div>
));
jest.mock("@/shared/components/ProtectedGate", () => ({ children }: { children: React.ReactNode }) => (
  <div data-testid="protected-gate">{children}</div>
));
jest.mock("@disconnect/components/Sidebar", () => () => <nav data-testid="sidebar" />);
jest.mock("@/shared/components/Header", () => () => <header data-testid="header" />);
jest.mock("@/shared/components/Breadcrumbs", () => () => <div data-testid="breadcrumbs" />);
jest.mock("@disconnect/components/OeAssistantWorkspace", () => () => <div data-testid="oe-workspace" />);

// Mock sessionStorage
const sessionStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();
Object.defineProperty(window, "sessionStorage", { value: sessionStorageMock });

describe("DashboardLayout", () => {
  beforeEach(() => {
    sessionStorageMock.clear();
    mockLogin.mockClear();
    mockUseAppStore.mockReturnValue({
      currentUser: { role: "order-entry" },
      login: mockLogin,
    });
  });

  it("returns null when currentUser is not available", () => {
    mockUseAppStore.mockReturnValue({ currentUser: null, login: mockLogin });
    render(
      <DashboardLayout>
        <div>children</div>
      </DashboardLayout>
    );
    expect(screen.queryByTestId("auth-gate")).not.toBeInTheDocument();
  });

  it("renders children when currentUser exists", async () => {
    render(
      <DashboardLayout>
        <div data-testid="dashboard-child">Main Content</div>
      </DashboardLayout>
    );
    await screen.findByTestId("auth-gate");
    expect(screen.getByTestId("dashboard-child")).toBeInTheDocument();
  });

  it("calls login with stored role from sessionStorage", async () => {
    mockUseAppStore.mockReturnValue({ currentUser: null, login: mockLogin });
    sessionStorageMock.setItem("selectedRole", "design");
    render(
      <DashboardLayout>
        <div />
      </DashboardLayout>
    );
    await Promise.resolve();
    expect(mockLogin).toHaveBeenCalledWith("design");
  });

  it("renders Sidebar when initialized", async () => {
    render(
      <DashboardLayout>
        <span />
      </DashboardLayout>
    );
    await screen.findByTestId("sidebar");
    expect(screen.getByTestId("sidebar")).toBeInTheDocument();
  });

  it("renders Header when initialized", async () => {
    render(
      <DashboardLayout>
        <span />
      </DashboardLayout>
    );
    await screen.findByTestId("header");
    expect(screen.getByTestId("header")).toBeInTheDocument();
  });

  it("renders Breadcrumbs when initialized", async () => {
    render(
      <DashboardLayout>
        <span />
      </DashboardLayout>
    );
    await screen.findByTestId("breadcrumbs");
    expect(screen.getByTestId("breadcrumbs")).toBeInTheDocument();
  });
});
