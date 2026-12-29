import { useAuthStore, buildAuthAccount } from "../authStore";

describe("useAuthStore", () => {
  beforeEach(() => {
    useAuthStore.setState({ status: "initializing", account: null, redirectInProgress: false });
  });

  it("has the expected initial state", () => {
    const state = useAuthStore.getState();
    expect(state.status).toBe("initializing");
    expect(state.account).toBeNull();
    expect(state.redirectInProgress).toBe(false);
  });

  it("setStatus updates the status", () => {
    useAuthStore.getState().setStatus("authenticated");
    expect(useAuthStore.getState().status).toBe("authenticated");
  });

  it("setAccount updates the account", () => {
    const account = buildAuthAccount({ name: "Jane Doe", username: "jane@example.com" });
    useAuthStore.getState().setAccount(account);
    expect(useAuthStore.getState().account).toEqual(account);
  });

  it("setRedirectInProgress toggles the flag", () => {
    useAuthStore.getState().setRedirectInProgress(true);
    expect(useAuthStore.getState().redirectInProgress).toBe(true);
  });

  it("logout resets status/account/redirectInProgress", () => {
    useAuthStore.setState({
      status: "authenticated",
      account: buildAuthAccount({ name: "Jane" }),
      redirectInProgress: true,
    });
    useAuthStore.getState().logout();
    const state = useAuthStore.getState();
    expect(state.status).toBe("unauthenticated");
    expect(state.account).toBeNull();
    expect(state.redirectInProgress).toBe(false);
  });
});

describe("buildAuthAccount", () => {
  it("marks the account as admin when roles include an admin-like value", () => {
    const account = buildAuthAccount({
      name: "Alice Admin",
      username: "alice@example.com",
      idTokenClaims: { roles: ["Global Admin"] },
    });
    expect(account.appRole).toBe("admin");
    expect(account.permissions).toContain("manage_users");
  });

  it("marks the account as a user when non-admin roles are present", () => {
    const account = buildAuthAccount({
      name: "Bob User",
      idTokenClaims: { roles: ["viewer"] },
    });
    expect(account.appRole).toBe("user");
    expect(account.permissions).not.toContain("manage_users");
  });

  it("defaults to user role when there are no roles at all", () => {
    const account = buildAuthAccount({ name: "No Roles" });
    expect(account.appRole).toBe("user");
    expect(account.roles).toEqual([]);
  });

  it("reads roles from the wids claim when roles is absent", () => {
    const account = buildAuthAccount({
      name: "Wid User",
      idTokenClaims: { wids: ["some-admin-role-id"] },
    });
    expect(account.roles).toEqual(["some-admin-role-id"]);
    expect(account.appRole).toBe("admin");
  });

  it("reads a single extension_roles string claim", () => {
    const account = buildAuthAccount({
      name: "Ext User",
      idTokenClaims: { extension_roles: "user-role" },
    });
    expect(account.roles).toEqual(["user-role"]);
  });

  it("reads an array extension_roles claim", () => {
    const account = buildAuthAccount({
      name: "Ext Array User",
      idTokenClaims: { extension_roles: ["role-a", "role-b"] },
    });
    expect(account.roles).toEqual(["role-a", "role-b"]);
  });

  it("falls back to email claim when username is missing", () => {
    const account = buildAuthAccount({
      name: "Email Claim",
      idTokenClaims: { email: "from-claims@example.com" },
    });
    expect(account.email).toBe("from-claims@example.com");
  });

  it("defaults displayName to 'Unknown User' and computes initials", () => {
    const account = buildAuthAccount({});
    expect(account.displayName).toBe("Unknown User");
    expect(account.avatar).toBe("UU");
  });

  it("uses localAccountId, falling back to homeAccountId, for id", () => {
    expect(buildAuthAccount({ localAccountId: "local-1" }).id).toBe("local-1");
    expect(buildAuthAccount({ homeAccountId: "home-1" }).id).toBe("home-1");
    expect(buildAuthAccount({}).id).toBe("");
  });

  it("computes initials from the first two words of displayName", () => {
    expect(buildAuthAccount({ name: "John Middle Doe" }).avatar).toBe("JM");
    expect(buildAuthAccount({ name: "Cher" }).avatar).toBe("C");
  });
});
