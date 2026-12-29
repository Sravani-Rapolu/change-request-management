/**
 * E2E Workflow: Settings Page
 *
 * Covers the full settings workflow:
 *  1. Page renders with user profile data
 *  2. Name, email, role, and team are displayed
 *  3. Role Permissions (RBAC) section lists the user's permissions
 *  4. System Integrations section shows all four connected systems
 *  5. Returns null when no user is logged in
 *  6. Different roles display different permission sets
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import SettingsPage from "@disconnect/pages/settings/page";

const mockAdminUser = {
  id: "user-1",
  name: "Jane Admin",
  email: "jane@example.com",
  role: "admin" as const,
  team: "Platform Engineering",
};

const mockOrderEntryUser = {
  id: "user-2",
  name: "Bob OE",
  email: "bob@example.com",
  role: "order-entry" as const,
  team: "Order Team",
};

const ROLE_LABELS_MAP: Record<string, string> = {
  "order-entry": "Order Entry",
  design: "Design",
  asr: "ASR",
  transport: "Transport",
  ip: "IP",
  admin: "Admin",
};

const ROLE_PERMISSIONS_MAP: Record<string, string[]> = {
  admin: ["view_orders", "manage_users", "view_analytics"],
  "order-entry": ["view_orders", "create_order"],
  design: ["view_orders", "validate_design"],
  asr: ["view_orders", "validate_asr"],
  transport: ["view_orders", "validate_transport"],
  ip: ["view_orders", "validate_ip"],
};

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn(() => ({ currentUser: mockAdminUser })),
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

// ── Tests ──────────────────────────────────────────────────────────────────────
describe("Settings Page – full workflow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const { useAppStore } = require("@disconnect/store");
    useAppStore.mockReturnValue({ currentUser: mockAdminUser });
  });

  // ── Step 1: Page renders with headings ────────────────────────────────────
  describe("Step 1 – Page renders with all section headings", () => {
    it("renders the Settings heading", () => {
      render(<SettingsPage />);
      expect(screen.getByText("Settings")).toBeInTheDocument();
    });

    it("renders the User Profile section heading", () => {
      render(<SettingsPage />);
      expect(screen.getByText("User Profile")).toBeInTheDocument();
    });

    it("renders the Role Permissions section heading", () => {
      render(<SettingsPage />);
      expect(screen.getByText("Role Permissions (RBAC)")).toBeInTheDocument();
    });

    it("renders the System Integrations section heading", () => {
      render(<SettingsPage />);
      expect(screen.getByText("System Integrations")).toBeInTheDocument();
    });
  });

  // ── Step 2: User profile data ─────────────────────────────────────────────
  describe("Step 2 – User profile fields are populated", () => {
    it("displays the user's name", () => {
      render(<SettingsPage />);
      expect(screen.getByText("Jane Admin")).toBeInTheDocument();
    });

    it("displays the user's email", () => {
      render(<SettingsPage />);
      expect(screen.getByText("jane@example.com")).toBeInTheDocument();
    });

    it("displays the user's role label", () => {
      render(<SettingsPage />);
      expect(screen.getByText("Admin")).toBeInTheDocument();
    });

    it("displays the user's team", () => {
      render(<SettingsPage />);
      expect(screen.getByText("Platform Engineering")).toBeInTheDocument();
    });
  });

  // ── Step 3: Role permissions displayed ───────────────────────────────────
  describe("Step 3 – Role permissions for admin", () => {
    it("displays 'view orders' permission", () => {
      render(<SettingsPage />);
      expect(screen.getByText("view orders")).toBeInTheDocument();
    });

    it("displays 'manage users' permission", () => {
      render(<SettingsPage />);
      expect(screen.getByText("manage users")).toBeInTheDocument();
    });

    it("displays 'view analytics' permission", () => {
      render(<SettingsPage />);
      expect(screen.getByText("view analytics")).toBeInTheDocument();
    });
  });

  // ── Step 4: System integrations ───────────────────────────────────────────
  describe("Step 4 – System integrations are shown", () => {
    it("renders the FUSION system", () => {
      render(<SettingsPage />);
      expect(screen.getByText("FUSION")).toBeInTheDocument();
    });

    it("renders the SWIFT system", () => {
      render(<SettingsPage />);
      expect(screen.getByText("SWIFT")).toBeInTheDocument();
    });

    it("renders the PIPELINE system", () => {
      render(<SettingsPage />);
      expect(screen.getByText("PIPELINE")).toBeInTheDocument();
    });

    it("renders the EON system", () => {
      render(<SettingsPage />);
      expect(screen.getByText("EON")).toBeInTheDocument();
    });

    it("all systems show 'connected' status", () => {
      render(<SettingsPage />);
      const connectedEls = screen.getAllByText("connected");
      expect(connectedEls.length).toBe(4);
    });
  });

  // ── Step 5: Null user guard ───────────────────────────────────────────────
  describe("Step 5 – Null user guard", () => {
    it("renders nothing when currentUser is null", () => {
      const { useAppStore } = require("@disconnect/store");
      useAppStore.mockReturnValue({ currentUser: null });
      const { container } = render(<SettingsPage />);
      expect(container.firstChild).toBeNull();
    });
  });

  // ── Step 6: Order-entry role permissions ──────────────────────────────────
  describe("Step 6 – Order-entry role shows its permissions", () => {
    it("displays order-entry specific permissions", () => {
      const { useAppStore } = require("@disconnect/store");
      useAppStore.mockReturnValue({ currentUser: mockOrderEntryUser });
      render(<SettingsPage />);
      expect(screen.getByText("Bob OE")).toBeInTheDocument();
      expect(screen.getByText("Order Entry")).toBeInTheDocument();
      expect(screen.getByText("create order")).toBeInTheDocument();
    });

    it("does not show admin-only permissions for order-entry", () => {
      const { useAppStore } = require("@disconnect/store");
      useAppStore.mockReturnValue({ currentUser: mockOrderEntryUser });
      render(<SettingsPage />);
      expect(screen.queryByText("manage users")).not.toBeInTheDocument();
    });
  });
});
