import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { createImChangeMsalInstance } from "@im-change-ui/utils/moduleAuthConfig";

type InputType = "incident" | "summary" | "description";
type ActionType = "accept" | "modify" | "reject";
type InsightPanel = "none" | "logs" | "similar" | "sop";
type RetrievalMode = "auto" | "databricks";

type IncidentSourceValue = "Remedy" | "IPCenter" | "Unknown";

type FieldMap = Record<InputType, string>;

const initialValues: FieldMap = {
  incident: "",
  summary: "",
  description: ""
};

// Single auto-routing endpoint: the backend classifies Remedy vs IPCenter and
// generates the recommendation in one call, returning HTTP 409 when it can't
// decide and needs the user to pick the source explicitly.
const AUTO_GENERATE_ENDPOINT = "/incident-management/recommend/generate/auto";
const REMEDY_GENERATE_ENDPOINT = "/incident-management/recommend/generate";
const IPCENTER_GENERATE_ENDPOINT = "/incident-management/ipcenter/recommend/generate";

type AutoGenerateClassification = {
  source?: IncidentSourceValue;
  confidence?: number;
  method?: string;
  verified?: boolean;
};

type AutoGenerateConflictDetail = {
  message?: string;
  classification?: AutoGenerateClassification;
  requires_source_selection?: boolean;
};

type PendingSourceSelection = {
  requestBody: Record<string, unknown>;
  classification: AutoGenerateClassification | null;
};

type RecommendationData = {
  incidentSummary: string;
  similarIncidents: string[];
  rootCauseHypothesis: string[];
  recommendedSteps: string[];
  detailedResolutionSteps: string[];
  confidenceScore: number | null;
  confidenceBreakdown: string[];
  references: string[];
  explainWhy: string[];
  operationLogs: string[];
  bestWorkflow: string;
  retrievedCases: ApiRetrievedCase[];
  filtersApplied: string[];
  sourceUsed: IncidentSourceValue | null;
  sourceConfidence: number | null;
  sourceMethod: string;
  sourceVerified: boolean;
};

type ApiModelRecommendation = {
  workflow: string;
  confidence: number;
};

type RecommendationFilters = {
  assignment_group?: string[];
  ci?: string[];
  customer_name?: string[];
};

type ApiRetrievedCaseRecord = {
  Work_Log_ID?: string;
  Incident_Number?: string;
  Company?: string;
  Customer_Organization?: string;
  Description?: string;
  Detailed_Description?: string;
  Service_Type?: string;
  Work_Log_Type?: string;
  Assigned_Group?: string;
  Assigned_Support_Organization?: string;
};

type ApiRetrievedCase = {
  workflow: string;
  similarity: number;
  text?: string;
  record?: ApiRetrievedCaseRecord;
};

type ApiResponse = {
  best_workflow?: string;
  confidence?: number;
  incident_summary?: string;
  rationale?: string;
  next_steps?: string[];
  detailed_resolution_steps?: string[];
  needs_human_review?: boolean;
  fallback_applied?: boolean;
  decision_source?: string;
  llm_confidence?: number;
  model_recommendations?: ApiModelRecommendation[];
  retrieved_cases?: ApiRetrievedCase[];
  filters_applied?: RecommendationFilters;
  source?: IncidentSourceValue;
  source_confidence?: number;
  source_method?: string;
  source_verified?: boolean;
};

const emptyRecommendation: RecommendationData = {
  incidentSummary: "",
  similarIncidents: [],
  rootCauseHypothesis: [],
  recommendedSteps: [],
  detailedResolutionSteps: [],
  confidenceScore: null,
  confidenceBreakdown: [],
  references: [],
  explainWhy: [],
  operationLogs: [],
  bestWorkflow: "",
  retrievedCases: [],
  filtersApplied: [],
  sourceUsed: null,
  sourceConfidence: null,
  sourceMethod: "",
  sourceVerified: false
};

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : String(item).trim()))
      .filter(Boolean);
  }

  if (typeof value === "string") {
    return value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

// Splits a long narrative sentence-by-sentence so it renders as separate bullets.
function splitIntoSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z(])/)
    .map((item) => item.trim())
    .filter(Boolean);
}

