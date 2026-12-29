import { ErrorHandler } from "../errorHandler";

describe("ErrorHandler.formatError", () => {
  it("uses the Error's own message when no known network message applies", () => {
    const err = new Error("boom");
    const result = ErrorHandler.formatError(err);
    expect(result.message).toBe("boom");
    expect(result.details).toBe(err.stack);
    expect(typeof result.timestamp).toBe("string");
  });

  it("formats axios-style errors using response status/details", () => {
    const err = {
      response: { status: 500, data: { details: "server exploded" } },
      message: "Request failed",
    };
    const result = ErrorHandler.formatError(err);
    expect(result.status).toBe(500);
    expect(result.details).toBe("server exploded");
  });

  it("falls back to axios message when no details/data present", () => {
    const err = { response: {}, message: "Request failed" };
    const result = ErrorHandler.formatError(err);
    expect(result.details).toBe("Request failed");
  });

  it("formats fetch-style errors (object with name)", () => {
    const err = { name: "TypeError", message: "Failed to fetch" };
    const result = ErrorHandler.formatError(err);
    expect(result.details).toBe("Failed to fetch");
  });

  it("formats plain string errors", () => {
    const result = ErrorHandler.formatError("just a string");
    expect(result.message).toBe("just a string");
  });

  it("formats unknown/non-object errors using the network fallback message", () => {
    const result = ErrorHandler.formatError(42);
    expect(result.message).toBe("An unexpected error occurred. Please try again.");
  });
});

describe("ErrorHandler notifications", () => {
  let dispatchSpy: jest.SpyInstance;

  beforeEach(() => {
    dispatchSpy = jest.spyOn(window, "dispatchEvent");
  });

  afterEach(() => {
    dispatchSpy.mockRestore();
  });

  it("showError dispatches an error notification event", () => {
    ErrorHandler.showError(new Error("bad thing"), "Saving order");
    expect(dispatchSpy).toHaveBeenCalled();
    const event = dispatchSpy.mock.calls[0][0] as CustomEvent;
    expect(event.type).toBe("app-notification");
    expect(event.detail).toEqual({ type: "error", message: "Saving order: bad thing" });
  });

  it("showSuccess dispatches a success notification event", () => {
    ErrorHandler.showSuccess("Saved!");
    const event = dispatchSpy.mock.calls[0][0] as CustomEvent;
    expect(event.detail).toEqual({ type: "success", message: "Saved!" });
  });

  it("showWarning dispatches a warning notification event", () => {
    ErrorHandler.showWarning("Careful");
    const event = dispatchSpy.mock.calls[0][0] as CustomEvent;
    expect(event.detail).toEqual({ type: "warning", message: "Careful" });
  });

  it("showInfo dispatches an info notification event", () => {
    ErrorHandler.showInfo("FYI");
    const event = dispatchSpy.mock.calls[0][0] as CustomEvent;
    expect(event.detail).toEqual({ type: "info", message: "FYI" });
  });

  it("handleApiError shows a warning for 401 status", () => {
    ErrorHandler.handleApiError({ response: { status: 401 }, message: "unauthorized" }, "Loading");
    const event = dispatchSpy.mock.calls[0][0] as CustomEvent;
    expect(event.detail.type).toBe("warning");
  });

  it("handleApiError shows a warning for 429 status", () => {
    ErrorHandler.handleApiError({ response: { status: 429 }, message: "rate limited" }, "Loading");
    const event = dispatchSpy.mock.calls[0][0] as CustomEvent;
    expect(event.detail.type).toBe("warning");
  });

  it("handleApiError shows an error for other statuses", () => {
    ErrorHandler.handleApiError({ response: { status: 500 }, message: "server error" }, "Loading");
    const event = dispatchSpy.mock.calls[0][0] as CustomEvent;
    expect(event.detail.type).toBe("error");
  });

  it("handleApiError swallows internal failures and still notifies", () => {
    dispatchSpy.mockImplementationOnce(() => {
      throw new Error("dispatch failed");
    });
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    ErrorHandler.handleApiError(new Error("original"), "Loading");
    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});
