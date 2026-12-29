import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

jest.mock("next/navigation", () => ({
  usePathname: () => "/disconnect/approval",
}));

jest.mock("@disconnect/hooks/useIsAdmin", () => ({
  useCheckRole: jest.fn(() => ({ role: "" })),
}));

const mockStoreState = {
  currentUser: { id: "u1", name: "Test User" },
  sidebarOpen: true,
  toggleSidebar: jest.fn(),
};

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn(() => mockStoreState),
}));

jest.mock("@shared/navigation/useModuleNavigation", () => ({
  useModuleNavigation: jest.fn(() => ({
    pathname: "/disconnect/approval",
    navItems: [
      { id: "disconnect-root", route: "/disconnect", label: "Dashboard" },
      { id: "disconnect-approval", route: "/disconnect/approval", label: "Approval" },
      { id: "disconnect-settings", route: "/disconnect/settings", label: "Settings", adminOnly: true },
    ],
  })),
}));

import Sidebar from "../Sidebar";
import { useCheckRole } from "@disconnect/hooks/useIsAdmin";

describe("Sidebar", () => {
  beforeEach(() => {
    mockStoreState.currentUser = { id: "u1", name: "Test User" };
    mockStoreState.sidebarOpen = true;
    (useCheckRole as jest.Mock).mockReturnValue({ role: "" });
  });

  it("renders nothing when there is no current user", () => {
    mockStoreState.currentUser = null as any;
    const { container } = render(<Sidebar />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders visible nav items and hides admin-only items for non-admins", () => {
    render(<Sidebar />);
    expect(screen.getByText("Command Center")).toBeInTheDocument();
    expect(screen.getByText("Approval Queue")).toBeInTheDocument();
    expect(screen.getByText("OE Assistant")).toBeInTheDocument();
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();
  });

  it("renders navigation for admin users", () => {
    (useCheckRole as jest.Mock).mockReturnValue({ role: "admin" });
    render(<Sidebar />);
    expect(screen.getByText("Agent Explorer")).toBeInTheDocument();
  });

  it("calls toggleSidebar when the mobile toggle button is clicked", () => {
    render(<Sidebar />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(mockStoreState.toggleSidebar).toHaveBeenCalled();
  });
});
