import { NextRequest, NextResponse } from "next/server";
import { handleRequest } from "./_runtime";

// NOTE: This route intentionally proxies through ./_runtime so agent registry
// updates (including disconnect_agent) are reflected by runtime sync in dev.

// Allow long-running streaming responses
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const wrapResponseStream = (upstream: ReadableStream<Uint8Array>) => {
  return new ReadableStream({
    async start(controller) {
      const reader = upstream.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          controller.enqueue(value);
        }
        controller.close();
      } catch (err: unknown) {
        handleStreamError(err);
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {
      upstream.cancel().catch(() => { });
    },
  });
};

const handleStreamError = (err: unknown) => {
  let code = "unknown";
  let message = "";
  if (typeof err === "object" && err !== null) {
    code = (err as { cause?: { code?: string }; code?: string }).cause?.code ?? (err as { code?: string }).code ?? "unknown";
    message = (err as { message?: string }).message ?? "";
  }
  if (code === "ECONNRESET" || message === "terminated") {
    console.warn(
      `[CopilotKit] Agent stream terminated (${code}) – the LangGraph backend closed the connection.`
    );
  } else {
    console.error("[CopilotKit] Stream error:", err);
  }
};

async function handleCopilotRequest(req: NextRequest) {
  try {
    // Extract the Bearer token from the incoming request
    const incomingAuthHeader = req.headers.get("authorization");

    // Patch the request with Authorization header if present
    let patchedReq = req;
    if (incomingAuthHeader) {
      const headers = new Headers(req.headers);
      headers.set("Authorization", incomingAuthHeader);
      const initOptions: Record<string, unknown> = {
        method: req.method,
        headers,
      };
      if (req.method !== "GET") {
        initOptions.body = req.body;
        initOptions.duplex = "half";
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      patchedReq = new NextRequest(req.url, initOptions as any);
    }

    const response = await handleRequest(patchedReq);

    if (response.body) {
      const safeStream = wrapResponseStream(response.body);
      return new Response(safeStream, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    }

    return response;
  } catch (error) {
    const message =
      typeof error === "object" && error !== null
        ? (error as { message?: string }).message ?? ""
        : "";
    console.error("[CopilotKit] Request failed:", message);
    return NextResponse.json(
      { error: "Failed to process chat request" },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleCopilotRequest(req);
}

export async function POST(req: NextRequest) {
  return handleCopilotRequest(req);
}
