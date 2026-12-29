import { render, screen } from "@testing-library/react";
import InventoryLayout from "../layout";

const mockReplace = jest.fn();
const mockLogin = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock("@disconnect/store", () => ({
  useAppStore: (selector: (state: unknown) => unknown) => selector({
    currentUser: null,
    login: mockLogin,
  }),
}));

jest.mock("@/modules/inventory/components/InventoryAccessGate", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock("@shared/components/Header", () => () => null);
jest.mock("@shared/components/Breadcrumbs", () => () => null);
jest.mock("@/modules/inventory/components/InventoryAppSwitcher", () => () => null);

it("does not require an Order Entry selection after Inventory authorization", () => {
  sessionStorage.clear();
  mockReplace.mockClear();

  render(<InventoryLayout><p>Inventory content</p></InventoryLayout>);

  expect(screen.getByText("Inventory content")).toBeInTheDocument();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(mockLogin).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("selectedRole")).toBeNull();
  expect(sessionStorage.getItem("selectedNetwork")).toBeNull();
  expect(sessionStorage.getItem("selectedOrderingSystem")).toBeNull();
});

it("preserves existing selections from other modules", () => {
  sessionStorage.setItem("selectedRole", "order-entry");
  sessionStorage.setItem("selectedNetwork", "RED");
  sessionStorage.setItem("selectedOrderingSystem", "SWIFT");
  mockLogin.mockClear();

  render(<InventoryLayout><p>Inventory content</p></InventoryLayout>);

  expect(screen.getByText("Inventory content")).toBeInTheDocument();
  expect(mockLogin).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("selectedRole")).toBe("order-entry");
  expect(sessionStorage.getItem("selectedNetwork")).toBe("RED");
  expect(sessionStorage.getItem("selectedOrderingSystem")).toBe("SWIFT");
});