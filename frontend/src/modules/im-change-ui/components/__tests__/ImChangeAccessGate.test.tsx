import { render, screen, waitFor } from "@testing-library/react";
import ImChangeAccessGate from "../ImChangeAccessGate";
import ImChangeAuthCallback from "../ImChangeAuthCallback";
import {
  createImChangeMsalInstance,
  getImChangeClientId,
  IM_CHANGE_CLIENT_ID,
} from "@im-change-ui/utils/moduleAuthConfig";

const mockReplace = jest.fn();
let mockPathname = "/im-change-ui/incident";

jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock("@im-change-ui/utils/moduleAuthConfig", () => ({
  createImChangeMsalInstance: jest.fn(),
  getImChangeClientId: jest.fn().mockReturnValue("3380782b-0814-4f5b-ae45-bb946547da94"),
  getImChangeCallbackPath: (pathname: string) =>
    pathname.startsWith("/im-change-ui/change")
      ? "/change-auth/callback"
      : "/incident-auth/callback",
  imChangeLoginRequest: { scopes: ["openid", "profile"] },
  IM_CHANGE_CLIENT_ID: "3380782b-0814-4f5b-ae45-bb946547da94",
}));

const mockCreateInstance = createImChangeMsalInstance as jest.Mock;
const mockGetClientId = getImChangeClientId as jest.Mock;

