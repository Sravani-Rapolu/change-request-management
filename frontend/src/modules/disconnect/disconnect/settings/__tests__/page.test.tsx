import React from "react";
import { render, screen } from "@testing-library/react";
import SettingsPage from "../page";

// ─── Mocks ───────────────────────────────────────────────────────────────────
const mockUser = {
  id: "user-1",
  name: "John Doe",
  email: "john@example.com",
  role: "admin" as const,
  team: "Platform Team",
};

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn(() => ({ currentUser: mockUser })),
}));

jest.mock("@disconnect/types", () => ({
  ROLE_LABELS: {
    "order-entry": "Order Entry",
    design: "Design",
    asr: "ASR",
    transport: "Transport",
    ip: "IP",
    admin: "Admin",
  },
  ROLE_PERMISSIONS: {
    admin: ["view_orders", "manage_users", "view_analytics"],
    "order-entry": ["view_orders", "create_order"],
    design: ["view_orders", "validate_design"],
    asr: ["view_orders", "validate_asr"],
    transport: ["view_orders", "validate_transport"],
    ip: ["view_orders", "validate_ip"],
  },
}));

// ─── Tests ───────────────────────────────────────────────────────────────────
describe("SettingsPage", () => {
  it("renders the Settings heading", () => {
    render(<SettingsPage />);
    expect(screen.getByText("Settings")).toBeInTheDocument();
  });

  it("renders User Profile section", () => {
    render(<SettingsPage />);
    expect(screen.getByText("User Profile")).toBeInTheDocument();
  });

  it("renders the current user's name", () => {
    render(<SettingsPage />);
    expect(screen.getByText("John Doe")).toBeInTheDocument();
  });

  it("renders the current user's email", () => {
    render(<SettingsPage />);
    expect(screen.getByText("john@example.com")).toBeInTheDocument();
  });

  it("renders the current user's role label", () => {
    render(<SettingsPage />);
    expect(screen.getByText("Admin")).toBeInTheDocument();
  });

  it("renders the current user's team", () => {
    render(<SettingsPage />);
    expect(screen.getByText("Platform Team")).toBeInTheDocument();
  });

  it("renders Role Permissions section", () => {
    render(<SettingsPage />);
    expect(screen.getByText("Role Permissions (RBAC)")).toBeInTheDocument();
  });

  it("renders System Integrations section", () => {
    render(<SettingsPage />);
    expect(screen.getByText("System Integrations")).toBeInTheDocument();
  });

  it("renders FUSION system integration", () => {
    render(<SettingsPage />);
    expect(screen.getByText("FUSION")).toBeInTheDocument();
  });

  it("renders SWIFT system integration", () => {
    render(<SettingsPage />);
    expect(screen.getByText("SWIFT")).toBeInTheDocument();
  });

  it("renders PIPELINE system integration", () => {
    render(<SettingsPage />);
    expect(screen.getByText("PIPELINE")).toBeInTheDocument();
  });

  it("renders EON system integration", () => {
    render(<SettingsPage />);
    expect(screen.getByText("EON")).toBeInTheDocument();
  });

  it("returns null when currentUser is null", () => {
    const { useAppStore } = require("@disconnect/store");
    useAppStore.mockReturnValueOnce({ currentUser: null });
    const { container } = render(<SettingsPage />);
    expect(container.firstChild).toBeNull();
  });

  it("renders admin permissions", () => {
    render(<SettingsPage />);
    expect(screen.getByText("view orders")).toBeInTheDocument();
  });
});
