import { NextRequest, NextResponse } from "next/server";

// The Change Request Assistant (MOP generation) has its own standalone
// Python backend, configured via CHANGE_REQUEST_BACKEND_URL. In the original
// standalone Vite app this component shipped with, Vite's dev server proxy
// forwarded every "/changemanagement/api/*" request straight to that backend.
// That proxy was never recreated when the component was ported into this
// Next.js app, so "/changemanagement/api/generate-mop",
// "/changemanagement/api/mop-feedback", "/changemanagement/api/mop-feedback-log"
// (and their "/changemanagement/api/ipcentre/*" counterparts) had no route
// handler at all and always 404'd. This module restores that behavior as a
// Next.js proxy. It forwards the incoming request's own pathname as-is, so
// the backend must expose matching routes under the same
// "/changemanagement/api" prefix (the backend's FastAPI hub mounts the
// change-management sub-app at "/changemanagement", and that sub-app's own
// routes already start with "/api/...", giving the combined
// "/changemanagement/api/..." path).
const DEFAULT_CHANGE_REQUEST_BACKEND_URL = "http://localhost:8001";

// Headers that describe the request/response as it relates to *this* hop
// (browser <-> Next.js server) and must not be blindly forwarded, since they
// would be inaccurate (or actively harmful) once re-sent to the backend, or
// once relayed back to the browser after being read here.
const REQUEST_HEADERS_TO_DROP = new Set(["host", "connection", "content-length", "accept-encoding"]);
const RESPONSE_HEADERS_TO_DROP = new Set(["content-encoding", "content-length", "connection"]);

function getChangeRequestBackendBaseUrl(): string {
  const configured = process.env.CHANGE_REQUEST_BACKEND_URL?.trim();
  return (configured || DEFAULT_CHANGE_REQUEST_BACKEND_URL).replace(/\/+$/, "");
}

export async function proxyChangeRequestBackend(request: NextRequest): Promise<NextResponse> {
  const backendBaseUrl = getChangeRequestBackendBaseUrl();
  const targetUrl = `${backendBaseUrl}${request.nextUrl.pathname}${request.nextUrl.search}`;

  const forwardedHeaders = new Headers();
  request.headers.forEach((value, key) => {
    if (!REQUEST_HEADERS_TO_DROP.has(key.toLowerCase())) {
      forwardedHeaders.set(key, value);
    }
  });

  const hasBody = request.method !== "GET" && request.method !== "HEAD";

  try {
    const backendResponse = await fetch(targetUrl, {
      method: request.method,
      headers: forwardedHeaders,
      body: hasBody ? await request.arrayBuffer() : undefined,
      cache: "no-store",
    });

    const responseHeaders = new Headers();
    backendResponse.headers.forEach((value, key) => {
      if (!RESPONSE_HEADERS_TO_DROP.has(key.toLowerCase())) {
        responseHeaders.set(key, value);
      }
    });

    const responseBody = await backendResponse.arrayBuffer();
    return new NextResponse(responseBody, {
      status: backendResponse.status,
      headers: responseHeaders,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Unable to reach the change request backend service.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
