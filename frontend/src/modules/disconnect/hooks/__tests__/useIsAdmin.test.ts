import { renderHook } from "@testing-library/react";
import { useCheckRole } from "../useIsAdmin";

jest.mock("@disconnect/store/authStore", () => ({
  useAuthStore: jest.fn((selector: (s: any) => unknown) =>
    selector({ account: null })
  ),
}));

import { useAuthStore } from "@disconnect/store/authStore";

const mockUseAuthStore = useAuthStore as jest.MockedFunction<typeof useAuthStore>;

describe("useCheckRole", () => {
  it("returns empty string role when there is no account", () => {
    mockUseAuthStore.mockImplementation((sel: any) => sel({ account: null }));
    const { result } = renderHook(() => useCheckRole());
    expect(result.current.role).toBe("");
  });

  it("returns the appRole from the account", () => {
    mockUseAuthStore.mockImplementation((sel: any) =>
      sel({ account: { appRole: "admin" } })
    );
    const { result } = renderHook(() => useCheckRole());
    expect(result.current.role).toBe("admin");
  });

  it("returns user role", () => {
    mockUseAuthStore.mockImplementation((sel: any) =>
      sel({ account: { appRole: "user" } })
    );
    const { result } = renderHook(() => useCheckRole());
    expect(result.current.role).toBe("user");
  });
});
