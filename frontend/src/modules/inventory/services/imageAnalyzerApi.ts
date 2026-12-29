import { authFetch } from "@disconnect/utils/httpClient";

import type {
  AnalysisReport,
  AskAnalysisRequest,
  AskAnalysisResponse,
  DatasetModel,
  ModelType,
  SourceType,
} from "../types/imageAnalyzer";

interface ImageAnalyzerApiError {
  detail?: string;
  error?: string;
  message?: string;
}

interface RequestOptions extends RequestInit {
  allowEmptyResponse?: boolean;
}

export interface ScanDatasetOptions {
  sourceType?: SourceType;
  configId?: string;
  subscriptionId: string;
}

export interface ScanDatasetResponse {
  id: string;
  configId: string;
  inputPaths: string[];
  sourceType: string;
  modelType: string;
  keepLabels: string[];
  subscriptionId: string;
  availableClasses: string[];
  classCounts: Record<string, number>;
  datasetSummary: {
    imageCount: number;
    annotationCount: number;
    scannedFiles: number;
    truncated: boolean;
    scannedAt: string;
    inputPaths: string[];
  };
  selectedSteps: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SaveSetupInputPayload {
  configId: string;
  inputPaths: string;
  sourceType: SourceType;
  subscriptionId: string;
}

export interface AvailableModelsResponse {
  configId: string;
  models: DatasetModel[];
  defaultModelType?: any;
}

export interface SetupAnnotationsResponse {
  configId: string;
  keepLabels: string[];
  availableClasses: string[];
  classCounts: Record<string, number>;
  datasetSummary: Record<string, unknown>;
}

export interface StartSetupResponse {
  id: string;
  configId: string;
  trainingRunId: string;
  trainingStatus: string;
  trainingStartedAt: string;
  inputPaths: string[];
  sourceType: string;
  modelType: string;
  keepLabels: string[];
  subscriptionId: string;
}

export interface PipelineStreamEvent {
  time?: string;
  level?: string;
  message?: string;
}

export interface PipelineStreamPhase {
  id?: string;
  name?: string;
  label?: string;
  status?: string;
  message?: string;
}

export interface PipelineStreamMessage {
  runId?: string;
  run_id?: string;
  status?: string;
  state?: string;
  training_status?: string;
  phase?: string;
  currentPhase?: string;
  current_phase?: string;
  stepIndex?: number;
  step_index?: number;
  totalSteps?: number;
  total_steps?: number;
  progress?: number;
  percentage?: number;
  progressPercentage?: number;
  progress_percentage?: number;
  message?: string;
  error?: string;
  time?: string;
  level?: string;
  events?: PipelineStreamEvent[];
  phases?: PipelineStreamPhase[];
  stateData?: Record<string, unknown>;
  data?: unknown;
}

export interface PipelineStreamCallbacks {
  onMessage: (message: PipelineStreamMessage) => void;
  onError?: (error: Error) => void;
  onClose?: () => void;
}

function getApiBase(): string {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!baseUrl) throw new Error("NEXT_PUBLIC_API_URL is not configured.");
  return `${baseUrl.replace(/\/$/, "")}/agent-training`;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { allowEmptyResponse = false, ...requestOptions } = options;
  const isFormData = requestOptions.body instanceof FormData;
  const response = await authFetch(`${getApiBase()}${path}`, {
    ...requestOptions,
    headers: {
      Accept: "application/json",
      ...(requestOptions.body && !isFormData ? { "Content-Type": "application/json" } : {}),
      ...requestOptions.headers,
    },
    cache: "no-store",
  });

  const responseText = await response.text();
  let responseBody: unknown = null;
  if (responseText) {
    try { responseBody = JSON.parse(responseText); } catch { responseBody = responseText; }
  }

  if (!response.ok) {
    const apiError = responseBody && typeof responseBody === "object" && !Array.isArray(responseBody)
      ? responseBody as ImageAnalyzerApiError : null;
    throw new Error(
      apiError?.detail || apiError?.error || apiError?.message ||
      (typeof responseBody === "string" ? responseBody : "") ||
      `Request failed with status ${response.status}.`,
    );
  }

  if (responseBody === null) {
    if (allowEmptyResponse) return undefined as T;
    throw new Error("Image Analyzer API returned an empty response.");
  }
  return responseBody as T;
}

function getRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function findNestedValue(value: unknown, keys: string[]): unknown {
  if (typeof value === "string" || Array.isArray(value)) return value;
  const record = getRecord(value);
  if (!record) return undefined;
  for (const key of keys) if (record[key] !== undefined) return record[key];
  for (const containerKey of ["data", "result", "response"]) {
    if (record[containerKey] !== undefined) {
      const nested = findNestedValue(record[containerKey], keys);
      if (nested !== undefined) return nested;
    }
  }
  return undefined;
}

function normalizeString(value: unknown, keys: string[]): string {
  if (typeof value === "string") return value.trim();
  const found = findNestedValue(value, keys);
  return typeof found === "string" ? found.trim() : "";
}

function normalizeStringArray(value: unknown, keys: string[]): string[] {
  const candidate = Array.isArray(value) ? value : findNestedValue(value, keys);
  if (!Array.isArray(candidate)) return [];
  return [...new Set(candidate.filter((item): item is string => typeof item === "string").map(item => item.trim()).filter(Boolean))];
}

function normalizeNumberRecord(value: unknown): Record<string, number> {
  const record = getRecord(value);
  if (!record) return {};
  const result: Record<string, number> = {};
  for (const [key, candidate] of Object.entries(record)) {
    const number = typeof candidate === "number" ? candidate : Number(candidate);
    if (Number.isFinite(number)) result[key] = number;
  }
  return result;
}

function formatModelName(value: string): string {
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

function normalizeModel(value: unknown): DatasetModel | null {
  if (typeof value === "string") return { model_type: value as ModelType, display_name: formatModelName(value), description: "", default: false };
  const record = getRecord(value);
  if (!record) return null;
  const modelType = record.modelType ?? record.model_type ?? record.type ?? record.value ?? record.id ?? record.name;
  if (typeof modelType !== "string") return null;
  const displayName = record.displayName ?? record.display_name ?? record.label ?? record.title ?? record.name;
  const description = record.description ?? record.details ?? record.summary;
  return {
    model_type: modelType as ModelType,
    display_name: typeof displayName === "string" ? displayName : formatModelName(modelType),
    description: typeof description === "string" ? description : "",
    default: record.default === true || record.isDefault === true || record.is_default === true,
  };
}

function normalizeModels(value: unknown): DatasetModel[] {
  if (Array.isArray(value)) return value.map(normalizeModel).filter((m): m is DatasetModel => m !== null);
  const record = getRecord(value);
  if (!record) return [];
  for (const candidate of [record.models, record.modelList, record.model_list, record.availableModels, record.available_models, record.data, record.result]) {
    const models = normalizeModels(candidate);
    if (models.length) return models;
  }
  const model = normalizeModel(value);
  return model ? [model] : [];
}

function parseStreamPayload(raw: string): PipelineStreamMessage | null {
  const text = raw.trim();
  if (!text || text === "[DONE]") return null;
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value)) return value as PipelineStreamMessage;
    return typeof value === "string" ? { message: value } : null;
  } catch {
    return { message: text };
  }
}

function processStreamBlock(block: string, onMessage: (message: PipelineStreamMessage) => void): void {
  const lines = block.trim().split(/\r?\n/);
  // Debug: surface raw SSE/ndjson blocks to browser console when streaming
  try {
    // eslint-disable-next-line no-console
    console.debug("[imageAnalyzerApi] stream block:", block);
  } catch (e) {
    // ignore
  }
  const dataLines = lines.filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart());
  if (dataLines.length) {
    const payload = parseStreamPayload(dataLines.join("\n"));
    try {
      // eslint-disable-next-line no-console
      console.debug("[imageAnalyzerApi] parsed payload:", payload);
    } catch (e) {}
    if (payload) onMessage(payload);
    return;
  }
  for (const line of lines) {
    const text = line.trim();
    if (!text || text.startsWith(":") || text.startsWith("event:") || text.startsWith("id:") || text.startsWith("retry:")) continue;
    const payload = parseStreamPayload(text);
    try {
      // eslint-disable-next-line no-console
      console.debug("[imageAnalyzerApi] parsed payload (line):", payload);
    } catch (e) {}
    if (payload) onMessage(payload);
  }
}

