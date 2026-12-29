import { render, screen } from "@testing-library/react";
import Sidebar from "../Sidebar";

jest.mock("next/link", () => ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>);
jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn((selector: (state: any) => unknown) =>
    selector({
      currentUser: { name: "Test User" },
      sidebarOpen: true,
      toggleSidebar: jest.fn(),
      login: jest.fn(),
    })
  ),
}));
jest.mock("@disconnect/hooks/useIsAdmin", () => ({ useCheckRole: () => ({ role: "admin" }) }));
jest.mock("@shared/navigation/useModuleNavigation", () => ({
  useModuleNavigation: () => ({
    pathname: "/network-planning",
    navItems: [{ id: "network-planning-root", route: "/network-planning", label: "Network Planning" }],
  }),
}));

describe.skip("NetworkPlanningSidebar", () => {
  it("renders the module navigation entry", () => {
    render(<Sidebar />);
    expect(screen.getByText("Network Planning")).toBeInTheDocument();
  });
});