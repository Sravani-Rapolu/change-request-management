import { NextRequest, NextResponse } from "next/server";

const GENERATE_RECOMMENDATION_PATH = "/incident-management/recommend/generate";
const IPCENTER_GENERATE_RECOMMENDATION_PATH = "/incident-management/ipcenter/recommend/generate";
const AUTO_GENERATE_RECOMMENDATION_PATH = "/incident-management/recommend/generate/auto";
const INCIDENT_RECOMMEND_PATH_PREFIX = "/incident-management/incident";

const REQUEST_HEADERS_TO_DROP = new Set([
  "host",
  "connection",
  "content-length",
  "accept-encoding",
  "transfer-encoding",
]);
const RESPONSE_HEADERS_TO_DROP = new Set(["content-encoding", "content-length", "connection"]);

function getIncidentManagementBackendBaseUrl(): string {
  const configured = process.env.INCIDENT_MANAGEMENT_BACKEND_URL?.trim();
  console.info("[Incident Management Proxy] INCIDENT_MANAGEMENT_BACKEND_URL populated:", Boolean(configured));
  if (!configured) {
    throw new Error("INCIDENT_MANAGEMENT_BACKEND_URL must be configured.");
  }
  return configured.replace(/\/+$/, "");
}

const LOG_PREFIX = "[Incident Management Proxy]";

function logProxyError(method: string, targetUrl: string, error: unknown): void {
  console.error(`${LOG_PREFIX} Request to backend failed`, {
    method,
    targetUrl,
    error: error instanceof Error ? error.message : String(error),
  });
}

function logUpstreamErrorStatus(method: string, targetUrl: string, status: number): void {
  if (status >= 400) {
    console.warn(`${LOG_PREFIX} Backend responded with an error status`, { method, targetUrl, status });
  }
}

// Generic pass-through proxy: forwards the incoming request's own pathname
// (e.g. "/incident-management/feedback") as-is to the incident management
// backend, which mounts its routes under the same prefix.
export async function proxyIncidentManagementBackend(request: NextRequest): Promise<NextResponse> {
  const targetUrl = `${getIncidentManagementBackendBaseUrl()}${request.nextUrl.pathname}${request.nextUrl.search}`;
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

    logUpstreamErrorStatus(request.method, targetUrl, backendResponse.status);

    const responseHeaders = new Headers();
    backendResponse.headers.forEach((value, key) => {
      if (!RESPONSE_HEADERS_TO_DROP.has(key.toLowerCase())) {
        responseHeaders.set(key, value);
      }
    });

    return new NextResponse(await backendResponse.arrayBuffer(), {
      status: backendResponse.status,
      headers: responseHeaders,
    });
  } catch (error) {
    logProxyError(request.method, targetUrl, error);
    return NextResponse.json(
      {
        error: "Unable to reach the incident management backend service.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}

export async function proxyGenerateRecommendation(request: NextRequest): Promise<NextResponse> {
  const targetUrl = `${getIncidentManagementBackendBaseUrl()}${GENERATE_RECOMMENDATION_PATH}`;

  try {
    const forwardedRequest = new NextRequest(targetUrl, {
      method: request.method,
      headers: request.headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
    });

    return await proxyIncidentManagementBackend(forwardedRequest);
  } catch (error) {
    logProxyError(request.method, targetUrl, error);
    return NextResponse.json(
      {
        error: "Unable to reach the incident management backend service.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}

export async function proxyIpcenterGenerateRecommendation(request: NextRequest): Promise<NextResponse> {
  const targetUrl = `${getIncidentManagementBackendBaseUrl()}${IPCENTER_GENERATE_RECOMMENDATION_PATH}`;

  try {
    const forwardedRequest = new NextRequest(targetUrl, {
      method: request.method,
      headers: request.headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
    });

    return await proxyIncidentManagementBackend(forwardedRequest);
  } catch (error) {
    logProxyError(request.method, targetUrl, error);
    return NextResponse.json(
      {
        error: "Unable to reach the incident management backend service.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}

// Auto-routing recommendation endpoint: the backend classifies the ticket's
// source (Remedy vs IPCenter) and generates the recommendation in one call,
// returning HTTP 409 when the classification is ambiguous and the caller
// must retry against the source-specific generate endpoint instead.
export async function proxyAutoGenerateRecommendation(request: NextRequest): Promise<NextResponse> {
  const targetUrl = `${getIncidentManagementBackendBaseUrl()}${AUTO_GENERATE_RECOMMENDATION_PATH}`;

  try {
    const forwardedRequest = new NextRequest(targetUrl, {
      method: request.method,
      headers: request.headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
    });

    return await proxyIncidentManagementBackend(forwardedRequest);
  } catch (error) {
    logProxyError(request.method, targetUrl, error);
    return NextResponse.json(
      {
        error: "Unable to reach the incident management backend service.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}

export async function proxyIncidentRecommendation(
  request: NextRequest,
  incidentNumber: string
): Promise<NextResponse> {
  const targetUrl = `${getIncidentManagementBackendBaseUrl()}${INCIDENT_RECOMMEND_PATH_PREFIX}/${encodeURIComponent(
    incidentNumber
  )}/recommend${request.nextUrl.search}`;
  const forwardedHeaders = new Headers();

  request.headers.forEach((value, key) => {
    if (!REQUEST_HEADERS_TO_DROP.has(key.toLowerCase())) {
      forwardedHeaders.set(key, value);
    }
  });

  try {
    const backendResponse = await fetch(targetUrl, {
      method: "GET",
      headers: forwardedHeaders,
      cache: "no-store",
    });

    logUpstreamErrorStatus("GET", targetUrl, backendResponse.status);

    const responseHeaders = new Headers();
    backendResponse.headers.forEach((value, key) => {
      if (!RESPONSE_HEADERS_TO_DROP.has(key.toLowerCase())) {
        responseHeaders.set(key, value);
      }
    });

    return new NextResponse(await backendResponse.arrayBuffer(), {
      status: backendResponse.status,
      headers: responseHeaders,
    });
  } catch (error) {
    logProxyError("GET", targetUrl, error);
    return NextResponse.json(
      {
        error: "Unable to reach the incident management backend service.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}