export const imageAnalyzerApi = {
  async scanDataset(files: File[], options: ScanDatasetOptions): Promise<ScanDatasetResponse> {
    if (!files.length) throw new Error("Select a dataset folder before scanning.");
    const formData = new FormData();
    formData.append("sourceType", options.sourceType ?? "local");
    formData.append("subscriptionId", options.subscriptionId.trim());
    formData.append("configId", options.configId?.trim() ?? "");
    files.forEach(file => formData.append("files", file, file.webkitRelativePath || file.name));
    const response = await request<unknown>("/dataset/scan", { method: "POST", body: formData });
    const record = getRecord(response) ?? {};
    const summary = getRecord(record.dataset_summary ?? record.datasetSummary) ?? {};
    return {
      id: normalizeString(record, ["id"]),
      configId: normalizeString(record, ["config_id", "configId"]),
      inputPaths: normalizeStringArray(record.input_paths ?? record.inputPaths, []),
      sourceType: normalizeString(record, ["source_type", "sourceType"]),
      modelType: normalizeString(record, ["model_type", "modelType"]),
      keepLabels: normalizeStringArray(record.keep_labels ?? record.keepLabels, []),
      subscriptionId: normalizeString(record, ["subscription_id", "subscriptionId"]),
      availableClasses: normalizeStringArray(record.available_classes ?? record.availableClasses, []),
      classCounts: normalizeNumberRecord(record.class_counts ?? record.classCounts),
      datasetSummary: {
        imageCount: Number(summary.image_count ?? summary.imageCount ?? 0),
        annotationCount: Number(summary.annotation_count ?? summary.annotationCount ?? 0),
        scannedFiles: Number(summary.scanned_files ?? summary.scannedFiles ?? 0),
        truncated: summary.truncated === true,
        scannedAt: normalizeString(summary, ["scanned_at", "scannedAt"]),
        inputPaths: normalizeStringArray(summary.input_paths ?? summary.inputPaths, []),
      },
      selectedSteps: normalizeStringArray(record.selected_steps ?? record.selectedSteps, []),
      createdAt: normalizeString(record, ["created_at", "createdAt"]),
      updatedAt: normalizeString(record, ["updated_at", "updatedAt"]),
    };
  },

  async getSetupInputPath(configId?: string): Promise<string> {
    const query = configId?.trim() ? `?configId=${encodeURIComponent(configId.trim())}` : "";
    const response = await request<unknown>(`/setup/input${query}`, { method: "GET" });
    const paths = normalizeStringArray(response, ["input_paths", "inputPaths"]);
    return paths[0] ?? normalizeString(response, ["inputPath", "input_path", "blobPath", "blob_path", "dataPath", "data_path", "path", "url", "value"]);
  },

  async saveSetupInput(payload: SaveSetupInputPayload): Promise<void> {
    const configId = payload.configId.trim();
    const inputPath = payload.inputPaths.trim();
    if (!configId) throw new Error("Configuration ID is required to save setup input.");
    if (!inputPath) throw new Error("Input path is required.");
    await request<void>("/setup/input", {
      method: "PUT",
      body: JSON.stringify({ configId, inputPaths: inputPath, sourceType: payload.sourceType, subscriptionId: payload.subscriptionId.trim(), additionalProp1: {} }),
      allowEmptyResponse: true,
    });
  },

  async getAvailableModels(configId: string): Promise<AvailableModelsResponse> {
    const id = configId.trim();
    if (!id) throw new Error("Configuration ID is required to retrieve models.");
    const response = await request<unknown>(`/setup/model?configId=${encodeURIComponent(id)}`, { method: "GET" });
    const models = normalizeModels(response);
    const defaultValue = findNestedValue(response, ["defaultModelType", "default_model_type", "defaultModel", "default_model"]);
    return {
      configId: normalizeString(response, ["configId", "config_id"]) || id,
      models,
      defaultModelType: typeof defaultValue === "string" ? defaultValue as ModelType : models.find(model => model.default)?.model_type ?? models[0]?.model_type,
    };
  },

  async saveSelectedModel(configId: string, modelType: ModelType): Promise<void> {
    const id = configId.trim();
    if (!id) throw new Error("Configuration ID is required to save the model.");
    await request<void>("/setup/model", { method: "PUT", body: JSON.stringify({ configId: id, modelType, additionalProp1: {} }), allowEmptyResponse: true });
  },

  async getAvailableAnnotations(configId: string): Promise<SetupAnnotationsResponse> {
    const id = configId.trim();
    if (!id) throw new Error("Configuration ID is required to retrieve annotations.");
    const response = await request<unknown>(`/setup/annotations?configId=${encodeURIComponent(id)}`, { method: "GET" });
    const top = getRecord(response) ?? {};
    const record = getRecord(top.data) ?? getRecord(top.result) ?? top;
    return {
      configId: normalizeString(record, ["configId", "config_id"]) || id,
      keepLabels: normalizeStringArray(record.keep_labels ?? record.keepLabels, []),
      availableClasses: normalizeStringArray(record.available_classes ?? record.availableClasses ?? record.classes ?? record.labels, []),
      classCounts: normalizeNumberRecord(record.class_counts ?? record.classCounts),
      datasetSummary: getRecord(record.dataset_summary ?? record.datasetSummary) ?? {},
    };
  },

  async saveSelectedAnnotations(configId: string, keepLabels: string[]): Promise<void> {
    const id = configId.trim();
    if (!id) throw new Error("Configuration ID is required to save annotations.");
    if (!keepLabels.length) throw new Error("Select at least one annotation class.");
    await request<void>("/setup/annotations", { method: "PUT", body: JSON.stringify({ configId: id, keepLabels, additionalProp1: {} }), allowEmptyResponse: true });
  },

  async getSubscriptionId(configId: string): Promise<string> {
    const id = configId.trim();
    if (!id) throw new Error("Configuration ID is required to retrieve the subscription.");
    const response = await request<unknown>(`/setup/subscription?configId=${encodeURIComponent(id)}`, { method: "GET" });
    return normalizeString(response, ["subscriptionId", "subscriptionID", "subscription_id", "subscription", "id", "value"]);
  },

  async startSetup(configId: string): Promise<StartSetupResponse> {
    const id = configId.trim();
    if (!id) throw new Error("Configuration ID is required to start the pipeline.");
    const response = await request<unknown>(`/setup/start?configId=${encodeURIComponent(id)}`, { method: "POST" });
    const trainingRunId = normalizeString(response, ["training_run_id", "trainingRunId", "run_id", "runId"]);
    if (!trainingRunId) throw new Error("The start API did not return training_run_id.");
    return {
      id: normalizeString(response, ["id"]),
      configId: normalizeString(response, ["config_id", "configId"]) || id,
      trainingRunId,
      trainingStatus: normalizeString(response, ["training_status", "trainingStatus", "status"]) || "running",
      trainingStartedAt: normalizeString(response, ["training_started_at", "trainingStartedAt", "started_at", "startedAt"]),
      inputPaths: normalizeStringArray(response, ["input_paths", "inputPaths"]),
      sourceType: normalizeString(response, ["source_type", "sourceType"]),
      modelType: normalizeString(response, ["model_type", "modelType"]),
      keepLabels: normalizeStringArray(response, ["keep_labels", "keepLabels"]),
      subscriptionId: normalizeString(response, ["subscription_id", "subscriptionId", "subscription"]),
    };
  },

  async streamSetup(runId: string, callbacks: PipelineStreamCallbacks, signal?: AbortSignal): Promise<void> {
    const id = runId.trim();
    if (!id) throw new Error("Run ID is required to stream pipeline progress.");
    try {
      const response = await authFetch(`${getApiBase()}/setup/stream?runId=${encodeURIComponent(id)}`, {
        method: "GET",
        headers: { Accept: "text/event-stream, application/x-ndjson, application/json" },
        cache: "no-store",
        signal,
      });
      if (!response.ok) {
        const text = await response.text();
        let message = text.trim();
        try {
          const body = JSON.parse(text) as ImageAnalyzerApiError;
          message = body.detail || body.error || body.message || message;
        } catch { /* plain text */ }
        throw new Error(message || `Pipeline stream failed with status ${response.status}.`);
      }
      if (!response.body) throw new Error("Pipeline stream returned no response body.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? "";
        blocks.forEach(block => processStreamBlock(block, callbacks.onMessage));
        if (!buffer.includes("data:") && buffer.includes("\n")) {
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";
          lines.forEach(line => processStreamBlock(line, callbacks.onMessage));
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) processStreamBlock(buffer, callbacks.onMessage);
      callbacks.onClose?.();
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      const error = cause instanceof Error ? cause : new Error("Unable to read the pipeline stream.");
      callbacks.onError?.(error);
      throw error;
    }
  },

  getReport(runId: string): Promise<AnalysisReport> {
    const id = runId.trim();
    if (!id) throw new Error("Run ID is required.");
    return request<AnalysisReport>(`/analysis/report?runId=${encodeURIComponent(id)}`, { method: "GET" });
  },

  askQuestion(payload: AskAnalysisRequest): Promise<AskAnalysisResponse> {
    return request<AskAnalysisResponse>("/analysis/ask", { method: "POST", body: JSON.stringify(payload) });
  },

  getReportDownloadUrl(runId: string): string {
    const id = runId.trim();
    return id ? `${getApiBase()}/analysis/report?runId=${encodeURIComponent(id)}` : "";
  },
};
