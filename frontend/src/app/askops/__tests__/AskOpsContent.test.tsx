import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AskOpsContent from "../AskOpsContent";
import OrderEntryAuthCallbackPage from "../../order-entry-auth/callback/page";
import { StorageUtils } from "@disconnect/utils/storageUtils";
import { acquireToken } from "@disconnect/utils/httpClient";
import { createInventoryMsalInstance, INVENTORY_CLIENT_ID, INVENTORY_MYACCESS_URL } from "@inventory/utils/moduleAuthConfig";
import { createAskOpsMsalInstance } from "@shared/utils/askopsAuthConfig";
import {
  createOrderEntryMsalInstance,
  loadOrderEntryAuthSettings,
} from "@order-entry/utils/moduleAuthConfig";

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockAuthRoles: string[] = [];
let mockAuthGroups: string[] = [];
let mockAuthAppRole = "user";
let mockInventoryRoles: string[] = [];
let mockOrderEntryRoles: string[] = [];
let mockOrderEntryGroups: string[] = [];
let mockOrderEntryAudience = "order-entry-client-id";
let mockOrderEntryAccountExists = true; // Control whether Order Entry account is available
const mockOrderEntryLoginRedirect = jest.fn();
const mockAcquireToken = acquireToken as jest.Mock;

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => "/askops",
}));

jest.mock("@disconnect/utils/httpClient", () => ({
  acquireToken: jest.fn(),
}));

jest.mock("@inventory/utils/moduleAuthConfig", () => ({
  ...jest.requireActual("@inventory/utils/moduleAuthConfig"),
  createInventoryMsalInstance: jest.fn(),
}));

jest.mock("@shared/utils/askopsAuthConfig", () => ({
  ASKOPS_CLIENT_ID: "askops-client-id",
  askopsLoginRequest: { scopes: ["openid", "profile"] },
  createAskOpsMsalInstance: jest.fn(),
}));

jest.mock("@order-entry/utils/moduleAuthConfig", () => ({
  loadOrderEntryAuthSettings: jest.fn(),
  createOrderEntryMsalInstance: jest.fn(),
  orderEntryLoginRequest: { scopes: ["openid", "profile"] },
}));

jest.mock("@/modules/inventory/components/KPIIntelligence/KPIDashboard", () => ({
  __esModule: true,
  default: () => <div data-testid="inventory-kpi-dashboard">Inventory KPI dashboard</div>,
}));

jest.mock("@shared/navigation/moduleNavigation", () => ({
  getModuleMeta: jest.fn(() => ({ defaultRoute: "/disconnect" })),
  getModuleRouteById: jest.fn((_moduleId: string, _routeId: string, fallback: string) => fallback),
}));

jest.mock("@disconnect/store/authStore", () => ({
  buildAuthAccount: jest.requireActual("@disconnect/store/authStore").buildAuthAccount,
  useAuthStore: jest.fn((selector: (state: { account: { displayName: string; email: string; roles: string[]; groups: string[]; appRole: string } }) => unknown) =>
    selector({
      account: {
        displayName: "Test User",
        email: "test.user@example.com",
        roles: mockAuthRoles,
        groups: mockAuthGroups,
        appRole: mockAuthAppRole,
      },
    })
  ),
}));

jest.mock("@disconnect/utils/storageUtils", () => ({
  StorageUtils: {
    safeSetSessionItem: jest.fn(),
    safeRemoveSessionItem: jest.fn(),
  },
}));

jest.mock("@copilotkit/react-core", () => ({
  CopilotKit: ({ children, agent, runtimeUrl }: { children: React.ReactNode; agent: string; runtimeUrl: string }) => (
    <div data-testid="copilot-kit" data-agent={agent} data-runtime-url={runtimeUrl}>{children}</div>
  ),
}));

jest.mock("@copilotkit/react-core/v2", () => ({
  useRenderTool: jest.fn(),
}));

