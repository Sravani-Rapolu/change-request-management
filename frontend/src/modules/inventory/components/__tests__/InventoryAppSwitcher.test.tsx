import { fireEvent, render, screen } from "@testing-library/react";
import InventoryAppSwitcher from "../InventoryAppSwitcher";
import { useInventoryAccess } from "@/modules/inventory/hooks/useInventoryAccess";

const mockPush = jest.fn();
let mockPathname = "/inventory/demarc";

jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("@/modules/inventory/hooks/useInventoryAccess", () => ({
  useInventoryAccess: jest.fn(),
}));

const mockUseInventoryAccess = useInventoryAccess as jest.Mock;

describe("InventoryAppSwitcher", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPathname = "/inventory/demarc";
  });

  it("shows all inventory destinations for a demarc-only user", () => {
    mockUseInventoryAccess.mockReturnValue({
      hasDemarc: true,
      hasInventory: false,
    });

    render(<InventoryAppSwitcher />);

    expect(screen.getByRole("option", { name: "DEMARC" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "INVENTORY" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "INVENTORY TRAINING" })).toBeInTheDocument();
  });

  it("navigates unauthorized selections so the access gate can show MyAccess", () => {
    mockUseInventoryAccess.mockReturnValue({
      hasDemarc: true,
      hasInventory: false,
    });

    render(<InventoryAppSwitcher />);

    fireEvent.change(screen.getByLabelText("Application"), {
      target: { value: "INVENTORY" },
    });

    expect(mockPush).toHaveBeenCalledWith("/inventory/upload");
  });

  it("navigates to accessible destinations", () => {
    mockUseInventoryAccess.mockReturnValue({
      hasDemarc: false,
      hasInventory: true,
    });
    mockPathname = "/inventory/upload";

    render(<InventoryAppSwitcher />);

    fireEvent.change(screen.getByLabelText("Application"), {
      target: { value: "INVENTORY_TRAINING" },
    });

    expect(mockPush).toHaveBeenCalledWith("/inventory/inventory-training");
  });
});