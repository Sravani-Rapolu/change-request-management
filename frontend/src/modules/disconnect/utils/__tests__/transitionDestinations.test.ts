import dashboardAPI from "../dashboardAPI";

const get = jest.fn();

jest.mock("../httpClient", () => ({
  __esModule: true,
  default: { get: (...args: unknown[]) => get(...args) },
}));

describe("getTransitionDestinations", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("loads backend destinations using the configured API client", async () => {
    get.mockResolvedValue({
      data: { success: true, destinations: ["hold", "pending_review"], count: 2 },
    });

    await expect(dashboardAPI.getTransitionDestinations()).resolves.toEqual(["hold", "pending_review"]);
    expect(get).toHaveBeenCalledWith(expect.stringMatching(/\/transitions\/destinations$/));
  });

  it("accepts an empty list without static fallback", async () => {
    get.mockResolvedValue({ data: { success: true, destinations: [], count: 0 } });
    await expect(dashboardAPI.getTransitionDestinations()).resolves.toEqual([]);
  });

  it("removes duplicate destinations while preserving backend ordering", async () => {
    get.mockResolvedValue({
      data: { success: true, destinations: ["completed", "hold", "completed"], count: 3 },
    });
    await expect(dashboardAPI.getTransitionDestinations()).resolves.toEqual(["completed", "hold"]);
  });

  it.each([
    { success: false, destinations: ["hold"] },
    { success: true },
    { success: true, destinations: "hold" },
    { success: true, destinations: ["hold", 1] },
    { success: true, destinations: [" "] },
  ])("rejects unsuccessful or malformed responses: %j", async (data) => {
    get.mockResolvedValue({ data });
    await expect(dashboardAPI.getTransitionDestinations()).rejects.toThrow("invalid API response");
  });

  it("propagates request errors", async () => {
    get.mockRejectedValue(new Error("Forbidden"));
    await expect(dashboardAPI.getTransitionDestinations()).rejects.toThrow("Forbidden");
  });
});
