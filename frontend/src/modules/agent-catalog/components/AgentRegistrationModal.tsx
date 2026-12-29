"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, X } from "lucide-react";
import type { AgentCatalogEntry, AgentStatus } from "@/modules/agent-catalog/types";
import agentCatalogService, {
  type AgentBriefDetailUpdatePayload,
} from "@/modules/agent-catalog/services/agentCatalogService";

type StepId = "basics" | "ownership" | "review";

export type AgentRegistrationSuccessResult = {
  agent: AgentCatalogEntry;
  message: string;
  action: "draft-saved" | "registered" | "updated" | "submitted";
};

type FormState = {
  agentId: string;
  name: string;
  domain: string;
  purpose: string;
  description: string;
  owningTeam: string;
  ownerTeam: string;
  businessOwner: string;
  primaryUsers: string;
  keyKpi: string;
  executionMode: string;
  targetLifecycle: AgentStatus;
  status: AgentStatus;
  dataHandled: string;
  fallbackOwner: string;
  detailedDescription: string;
  version: string;
  capabilities: string;
  exampleQueries: string;
  outOfScopeQueries: string;
  mcpServerEndpoint: string;
  mcpTools: string;
  authRequired: boolean;
  authType: string;
  hitlRequired: boolean;
  published: boolean;
  created_by: string;
  updated_at: string;
};

type RequiredTextField =
  | "name"
  | "domain"
  | "purpose"
  | "owningTeam"
  | "businessOwner"
  | "executionMode"
  | "dataHandled"
  | "keyKpi";

type FormErrors = Partial<Record<keyof FormState, string>>;

const STEPS: { id: StepId; label: string }[] = [
  { id: "basics", label: "Basics" },
  { id: "ownership", label: "Ownership & controls" },
  { id: "review", label: "Review" },
];

const LIFECYCLE_OPTIONS: AgentStatus[] = ["Draft", "Pilot", "Production"];
const EXECUTION_MODE_OPTIONS = [
  "Human approval required",
  "Operator approved",
  "Fully automated",
];
const DATA_CLASSIFICATION_OPTIONS = [
  "Public",
  "Internal",
  "Confidential",
  "Restricted",
];

const INITIAL_FORM: FormState = {
  agentId: "",
  name: "",
  domain: "",
  purpose: "",
  description: "",
  owningTeam: "",
  ownerTeam: "",
  businessOwner: "",
  primaryUsers: "",
  keyKpi: "",
  executionMode: "",
  targetLifecycle: "Pilot",
  status: "Draft",
  dataHandled: "",
  fallbackOwner: "",
  detailedDescription: "",
  version: "1.0",
  capabilities: "",
  exampleQueries: "",
  outOfScopeQueries: "",
  mcpServerEndpoint: "",
  mcpTools: "",
  authRequired: false,
  authType: "",
  hitlRequired: false,
  published: false,
  created_by: "",
  updated_at: "",
};

const FIELD_LABELS: Record<keyof FormState, string> = {
  agentId: "Agent ID",
  name: "Agent name",
  domain: "Domain",
  purpose: "Purpose",
  description: "Description",
  owningTeam: "Owning team",
  ownerTeam: "Owner team",
  businessOwner: "Business owner",
  primaryUsers: "Primary users",
  keyKpi: "Key KPI or expected benefit",
  executionMode: "Execution mode",
  targetLifecycle: "Target lifecycle",
  status: "Status",
  dataHandled: "Data handled",
  fallbackOwner: "Fallback owner",
  detailedDescription: "Detailed description",
  version: "Version",
  capabilities: "Capabilities",
  exampleQueries: "Example queries",
  outOfScopeQueries: "Out of scope queries",
  mcpServerEndpoint: "MCP server endpoint",
  mcpTools: "MCP tools",
  authRequired: "Auth required",
  authType: "Auth type",
  hitlRequired: "HITL required",
  published: "Published",
  created_by: "Created by",
  updated_at: "Updated at",
};

