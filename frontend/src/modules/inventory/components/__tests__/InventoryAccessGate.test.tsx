import { render, screen, waitFor } from "@testing-library/react";
import InventoryAccessGate from "../InventoryAccessGate";
import InventoryAuthCallback from "../InventoryAuthCallback";
import {
  createInventoryMsalInstance,
  INVENTORY_POST_LOGIN_PATH_KEY,
  INVENTORY_CLIENT_ID,
  INVENTORY_MYACCESS_URL,
} from "@/modules/inventory/utils/moduleAuthConfig";
import { buildInventoryAccess } from "@/modules/inventory/hooks/useInventoryAccess";

const mockReplace = jest.fn();
let mockPathname = "/inventory/upload";

jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock("@/modules/inventory/utils/moduleAuthConfig", () => ({
  getInventoryAccessGroupNames: jest.requireActual("@/modules/inventory/utils/moduleAuthConfig").getInventoryAccessGroupNames,
  createInventoryMsalInstance: jest.fn(),
  inventoryLoginRequest: { scopes: ["openid", "profile"] },
  INVENTORY_CLIENT_ID: "inventory-client-id",
  INVENTORY_POST_LOGIN_PATH_KEY: "inventory-post-login-path",
  rememberInventoryPostLoginPath: jest.fn((pathname: string) => {
    jest.requireActual<typeof import("@/modules/inventory/utils/moduleAuthConfig")>(
      "@/modules/inventory/utils/moduleAuthConfig",
    ).rememberInventoryPostLoginPath(pathname);
  }),
  consumeInventoryPostLoginPath: jest.fn((fallbackPath: string) => {
    return jest.requireActual<typeof import("@/modules/inventory/utils/moduleAuthConfig")>(
      "@/modules/inventory/utils/moduleAuthConfig",
    ).consumeInventoryPostLoginPath(fallbackPath);
  }),
  INVENTORY_MYACCESS_URL: "https://myaccess.microsoft.com/@centurylink.onmicrosoft.com#/access-packages",
}));

jest.mock("@/modules/disconnect/store/authStore", () => {
  const actual = jest.requireActual("@/modules/disconnect/store/authStore");
  return {
    ...actual,
  };
});

jest.mock("@/modules/inventory/store/inventoryAuthStore", () => ({
  useInventoryAuthStore: jest.fn((selector: (state: {
    setAccount: jest.Mock;
    setStatus: jest.Mock;
  }) => unknown) => selector({
    setAccount: jest.fn(),
    setStatus: jest.fn(),
  })),
}));

const mockCreateInstance = createInventoryMsalInstance as jest.Mock;