describe("ImChangeAccessGate", () => {
  const originalEnvironment = process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = "nonprod";
    mockGetClientId.mockReturnValue(IM_CHANGE_CLIENT_ID);
    mockPathname = "/im-change-ui/incident";
  });

  afterEach(() => {
    if (originalEnvironment === undefined) {
      delete process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV;
    } else {
      process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = originalEnvironment;
    }
  });

  it.each([
    ["/im-change-ui/incident", "/incident-auth/callback"],
    ["/im-change-ui/change", "/change-auth/callback"],
  ])("starts module login on %s", async (pathname, callbackPath) => {
    mockPathname = pathname;
    const loginRedirect = jest.fn().mockResolvedValue(undefined);
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getAllAccounts: jest.fn().mockReturnValue([]),
      loginRedirect,
    });

    render(<ImChangeAccessGate><p>Protected content</p></ImChangeAccessGate>);

    await waitFor(() => expect(loginRedirect).toHaveBeenCalledWith({
      scopes: ["openid", "profile"],
      redirectUri: `${window.location.origin}${callbackPath}`,
    }));
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });

  it("admits members of the Incident/Change groups", async () => {
    const account = {
      idTokenClaims: {
        aud: IM_CHANGE_CLIENT_ID,
        groups: ["8d351afa-9a8a-45e0-9e37-603d5b085e5d"],
      },
    };
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getAllAccounts: jest.fn().mockReturnValue([account]),
      setActiveAccount: jest.fn(),
    });

    render(<ImChangeAccessGate><p>Protected content</p></ImChangeAccessGate>);

    expect(await screen.findByText("Protected content")).toBeInTheDocument();
  });

  it.each([
    ["prod", "57b5376a-45ce-4d8c-9348-3d3ce8dcba21", "b17d5e0b-d3bb-443e-b67e-55f75a481063"],
    ["nonprod", IM_CHANGE_CLIENT_ID, "8d351afa-9a8a-45e0-9e37-603d5b085e5d"],
  ])("admits a %s Change account using the configured audience", async (environment, clientId, group) => {
    mockPathname = "/im-change-ui/change";
    process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = environment;
    mockGetClientId.mockReturnValue(clientId);
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getAllAccounts: jest.fn().mockReturnValue([{
        idTokenClaims: { aud: clientId, groups: [group] },
      }]),
      setActiveAccount: jest.fn(),
    });

    render(<ImChangeAccessGate><p>Protected content</p></ImChangeAccessGate>);

    expect(await screen.findByText("Protected content")).toBeInTheDocument();
    expect(mockCreateInstance).toHaveBeenCalledWith(mockPathname);
  });

  it.each([
    ["prod", "8d351afa-9a8a-45e0-9e37-603d5b085e5d", "azad.gcoprod.askops-incident-change-mgmt.AppUser", "azad.gcononprod.askops-incident-change-mgmt.AppUser"],
    ["nonprod", "b17d5e0b-d3bb-443e-b67e-55f75a481063", "azad.gcononprod.askops-incident-change-mgmt.AppUser", "azad.gcoprod.askops-incident-change-mgmt.AppUser"],
  ])("rejects cross-environment Change membership in %s", async (environment, group, shownName, hiddenName) => {
    process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = environment;
    mockPathname = "/im-change-ui/change";
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getAllAccounts: jest.fn().mockReturnValue([{
        idTokenClaims: { aud: IM_CHANGE_CLIENT_ID, groups: [group], roles: ["AppAdmin"] },
      }]),
      setActiveAccount: jest.fn(),
    });

    render(<ImChangeAccessGate><p>Protected content</p></ImChangeAccessGate>);

    expect(await screen.findByText("Change Management access required")).toBeInTheDocument();
    expect(screen.getByText(shownName)).toBeInTheDocument();
    expect(screen.queryByText(hiddenName)).not.toBeInTheDocument();
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });

  it("rechecks access when navigating from Incident to production Change", async () => {
    process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = "prod";
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getAllAccounts: jest.fn().mockReturnValue([{
        idTokenClaims: { aud: IM_CHANGE_CLIENT_ID, roles: ["AppUser"] },
      }]),
      setActiveAccount: jest.fn(),
    });
    const { rerender } = render(<ImChangeAccessGate><p>Protected content</p></ImChangeAccessGate>);
    expect(await screen.findByText("Protected content")).toBeInTheDocument();

    mockPathname = "/im-change-ui/change";
    rerender(<ImChangeAccessGate><p>Protected content</p></ImChangeAccessGate>);

    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
    expect(await screen.findByText("Change Management access required")).toBeInTheDocument();
    expect(mockCreateInstance).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["prod", "57b5376a-45ce-4d8c-9348-3d3ce8dcba21", "Admin"],
    ["prod", "57b5376a-45ce-4d8c-9348-3d3ce8dcba21", "User"],
    ["nonprod", IM_CHANGE_CLIENT_ID, "Admin"],
    ["nonprod", IM_CHANGE_CLIENT_ID, "User"],
  ])("admits a %s Change account with role %s/%s and no group claims", async (environment, clientId, role) => {
    mockPathname = "/im-change-ui/change";
    process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = environment;
    mockGetClientId.mockReturnValue(clientId);
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getAllAccounts: jest.fn().mockReturnValue([{
        idTokenClaims: { aud: clientId, roles: [role] },
      }]),
      setActiveAccount: jest.fn(),
    });

    render(<ImChangeAccessGate><p>Protected content</p></ImChangeAccessGate>);

    expect(await screen.findByText("Protected content")).toBeInTheDocument();
  });

  it.each(["another-app", IM_CHANGE_CLIENT_ID])("rejects audience %s on production Change even with allowed roles and groups", async (audience) => {
    mockPathname = "/im-change-ui/change";
    process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = "prod";
    mockGetClientId.mockReturnValue("57b5376a-45ce-4d8c-9348-3d3ce8dcba21");
    const loginRedirect = jest.fn().mockResolvedValue(undefined);
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getAllAccounts: jest.fn().mockReturnValue([{
        idTokenClaims: {
          aud: audience,
          roles: ["Admin", "User"],
          groups: ["b17d5e0b-d3bb-443e-b67e-55f75a481063"],
        },
      }]),
      loginRedirect,
    });

    render(<ImChangeAccessGate><p>Protected content</p></ImChangeAccessGate>);

    await waitFor(() => expect(loginRedirect).toHaveBeenCalledWith({
      scopes: ["openid", "profile"],
      redirectUri: `${window.location.origin}/change-auth/callback`,
    }));
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });

  it("shows the Change access request when the group is missing", async () => {
    mockPathname = "/im-change-ui/change";
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue(null),
      getAllAccounts: jest.fn().mockReturnValue([{
        idTokenClaims: { aud: IM_CHANGE_CLIENT_ID, groups: [] },
      }]),
      setActiveAccount: jest.fn(),
    });

    render(<ImChangeAccessGate><p>Protected content</p></ImChangeAccessGate>);

    expect(await screen.findByText("Change Management access required")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request access in MyAccess" })).toHaveAttribute(
      "href", expect.stringContaining("myaccess.microsoft.com"),
    );
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });
});

describe("ImChangeAuthCallback", () => {
  it.each([
    ["/im-change-ui/incident", IM_CHANGE_CLIENT_ID],
    ["/im-change-ui/change", "57b5376a-45ce-4d8c-9348-3d3ce8dcba21"],
  ])("returns to %s after completing sign-in", async (redirectTo, clientId) => {
    jest.clearAllMocks();
    mockGetClientId.mockReturnValue(clientId);
    const account = { idTokenClaims: { aud: clientId } };
    const setActiveAccount = jest.fn();
    mockCreateInstance.mockResolvedValue({
      handleRedirectPromise: jest.fn().mockResolvedValue({ account }),
      setActiveAccount,
    });

    render(<ImChangeAuthCallback redirectTo={redirectTo} />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(redirectTo));
    expect(setActiveAccount).toHaveBeenCalledWith(account);
    expect(mockCreateInstance).toHaveBeenCalledWith(redirectTo);
  });
});