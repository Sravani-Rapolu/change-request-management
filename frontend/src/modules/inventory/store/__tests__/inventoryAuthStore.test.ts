import { buildAuthAccount } from "@/modules/disconnect/store/authStore";
import { useInventoryAuthStore } from "../inventoryAuthStore";

describe("useInventoryAuthStore", () => {
  beforeEach(() => {
    useInventoryAuthStore.setState({ status: "initializing", account: null });
  });

  it("has the expected initial state", () => {
    const state = useInventoryAuthStore.getState();
    expect(state.status).toBe("initializing");
    expect(state.account).toBeNull();
  });

  it("setStatus updates the module auth status", () => {
    useInventoryAuthStore.getState().setStatus("authenticated");
    expect(useInventoryAuthStore.getState().status).toBe("authenticated");
  });

  it("setAccount updates the module account", () => {
    const account = buildAuthAccount({ name: "Inventory User", username: "inventory@example.com" });
    useInventoryAuthStore.getState().setAccount(account);
    expect(useInventoryAuthStore.getState().account).toEqual(account);
  });

  it("reset clears the module account and marks it unauthenticated", () => {
    useInventoryAuthStore.setState({
      status: "authenticated",
      account: buildAuthAccount({ name: "Inventory User" }),
    });
    useInventoryAuthStore.getState().reset();
    const state = useInventoryAuthStore.getState();
    expect(state.status).toBe("unauthenticated");
    expect(state.account).toBeNull();
  });
});