const REQUIRED_FIELDS: Record<StepId, RequiredTextField[]> = {
  basics: ["name", "domain", "purpose"],
  ownership: [
    "owningTeam",
    "businessOwner",
    "executionMode",
    "dataHandled",
    "keyKpi",
  ],
  review: [],
};

function toAgentStatus(value: string | undefined, fallback: AgentStatus): AgentStatus {
  return LIFECYCLE_OPTIONS.includes(value as AgentStatus)
    ? (value as AgentStatus)
    : fallback;
}

function getStepErrors(stepId: StepId, form: FormState): FormErrors {
  const errors: FormErrors = {};
  for (const field of REQUIRED_FIELDS[stepId]) {
    if (!form[field].trim()) errors[field] = `${FIELD_LABELS[field]} is required`;
  }
  return errors;
}

function formFromAgent(agent: AgentCatalogEntry): FormState {
  return {
    agentId: agent.id ?? "",
    name: agent.name ?? "",
    domain: agent.domain ?? "",
    purpose: agent.purpose ?? agent.description ?? "",
    description: agent.description ?? "",
    owningTeam: agent.owningTeam ?? agent.ownerTeam ?? agent.team ?? "",
    ownerTeam: agent.ownerTeam ?? agent.owningTeam ?? agent.team ?? "",
    businessOwner: agent.businessOwner ?? agent.owner ?? "",
    primaryUsers: agent.primaryUsers ?? "",
    keyKpi: agent.keyKpi ?? "",
    executionMode: agent.executionMode ?? "",
    targetLifecycle: toAgentStatus(agent.targetLifecycle, "Pilot"),
    status: agent.status,
    dataHandled: agent.dataHandled ?? "",
    fallbackOwner: agent.fallbackOwner ?? "",
    detailedDescription: agent.detailedDescription ?? "",
    version: agent.version ?? "1.0",
    capabilities: (agent.capabilities ?? []).join(", "),
    exampleQueries: (agent.exampleQueries ?? []).join("\n"),
    outOfScopeQueries: (agent.outOfScopeQueries ?? []).join("\n"),
    mcpServerEndpoint: agent.mcpServerEndpoint ?? "",
    mcpTools: (agent.mcpTools ?? []).join(", "),
    authRequired: agent.authRequired ?? false,
    authType: agent.authType ?? "",
    hitlRequired: agent.hitlRequired ?? false,
    published: agent.published ?? false,
    created_by: agent.created_by ?? "",
    updated_at: agent.updated_at ?? agent.lastUpdated ?? "",
  };
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      <div className="mt-1.5">{children}</div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </label>
  );
}

function fieldClass(hasError = false) {
  return `w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-100 ${
    hasError
      ? "border-red-300 focus:ring-red-500"
      : "border-slate-200 focus:ring-blue-500"
  }`;
}

function toCommaList(value: string): string[] {
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function createInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join("") || "NA"
  );
}

function createAgentId(name: string): string {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || `agent-${Date.now()}`;
}

