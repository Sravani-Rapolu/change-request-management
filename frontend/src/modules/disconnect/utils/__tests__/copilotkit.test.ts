jest.mock("../httpClient", () => ({
  authFetch: jest.fn(),
}));

import { authFetch } from "../httpClient";
import { checkCopilotKitConnection } from "../copilotkit";

describe("checkCopilotKitConnection", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns true when endpoint returns ok", async () => {
    (authFetch as jest.Mock).mockResolvedValue({ ok: true, status: 200 });

    await expect(checkCopilotKitConnection()).resolves.toBe(true);
    expect(authFetch).toHaveBeenCalledWith("/api/copilotkit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method: "info" }),
    });
  });

  it("returns false when endpoint returns non-ok", async () => {
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    (authFetch as jest.Mock).mockResolvedValue({ ok: false, status: 500 });

    await expect(checkCopilotKitConnection()).resolves.toBe(false);

    errSpy.mockRestore();
  });

  it("returns false when request throws", async () => {
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    (authFetch as jest.Mock).mockRejectedValue(new Error("network error"));

    await expect(checkCopilotKitConnection()).resolves.toBe(false);

    errSpy.mockRestore();
  });
});
