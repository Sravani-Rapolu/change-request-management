// Helper to re-require the module after changing NODE_ENV
function loadModule(nodeEnv: NonNullable<NodeJS.ProcessEnv["NODE_ENV"]>) {
  jest.resetModules();
  const originalEnv = process.env;
  process.env = { ...originalEnv, NODE_ENV: nodeEnv };
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require("../developmentUtils");
  process.env = originalEnv;
  return mod as typeof import("../developmentUtils");
}

describe("isDevelopment", () => {
  it("is false in the jest test environment", () => {
    const { isDevelopment } = loadModule("test");
    expect(isDevelopment).toBe(false);
  });

  it("is true when NODE_ENV is development", () => {
    const { isDevelopment } = loadModule("development");
    expect(isDevelopment).toBe(true);
  });
});

describe("createDevelopmentError", () => {
  it("returns an Error with just the user message in non-development mode", () => {
    const { createDevelopmentError } = loadModule("production");
    const err = createDevelopmentError(new Error("orig"), "Something went wrong");
    expect(err.message).toBe("Something went wrong");
  });

  it("includes technical details in development mode", () => {
    const { createDevelopmentError } = loadModule("development");
    const err = createDevelopmentError(new Error("orig"), "Something went wrong", "More context");
    expect(err.message).toContain("Something went wrong");
    expect(err.message).toContain("More context");
  });

  it("falls back to JSON-serialised error when no technical details given (development)", () => {
    const { createDevelopmentError } = loadModule("development");
    const err = createDevelopmentError({ code: 500 }, "Oops");
    expect(err.message).toContain("Oops");
  });
});

describe("devLog", () => {
  it("does not log in non-development mode", () => {
    const { devLog } = loadModule("production");
    const spy = jest.spyOn(console, "info").mockImplementation(() => {});
    devLog.info("should not appear");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("logs info in development mode", () => {
    const { devLog } = loadModule("development");
    const spy = jest.spyOn(console, "info").mockImplementation(() => {});
    devLog.info("dev message");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("logs warn in development mode", () => {
    const { devLog } = loadModule("development");
    const spy = jest.spyOn(console, "warn").mockImplementation(() => {});
    devLog.warn("dev warning");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("logs error in development mode", () => {
    const { devLog } = loadModule("development");
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    devLog.error("dev error");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("checkApiHealth", () => {
  it("returns null in non-development mode", async () => {
    const { checkApiHealth } = loadModule("production");
    const result = await checkApiHealth();
    expect(result).toBeNull();
  });

  it("returns healthy: true when fetch succeeds in development mode", async () => {
    global.fetch = jest.fn().mockResolvedValue({ status: 200, statusText: "OK" }) as jest.Mock;
    jest.spyOn(console, "info").mockImplementation(() => {});
    const { checkApiHealth } = loadModule("development");
    const result = await checkApiHealth();
    expect(result).toMatchObject({ healthy: true, status: 200 });
  });

  it("returns healthy: false for a 5xx status in development mode", async () => {
    global.fetch = jest.fn().mockResolvedValue({ status: 503, statusText: "Service Unavailable" }) as jest.Mock;
    jest.spyOn(console, "info").mockImplementation(() => {});
    const { checkApiHealth } = loadModule("development");
    const result = await checkApiHealth();
    expect(result).toMatchObject({ healthy: false, status: 503 });
  });

  it("returns healthy: false when fetch throws in development mode", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("network")) as jest.Mock;
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { checkApiHealth } = loadModule("development");
    const result = await checkApiHealth();
    expect(result).toMatchObject({ healthy: false });
    spy.mockRestore();
  });
});
