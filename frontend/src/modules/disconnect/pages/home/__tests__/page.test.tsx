import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import DisconnectHomePage from "../page";
import { StorageUtils } from "@disconnect/utils/storageUtils";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/disconnecthome",
}));

jest.mock("@shared/components/Header", () => () => <header data-testid="disconnect-header">Disconnect Operations</header>);

jest.mock("@disconnect/utils/storageUtils", () => ({
  StorageUtils: {
    safeGetSessionItem: jest.fn(() => null),
    safeSetSessionItem: jest.fn(),
    safeRemoveSessionItem: jest.fn(),
  },
}));

jest.mock("@disconnect/utils/navigationOptimizer", () => ({
  NavigationOptimizer: {
    batchStorageOperations: jest.fn(async (operations: Array<() => void>) => operations.forEach((operation) => operation())),
    smoothNavigate: jest.fn(async (router: { push: (path: string) => void }, path: string) => router.push(path)),
  },
}));

describe("DisconnectHomePage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (StorageUtils.safeGetSessionItem as jest.Mock).mockReturnValue(null);
  });

  it.each([
    ["SDP", "GREEN"],
    ["SWIFT", "RED"],
    ["EON", "BLUE"],
    ["PIPELINE", "ORANGE"],
    ["CPO", "CPO"],
  ] as const)("persists %s as its matching network", (system, network) => {
    render(<DisconnectHomePage />);

    fireEvent.click(screen.getByRole("button", { name: "Order Entry" }));
    fireEvent.click(screen.getByRole("button", { name: system }));

    expect(StorageUtils.safeSetSessionItem).toHaveBeenCalledWith("selectedRole", "order-entry");
    expect(StorageUtils.safeSetSessionItem).toHaveBeenCalledWith("selectedOrderingSystem", system);
    expect(StorageUtils.safeSetSessionItem).toHaveBeenCalledWith("selectedNetwork", network);
    expect(screen.getByRole("button", { name: system })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Open Dashboard" })).toBeEnabled();
  });

  it("returns to the live disconnect module after selection", async () => {
    render(<DisconnectHomePage />);

    fireEvent.click(screen.getByRole("button", { name: "Order Entry" }));
    fireEvent.click(screen.getByRole("button", { name: "SDP" }));
    fireEvent.click(screen.getByRole("button", { name: "Open Dashboard" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/disconnect"));
  });

  it("restores a previously selected ordering system", () => {
    (StorageUtils.safeGetSessionItem as jest.Mock).mockImplementation((key: string) =>
      key === "selectedRole" ? "order-entry" : key === "selectedOrderingSystem" ? "SWIFT" : null
    );

    render(<DisconnectHomePage />);

    expect(screen.getByRole("button", { name: "SWIFT" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Open Dashboard" })).toBeEnabled();
  });

  it("does not preselect the AskOps role default without an explicit ordering system", () => {
    (StorageUtils.safeGetSessionItem as jest.Mock).mockImplementation((key: string) =>
      key === "selectedRole" ? "order-entry" : key === "selectedNetwork" ? "GREEN" : null
    );

    render(<DisconnectHomePage />);

    expect(screen.getByRole("button", { name: "Order Entry" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: "Open Dashboard" })).not.toBeInTheDocument();
  });

  it("shows role descriptions and capability tags from the development selector", () => {
    render(<DisconnectHomePage />);

    expect(screen.getByTestId("disconnect-header")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
    expect(screen.getByText("Disconnect Home")).toBeInTheDocument();
    expect(screen.getByText("AI-Powered Platform")).toBeInTheDocument();
    expect(screen.getByText("Select your team role to get started")).toBeInTheDocument();
    expect(screen.getByText(/OE AI Assistant for AI powered validation/)).toBeInTheDocument();
    expect(screen.getByText("Human In The Loop")).toBeInTheDocument();
  });

  it("clears stored selections and shows an unauthorized alert", async () => {
    window.history.pushState({}, "", "/disconnecthome?unauthorized=true");
    render(<DisconnectHomePage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/unauthorized page/i);
    expect(StorageUtils.safeRemoveSessionItem).toHaveBeenCalledWith("selectedRole");
    expect(StorageUtils.safeRemoveSessionItem).toHaveBeenCalledWith("selectedOrderingSystem");
    expect(StorageUtils.safeRemoveSessionItem).toHaveBeenCalledWith("selectedNetwork");

    window.history.pushState({}, "", "/disconnecthome");
  });

  it.each(["design", "asr", "ip", "transport"] as const)(
    "keeps dashboard navigation disabled for the %s role",
    (role) => {
      const roleName = role === "asr" || role === "ip" ? role.toUpperCase() : role[0].toUpperCase() + role.slice(1);
      render(<DisconnectHomePage />);
      fireEvent.click(screen.getByRole("button", { name: roleName }));
      fireEvent.click(screen.getByRole("button", { name: "SDP" }));

      expect(screen.getByRole("button", { name: "Open Dashboard" })).toBeDisabled();
    }
  );
});