describe("InventoryAccessGate", () => {
  const originalEnvironment = process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV;

  afterAll(() => {
    if (originalEnvironment === undefined) {
      delete process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV;
    } else {
      process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = originalEnvironment;
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = "nonprod";
    mockPathname = "/inventory/upload";
    sessionStorage.clear();
  });

  it("starts module login when the inventory app account is missing", async () => {
    const loginRedirect = jest.fn().mockResolvedValue(undefined);
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getActiveAccount: jest.fn().mockReturnValue(null),
      getAllAccounts: jest.fn().mockReturnValue([]),
      loginRedirect,
    });

    render(<InventoryAccessGate><p>Protected content</p></InventoryAccessGate>);

    await waitFor(() => expect(loginRedirect).toHaveBeenCalledWith({
      scopes: ["openid", "profile"],
    }));
    expect(sessionStorage.getItem(INVENTORY_POST_LOGIN_PATH_KEY)).toBe("/inventory/upload");
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });

  it.each([
      ["nonprod", "/inventory/demarc", "DemarcUser"],
      ["nonprod", "/inventory/upload", "InventoryUser"],
      ["prod", "/inventory/demarc", "DemarcUser"],
      ["prod", "/inventory/upload", "InventoryUser"],
      ["prod", "/inventory", "DemarcUser"],
    ])("shows %s access groups for %s", async (environment, pathname, suffix) => {
      process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = environment;
      mockPathname = pathname;
      mockCreateInstance.mockResolvedValue({
        handleRedirectPromise: jest.fn().mockResolvedValue(null),
        getActiveAccount: jest.fn().mockReturnValue(null),
        getAllAccounts: jest.fn().mockReturnValue([{
          localAccountId: "1",
          username: "person@example.com",
          idTokenClaims: { aud: INVENTORY_CLIENT_ID, roles: [] },
        }]),
        setActiveAccount: jest.fn(),
      });

      render(<InventoryAccessGate><p>Protected content</p></InventoryAccessGate>);

      expect(await screen.findByText(`DLHEO-${environment.toUpperCase()}-${suffix}`)).toBeInTheDocument();
      expect(screen.getByText(`azad.dlheo${environment}.${suffix}`)).toBeInTheDocument();
      expect(screen.queryByText("demarcuser")).not.toBeInTheDocument();
      expect(screen.queryByText("inventoryuser")).not.toBeInTheDocument();
      expect(screen.queryByText(`DLHEO-${environment === "prod" ? "NONPROD" : "PROD"}-${suffix}`)).not.toBeInTheDocument();
      expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
      if (pathname === "/inventory") {
        expect(screen.getByText("DLHEO-PROD-InventoryUser")).toBeInTheDocument();
        expect(screen.getByText("azad.dlheoprod.InventoryUser")).toBeInTheDocument();
      }
  });

  it.each(["/askops", "/home"])("starts inventory sign-in from %s without exposing the dashboard", async (pathname) => {
    mockPathname = pathname;
    const loginRedirect = jest.fn().mockResolvedValue(undefined);
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getActiveAccount: jest.fn().mockReturnValue(null),
      getAllAccounts: jest.fn().mockReturnValue([]),
      loginRedirect,
    });

    render(
      <InventoryAccessGate accessPath="/inventory/kpi-intelligence">
        <p>Protected dashboard</p>
      </InventoryAccessGate>,
    );

    await waitFor(() => expect(loginRedirect).toHaveBeenCalledWith({
      scopes: ["openid", "profile"],
    }));
    expect(sessionStorage.getItem(INVENTORY_POST_LOGIN_PATH_KEY)).toBe(pathname);
    expect(screen.getByText("Signing in to Inventory...")).toBeInTheDocument();
    expect(screen.queryByText("Protected dashboard")).not.toBeInTheDocument();
  });

  it("admits an inventory user on inventory routes", async () => {
    const account = {
      localAccountId: "1",
      username: "person@example.com",
      name: "Inventory User",
      idTokenClaims: {
        aud: INVENTORY_CLIENT_ID,
        roles: ["inventoryuser"],
      },
    };

    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getActiveAccount: jest.fn().mockReturnValue(null),
      getAllAccounts: jest.fn().mockReturnValue([account]),
      setActiveAccount: jest.fn(),
    });

    render(<InventoryAccessGate><p>Protected content</p></InventoryAccessGate>);

    expect(await screen.findByText("Protected content")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Request access in MyAccess" })).not.toBeInTheDocument();
  });

  it("admits an inventory group member on inventory routes", async () => {
    const account = {
      localAccountId: "1",
      username: "person@example.com",
      name: "Inventory Group User",
      idTokenClaims: {
        aud: INVENTORY_CLIENT_ID,
        groups: ["DLHEO-NONPROD-InventoryUser"],
      },
    };

    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getActiveAccount: jest.fn().mockReturnValue(null),
      getAllAccounts: jest.fn().mockReturnValue([account]),
      setActiveAccount: jest.fn(),
    });

    render(<InventoryAccessGate><p>Protected content</p></InventoryAccessGate>);

    expect(await screen.findByText("Protected content")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Request access in MyAccess" })).not.toBeInTheDocument();
  });

  it("shows MyAccess URL for demarc-only users on inventory pages", async () => {
    const account = {
      localAccountId: "1",
      username: "person@example.com",
      name: "Demarc User",
      idTokenClaims: {
        aud: INVENTORY_CLIENT_ID,
        roles: ["demarcuser"],
      },
    };

    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getActiveAccount: jest.fn().mockReturnValue(null),
      getAllAccounts: jest.fn().mockReturnValue([account]),
      setActiveAccount: jest.fn(),
    });

    render(<InventoryAccessGate><p>Protected content</p></InventoryAccessGate>);

    expect(await screen.findByText("Inventory access required")).toBeInTheDocument();
    expect(screen.getByText(/In MyAccess, request membership in the following access group:/)).toBeInTheDocument();
    expect(screen.getByText("DLHEO-NONPROD-InventoryUser")).toBeInTheDocument();
    expect(screen.getByText("azad.dlheononprod.InventoryUser")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request access in MyAccess" })).toHaveAttribute("href", INVENTORY_MYACCESS_URL);
    expect(screen.getByText(INVENTORY_MYACCESS_URL)).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });

  it("shows MyAccess URL for inventory-only users on demarc pages", async () => {
    mockPathname = "/inventory/demarc";

    const account = {
      localAccountId: "1",
      username: "person@example.com",
      name: "Inventory User",
      idTokenClaims: {
        aud: INVENTORY_CLIENT_ID,
        roles: ["inventoryuser"],
      },
    };

    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getActiveAccount: jest.fn().mockReturnValue(null),
      getAllAccounts: jest.fn().mockReturnValue([account]),
      setActiveAccount: jest.fn(),
    });

    render(<InventoryAccessGate><p>Protected content</p></InventoryAccessGate>);

    expect(await screen.findByText("Demarc access required")).toBeInTheDocument();
    expect(screen.getByText(/In MyAccess, request membership in the following access group:/)).toBeInTheDocument();
    expect(screen.getByText("DLHEO-NONPROD-DemarcUser")).toBeInTheDocument();
    expect(screen.getByText("azad.dlheononprod.DemarcUser")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request access in MyAccess" })).toHaveAttribute("href", INVENTORY_MYACCESS_URL);
    expect(screen.getByText(INVENTORY_MYACCESS_URL)).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });

  it("shows MyAccess URL for users with no inventory roles", async () => {
    const account = {
      localAccountId: "1",
      username: "person@example.com",
      name: "Unauthorized User",
      idTokenClaims: {
        aud: INVENTORY_CLIENT_ID,
        roles: ["user", "appadmin"],
      },
    };

    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getActiveAccount: jest.fn().mockReturnValue(null),
      getAllAccounts: jest.fn().mockReturnValue([account]),
      setActiveAccount: jest.fn(),
    });

    render(<InventoryAccessGate><p>Protected content</p></InventoryAccessGate>);

    expect(await screen.findByText("Inventory access required")).toBeInTheDocument();
    expect(screen.queryByText("demarcuser")).not.toBeInTheDocument();
    expect(screen.getByText("DLHEO-NONPROD-InventoryUser")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request access in MyAccess" })).toHaveAttribute("href", INVENTORY_MYACCESS_URL);
    expect(screen.getByText(INVENTORY_MYACCESS_URL)).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });
});