jest.mock("@copilotkit/react-ui", () => ({
  CopilotChat: () => (
    <form>
      <textarea aria-label="AskOps chat input" defaultValue="" />
      <button type="button">Send</button>
    </form>
  ),
}));

function renderAskOpsContent() {
  const setConfig = jest.fn();
  const setChatKey = jest.fn();
  const setSelectedPath = jest.fn();

  function StatefulAskOpsContent() {
    const [config, updateConfig] = React.useState({
      runtimeUrl: "/api/copilotkit/askops",
      agent: "askops-agent",
    });
    const [chatKey, updateChatKey] = React.useState(0);
    const [selectedPath, updateSelectedPath] = React.useState(["askops"]);

    return (
      <AskOpsContent
        config={config}
        setConfig={(nextConfig) => {
          setConfig(nextConfig);
          updateConfig(nextConfig);
        }}
        chatKey={chatKey}
        setChatKey={(nextChatKey) => {
          setChatKey(nextChatKey);
          updateChatKey(nextChatKey);
        }}
        selectedPath={selectedPath}
        setSelectedPath={(nextPath) => {
          setSelectedPath(nextPath);
          updateSelectedPath(nextPath);
        }}
      />
    );
  }

  const view = render(<StatefulAskOpsContent />);

  return { ...view, setConfig, setChatKey, setSelectedPath };
}

