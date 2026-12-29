import { acquireToken } from "@disconnect/utils/httpClient";
import { patchCopilotFetch } from "../patchCopilotFetch";

jest.mock("@disconnect/utils/httpClient", () => ({
  acquireToken: jest.fn(),
}));

describe("patchCopilotFetch", () => {
  const originalFetch = window.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    window.fetch = jest.fn().mockResolvedValue({ ok: true });
    delete window.__copilotkitFetchPatched;
    (acquireToken as jest.Mock).mockResolvedValue("test-token");
  });

  afterAll(() => {
    window.fetch = originalFetch;
  });

  it("patches copilot requests with JSON, auth, and correlation headers", async () => {
    const fetchMock = window.fetch as jest.Mock;
    patchCopilotFetch();

    await window.fetch("/api/copilotkit/run", {
      method: "POST",
      headers: { "X-Existing": "yes" },
      body: { threadId: "thread-1", messages: [{ id: "message-1" }] } as unknown as BodyInit,
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/copilotkit/run", expect.objectContaining({
      headers: expect.objectContaining({
        "Content-Type": "application/json",
        Authorization: "Bearer test-token",
        "X-Existing": "yes",
        "X-Thread-Id": "thread-1",
        "X-Message-Id": "message-1",
      }),
      body: JSON.stringify({ threadId: "thread-1", messages: [{ id: "message-1" }] }),
    }));
  });

  it("supports nested body payloads and Headers instances", async () => {
    const fetchMock = window.fetch as jest.Mock;
    patchCopilotFetch();

    await window.fetch("/api/copilotkit/run", {
      headers: new Headers({ "X-Existing": "yes" }),
      body: JSON.stringify({ body: { threadId: "thread-2", messageId: "message-2" } }),
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/copilotkit/run", expect.objectContaining({
      headers: expect.objectContaining({
        "X-Thread-Id": "thread-2",
        "X-Message-Id": "message-2",
      }),
    }));
  });

  it("short-circuits the copilot threads endpoint", async () => {
    const responseJson = jest.fn().mockResolvedValue({ threads: [] });
    (globalThis as typeof globalThis & { Response: typeof Response }).Response = jest.fn(() => ({
      json: responseJson,
    })) as unknown as typeof Response;
    patchCopilotFetch();

    const response = await window.fetch("/api/copilotkit/threads");

    expect(await (response as { json: () => Promise<unknown> }).json()).toEqual({ threads: [] });
    expect(acquireToken).not.toHaveBeenCalled();
  });

  it("leaves non-copilot requests unchanged", async () => {
    const fetchMock = window.fetch as jest.Mock;
    patchCopilotFetch();

    await window.fetch("/api/health", { method: "GET" });

    expect(fetchMock).toHaveBeenCalledWith("/api/health", { method: "GET" });
    expect(acquireToken).not.toHaveBeenCalled();
  });

  it("does not patch the window twice", async () => {
    const firstFetch = window.fetch;
    patchCopilotFetch();
    const patchedFetch = window.fetch;
    patchCopilotFetch();

    expect(window.fetch).toBe(patchedFetch);
    expect(window.fetch).not.toBe(firstFetch);
  });

  it("continues the request when token acquisition fails", async () => {
    const fetchMock = window.fetch as jest.Mock;
    (acquireToken as jest.Mock).mockRejectedValue(new Error("auth failed"));
    patchCopilotFetch();

    await window.fetch("/api/copilotkit/run", { body: "{}" });

    expect(fetchMock).toHaveBeenCalled();
  });
});