// Rationale usually arrives as one dense paragraph; break it into bullet-sized points.
function toBulletPoints(value: unknown): string[] {
  const lines = toStringArray(value);
  if (lines.length > 1) {
    return lines;
  }

  return lines.flatMap((line) => (line.length > 160 ? splitIntoSentences(line) : [line]));
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value.replace("%", "").trim());
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function normalizeRecommendationResponse(rawResponse: unknown): RecommendationData {
  const source =
    rawResponse && typeof rawResponse === "object"
      ? ((rawResponse as Record<string, unknown>).data as ApiResponse) ?? (rawResponse as ApiResponse)
      : ({} as ApiResponse);

  const confidence = toNumber(source.confidence);
  const llmConfidence = toNumber(source.llm_confidence);
  const confidenceScore = confidence !== null ? confidence * 100 : null;
  const bestWorkflow = source.best_workflow ?? "";

  const incidentSummary =
    (source.incident_summary ?? "").trim() ||
    (bestWorkflow ? `Recommended workflow: ${bestWorkflow}` : "No workflow recommendation returned.");

  const sourceUsed = source.source ?? null;
  const sourceConfidence = toNumber(source.source_confidence);
  const sourceMethod = typeof source.source_method === "string" ? source.source_method : "";
  const sourceVerified = Boolean(source.source_verified);

  if (sourceUsed) {
    console.info("[Incident Management] Recommendation generated using source:", {
      source: sourceUsed,
      confidence: sourceConfidence,
      method: sourceMethod,
      verified: sourceVerified
    });
  }

  const retrievedCases = Array.isArray(source.retrieved_cases) ? source.retrieved_cases : [];

  const similarIncidents = retrievedCases.map((item) => {
    const incidentNumber = item.record?.Incident_Number ?? "N/A";
    const similarity = Number.isFinite(item.similarity) ? (item.similarity * 100).toFixed(2) : "N/A";
    return `${incidentNumber} - ${item.workflow} (${similarity}%)`;
  });

  const rootCauseHypothesis = toBulletPoints(source.rationale);
  const recommendedSteps = toStringArray(source.next_steps);
  const detailedResolutionSteps = toStringArray(source.detailed_resolution_steps);

  const confidenceBreakdown = [
    confidence !== null ? `Workflow Confidence: ${(confidence * 100).toFixed(2)}%` : "",
    llmConfidence !== null ? `LLM Confidence: ${(llmConfidence * 100).toFixed(2)}%` : "",
    source.decision_source ? `Decision Source: ${source.decision_source}` : "",
    source.needs_human_review !== undefined
      ? `Needs Human Review: ${source.needs_human_review ? "Yes" : "No"}`
      : "",
    source.fallback_applied !== undefined ? `Fallback Applied: ${source.fallback_applied ? "Yes" : "No"}` : "",
    ...(Array.isArray(source.model_recommendations)
      ? source.model_recommendations.map(
          (item) => `Alt Workflow: ${item.workflow} (${(item.confidence * 100).toFixed(2)}%)`
        )
      : [])
  ].filter(Boolean);

  const references = retrievedCases.map((item) => {
    const workLogId = item.record?.Work_Log_ID ?? "N/A";
    const company = item.record?.Company ?? item.record?.Customer_Organization ?? "Unknown org";
    return `Workflow: ${item.workflow} | WorkLog: ${workLogId} | Company: ${company}`;
  });

  const explainWhy = [
    source.rationale ?? "",
    bestWorkflow ? `Best workflow selected: ${bestWorkflow}` : "",
    ...(retrievedCases.length
      ? retrievedCases.map(
          (item) =>
            `Retrieved case matched workflow ${item.workflow} with ${(item.similarity * 100).toFixed(2)}% similarity`
        )
      : [])
  ].filter(Boolean);

  const operationLogs = [
    source.decision_source ? `Decision source: ${source.decision_source}` : "",
    source.fallback_applied !== undefined ? `Fallback applied: ${source.fallback_applied ? "Yes" : "No"}` : "",
    source.needs_human_review !== undefined
      ? `Needs human review: ${source.needs_human_review ? "Yes" : "No"}`
      : "",
    source.rationale ? `Rationale: ${source.rationale}` : "",
    ...(Array.isArray(source.model_recommendations)
      ? source.model_recommendations.map(
          (item) => `Model recommendation: ${item.workflow} (${(item.confidence * 100).toFixed(2)}%)`
        )
      : [])
  ].filter(Boolean);

  const filtersApplied = source.filters_applied
    ? [
        source.filters_applied.assignment_group?.length
          ? `Assignment Group: ${source.filters_applied.assignment_group.join(", ")}`
          : "",
        source.filters_applied.ci?.length ? `CI: ${source.filters_applied.ci.join(", ")}` : "",
        source.filters_applied.customer_name?.length
          ? `Customer: ${source.filters_applied.customer_name.join(", ")}`
          : ""
      ].filter(Boolean)
    : [];

  return {
    incidentSummary,
    similarIncidents,
    rootCauseHypothesis,
    recommendedSteps,
    detailedResolutionSteps,
    confidenceScore,
    confidenceBreakdown,
    references,
    explainWhy,
    operationLogs,
    bestWorkflow,
    retrievedCases,
    filtersApplied,
    sourceUsed,
    sourceConfidence,
    sourceMethod,
    sourceVerified
  };
}