describe("InventoryAuthCallback", () => {
  it("returns to AskOps after inventory sign-in", async () => {
    jest.clearAllMocks();
    sessionStorage.setItem(INVENTORY_POST_LOGIN_PATH_KEY, "/askops");
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      setActiveAccount: jest.fn(),
    });

    render(<InventoryAuthCallback redirectTo="/inventory" />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/askops"));
    expect(sessionStorage.getItem(INVENTORY_POST_LOGIN_PATH_KEY)).toBeNull();
  });

  it("returns to inventory after completing sign-in", async () => {
    jest.clearAllMocks();
    const account = { idTokenClaims: { aud: INVENTORY_CLIENT_ID } };
    const setActiveAccount = jest.fn();

    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue({ account }),
      setActiveAccount,
    });

    render(<InventoryAuthCallback redirectTo="/inventory" />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/inventory"));
    expect(setActiveAccount).toHaveBeenCalledWith(account);
  });

  it("returns to the originally requested inventory route after sign-in", async () => {
    jest.clearAllMocks();
    sessionStorage.setItem(INVENTORY_POST_LOGIN_PATH_KEY, "/inventory/demarc");

    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      setActiveAccount: jest.fn(),
    });

    render(<InventoryAuthCallback redirectTo="/inventory" />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/inventory/demarc"));
    expect(sessionStorage.getItem(INVENTORY_POST_LOGIN_PATH_KEY)).toBeNull();
  });

  it.each(["/home", "/askops"])("returns to AskInventory at %s after sign-in", async (pathname) => {
    jest.clearAllMocks();
    const { rememberInventoryPostLoginPath } =
      jest.requireActual<typeof import("@/modules/inventory/utils/moduleAuthConfig")>(
        "@/modules/inventory/utils/moduleAuthConfig",
      );
    rememberInventoryPostLoginPath(pathname);

    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      setActiveAccount: jest.fn(),
    });

    render(<InventoryAuthCallback redirectTo="/inventory" />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(pathname));
    expect(sessionStorage.getItem(INVENTORY_POST_LOGIN_PATH_KEY)).toBeNull();
  });

  it("keeps a failed callback in place and starts a fresh sign-in on retry", async () => {
    jest.clearAllMocks();
    const loginRedirect = jest.fn().mockResolvedValue(undefined);
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockRejectedValue(new Error("AADSTS70008: expired authorization code")),
      loginRedirect,
    });
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

    try {
      render(<InventoryAuthCallback redirectTo="/inventory" />);

      expect(await screen.findByRole("alert")).toHaveTextContent("Inventory sign-in failed");
      expect(mockReplace).not.toHaveBeenCalled();
      screen.getByRole("button", { name: "Try sign-in again" }).click();
      await waitFor(() => expect(loginRedirect).toHaveBeenCalledWith({
        scopes: ["openid", "profile"],
      }));
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe("inventory post-login paths", () => {
  const { rememberInventoryPostLoginPath, consumeInventoryPostLoginPath } =
    jest.requireActual<typeof import("@/modules/inventory/utils/moduleAuthConfig")>(
      "@/modules/inventory/utils/moduleAuthConfig",
    );

  beforeEach(() => sessionStorage.clear());

  it.each(["/home", "/askops", "/inventory", "/inventory/demarc", "/inventory/kpi-intelligence"])("preserves %s after sign-in", (pathname) => {
    rememberInventoryPostLoginPath(pathname);

    expect(consumeInventoryPostLoginPath("/inventory")).toBe(pathname);
    expect(sessionStorage.getItem(INVENTORY_POST_LOGIN_PATH_KEY)).toBeNull();
  });

  describe("inventory access group labels", () => {
    const { getInventoryAccessGroupNames } =
      jest.requireActual<typeof import("@/modules/inventory/utils/moduleAuthConfig")>(
        "@/modules/inventory/utils/moduleAuthConfig",
      );

    it.each(["", "development", "production"])("rejects invalid environment %s", (environment) => {
      expect(() => getInventoryAccessGroupNames("inventoryuser", environment)).toThrow(
        "NEXT_PUBLIC_INVENTORY_ACCESS_ENV must be nonprod or prod.",
      );
    });
  });

  it.each(["https://example.com", "/askops-other", "/home-other", "/home/other", "//example.com"])("rejects unsupported return path %s", (pathname) => {
    rememberInventoryPostLoginPath(pathname);
    expect(consumeInventoryPostLoginPath("/inventory")).toBe("/inventory");

    sessionStorage.setItem(INVENTORY_POST_LOGIN_PATH_KEY, pathname);
    expect(consumeInventoryPostLoginPath("/inventory")).toBe("/inventory");
  });
});

describe("buildInventoryAccess", () => {
  const originalEnvironment = process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV;

  afterEach(() => {
    if (originalEnvironment === undefined) {
      delete process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV;
    } else {
      process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = originalEnvironment;
    }
  });

  describe.each(["nonprod", "prod"])("%s access claims", (environment) => {
    it.each([
      ["DemarcUser", "alias", "roles"],
      ["DemarcUser", "name", "roles"],
      ["InventoryUser", "alias", "roles"],
      ["InventoryUser", "name", "roles"],
      ["DemarcUser", "alias", "groups"],
      ["DemarcUser", "name", "groups"],
      ["InventoryUser", "alias", "groups"],
      ["InventoryUser", "name", "groups"],
    ])("accepts %s %s in %s only for the configured environment", (suffix, format, source) => {
      process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = environment;
      const claim = format === "alias"
        ? `azad.dlheo${environment}.${suffix}`
        : `DLHEO-${environment.toUpperCase()}-${suffix}`;
      const access = buildInventoryAccess({
        roles: source === "roles" ? [claim] : [],
        groups: source === "groups" ? [claim] : [],
        resolved: true,
      });
      expect(access.hasDemarc).toBe(suffix === "DemarcUser");
      expect(access.hasInventory).toBe(suffix === "InventoryUser");
      expect(access.isRouteAllowed("/inventory/kpi-intelligence")).toBe(suffix === "InventoryUser");

      process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = environment === "prod" ? "nonprod" : "prod";
      const otherEnvironmentAccess = buildInventoryAccess({
        roles: source === "roles" ? [claim] : [],
        groups: source === "groups" ? [claim] : [],
        resolved: true,
      });
      expect(otherEnvironmentAccess.hasNone).toBe(true);
    });
  });

  it.each(["other-InventoryUser", "other.DemarcUser", "DLHEO-TEST-InventoryUser", "user", "admin"])(
    "rejects unconfigured claim %s",
    (claim) => {
      process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = "nonprod";
      expect(buildInventoryAccess({ roles: [claim], groups: [claim], resolved: true }).hasNone).toBe(true);
    },
  );

  it("normalizes configured claim names like Order RAG", () => {
    process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV = "nonprod";
    const access = buildInventoryAccess({
      roles: ["  AZAD.DLHEONONPROD.INVENTORYUSER  "],
      groups: ["https://example.com/claims/DLHEO-NONPROD-DemarcUser"],
      resolved: true,
    });
    expect(access.hasBoth).toBe(true);
  });

  it("allows DEMARC and inventory routes when both roles are present", () => {
    const access = buildInventoryAccess({
      roles: ["demarcuser", "inventoryuser"],
      resolved: true,
    });

    expect(access.hasDemarc).toBe(true);
    expect(access.hasInventory).toBe(true);
    expect(access.isRouteAllowed("/inventory/demarc")).toBe(true);
    expect(access.isRouteAllowed("/inventory/upload")).toBe(true);
    expect(access.isRouteAllowed("/inventory/inventory-training")).toBe(true);
  });

  it("allows inventory training for inventoryuser", () => {
    const access = buildInventoryAccess({
      roles: ["inventoryuser"],
      resolved: true,
    });

    expect(access.hasDemarc).toBe(false);
    expect(access.hasInventory).toBe(true);
    expect(access.isRouteAllowed("/inventory/inventory-training")).toBe(true);
    expect(access.isRouteAllowed("/inventory/kpi-intelligence")).toBe(true);
  });

  it("uses demarc as the default route for demarc-only users", () => {
    const access = buildInventoryAccess({
      roles: ["demarcuser"],
      resolved: true,
    });

    expect(access.defaultRoute).toBe("/inventory/demarc");
  });

  it("denies access when neither scoped role is present", () => {
    const access = buildInventoryAccess({
      roles: ["user", "appadmin"],
      resolved: true,
    });

    expect(access.hasDemarc).toBe(false);
    expect(access.hasInventory).toBe(false);
    expect(access.hasNone).toBe(true);
    expect(access.defaultRoute).toBe("/inventory/demarc");
    expect(access.isRouteAllowed("/inventory/demarc")).toBe(false);
    expect(access.isRouteAllowed("/inventory/upload")).toBe(false);
  });
});