describe("AskOpsContent", () => {
  const originalInventoryEnvironment = process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV;

  afterAll(() => {
    if (originalInventoryEnvironment === undefined) {
      delete process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV;
    } else {
      process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = originalInventoryEnvironment;
    }
  });

  beforeEach(() => {
    process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = "nonprod";
    localStorage.clear();
    jest.clearAllMocks();
    mockAuthRoles = [];
    mockAuthGroups = [];
    mockAuthAppRole = "user";
    mockInventoryRoles = [];
    mockOrderEntryRoles = [];
    mockOrderEntryGroups = [];
    mockOrderEntryAudience = "order-entry-client-id";
    mockOrderEntryAccountExists = true;
    mockAcquireToken.mockResolvedValue("main-sso-token");
    mockOrderEntryLoginRedirect.mockResolvedValue(undefined);
    (loadOrderEntryAuthSettings as jest.Mock).mockResolvedValue({
      clientId: "order-entry-client-id",
      environment: "nonprod",
      accessClaims: [
        "DLHEO-NONPROD-OrderEntryRagAdmin",
        "azad.dlheononprod.OrderEntryRagAppAdmin",
        "DLHEO-NONPROD-OrderEntryRagUser",
        "azad.dlheononprod.OrderEntryRagAppUser",
      ],
    });
    (createOrderEntryMsalInstance as jest.Mock).mockImplementation(async () => ({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getActiveAccount: jest.fn().mockReturnValue(null),
      getAllAccounts: () => mockOrderEntryAccountExists ? [{
        localAccountId: "order-entry-account",
        username: "test.user@example.com",
        idTokenClaims: {
          aud: mockOrderEntryAudience,
          roles: mockOrderEntryRoles,
          groups: mockOrderEntryGroups,
        },
      }] : [],
      setActiveAccount: jest.fn(),
      loginRedirect: mockOrderEntryLoginRedirect,
    }));
    (createInventoryMsalInstance as jest.Mock).mockImplementation(async () => ({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getActiveAccount: jest.fn().mockReturnValue(null),
      getAllAccounts: () => [{
        localAccountId: "inventory-account",
        username: "test.user@example.com",
        idTokenClaims: { aud: INVENTORY_CLIENT_ID, roles: mockInventoryRoles },
      }],
      setActiveAccount: jest.fn(),
    }));
  });

  it("renders default AskOps header text", async () => {
    renderAskOpsContent();

    expect(
      await screen.findByText(/what can i help with today\?/i)
    ).toBeInTheDocument();
  });

  it("falls back to the registered AskOps agent for invalid runtime URLs", async () => {
    render(
      <AskOpsContent
        config={{ runtimeUrl: "https://example.com/mcp", agent: "unknown-agent" }}
        setConfig={jest.fn()}
        chatKey={0}
        setChatKey={jest.fn()}
        selectedPath={["askops"]}
        setSelectedPath={jest.fn()}
      />
    );

    expect(await screen.findByTestId("copilot-kit")).toHaveAttribute("data-runtime-url", "/api/copilotkit/askops");
    expect(screen.getByTestId("copilot-kit")).toHaveAttribute("data-agent", "askops-agent");
  });

  it("shows and hides the history sidebar", async () => {
    renderAskOpsContent();

    const historyButton = screen.getByRole("button", { name: "History" });
    fireEvent.click(historyButton);

    expect(await screen.findByRole("heading", { name: "Chats" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search chats")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hide History" }));

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Chats" })).not.toBeInTheDocument();
    });
  });

  it("creates an initial thread and shows it in history", async () => {
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: "History" }));

    expect(await screen.findByText("New AskOps chat")).toBeInTheDocument();
  });

  it("filters history threads using search", async () => {
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(await screen.findByText("New AskOps chat")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Search chats"), {
      target: { value: "does-not-match" },
    });

    expect(await screen.findByText("No matching chats")).toBeInTheDocument();
  });

  it("archives the active thread", async () => {
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(await screen.findByText("New AskOps chat")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Archive" }));

    expect(await screen.findByText("Archived")).toBeInTheDocument();
    expect(screen.getByText("New AskOps chat")).toBeInTheDocument();
  });

  it("restores a persisted chat history and active thread", async () => {
    const thread = {
      id: "thread-saved",
      title: "Saved operations chat",
      agentId: "askops-agent",
      agentLabel: "AskOps",
      runtimeUrl: "/api/copilotkit/askops",
      selectedPath: ["askops"],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      preview: "Check recent updates",
      hasMessages: true,
      sessionKey: 42,
    };
    localStorage.setItem("askops-chat-history-v11", JSON.stringify({
      threadsByAgent: { "askops-agent": [thread] },
      activeThreadIdByAgent: { "askops-agent": "thread-saved" },
    }));

    renderAskOpsContent();
    fireEvent.click(await screen.findByRole("button", { name: "History" }));

    expect(await screen.findByText("Saved operations chat")).toBeInTheDocument();
    expect(screen.getByText("AskOps")).toBeInTheDocument();
  });

  it("recovers from malformed persisted history by creating a new thread", async () => {
    localStorage.setItem("askops-chat-history-v11", "not-json");

    renderAskOpsContent();
    fireEvent.click(await screen.findByRole("button", { name: "History" }));

    expect(await screen.findByText("New AskOps chat")).toBeInTheDocument();
  });

  it("restores disco in the existing AskDisconnect persona", async () => {
    localStorage.setItem(
      "askops-selected-agent",
      JSON.stringify({
        agentId: "disco-agent",
        runtimeUrl: "/api/copilotkit/disco",
        path: ["AskDisconnect"],
        label: "AskDisconnect",
      })
    );

    const { setConfig, setSelectedPath, setChatKey } = renderAskOpsContent();

    await waitFor(() => expect(setConfig).toHaveBeenCalledWith({
      agent: "disco-agent",
      runtimeUrl: "/api/copilotkit/disco",
    }));
    expect(setSelectedPath).toHaveBeenCalledWith(["AskDisconnect"]);
    expect(setChatKey).toHaveBeenCalled();
    expect(screen.getAllByRole("button", { name: /AskDisconnect/ })).toHaveLength(1);
  });

  it("ticks an unknown dynamic agent using its matching nav id and path", async () => {
    localStorage.setItem("askops-selected-agent", JSON.stringify({
      agentId: "custom-agent",
      runtimeUrl: "/api/copilotkit/agent/custom-agent",
      path: ["custom-agent"],
      label: "Custom Agent",
    }));

    function DynamicChat() {
      const [config, setConfig] = React.useState({ runtimeUrl: "/api/copilotkit/askops", agent: "askops-agent" });
      const [selectedPath, setSelectedPath] = React.useState(["askops"]);
      const [chatKey, setChatKey] = React.useState(0);
      return <AskOpsContent config={config} setConfig={setConfig} selectedPath={selectedPath}
        setSelectedPath={setSelectedPath} chatKey={chatKey} setChatKey={setChatKey} />;
    }

    render(<DynamicChat />);

    const agentButton = await screen.findByRole("button", { name: /Custom Agent/ });
    await waitFor(() => expect(agentButton.querySelector(".lucide-check")).toBeInTheDocument());
    expect(screen.getByText("Custom-Agent")).toBeInTheDocument();
    expect(screen.getByTestId("copilot-kit")).toHaveAttribute("data-agent", "custom-agent");
    expect(screen.getByTestId("copilot-kit")).toHaveAttribute("data-runtime-url", "/api/copilotkit/agent/custom-agent");
  });

  it("keeps the static disco runtime when history contains an old dynamic disco thread", async () => {
    localStorage.setItem("askops-selected-agent", JSON.stringify({
      agentId: "disco-agent",
      runtimeUrl: "/api/copilotkit/disco",
      path: ["AskDisconnect"],
    }));
    localStorage.setItem("askops-chat-history-v11", JSON.stringify({
      threadsByAgent: {
        "disco-agent": [{
          id: "old-disco", title: "Old disco chat", agentId: "disco-agent",
          agentLabel: "AskDisconnect", runtimeUrl: "/api/copilotkit/agent/disco",
          selectedPath: ["AskDisconnect"], createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z", hasMessages: true, sessionKey: 1,
        }],
      },
      activeThreadIdByAgent: { "disco-agent": "old-disco" },
    }));

    function StaticDiscoChat() {
      const [config, setConfig] = React.useState({ runtimeUrl: "/api/copilotkit/askops", agent: "askops-agent" });
      const [selectedPath, setSelectedPath] = React.useState(["askops"]);
      const [chatKey, setChatKey] = React.useState(0);
      return <AskOpsContent config={config} setConfig={setConfig} selectedPath={selectedPath}
        setSelectedPath={setSelectedPath} chatKey={chatKey} setChatKey={setChatKey} />;
    }

    render(<StaticDiscoChat />);

    await waitFor(() => {
      const history = JSON.parse(localStorage.getItem("askops-chat-history-v11") || "{}");
      const activeId = history.activeThreadIdByAgent?.["disco-agent"];
      const activeThread = history.threadsByAgent?.["disco-agent"]?.find((thread: { id: string }) => thread.id === activeId);
      expect(activeThread?.runtimeUrl).toBe("/api/copilotkit/disco");
    });
  });

  it("collapses the navigation sidebar and restores it", async () => {
    const { container } = renderAskOpsContent();

    const collapseButton = screen.getAllByRole("button")[0];
    fireEvent.click(collapseButton);
    expect(container.querySelector("aside")).toHaveClass("w-[84px]");

    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(container.querySelector("aside")).toHaveClass("w-[290px]");
  });

  it("switches to a capability persona and opens its child navigation", async () => {
    const { setConfig, setSelectedPath } = renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskDisconnect/ }));
    expect(setConfig).toHaveBeenCalledWith({
      runtimeUrl: "/api/copilotkit/disco",
      agent: "disco-agent",
    });
    expect(setSelectedPath).toHaveBeenCalledWith(["AskDisconnect"]);
    expect(mockAcquireToken).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "home" })).toBeInTheDocument();
  });

  it("requests the main SSO token when switching to AskOps home", () => {
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskOps home/i }));

    expect(mockAcquireToken).toHaveBeenCalledTimes(1);
  });

  it("opens Disconnect Home while preserving AskDisconnect navigation defaults", async () => {
    const { setSelectedPath } = renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskDisconnect/ }));
    fireEvent.click(await screen.findByRole("button", { name: "home" }));

    expect(mockPush).toHaveBeenCalledWith("/disconnecthome");
    expect(StorageUtils.safeRemoveSessionItem).toHaveBeenCalledWith("selectedRole");
    expect(StorageUtils.safeRemoveSessionItem).toHaveBeenCalledWith("selectedNetwork");
    expect(StorageUtils.safeSetSessionItem).not.toHaveBeenCalledWith("selectedRole", "order-entry");
    expect(StorageUtils.safeSetSessionItem).not.toHaveBeenCalledWith("selectedNetwork", "GREEN");
    expect(StorageUtils.safeSetSessionItem).not.toHaveBeenCalledWith("selectedOrderingSystem", "SDP");
    expect(setSelectedPath).toHaveBeenCalledWith(["AskDisconnect", "home"]);
  });

  it.each(["user", "admin"])("allows an AskOps %s to open AskDisconnect without additional application roles", async (appRole) => {
    mockAuthAppRole = appRole;
    mockAuthRoles = [appRole];
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskDisconnect/ }));

    expect(await screen.findByTestId("copilot-kit")).toHaveAttribute(
      "data-runtime-url",
      "/api/copilotkit/disco",
    );
    expect(screen.getByTestId("copilot-kit")).toHaveAttribute("data-agent", "disco-agent");
    expect(screen.queryByRole("link", { name: "Request access in MyAccess" })).not.toBeInTheDocument();
    expect(createAskOpsMsalInstance).not.toHaveBeenCalled();
    expect(createInventoryMsalInstance).not.toHaveBeenCalled();
    expect(mockAcquireToken).toHaveBeenCalledTimes(1);
  });

  it("allows AskDisconnect while Order Entry sign-in is pending", async () => {
    mockOrderEntryAccountExists = false; // Simulate no Order Entry account
    renderAskOpsContent();
    fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));
    
    await waitFor(() => expect(mockOrderEntryLoginRedirect).toHaveBeenCalled());
    expect(screen.getByRole("status")).toHaveTextContent("Verifying Order Entry access...");

    fireEvent.click(screen.getByRole("button", { name: /AskDisconnect/ }));

    expect(await screen.findByTestId("copilot-kit")).toHaveAttribute("data-agent", "disco-agent");
    expect(screen.queryByText("Verifying Order Entry access...")).not.toBeInTheDocument();
  });

  it("shows the AskInventory dashboard for an inventory user", async () => {
    mockInventoryRoles = ["inventoryuser"];
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));

    expect(await screen.findByTestId("inventory-kpi-dashboard")).toBeInTheDocument();
    expect(mockAcquireToken).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Request access in MyAccess" })).not.toBeInTheDocument();
  });

  it.each([
    ["a demarc-only user", ["demarcuser"]],
    ["a user with no roles", []],
    ["a generic user", ["user"]],
    ["a generic admin", ["admin"]],
  ])("shows the Inventory role request instead of the KPI dashboard for %s", async (_label, roles) => {
    mockInventoryRoles = roles;
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));

    expect(await screen.findByText("Inventory access required")).toBeInTheDocument();
    expect(screen.getByText(/Your account needs the Inventory User role to view the KPI dashboard/)).toBeInTheDocument();
    expect(screen.getByText("DLHEO-NONPROD-InventoryUser")).toBeInTheDocument();
    expect(screen.getByText("azad.dlheononprod.InventoryUser")).toBeInTheDocument();
    expect(screen.queryByText("DLHEO-NONPROD-DemarcUser")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request access in MyAccess" })).toHaveAttribute("href", INVENTORY_MYACCESS_URL);
    expect(screen.queryByTestId("inventory-kpi-dashboard")).not.toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("does not use AskOps roles to authorize the AskInventory dashboard", async () => {
    mockAuthRoles = ["inventoryuser"];
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));

    expect(await screen.findByText("Inventory access required")).toBeInTheDocument();
    expect(screen.queryByTestId("inventory-kpi-dashboard")).not.toBeInTheDocument();
  });

  it("does not navigate to Inventory while SSO is pending", async () => {
    (createInventoryMsalInstance as jest.Mock).mockImplementation(() => new Promise(() => {}));
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));
    fireEvent.click(screen.getByRole("button", { name: "Inventory" }));

    expect(screen.getByText("Signing in to Inventory...")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("keeps MyAccess in chat instead of navigating a demarc-only user to Inventory", async () => {
    mockInventoryRoles = ["demarcuser"];
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));
    await screen.findByText("Inventory access required");
    fireEvent.click(screen.getByRole("button", { name: "Inventory" }));

    expect(screen.getByRole("link", { name: "Request access in MyAccess" })).toBeInTheDocument();
    expect(screen.getByText("DLHEO-NONPROD-InventoryUser")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("navigates to Inventory Upload after checking access in chat", async () => {
    mockInventoryRoles = ["inventoryuser"];
    const { setSelectedPath } = renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Inventory" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/inventory/upload"));
    expect(StorageUtils.safeSetSessionItem).not.toHaveBeenCalled();
    expect(setSelectedPath).toHaveBeenCalledWith(["AskInventory", "inventory"]);
  });

  it("navigates to DEMARC for a demarc-only user", async () => {
    mockInventoryRoles = ["demarcuser"];
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));
    await screen.findByText("Inventory access required");
    fireEvent.click(screen.getByRole("button", { name: "DEMARC" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/inventory/demarc"));
    expect(screen.queryByTestId("inventory-kpi-dashboard")).not.toBeInTheDocument();
  });

  it("navigates to Inventory Training after checking access", async () => {
    mockInventoryRoles = ["inventoryuser"];
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));
    await screen.findByTestId("inventory-kpi-dashboard");
    fireEvent.click(screen.getByRole("button", { name: "Inventory Training" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/inventory/inventory-training"));
  });

  it("restores the selected DEMARC destination after an SSO return", async () => {
    mockInventoryRoles = ["demarcuser"];
    localStorage.setItem("askops-selected-agent", JSON.stringify({
      agentId: "askops-agent",
      runtimeUrl: "/api/copilotkit/askops",
      path: ["AskInventory", "demarc"],
    }));

    renderAskOpsContent();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/inventory/demarc"));
    expect(screen.getByRole("button", { name: "Inventory" })).toBeInTheDocument();
  });

  it.each([
    ["DEMARC", "/inventory/demarc"],
    ["Inventory", "/inventory/upload"],
    ["Inventory Training", "/inventory/inventory-training"],
  ])("returns to the AskInventory KPI dashboard without redirecting again from %s", async (label, destination) => {
    mockInventoryRoles = ["demarcuser", "inventoryuser"];
    const view = renderAskOpsContent();
    fireEvent.click(screen.getByRole("button", { name: /AskDisconnect/ }));
    await screen.findByTestId("copilot-kit");
    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));
    await screen.findByTestId("inventory-kpi-dashboard");
    fireEvent.click(screen.getByRole("button", { name: label }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(destination));
    expect(JSON.parse(localStorage.getItem("askops-selected-agent") || "{}")).toEqual({
      agentId: "askops-agent",
      runtimeUrl: "/api/copilotkit/askops",
      path: ["AskInventory", "kpi-intelligence"],
    });
    view.unmount();
    mockPush.mockClear();

    const { setSelectedPath } = renderAskOpsContent();

    expect(await screen.findByTestId("inventory-kpi-dashboard")).toBeInTheDocument();
    expect(setSelectedPath).toHaveBeenCalledWith(["AskInventory", "kpi-intelligence"]);
    expect(screen.queryByTestId("copilot-kit")).not.toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("shows DEMARC MyAccess inside the content area for an inventory-only user", async () => {
    mockInventoryRoles = ["inventoryuser"];
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskInventory/ }));
    await screen.findByTestId("inventory-kpi-dashboard");
    fireEvent.click(screen.getByRole("button", { name: "DEMARC" }));

    expect(await screen.findByText("Demarc access required")).toBeInTheDocument();
    expect(screen.getByText("DLHEO-NONPROD-DemarcUser")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request access in MyAccess" }).closest("main")).not.toHaveClass("min-h-screen");
    expect(screen.queryByTestId("inventory-demarc")).not.toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("opens Order Entry only when the non-prod Order Entry claim is present", async () => {
    mockOrderEntryRoles = ["DLHEO-NONPROD-OrderEntryRagUser"];
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));

    expect(await screen.findByTestId("copilot-kit")).toHaveAttribute(
      "data-runtime-url",
      "/api/copilotkit/order-entry",
    );
    expect(screen.queryByRole("link", { name: "Request access in MyAccess" })).not.toBeInTheDocument();
  });

  it.each(["user", "admin", " USER ", "Admin"])(
    "opens Order Entry for the configured application's explicit %s role",
    async (role) => {
      mockOrderEntryRoles = [role];
      renderAskOpsContent();

      fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));

      expect(await screen.findByTestId("copilot-kit")).toHaveAttribute(
        "data-runtime-url",
        "/api/copilotkit/order-entry",
      );
      expect(screen.queryByText("Order Entry access required")).not.toBeInTheDocument();
    },
  );

  it.each(["OrderEntryRag", "inventoryadmin", "DLHEO-PROD-OrderEntryRagUser"])(
    "does not grant Order Entry for an unconfigured role claim %s",
    async (role) => {
      mockOrderEntryRoles = [role];
      renderAskOpsContent();

      fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));

      expect(await screen.findByText("Order Entry access required")).toBeInTheDocument();
      expect(screen.getByText("Order Entry access required").closest("main")).toHaveClass("min-h-full");
      expect(screen.getByText("Order Entry access required").closest("main")).not.toHaveClass("min-h-screen");
      expect(screen.getByText("DLHEO-NONPROD-OrderEntryRagUser")).toBeInTheDocument();
      expect(screen.queryByText("DLHEO-PROD-OrderEntryRagUser")).not.toBeInTheDocument();
      expect(screen.queryByTestId("copilot-kit")).not.toBeInTheDocument();
    },
  );

  it.each(["user", "admin"])(
    "does not use the main portal's %s role when the Order Entry token has no roles",
    async (appRole) => {
      mockAuthAppRole = appRole;
      mockAuthRoles = [appRole];
      mockOrderEntryRoles = [];
      renderAskOpsContent();

      fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));

      expect(await screen.findByText("Order Entry access required")).toBeInTheDocument();
      expect(screen.queryByTestId("copilot-kit")).not.toBeInTheDocument();
    },
  );

  it.each(["user", "admin"])(
    "does not accept explicit %s from another application's token",
    async (role) => {
      mockOrderEntryAudience = "another-client";
      mockOrderEntryRoles = [role];
      renderAskOpsContent();

      fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));

      await waitFor(() => expect(mockOrderEntryLoginRedirect).toHaveBeenCalled());
      expect(screen.queryByTestId("copilot-kit")).not.toBeInTheDocument();
    },
  );

  it("starts Order Entry login when no account for its configured client exists", async () => {
    mockOrderEntryAccountExists = false;
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));

    await waitFor(() => expect(mockOrderEntryLoginRedirect).toHaveBeenCalledWith({
      scopes: ["openid", "profile"],
    }));
    expect(screen.getByRole("status")).toHaveTextContent("Verifying Order Entry access...");
    expect(screen.queryByTestId("copilot-kit")).not.toBeInTheDocument();
  });

  it("rejects a matching role claim from a token issued to another client", async () => {
    mockOrderEntryAudience = "another-client";
    mockOrderEntryRoles = ["DLHEO-NONPROD-OrderEntryRagUser"];
    renderAskOpsContent();

    fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));

    await waitFor(() => expect(mockOrderEntryLoginRedirect).toHaveBeenCalled());
    expect(screen.queryByTestId("copilot-kit")).not.toBeInTheDocument();
  });

  it("returns to the previous assistant from the Order Entry denied view", async () => {
    mockOrderEntryRoles = [];
    renderAskOpsContent();
    fireEvent.click(screen.getByRole("button", { name: /AskDisconnect/ }));
    expect(await screen.findByTestId("copilot-kit")).toHaveAttribute("data-agent", "disco-agent");

    fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));
    expect(await screen.findByText("Order Entry access required")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to previous assistant" }));

    expect(await screen.findByTestId("copilot-kit")).toHaveAttribute("data-agent", "disco-agent");
    expect(screen.queryByText("Order Entry access required")).not.toBeInTheDocument();
  });

  it("uses the Order Entry-specific callback and completes sign-in", async () => {
    render(<OrderEntryAuthCallbackPage />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/home"));
  });

  it("shows only current-environment claims when Entra denies Order Entry assignment", async () => {
    mockOrderEntryAccountExists = false;
    mockOrderEntryLoginRedirect.mockRejectedValueOnce(
      new Error("AADSTS50105: User is not assigned to OrderEntryRag"),
    );
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      renderAskOpsContent();
      fireEvent.click(screen.getByRole("button", { name: /AskOrderEntry/ }));

      expect(await screen.findByText("Order Entry access required")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Request access in MyAccess" })).toHaveAttribute(
        "href",
        INVENTORY_MYACCESS_URL,
      );
      expect(screen.queryByText("DLHEO-PROD-OrderEntryRagUser")).not.toBeInTheDocument();
    } finally {
      consoleError.mockRestore();
    }
  });
  it("renders suggestion, detail, response, result, and fallback tool payloads", async () => {
    renderAskOpsContent();

    const { useRenderTool } = require("@copilotkit/react-core/v2");
    expect(screen.getByText("Navigation")).toBeInTheDocument();

    const registration = (useRenderTool as jest.Mock).mock.calls
      .map(([options]) => options)
      .find((options) => options.name === "*");
    expect(registration).toBeDefined();

    const renderTool = registration.render;
    const suggestionView = renderTool({
      name: "suggest-tools",
      status: "complete",
      parameters: {
        title: "Suggested actions",
        items: [
          { id: "one", title: "First action", subtitle: "First subtitle" },
          { id: "two", title: "Second action" },
          { id: "three", title: "Third action" },
        ],
      },
    });
    const detailsView = renderTool({
      name: "details-tool",
      status: "complete",
      parameters: {
        title: "Operational details",
        details: [
          { label: "Owner", value: "Operations" },
          { label: "Status", value: "Ready" },
        ],
      },
    });
    const responseView = renderTool({
      name: "response-tool",
      status: "complete",
      parameters: {
        title: "Response",
        body: "Response body",
        badge: "Verified",
        source: "Operations API",
        actionLabel: "Open result",
      },
    });
    const resultView = renderTool({
      name: "result-tool",
      status: "complete",
      result: { title: "Result suggestions", items: [{ id: "result", title: "Result item" }] },
    });
    const fallbackView = renderTool({
      name: "raw-tool",
      status: "inProgress",
      result: { value: "raw result" },
    });

    render(<>{suggestionView}{detailsView}{responseView}{resultView}{fallbackView}</>);

    expect(screen.getByText("Suggested actions")).toBeInTheDocument();
    expect(screen.getByText("First action")).toBeInTheDocument();
    expect(screen.getByText("Operational details")).toBeInTheDocument();
    expect(screen.getByText("Operations")).toBeInTheDocument();
    expect(screen.getByText("Response")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getByText("Result suggestions")).toBeInTheDocument();
    expect(screen.getByText(/raw-tool/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show more (1 more)" }));
    expect(screen.getByText("Third action")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open result" }));
  });

});
