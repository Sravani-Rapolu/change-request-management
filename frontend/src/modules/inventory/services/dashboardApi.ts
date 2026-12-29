import type {
  AgUiEvent,
  AgUiRunRequest,
  DashboardApiError,
  DashboardData,
  OverlayImagesResponse,
  RefreshDashboardResponse,
} from "../types/dashboard.types";

import { authFetch } from "@disconnect/utils/httpClient";

const API_BASE = process.env.NEXT_PUBLIC_API_URL +
  "/inventory-training/dashboard/";

// Inventory dashboard API base (can be overridden in environment)
// Default set to the deployed training API path: /inventory-training/dashboard
const INVENTORY_API_BASE =
  (process.env.NEXT_PUBLIC_INVENTORY_API_BASE ||
    "/inventory-training/dashboard").replace(/\/+$/u, "");

function buildQuery(params?: Record<string, unknown>) {
  if (!params) return "";

  const entries = Object.entries(params).filter(([, v]) =>
    v !== undefined && v !== null && v !== "",
  );

  if (entries.length === 0) return "";

  return `?${new URLSearchParams(
    entries.reduce((acc, [k, v]) => {
      acc[k] = String(v);
      return acc;
    }, {} as Record<string, string>),
  ).toString()}`;
}

function sanitizeInventoryParams(params?: Record<string, unknown>) {
  if (!params) return params;

  // If model_type is not 'downstream', ensure we do not send a device param
  const modelType = String(params.model_type ?? "");
  if (modelType !== "downstream") {
    const copy = { ...params } as Record<string, unknown>;
    delete copy.device;
    return copy;
  }

  return params;
}

function inventoryBase() {
  const remoteEnvBase = process.env.NEXT_PUBLIC_INVENTORY_API_BASE;
  return (remoteEnvBase || API_BASE).replace(/\/+$/u, "");
}

async function requestInventory<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const remoteEnvBase = process.env.NEXT_PUBLIC_INVENTORY_API_BASE;
  const url = `${inventoryBase()}${path}`;

  const fetchOpts = {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options?.body ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
    cache: "no-store",
  } as RequestInit;

  const hasRemoteConfigured = Boolean(remoteEnvBase || process.env.NEXT_PUBLIC_API_URL);
  const useAuth = hasRemoteConfigured;

  const response = useAuth ? await authFetch(url, fetchOpts) : await fetch(url, fetchOpts);

  const body = (await response.json().catch(() => null)) as T | DashboardApiError | null;

  if (!response.ok) {
    const apiError = body as DashboardApiError | null;
    throw new Error(
      apiError?.detail || apiError?.error || apiError?.message || `Request failed with status ${response.status}.`,
    );
  }

  if (body === null) {
    throw new Error("The inventory dashboard API returned an empty response.");
  }

  return body as T;
}

async function request<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(
    `${API_BASE}${path}`,
    {
      ...options,

      headers: {
        Accept: "application/json",

        ...(options?.body
          ? {
            "Content-Type":
              "application/json",
          }
          : {}),

        ...options?.headers,
      },

      cache: "no-store",
    },
  );

  const body = (await response
    .json()
    .catch(() => null)) as
    | T
    | DashboardApiError
    | null;

  if (!response.ok) {
    const apiError =
      body as DashboardApiError | null;

    throw new Error(
      apiError?.detail ||
      apiError?.error ||
      apiError?.message ||
      `Request failed with status ${response.status}.`,
    );
  }

  if (body === null) {
    throw new Error(
      "The dashboard API returned an empty response.",
    );
  }

  return body as T;
}

export const dashboardApi = {
  getDashboardData() {
    return request<DashboardData>(
      "/data",
      {
        method: "GET",
      },
    );
  },

  // Inventory overview (calls inventory API base or mock route)
  getOverview(params?: { model_type?: string; device?: string }) {
    const q = buildQuery(sanitizeInventoryParams(params) as Record<string, unknown>);
    return requestInventory<any>(`/overview${q}`, { method: "GET" });
  },

  // Selector endpoints
  getModelTypes() {
    return request<string[]>(
      "/model-types",
      {
        method: "GET",
      },
    );
  },

  getDownstreamDevices() {
    return request<string[]>(
      "/downstream/devices",
      {
        method: "GET",
      },
    );
  },

  refreshDashboard() {
    return request<RefreshDashboardResponse>(
      "/refresh",
      {
        method: "POST",
      },
    );
  },

  /** POST /chat — streams AG-UI events (SSE) to onEvent until the run ends. */
  async streamChat(
    payload: AgUiRunRequest,
    onEvent: (event: AgUiEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const response = await authFetch(`${inventoryBase()}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal,
    });

    if (!response.ok) {
      const apiError = (await response.json().catch(() => null)) as DashboardApiError | null;
      throw new Error(
        apiError?.detail || apiError?.error || apiError?.message || `Request failed with status ${response.status}.`,
      );
    }

    if (!response.body) {
      throw new Error("The chat API returned an empty stream.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    const dispatch = (rawEvent: string) => {
      const data = rawEvent
        .split(/\r?\n/u)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (!data || data === "[DONE]") return;
      try {
        onEvent(JSON.parse(data) as AgUiEvent);
      } catch {
        // ignore malformed frames
      }
    };

    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split(/\r?\n\r?\n/u);
      buffer = frames.pop() ?? "";
      frames.forEach(dispatch);
    }

    buffer += decoder.decode();
    if (buffer.trim()) dispatch(buffer);
  },

  /* Inventory-specific endpoints (use NEXT_PUBLIC_INVENTORY_API_BASE when deployed) */

  getDatasetQuality(params?: { model_type?: string; device?: string }) {
    const q = buildQuery(sanitizeInventoryParams(params) as Record<string, unknown>);
    return requestInventory<any>(`/dataset-quality${q}`, { method: "GET" });
  },

  getModelComparison(params?: { model_type?: string; device?: string }) {
    const q = buildQuery(sanitizeInventoryParams(params) as Record<string, unknown>);
    return requestInventory<any>(`/model-comparison${q}`, { method: "GET" });
  },

  getDeviceAnalysis(params?: { model_type?: string; device?: string }) {
    const q = buildQuery(sanitizeInventoryParams(params) as Record<string, unknown>);
    return requestInventory<any>(`/device-analysis${q}`, { method: "GET" });
  },

  getClassAnalysis(params?: { model_type?: string; device?: string; class?: string }) {
    const q = buildQuery(sanitizeInventoryParams(params) as Record<string, unknown>);
    return requestInventory<any>(`/class-analysis${q}`, { method: "GET" });
  },
};