export default function AgentRegistrationModal({
  initialAgent,
  onClose,
  onRegister,
  onSuccess,
  currentUser,
}: {
  initialAgent?: AgentCatalogEntry;
  onClose: () => void;
  onRegister: (agent: AgentCatalogEntry) => void;
  onSuccess?: (result: AgentRegistrationSuccessResult) => void;
  currentUser: string;
}) {
  const isEditMode = Boolean(initialAgent);
  const isNewRevision = Boolean(initialAgent?.versionOf);
  const [stepIndex, setStepIndex] = useState(0);
  const [form, setForm] = useState<FormState>(() =>
    initialAgent ? formFromAgent(initialAgent) : { ...INITIAL_FORM, created_by: currentUser }
  );
  const [attemptedSteps, setAttemptedSteps] = useState<Set<number>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    contentRef.current?.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }, [stepIndex]);

  const scrollToField = (field: keyof FormState) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const container = contentRef.current;
        const element = container?.querySelector<HTMLElement>(
          `[data-form-field="${field}"]`
        );

        if (!container || !element) {
          container?.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }

        element.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });

        element.focus({ preventScroll: true });
      });
    });
  };

  const scrollToFormTop = () => {
    window.requestAnimationFrame(() => {
      contentRef.current?.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    });
  };

  const step = STEPS[stepIndex];
  const submissionStatus: AgentStatus = isEditMode ? form.status : "Pending Approval";

  const update = (patch: Partial<FormState>) => {
    setForm((previous) => ({ ...previous, ...patch }));
  };

  const currentStepErrors = useMemo(
    () => getStepErrors(step.id, form),
    [step.id, form]
  );
  const showErrors = attemptedSteps.has(stepIndex);
  const errorFor = (field: keyof FormState) =>
    showErrors ? currentStepErrors[field] : undefined;

  const checklist = useMemo(
    () => [
      { label: "Purpose defined", done: Boolean(form.purpose.trim()) },
      { label: "Owner assigned", done: Boolean(form.businessOwner.trim()) },
      { label: "Human control selected", done: Boolean(form.executionMode.trim()) },
      { label: "Value signal defined", done: Boolean(form.keyKpi.trim()) },
      { label: "Data classification set", done: Boolean(form.dataHandled.trim()) },
    ],
    [form]
  );

  const goNext = () => {
    const invalidFields = Object.keys(currentStepErrors) as Array<keyof FormState>;

    if (invalidFields.length) {
      setAttemptedSteps((previous) => new Set(previous).add(stepIndex));
      scrollToField(invalidFields[0]);
      return;
    }

    setSubmitError(null);
    setStepIndex((index) => Math.min(index + 1, STEPS.length - 1));
  };

  const goBack = () => setStepIndex((index) => Math.max(index - 1, 0));

  const submitAgent = async (
    status: AgentStatus,
    options?: { skipValidation?: boolean }
  ) => {
    const firstInvalidIndex = options?.skipValidation
      ? -1
      : STEPS.findIndex(
          (candidate) => Object.keys(getStepErrors(candidate.id, form)).length > 0
        );

    if (firstInvalidIndex !== -1) {
      const invalidStep = STEPS[firstInvalidIndex];
      const invalidFields = Object.keys(
        getStepErrors(invalidStep.id, form)
      ) as Array<keyof FormState>;

      setSubmitError(null);
      setAttemptedSteps((previous) => new Set(previous).add(firstInvalidIndex));
      setStepIndex(firstInvalidIndex);

      if (invalidFields[0]) {
        scrollToField(invalidFields[0]);
      } else {
        scrollToFormTop();
      }

      return;
    }

    const agentId =
      form.agentId.trim() || initialAgent?.id || createAgentId(form.name);
    const now = new Date().toISOString();
    const capabilities = toCommaList(form.capabilities);
    const exampleQueries = toCommaList(form.exampleQueries);
    const outOfScopeQueries = toCommaList(form.outOfScopeQueries);
    const mcpTools = toCommaList(form.mcpTools);
    let finalStatus = status;

    const payload: AgentBriefDetailUpdatePayload & {
      created_by: string;
      updated_by: string;
    } = {
      agent_id: agentId,
      agentName: form.name.trim() || "Untitled agent",
      domain: form.domain.trim() || "Unassigned",
      purpose: form.purpose.trim(),
      owningTeam: form.owningTeam.trim() || "Unassigned",
      businessOwner: form.businessOwner.trim(),
      primaryUsers: form.primaryUsers.trim(),
      keyKpiOrExpectedBenefit: form.keyKpi.trim(),
      executionMode: form.executionMode,
      targetLifecycle: form.targetLifecycle,
      dataHandled: form.dataHandled,
      fallbackOwner: form.fallbackOwner.trim(),
      description: form.description.trim() || form.purpose.trim(),
      detailed_description: form.detailedDescription.trim(),
      status,
      version: form.version.trim() || "1.0",
      owner_team:
        form.ownerTeam.trim() || form.owningTeam.trim() || "Unassigned",
      capabilities,
      example_queries: exampleQueries,
      out_of_scope_queries: outOfScopeQueries,
      mcp_server_endpoint: form.mcpServerEndpoint.trim(),
      mcp_tools: mcpTools,
      auth_required: form.authRequired,
      auth_type: form.authType.trim(),
      hitl_required: form.hitlRequired,
      published: form.published,
      last_updated: now,
      // Audit identity always comes from the authenticated user for every API request.
      created_by: currentUser,
      updated_by: currentUser,
    };

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      if (isEditMode && !isNewRevision) {
        await agentCatalogService.updateAgent(agentId, payload);
      } else {
        // New agents and live-agent revisions are first created as Draft records.
        await agentCatalogService.registerAgent({ ...payload, status: "Draft" });
      }

      if ((!isEditMode || isNewRevision) && status !== "Draft") {
        const submitted = await agentCatalogService.submitAgentForReview(agentId);
        finalStatus = submitted.status;
      }

      const savedAgent: AgentCatalogEntry = {
        id: agentId,
        initials: createInitials(form.name),
        name: form.name.trim() || "Untitled agent",
        domain: form.domain.trim() || "Unassigned",
        team: form.owningTeam.trim() || "Unassigned",
        status: finalStatus,
        owner: form.businessOwner.trim() || undefined,
        purpose: form.purpose.trim() || undefined,
        owningTeam: form.owningTeam.trim() || undefined,
        ownerTeam:
          form.ownerTeam.trim() || form.owningTeam.trim() || undefined,
        businessOwner: form.businessOwner.trim() || undefined,
        primaryUsers: form.primaryUsers.trim() || undefined,
        description:
          form.description.trim() || form.purpose.trim() || undefined,
        lastUpdated: now,
        humanApproval: form.executionMode
          ? `Set to: ${form.executionMode}`
          : undefined,
        keyKpi: form.keyKpi.trim() || undefined,
        executionMode: form.executionMode || undefined,
        targetLifecycle: form.targetLifecycle,
        dataHandled: form.dataHandled || undefined,
        fallbackOwner: form.fallbackOwner.trim() || undefined,
        approvalGateActive: form.executionMode === "Human approval required",
        approvalGateNote:
          form.executionMode === "Human approval required"
            ? "Execution remains blocked until an operator approves the action."
            : undefined,
        detailedDescription: form.detailedDescription.trim() || undefined,
        version: form.version.trim() || undefined,
        capabilities,
        exampleQueries,
        outOfScopeQueries,
        mcpServerEndpoint: form.mcpServerEndpoint.trim() || undefined,
        mcpTools,
        authRequired: form.authRequired,
        authType: form.authType.trim() || undefined,
        hitlRequired: form.hitlRequired,
        published: form.published,
        // Keep the client model aligned with the identity sent to the API.
        created_by: currentUser,
        updated_at: now,
        versionOf: initialAgent?.versionOf,
        previousVersionId: initialAgent?.previousVersionId,
        lineageId: initialAgent?.lineageId,
        approvalComment: undefined,
        activities: initialAgent?.activities,
      };

      const successAction: AgentRegistrationSuccessResult["action"] =
        status === "Draft"
          ? "draft-saved"
          : isEditMode && !isNewRevision
            ? "updated"
            : finalStatus === "Pending Approval"
              ? "submitted"
              : "registered";

      const successMessage =
        successAction === "draft-saved"
          ? "Agent draft saved successfully."
          : successAction === "updated"
            ? "Agent updated successfully."
            : successAction === "submitted"
              ? "Agent submitted for review successfully."
              : "Agent registered successfully.";

      onSuccess?.({
        agent: savedAgent,
        message: successMessage,
        action: successAction,
      });

      onRegister(savedAgent);
    } catch (error) {
      console.error("Unable to save agent", error);
      setSubmitError(
        isEditMode
          ? "Failed to save changes. Please try again."
          : "Failed to register agent. Please try again."
      );
      scrollToFormTop();
    } finally {
      setIsSubmitting(false);
    }
  };

  const reviewRows: Array<[string, string]> = [
    ["Agent ID", form.agentId || "Auto-generated"],
    ["Agent name", form.name || "—"],
    ["Domain", form.domain || "—"],
    ["Purpose", form.purpose || "—"],
    ["Description", form.description || "—"],
    ["Owning team", form.owningTeam || "—"],
    ["Owner team", form.ownerTeam || "—"],
    ["Business owner", form.businessOwner || "—"],
    ["Primary users", form.primaryUsers || "—"],
    ["Key KPI or expected benefit", form.keyKpi || "—"],
    ["Execution mode", form.executionMode || "—"],
    ["Target lifecycle", form.targetLifecycle],
    ["Status", submissionStatus],
    ["Data handled", form.dataHandled || "—"],
    ["Fallback owner", form.fallbackOwner || "—"],
    ["Detailed description", form.detailedDescription || "—"],
    ["Version", form.version || "—"],
    ["Capabilities", form.capabilities || "—"],
    ["Example queries", form.exampleQueries || "—"],
    ["Out of scope queries", form.outOfScopeQueries || "—"],
    ["MCP server endpoint", form.mcpServerEndpoint || "—"],
    ["MCP tools", form.mcpTools || "—"],
    ["Auth required", form.authRequired ? "Yes" : "No"],
    ["Auth type", form.authType || "—"],
    ["HITL required", form.hitlRequired ? "Yes" : "No"],
    ["Published", form.published ? "Yes" : "No"],
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onClick={isSubmitting ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-registration-title"
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 id="agent-registration-title" className="text-xl font-bold text-slate-900">
              {isEditMode ? `Edit ${initialAgent?.name}` : "Register a new agent"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Capture purpose, ownership, controls, and measurable value before review.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {STEPS.map((candidate, index) => (
              <div key={candidate.id} className="flex items-center gap-2">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    index < stepIndex
                      ? "bg-emerald-600 text-white"
                      : index === stepIndex
                        ? "bg-blue-600 text-white"
                        : "border border-slate-300 text-slate-400"
                  }`}
                >
                  {index < stepIndex ? <Check className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <span
                  className={`text-sm font-medium ${
                    index === stepIndex ? "text-slate-900" : "text-slate-400"
                  }`}
                >
                  {candidate.label}
                </span>
                {index < STEPS.length - 1 && <span className="h-px w-8 bg-slate-200" />}
              </div>
            ))}
            <button
              type="button"
              title="Close"
              aria-label="Close registration"
              disabled={isSubmitting}
              onClick={onClose}
              className="ml-2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {initialAgent?.approvalComment && (
          <div className="mx-6 mt-4 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">
            <span className="font-semibold">
              Reviewer comment ({initialAgent.status}):
            </span>{" "}
            {initialAgent.approvalComment}
          </div>
        )}

        <div
          ref={contentRef}
          className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 lg:grid-cols-[1fr_320px]"
        >
          {submitError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 lg:col-span-2"
            >
              <p className="font-semibold">Unable to save agent</p>
              <p className="mt-1">{submitError}</p>
            </div>
          )}

          <div>
            {step.id === "basics" && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-slate-900">Basics</h3>
                <Field label="Agent ID">
                  <input
                    className={fieldClass()}
                    placeholder="Auto-generated from name if left blank"
                    value={form.agentId}
                    disabled={isEditMode}
                    onChange={(event) => update({ agentId: event.target.value })}
                  />
                </Field>
                <Field label="Agent name *" error={errorFor("name")}>
                  <input
                    className={fieldClass(Boolean(errorFor("name")))}
                    placeholder="e.g. Green validation agent"
                    data-form-field="name"
                    value={form.name}
                    onChange={(event) => update({ name: event.target.value })}
                  />
                </Field>
                <Field label="Domain *" error={errorFor("domain")}>
                  <input
                    className={fieldClass(Boolean(errorFor("domain")))}
                    placeholder="e.g. Disconnect"
                    data-form-field="domain"
                    value={form.domain}
                    onChange={(event) => update({ domain: event.target.value })}
                  />
                </Field>
                <Field label="Purpose *" error={errorFor("purpose")}>
                  <textarea
                    className={`${fieldClass(Boolean(errorFor("purpose")))} min-h-24`}
                    placeholder="What problem does this agent solve?"
                    data-form-field="purpose"
                    value={form.purpose}
                    onChange={(event) => update({ purpose: event.target.value })}
                  />
                </Field>
                <Field label="Description">
                  <textarea
                    className={`${fieldClass()} min-h-20`}
                    placeholder="Short description shown in the catalog list"
                    value={form.description}
                    onChange={(event) => update({ description: event.target.value })}
                  />
                </Field>
              </div>
            )}

            {step.id === "ownership" && (
              <div className="space-y-6">
                <section>
                  <h3 className="text-base font-bold text-slate-900">Ownership</h3>
                  <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Field label="Owning team *" error={errorFor("owningTeam")}>
                      <input
                        className={fieldClass(Boolean(errorFor("owningTeam")))}
                        data-form-field="owningTeam"
                    value={form.owningTeam}
                        onChange={(event) => update({ owningTeam: event.target.value })}
                      />
                    </Field>
                    <Field label="Owner team">
                      <input
                        className={fieldClass()}
                        value={form.ownerTeam}
                        onChange={(event) => update({ ownerTeam: event.target.value })}
                      />
                    </Field>
                    <Field label="Business owner *" error={errorFor("businessOwner")}>
                      <input
                        className={fieldClass(Boolean(errorFor("businessOwner")))}
                        data-form-field="businessOwner"
                    value={form.businessOwner}
                        onChange={(event) => update({ businessOwner: event.target.value })}
                      />
                    </Field>
                    <Field label="Primary users">
                      <input
                        className={fieldClass()}
                        value={form.primaryUsers}
                        onChange={(event) => update({ primaryUsers: event.target.value })}
                      />
                    </Field>
                    <Field label="Key KPI or expected benefit *" error={errorFor("keyKpi")}>
                      <input
                        className={fieldClass(Boolean(errorFor("keyKpi")))}
                        data-form-field="keyKpi"
                    value={form.keyKpi}
                        onChange={(event) => update({ keyKpi: event.target.value })}
                      />
                    </Field>
                  </div>
                </section>

                <section>
                  <h3 className="text-base font-bold text-slate-900">Controls</h3>
                  <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Field label="Execution mode *" error={errorFor("executionMode")}>
                      <select
                        className={fieldClass(Boolean(errorFor("executionMode")))}
                        data-form-field="executionMode"
                    value={form.executionMode}
                        onChange={(event) => update({ executionMode: event.target.value })}
                      >
                        <option value="">Select execution mode</option>
                        {EXECUTION_MODE_OPTIONS.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Target lifecycle">
                      <select
                        className={fieldClass()}
                        value={form.targetLifecycle}
                        onChange={(event) =>
                          update({ targetLifecycle: event.target.value as AgentStatus })
                        }
                      >
                        {LIFECYCLE_OPTIONS.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Status">
                      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                        {submissionStatus}
                      </p>
                    </Field>
                    <Field label="Data handled *" error={errorFor("dataHandled")}>
                      <select
                        className={fieldClass(Boolean(errorFor("dataHandled")))}
                        data-form-field="dataHandled"
                    value={form.dataHandled}
                        onChange={(event) => update({ dataHandled: event.target.value })}
                      >
                        <option value="">Select data classification</option>
                        {DATA_CLASSIFICATION_OPTIONS.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Fallback owner">
                      <input
                        className={fieldClass()}
                        value={form.fallbackOwner}
                        onChange={(event) => update({ fallbackOwner: event.target.value })}
                      />
                    </Field>
                  </div>
                </section>

                <section>
                  <h3 className="text-base font-bold text-slate-900">Agent profile</h3>
                  <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Field label="Detailed description">
                      <textarea
                        className={`${fieldClass()} min-h-20`}
                        value={form.detailedDescription}
                        onChange={(event) => update({ detailedDescription: event.target.value })}
                      />
                    </Field>
                    <Field label="Version">
                      <input
                        className={fieldClass()}
                        value={form.version}
                        onChange={(event) => update({ version: event.target.value })}
                      />
                    </Field>
                    <Field label="Capabilities">
                      <input
                        className={fieldClass()}
                        placeholder="Comma-separated values"
                        value={form.capabilities}
                        onChange={(event) => update({ capabilities: event.target.value })}
                      />
                    </Field>
                    <Field label="Example queries">
                      <textarea
                        className={`${fieldClass()} min-h-20`}
                        placeholder="One query per line or comma-separated"
                        value={form.exampleQueries}
                        onChange={(event) => update({ exampleQueries: event.target.value })}
                      />
                    </Field>
                    <Field label="Out of scope queries">
                      <textarea
                        className={`${fieldClass()} min-h-20`}
                        placeholder="One query per line or comma-separated"
                        value={form.outOfScopeQueries}
                        onChange={(event) => update({ outOfScopeQueries: event.target.value })}
                      />
                    </Field>
                    <Field label="MCP server endpoint">
                      <input
                        className={fieldClass()}
                        value={form.mcpServerEndpoint}
                        onChange={(event) => update({ mcpServerEndpoint: event.target.value })}
                      />
                    </Field>
                    <Field label="MCP tools">
                      <input
                        className={fieldClass()}
                        placeholder="Comma-separated values"
                        value={form.mcpTools}
                        onChange={(event) => update({ mcpTools: event.target.value })}
                      />
                    </Field>
                    <Field label="Auth type">
                      <input
                        className={fieldClass()}
                        value={form.authType}
                        disabled={!form.authRequired}
                        onChange={(event) => update({ authType: event.target.value })}
                      />
                    </Field>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-6">
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.authRequired}
                        onChange={(event) =>
                          update({
                            authRequired: event.target.checked,
                            authType: event.target.checked ? form.authType : "",
                          })
                        }
                      />
                      Auth required
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.hitlRequired}
                        onChange={(event) => update({ hitlRequired: event.target.checked })}
                      />
                      HITL required
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.published}
                        disabled
                      />
                      Published
                    </label>
                  </div>
                </section>
              </div>
            )}

            {step.id === "review" && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-slate-900">Review</h3>
                <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {reviewRows.map(([label, value]) => (
                    <div
                      key={label}
                      className="grid grid-cols-1 gap-1 px-4 py-2.5 text-sm md:grid-cols-[180px_1fr] md:gap-4"
                    >
                      <dt className="font-semibold text-slate-700">{label}</dt>
                      <dd className="whitespace-pre-wrap break-words text-slate-600">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <div className="mt-6 flex items-center justify-between">
              <button
                type="button"
                onClick={goBack}
                disabled={stepIndex === 0 || isSubmitting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Back
              </button>

              {step.id !== "review" ? (
                <button
                  type="button"
                  onClick={goNext}
                  disabled={isSubmitting}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Continue
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void submitAgent(submissionStatus)}
                  disabled={isSubmitting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {isSubmitting
                    ? "Saving..."
                    : isEditMode && !isNewRevision
                      ? "Save changes"
                      : "Submit for review"}
                </button>
              )}
            </div>

          </div>

          <aside className="rounded-xl bg-slate-50 p-5">
            <h3 className="text-base font-bold text-slate-900">Readiness checklist</h3>
            <ul className="mt-3 space-y-3">
              {checklist.map((item) => (
                <li key={item.label} className="flex items-center gap-2 text-sm">
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded ${
                      item.done
                        ? "bg-emerald-100 text-emerald-700"
                        : "border border-slate-200 bg-white text-slate-300"
                    }`}
                  >
                    {item.done ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <span className="h-0.5 w-2.5 bg-slate-300" />
                    )}
                  </span>
                  <span className={item.done ? "font-semibold text-slate-800" : "text-slate-500"}>
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex flex-wrap gap-2">
              {!isEditMode && (
                <button
                  type="button"
                  onClick={() => void submitAgent("Draft")}
                  disabled={isSubmitting}
                  className="rounded-lg border border-blue-200 bg-white px-4 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-40"
                >
                  {isSubmitting ? "Saving..." : "Save draft"}
                </button>
              )}
              <button
                type="button"
                onClick={goNext}
                disabled={step.id === "review" || isSubmitting}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Continue to review
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