function IncidentUI() {
  const [inputType, setInputType] = useState<InputType>("incident");
  const [values, setValues] = useState<FieldMap>(initialValues);
  const [isAdvancedMode, setIsAdvancedMode] = useState(false);
  const [status, setStatus] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [recommendation, setRecommendation] = useState<RecommendationData>(emptyRecommendation);
  const [showExplanation, setShowExplanation] = useState(false);
  const [activeInsightPanel, setActiveInsightPanel] = useState<InsightPanel>("none");
  const [actionType, setActionType] = useState<ActionType>("accept");
  const [modifiedSteps, setModifiedSteps] = useState("");
  const [feedbackText, setFeedbackText] = useState("");
  const [rating, setRating] = useState(0);
  const [submitter, setSubmitter] = useState("");
  const [feedbackModal, setFeedbackModal] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [serviceType, setServiceType] = useState("User Service Restoration");
  const [workLogType, setWorkLogType] = useState("13500");
  const [topK, setTopK] = useState(3);
  const [retrievedCaseMode, setRetrievedCaseMode] = useState("selected");
  const [assignmentGroups, setAssignmentGroups] = useState<string[]>([]);
  const [deviceIds, setDeviceIds] = useState<string[]>([]);
  const [customerNames, setCustomerNames] = useState<string[]>([]);
  const [assignmentGroupInput, setAssignmentGroupInput] = useState("");
  const [deviceIdInput, setDeviceIdInput] = useState("");
  const [customerNameInput, setCustomerNameInput] = useState("");
  const [pendingSourceSelection, setPendingSourceSelection] = useState<PendingSourceSelection | null>(null);
  const [lastTicketRequestBody, setLastTicketRequestBody] = useState<Record<string, unknown> | null>(null);

  // Pre-fills Submitter from the signed-in IM Change account so the field isn't left blank.
  useEffect(() => {
    let cancelled = false;

    async function loadSubmitter() {
      try {
        const instance = await createImChangeMsalInstance();
        const account = instance.getActiveAccount() ?? instance.getAllAccounts()[0] ?? null;
        const claims = account?.idTokenClaims as Record<string, unknown> | undefined;
        const preferredUsername =
          typeof claims?.preferred_username === "string" ? claims.preferred_username : undefined;
        const resolved = preferredUsername || account?.username || account?.name || "";

        if (!cancelled && resolved) {
          setSubmitter((prev) => prev || resolved);
        }
      } catch (error) {
        console.warn("[Incident Management] Failed to resolve signed-in account for Submitter:", error);
      }
    }

    void loadSubmitter();
    return () => {
      cancelled = true;
    };
  }, []);

  const hasAnyInput = useMemo(() => values[inputType].trim().length > 0, [inputType, values]);
  const resolutionSteps = useMemo(
    () =>
      recommendation.detailedResolutionSteps.length
        ? recommendation.detailedResolutionSteps
        : recommendation.recommendedSteps,
    [recommendation.detailedResolutionSteps, recommendation.recommendedSteps]
  );
  const prepopulatedSteps = useMemo(
    () => resolutionSteps.map((step, i) => `${i + 1}. ${step}`).join("\n"),
    [resolutionSteps]
  );

  // Reads a response body as text first so non-JSON error bodies (e.g. plain-text
  // "Not Found") never blow up on response.json(), then tries to parse it as JSON.
  async function parseJsonResponseBody(response: Response): Promise<Record<string, unknown> | null> {
    const text = await response.text();
    if (!text) {
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(text);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : { detail: text };
    } catch {
      return { detail: text };
    }
  }

  function onTypeChange(event: ChangeEvent<HTMLInputElement>) {
    const nextType = event.target.value as InputType;
    setInputType(nextType);
    setStatus("");
  }

  function onToggleAdvancedMode() {
    setIsAdvancedMode((prev) => !prev);
  }

  function isFieldEnabled(field: InputType): boolean {
    return inputType === field;
  }

  function onChange(field: InputType, nextValue: string) {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
  }

  // Parses a recommendation response: throws (with logging) on a non-2xx status,
  // otherwise returns the normalized recommendation data.
  async function resolveRecommendationResponse(response: Response, endpoint: string): Promise<RecommendationData> {
    const responseData = await parseJsonResponseBody(response);

    if (!response.ok) {
      const detail = typeof responseData?.detail === "string" ? responseData.detail : undefined;
      console.error("[Incident Management] Recommendation request returned an error status:", {
        endpoint,
        status: response.status,
        statusText: response.statusText,
        detail
      });
      throw new Error(detail || `API request failed with status ${response.status} ${response.statusText}`.trim());
    }

    return normalizeRecommendationResponse(responseData ?? {});
  }

  function applyRecommendation(normalized: RecommendationData, inputMode: string) {
    setRecommendation(normalized);
    setStatus(
      normalized.bestWorkflow
        ? `Recommendations loaded using ${inputMode}. Best workflow: ${normalized.bestWorkflow}.`
        : `Recommendations loaded using ${inputMode}.`
    );
  }

  function handleRecommendationError(error: unknown, endpoint: string) {
    console.error("[Incident Management] Failed to fetch recommendations:", {
      endpoint,
      error: error instanceof Error ? error.message : error
    });
    setRecommendation(emptyRecommendation);
    setStatus(error instanceof Error ? error.message : "Failed to fetch recommendations.");
  }

  async function onGetRecommendations() {
    if (!hasAnyInput) {
      setStatus("Please provide incident details before requesting recommendations.");
      return;
    }

    setIsLoading(true);
    setShowExplanation(false);
    setActiveInsightPanel("none");
    setPendingSourceSelection(null);
    setLastTicketRequestBody(null);
    setStatus("Fetching recommendations...");

    const summaryInputEnabled = isFieldEnabled("summary");
    const descriptionInputEnabled = isFieldEnabled("description");
    const incidentInputEnabled = isFieldEnabled("incident");

    const summaryValue = summaryInputEnabled ? values.summary.trim() : "";
    const descriptionValue = descriptionInputEnabled ? values.description.trim() : "";
    const incidentValue = incidentInputEnabled ? values.incident.trim() : "";

    const filters: RecommendationFilters | undefined =
      isAdvancedMode && (assignmentGroups.length > 0 || deviceIds.length > 0 || customerNames.length > 0)
        ? {
            ...(assignmentGroups.length > 0 ? { assignment_group: assignmentGroups } : {}),
            ...(deviceIds.length > 0 ? { ci: deviceIds } : {}),
            ...(customerNames.length > 0 ? { customer_name: customerNames } : {})
          }
        : undefined;

    if (incidentInputEnabled) {
      const queryParams = new URLSearchParams();
      if (filters?.assignment_group) queryParams.set("assignment_group", filters.assignment_group.join(","));
      if (filters?.ci) queryParams.set("ci", filters.ci.join(","));
      if (filters?.customer_name) queryParams.set("customer_name", filters.customer_name.join(","));
      const queryString = queryParams.toString();

      const requestedEndpoint = `/incident-management/incident/${encodeURIComponent(incidentValue)}/recommend`;

      try {
        const response = await fetch(`${requestedEndpoint}${queryString ? `?${queryString}` : ""}`, {
          method: "GET"
        });
        const normalized = await resolveRecommendationResponse(response, requestedEndpoint);
        applyRecommendation(normalized, `${inputType} input`);
      } catch (error) {
        handleRecommendationError(error, requestedEndpoint);
      } finally {
        setIsLoading(false);
      }
      return;
    }

    const ticket = {
      Incident_Number: incidentValue,
      Short_Description: summaryValue,
      Detailed_Description: descriptionValue,
      Description: descriptionValue,
      Service_Type: serviceType,
      Work_Log_Type: workLogType,
      Assignment_Group: isAdvancedMode ? assignmentGroups.join(", ") : "",
      CI: isAdvancedMode ? deviceIds.join(", ") : "",
      Customer_Organization: isAdvancedMode ? customerNames.join(", ") : ""
    };

    // Prefer Databricks retrieval; only fall back to "auto" if that request errors out.
    const buildAutoRequestBody = (mode: RetrievalMode): Record<string, unknown> => ({
      ticket,
      top_k: topK,
      retrieval_mode: mode,
      retrieved_case_mode: retrievedCaseMode,
      ...(filters ? { filters } : {})
    });

    const postAutoGenerate = (body: Record<string, unknown>) =>
      fetch(AUTO_GENERATE_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });

    const inputMode = isAdvancedMode ? `advanced + ${inputType} input` : `${inputType} input`;

    // Remember this ticket so the user can optionally regenerate with a specific
    // source later, even if this auto call fails or needs source selection.
    setLastTicketRequestBody(buildAutoRequestBody("databricks"));

    try {
      // Generation now happens as part of this single call, so expect it to take as
      // long as the old source-specific generate request did.
      setStatus("Generating recommendation. This may take a little longer than a lookup...");

      let retrievalModeUsed: RetrievalMode = "databricks";
      let currentRequestBody = buildAutoRequestBody(retrievalModeUsed);
      let response: Response;

      try {
        response = await postAutoGenerate(currentRequestBody);
      } catch (networkError) {
        console.warn(
          "[Incident Management] Databricks retrieval request failed, retrying with retrieval_mode 'auto':",
          networkError
        );
        retrievalModeUsed = "auto";
        currentRequestBody = buildAutoRequestBody(retrievalModeUsed);
        response = await postAutoGenerate(currentRequestBody);
      }

      if (!response.ok && response.status !== 409 && retrievalModeUsed === "databricks") {
        console.warn(
          "[Incident Management] Databricks retrieval returned an error status, retrying with retrieval_mode 'auto':",
          { status: response.status }
        );
        retrievalModeUsed = "auto";
        currentRequestBody = buildAutoRequestBody(retrievalModeUsed);
        response = await postAutoGenerate(currentRequestBody);
      }

      if (response.status === 409) {
        const conflictData = await parseJsonResponseBody(response);
        const detail = conflictData?.detail;
        const detailObject = detail && typeof detail === "object" ? (detail as AutoGenerateConflictDetail) : undefined;

        if (detailObject?.requires_source_selection) {
          setPendingSourceSelection({ requestBody: currentRequestBody, classification: detailObject.classification ?? null });
          setStatus(
            detailObject.message ||
              "This ticket could match Remedy or IPCenter. Please select the correct source to continue."
          );
          return;
        }

        const detailMessage = typeof detailObject?.message === "string" ? detailObject.message : undefined;
        throw new Error(detailMessage || `API request failed with status ${response.status} ${response.statusText}`.trim());
      }

      const normalized = await resolveRecommendationResponse(response, AUTO_GENERATE_ENDPOINT);
      applyRecommendation(normalized, inputMode);
    } catch (error) {
      handleRecommendationError(error, AUTO_GENERATE_ENDPOINT);
    } finally {
      setIsLoading(false);
    }
  }

  // Submits a ticket to the source-specific generate endpoint and tags the result
  // with the (user-chosen) source, since those endpoints don't echo one back.
  async function generateWithSource(
    source: Exclude<IncidentSourceValue, "Unknown">,
    requestBody: Record<string, unknown>,
    confidence: number | undefined,
    inputModeLabel: string
  ) {
    const endpoint = source === "IPCenter" ? IPCENTER_GENERATE_ENDPOINT : REMEDY_GENERATE_ENDPOINT;

    setIsLoading(true);
    setStatus(`Generating recommendation using ${source}...`);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody)
      });

      const normalized = await resolveRecommendationResponse(response, endpoint);
      applyRecommendation(
        {
          ...normalized,
          sourceUsed: source,
          sourceConfidence: confidence ?? normalized.sourceConfidence,
          sourceMethod: "user_selected",
          sourceVerified: true
        },
        inputModeLabel
      );
    } catch (error) {
      handleRecommendationError(error, endpoint);
    } finally {
      setIsLoading(false);
    }
  }

  // Called once the user picks Remedy or IPCenter from the 409 selection prompt;
  // resubmits the same ticket to the source-specific generate endpoint.
  async function onSelectSource(source: Exclude<IncidentSourceValue, "Unknown">) {
    if (!pendingSourceSelection) {
      return;
    }

    const { requestBody, classification } = pendingSourceSelection;
    setPendingSourceSelection(null);
    await generateWithSource(source, requestBody, classification?.confidence, `${source} (manually selected)`);
  }

  // Lets the user override the auto-generated recommendation at any time (success,
  // error, or 409) by explicitly regenerating against Remedy or IPCenter.
  async function onManualSourceOverride(source: Exclude<IncidentSourceValue, "Unknown">) {
    if (!lastTicketRequestBody) {
      return;
    }

    setPendingSourceSelection(null);
    await generateWithSource(source, lastTicketRequestBody, undefined, `${source} (manually selected)`);
  }

  function onCancelSourceSelection() {
    setPendingSourceSelection(null);
    setStatus("Source selection canceled.");
  }

  function onQuickAction(panel: Exclude<InsightPanel, "none">) {
    const noDataForPanel =
      (panel === "logs" && !recommendation.operationLogs.length) ||
      (panel === "similar" && !recommendation.retrievedCases.length) ||
      (panel === "sop" && !recommendation.detailedResolutionSteps.length && !recommendation.recommendedSteps.length);

    if (noDataForPanel) {
      setStatus("No data available yet. Click Get Recommendations first.");
      return;
    }

    setActiveInsightPanel((prev) => (prev === panel ? "none" : panel));
    setStatus(
      panel === "logs"
        ? "Showing recommendation logs."
        : panel === "similar"
          ? "Showing similar retrieved tickets."
          : "Showing SOP steps for the recommended workflow."
    );
  }

  async function onSubmitFeedback() {
    const base = {
      input_type: isAdvancedMode ? `advanced:${inputType}` : inputType,
      incident_input: values[inputType],
      feedback: feedbackText,
      rating,
      ticket: {
        Incident_Number: inputType === "incident" ? values.incident.trim() : "",
        Short_Description: inputType === "summary" ? values.summary.trim() : "",
        Detailed_Description: inputType === "description" ? values.description.trim() : "",
        Service_Type: serviceType,
        Work_Log_Type: workLogType
      }
    };

    let payload: Record<string, unknown>;

    if (actionType === "accept") {
      payload = {
        ...base,
        action: "accept",
        recommendation: resolutionSteps
      };
    } else if (actionType === "modify") {
      if (!modifiedSteps.trim()) {
        setStatus("Please provide modified steps before submitting.");
        return;
      }

      payload = {
        ...base,
        action: "modify",
        original_recommendation: resolutionSteps,
        modified_steps: modifiedSteps
      };
    } else {
      if (!feedbackText.trim()) {
        setStatus("Please provide rejection reason/missing context.");
        return;
      }

      payload = {
        ...base,
        action: "reject"
      };
    }

    const endpoint =
      actionType === "modify" ? "/incident-management/feedback" : "/incident-management/feedback-log";

    setIsLoading(true);
    setStatus("Submitting feedback...");

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const responseData = await parseJsonResponseBody(response);
        const detail = typeof responseData?.detail === "string" ? responseData.detail : undefined;
        console.error("[Incident Management] Feedback submission returned an error status:", {
          endpoint,
          status: response.status,
          statusText: response.statusText,
          detail
        });
        throw new Error(detail || `Feedback request failed with status ${response.status} ${response.statusText}`.trim());
      }

      const successMessage = `Recommendation ${actionType} feedback saved successfully.`;
      setStatus(successMessage);
      setFeedbackModal({ type: "success", message: successMessage });
    } catch (error) {
      console.error("[Incident Management] Failed to submit feedback:", { endpoint, error });
      const errorMessage = error instanceof Error ? error.message : "Failed to submit feedback.";
      setStatus(errorMessage);
      setFeedbackModal({ type: "error", message: errorMessage });
    } finally {
      setIsLoading(false);
    }
  }

  // Posts the accepted recommendation back to Remedy as a work log entry on the incident.
  async function onPostToRemedy() {
    const incidentNumber = values.incident.trim();
    if (!incidentNumber) {
      setStatus("Please provide an Incident Number before posting to Remedy.");
      return;
    }

    if (!submitter.trim()) {
      setStatus("Please provide a Submitter before posting to Remedy.");
      return;
    }

    const description = feedbackText.trim() || `Recommendation accepted for workflow ${recommendation.bestWorkflow || "N/A"}.`;
    const detailedDescription = resolutionSteps.length
      ? resolutionSteps.map((step, i) => `${i + 1}. ${step}`).join("\n")
      : description;

    const endpoint = `/incident-management/incident/${encodeURIComponent(incidentNumber)}/worklog`;
    const payload = {
      values: {
        "Incident Number": incidentNumber,
        "Submitter": submitter.trim(),
        "Status": "Enabled",
        "Company": "Lumen",
        "View Access": "Public",
        "Work Log Type": "General Information",
        "Description": description,
        "Detailed Description": detailedDescription
      }
    };

    setIsLoading(true);
    setStatus("Posting work log to Remedy...");

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const responseData = await parseJsonResponseBody(response);
        const detail = typeof responseData?.detail === "string" ? responseData.detail : undefined;
        console.error("[Incident Management] Post to Remedy returned an error status:", {
          endpoint,
          status: response.status,
          statusText: response.statusText,
          detail
        });
        throw new Error(
          detail || `Post to Remedy request failed with status ${response.status} ${response.statusText}`.trim()
        );
      }

      const successMessage = `Work log posted to Remedy for ${incidentNumber}.`;
      setStatus(successMessage);
      setFeedbackModal({ type: "success", message: successMessage });
    } catch (error) {
      console.error("[Incident Management] Failed to post work log to Remedy:", { endpoint, error });
      const errorMessage = error instanceof Error ? error.message : "Failed to post work log to Remedy.";
      setStatus(errorMessage);
      setFeedbackModal({ type: "error", message: errorMessage });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="page-shell">
      <div className="dashboard-grid">
        <section className="input-panel" aria-labelledby="app-title">
          <header className="panel-header">
            <h1 id="app-title">Incident Workflow Recommender</h1>
          </header>

          <section className="block" aria-labelledby="input-type-title">
            <h2 id="input-type-title">Select Input Type</h2>
            <div className="advanced-toggle-row">
              <button 
                type="button" 
                className={`secondary-btn ${isAdvancedMode ? "active" : ""}`} 
                onClick={onToggleAdvancedMode}
              >
                Advanced Search
              </button>
            </div>
            <div className="radio-row" role="radiogroup" aria-label="Select Input Type">
              <label>
                <input
                  type="radio"
                  name="inputType"
                  value="incident"
                  checked={inputType === "incident"}
                  onChange={onTypeChange}
                />
                Incident Number
              </label>
              <label>
                <input
                  type="radio"
                  name="inputType"
                  value="summary"
                  checked={inputType === "summary"}
                  onChange={onTypeChange}
                />
                Summary Text
              </label>
              <label>
                <input
                  type="radio"
                  name="inputType"
                  value="description"
                  checked={inputType === "description"}
                  onChange={onTypeChange}
                />
                Full Description
              </label>
            </div>

            {isAdvancedMode && (
              <div className="advanced-section" aria-label="Advanced Search Filters">
                <div className="field-group">
                  <label htmlFor="assignmentGroup">Assignment Group</label>
                  <input
                    id="assignmentGroup"
                    name="assignmentGroup"
                    type="text"
                    value={assignmentGroupInput}
                    onChange={(event) => setAssignmentGroupInput(event.target.value)}
                    placeholder="e.g., Network Support, Database Team (comma-separated)"
                  />
                  {assignmentGroups.length > 0 && (
                    <div className="tag-list">
                      {assignmentGroups.map((tag, idx) => (
                        <span key={idx} className="tag">
                          {tag}
                          <button
                            type="button"
                            className="tag-remove"
                            onClick={() => setAssignmentGroups(assignmentGroups.filter((_, i) => i !== idx))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {assignmentGroupInput.includes(",") && (
                    <button
                      type="button"
                      className="tag-add-btn"
                      onClick={() => {
                        const values = assignmentGroupInput.split(",").map(v => v.trim()).filter(Boolean);
                        setAssignmentGroups([...assignmentGroups, ...values]);
                        setAssignmentGroupInput("");
                      }}
                    >
                      Add Items
                    </button>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="deviceId">CI / Device ID</label>
                  <input
                    id="deviceId"
                    name="deviceId"
                    type="text"
                    value={deviceIdInput}
                    onChange={(event) => setDeviceIdInput(event.target.value)}
                    placeholder="e.g., CI12345, DEV-001 (comma-separated)"
                  />
                  {deviceIds.length > 0 && (
                    <div className="tag-list">
                      {deviceIds.map((tag, idx) => (
                        <span key={idx} className="tag">
                          {tag}
                          <button
                            type="button"
                            className="tag-remove"
                            onClick={() => setDeviceIds(deviceIds.filter((_, i) => i !== idx))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {deviceIdInput.includes(",") && (
                    <button
                      type="button"
                      className="tag-add-btn"
                      onClick={() => {
                        const values = deviceIdInput.split(",").map(v => v.trim()).filter(Boolean);
                        setDeviceIds([...deviceIds, ...values]);
                        setDeviceIdInput("");
                      }}
                    >
                      Add Items
                    </button>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="customerName">Customer Name</label>
                  <input
                    id="customerName"
                    name="customerName"
                    type="text"
                    value={customerNameInput}
                    onChange={(event) => setCustomerNameInput(event.target.value)}
                    placeholder="e.g., Acme Corporation (comma-separated)"
                  />
                  {customerNames.length > 0 && (
                    <div className="tag-list">
                      {customerNames.map((tag, idx) => (
                        <span key={idx} className="tag">
                          {tag}
                          <button
                            type="button"
                            className="tag-remove"
                            onClick={() => setCustomerNames(customerNames.filter((_, i) => i !== idx))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {customerNameInput.includes(",") && (
                    <button
                      type="button"
                      className="tag-add-btn"
                      onClick={() => {
                        const values = customerNameInput.split(",").map(v => v.trim()).filter(Boolean);
                        setCustomerNames([...customerNames, ...values]);
                        setCustomerNameInput("");
                      }}
                    >
                      Add Items
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          <section className="block" aria-labelledby="details-title">
            <h2 id="details-title">Enter Incident Details</h2>

            <div className="field-group" data-type="incident">
              <label htmlFor="incidentNumber">Incident Number</label>
              <input
                id="incidentNumber"
                name="incidentNumber"
                type="text"
                value={values.incident}
                onChange={(event) => onChange("incident", event.target.value)}
                disabled={!isFieldEnabled("incident")}
              />
            </div>

            <p className="or-divider">OR</p>

            <div className="field-group" data-type="summary">
              <label htmlFor="summaryText">Summary</label>
              <input
                id="summaryText"
                name="summaryText"
                type="text"
                value={values.summary}
                onChange={(event) => onChange("summary", event.target.value)}
                disabled={!isFieldEnabled("summary")}
              />
            </div>

            <p className="or-divider">OR</p>

            <div className="field-group" data-type="description">
              <label htmlFor="fullDescription">Detailed Description</label>
              <textarea
                id="fullDescription"
                name="fullDescription"
                rows={6}
                value={values.description}
                onChange={(event) => onChange("description", event.target.value)}
                disabled={!isFieldEnabled("description")}
              />
            </div>

            <div className="action-row">
              <button id="recommendBtn" type="button" onClick={onGetRecommendations} disabled={isLoading}>
                {isLoading ? "Loading..." : "Get Recommendations"}
              </button>
            </div>

            <p id="status" className="status" aria-live="polite">
              {status}
            </p>
          </section>
        </section>

        <section className="input-panel" aria-labelledby="ai-title">
          <header className="panel-header">
            <h1 id="ai-title">AI Recommendations</h1>
          </header>

          <section className="block disclaimer-block" aria-labelledby="disclaimer-title">
            <h2 id="disclaimer-title" className="sr-only">Disclaimer</h2>
            <p className="disclaimer-text">
              ⚠️ These predictions are AI‑generated and may not always be accurate. Verify key information before making decisions.
            </p>
          </section>

          <section className="block" aria-labelledby="summary-title">
            <h2 id="summary-title">Incident Summary</h2>
            <p>{recommendation.incidentSummary || "No recommendation loaded yet."}</p>
            {recommendation.bestWorkflow && (
              <p className="inline-title">Recommended Assignment Group: {recommendation.bestWorkflow}</p>
            )}
            {recommendation.sourceUsed && (
              <p
                className={`source-badge source-badge-${recommendation.sourceUsed.toLowerCase()}`}
                title="How the ticket was routed to a source corpus (Remedy vs IPCenter) — unrelated to the Confidence Score below."
              >
                Routed to: {recommendation.sourceUsed} corpus
                {recommendation.sourceConfidence !== null
                  ? ` (${Math.round(recommendation.sourceConfidence * 100)}% text-match)`
                  : ""}
                {recommendation.sourceMethod ? ` via ${recommendation.sourceMethod}` : ""}
                {recommendation.sourceVerified ? ", verified" : ""}
              </p>
            )}
            {lastTicketRequestBody && (
              <div className="action-row split-actions source-override-row">
                <span className="inline-title">Not satisfied with this source?</span>
                <button type="button" onClick={() => void onManualSourceOverride("Remedy")} disabled={isLoading}>
                  Regenerate via Remedy
                </button>
                <button type="button" onClick={() => void onManualSourceOverride("IPCenter")} disabled={isLoading}>
                  Regenerate via IPCenter
                </button>
              </div>
            )}
            {recommendation.filtersApplied.length > 0 && (
              <div className="filters-applied" aria-label="Filters Applied">
                <p className="inline-title">Filters Applied:</p>
                <ul className="list-spacing">
                  {recommendation.filtersApplied.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="block" aria-labelledby="similar-title">
            <h2 id="similar-title">Similar Incidents</h2>
            <ol className="list-spacing">
              {recommendation.similarIncidents.map((incident) => (
                <li key={incident}>{incident}</li>
              ))}
              {!recommendation.similarIncidents.length && <li>No similar incidents returned.</li>}
            </ol>
          </section>

          <section className="block" aria-labelledby="hypothesis-title">
            <h2 id="hypothesis-title">Root Cause Hypothesis</h2>
            <p className="inline-title">Probable cause:</p>
            <ul className="list-spacing hypothesis-list">
              {recommendation.rootCauseHypothesis.map((item) => (
                <li key={item}>{item}</li>
              ))}
              {!recommendation.rootCauseHypothesis.length && <li>No root cause hypothesis returned.</li>}
            </ul>
          </section>

          <section className="block" aria-labelledby="steps-title">
            <h2 id="steps-title">Recommended Resolution Steps</h2>
            <ol className="list-spacing resolution-steps-list">
              {resolutionSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
              {!resolutionSteps.length && <li>No recommended steps returned.</li>}
            </ol>
          </section>

          <section className="block" aria-labelledby="confidence-title">
            <h2 id="confidence-title">
              Confidence Score:
              {recommendation.confidenceScore !== null ? ` ${recommendation.confidenceScore}%` : " N/A"}
            </h2>
            <div className="confidence-breakdown">
              {recommendation.confidenceBreakdown.map((item) => (
                <p key={item}>{item}</p>
              ))}
              {!recommendation.confidenceBreakdown.length && <p>No confidence breakdown returned.</p>}
            </div>
          </section>

          <section className="block" aria-labelledby="refs-title">
            <h2 id="refs-title">References</h2>
            <ul className="list-spacing">
              {recommendation.references.map((reference) => (
                <li key={reference}>{reference}</li>
              ))}
              {!recommendation.references.length && <li>No references returned.</li>}
            </ul>
          </section>

          <div className="action-row split-actions">
            <button
              type="button"
              onClick={() => setShowExplanation((prev) => !prev)}
              disabled={!recommendation.explainWhy.length}
            >
              {showExplanation ? "Hide Explanation" : "Show Explanation"}
            </button>
            <button
              type="button"
              onClick={() => onQuickAction("logs")}
              disabled={!recommendation.operationLogs.length}
            >
              View Logs
            </button>
            <button
              type="button"
              onClick={() => onQuickAction("similar")}
              disabled={!recommendation.retrievedCases.length}
            >
              View Similar Tickets
            </button>
            <button
              type="button"
              onClick={() => onQuickAction("sop")}
              disabled={!resolutionSteps.length}
            >
              Open SOP
            </button>
          </div>

          {showExplanation && (
            <section className="block" aria-labelledby="explain-title">
              <h2 id="explain-title">Explain Why</h2>
              <ul className="list-spacing">
                {recommendation.explainWhy.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          )}

          {activeInsightPanel === "logs" && (
            <section className="block" aria-labelledby="logs-title">
              <h2 id="logs-title">Recommendation Logs</h2>
              <ul className="list-spacing">
                {recommendation.operationLogs.map((entry) => (
                  <li key={entry}>{entry}</li>
                ))}
              </ul>
            </section>
          )}

          {activeInsightPanel === "similar" && (
            <section className="block" aria-labelledby="similar-tickets-title">
              <h2 id="similar-tickets-title">Retrieved Similar Tickets</h2>
              <ol className="list-spacing">
                {recommendation.retrievedCases.map((item, index) => {
                  const key = `${item.record?.Work_Log_ID ?? item.record?.Incident_Number ?? item.workflow}-${index}`;
                  const similarity = Number.isFinite(item.similarity)
                    ? `${(item.similarity * 100).toFixed(2)}%`
                    : "N/A";
                  return (
                    <li key={key}>
                      <strong>{item.record?.Incident_Number ?? "N/A"}</strong> | Workflow: {item.workflow} | Similarity: {similarity}
                      <br />
                      Work Log: {item.record?.Work_Log_ID ?? "N/A"} | Service Type: {item.record?.Service_Type ?? "N/A"}
                      <br />
                      Description: {item.record?.Description ?? item.text ?? "N/A"}
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {activeInsightPanel === "sop" && (
            <section className="block" aria-labelledby="sop-title">
              <h2 id="sop-title">SOP Guidance</h2>
              <p className="inline-title">
                Workflow: {recommendation.bestWorkflow || "No workflow recommendation returned"}
              </p>
              <ol className="list-spacing">
                {resolutionSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          )}
        </section>
      </div>

      <section className="input-panel" aria-labelledby="feedback-title">
        <header className="panel-header">
          <h1 id="feedback-title">Your Action</h1>
        </header>

        <section className="block" aria-labelledby="feedback-action-title">
          <h2 id="feedback-action-title">Choose Recommendation Outcome</h2>
          <div className="radio-column" role="radiogroup" aria-label="Recommendation Action">
            <label>
              <input
                type="radio"
                name="actionType"
                value="accept"
                checked={actionType === "accept"}
                onChange={(event) => {
                  setActionType(event.target.value as ActionType);
                }}
              />
              Accept Recommendation
            </label>
            <label>
              <input
                type="radio"
                name="actionType"
                value="modify"
                checked={actionType === "modify"}
                onChange={(event) => {
                  setActionType(event.target.value as ActionType);
                  setModifiedSteps(prepopulatedSteps);
                }}
              />
              Modify Recommendation
            </label>
            <label>
              <input
                type="radio"
                name="actionType"
                value="reject"
                checked={actionType === "reject"}
                onChange={(event) => {
                  setActionType(event.target.value as ActionType);
                }}
              />
              Reject Recommendation
            </label>
          </div>
        </section>

        <section className="block" aria-labelledby="modify-title">
          <h2 id="modify-title">Modify Steps (if applicable)</h2>
          <textarea
            rows={5}
            value={actionType === "modify" ? modifiedSteps : prepopulatedSteps}
            onChange={(event) => setModifiedSteps(event.target.value)}
            placeholder="Editable text area for modified resolution steps"
            disabled={actionType !== "modify"}
          />
        </section>

        <section className="block" aria-labelledby="feedback-text-title">
          <h2 id="feedback-text-title">Feedback (Improve AI)</h2>
          <div className="field-group">
            <label htmlFor="feedbackText">What was wrong / missing?</label>
            <textarea
              id="feedbackText"
              rows={4}
              value={feedbackText}
              onChange={(event) => setFeedbackText(event.target.value)}
              placeholder="Describe missing context, gaps, or concerns"
            />
          </div>

          {actionType === "accept" && (
            <div className="field-group">
              <label htmlFor="submitter">Submitter</label>
              <input
                id="submitter"
                type="text"
                value={submitter}
                onChange={(event) => setSubmitter(event.target.value)}
                placeholder="Remedy submitter / login ID"
              />
            </div>
          )}

          <div className="field-group">
            <label>Was the recommendation useful?</label>
            <div className="stars" role="radiogroup" aria-label="Recommendation rating">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={value <= rating ? "star active" : "star"}
                  onClick={() => setRating(value)}
                  aria-label={`Rate ${value} out of 5`}
                >
                  {value <= rating ? "★" : "☆"}
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="action-row split-actions">
          <button type="button" onClick={onSubmitFeedback} disabled={isLoading}>
            Submit Feedback and Update
          </button>
          {actionType === "accept" && (
            <button
              type="button"
              className="post-remedy-btn"
              onClick={() => void onPostToRemedy()}
              disabled={inputType !== "incident" || isLoading || !submitter.trim()}
              title={inputType !== "incident" ? "Only available when Incident Number is selected" : ""}
            >
              Post To Remedy
            </button>
          )}
        </div>

      </section>

      {pendingSourceSelection && (
        <div className="feedback-modal-overlay" role="presentation">
          <div
            className="feedback-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="source-selection-modal-title"
          >
            <p id="source-selection-modal-title">
              This ticket could belong to the Remedy or IPCenter corpus
              {pendingSourceSelection.classification?.source
                ? ` (best text-match: ${pendingSourceSelection.classification.source}${
                    typeof pendingSourceSelection.classification.confidence === "number"
                      ? ` at ${Math.round(pendingSourceSelection.classification.confidence * 100)}%`
                      : ""
                  })`
                : ""}
              . Please select the correct source to continue.
            </p>
            <div className="action-row split-actions">
              <button type="button" onClick={() => void onSelectSource("Remedy")} disabled={isLoading} autoFocus>
                Use Remedy
              </button>
              <button type="button" onClick={() => void onSelectSource("IPCenter")} disabled={isLoading}>
                Use IPCenter
              </button>
            </div>
            <button type="button" onClick={onCancelSourceSelection} disabled={isLoading}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {feedbackModal && (
        <div className="feedback-modal-overlay" role="presentation">
          <div
            className={`feedback-modal ${feedbackModal.type === "error" ? "feedback-modal-error" : "feedback-modal-success"}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="feedback-modal-title"
          >
            <p id="feedback-modal-title">{feedbackModal.message}</p>
            <button type="button" onClick={() => setFeedbackModal(null)} autoFocus>
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default IncidentUI;
