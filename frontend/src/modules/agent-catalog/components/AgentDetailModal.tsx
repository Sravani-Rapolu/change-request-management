"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getModuleMeta, getModuleRouteById } from "@shared/navigation/moduleNavigation";
import { ASKOPS_SELECTED_AGENT_STORAGE_KEY } from "@shared/constants/askopsAgentSelection";
import useLockBodyScroll from "@/shared/hooks/useLockBodyScroll";
import {
  AlertCircle,
  Check,
  ChevronRight,
  Clipboard,
  Clock3,
  History,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import type {
  AgentActivity,
  AgentCatalogEntry,
  AgentStatus,
} from "@/modules/agent-catalog/types";
import agentCatalogService, {
  type AgentHistoryEntry,
} from "@/modules/agent-catalog/services/agentCatalogService";

type DetailStatus = "loading" | "loaded" | "error";
type TabId = "overview" | "details" | "history";

type AgentDetailModalProps = {
  agent: AgentCatalogEntry;
  detailStatus: DetailStatus;
  canEdit: boolean;
  showClone?: boolean;
  onClose: () => void;
  onEdit: () => void;
  onClone?: () => void;
  canActivate?: boolean;
  canDeactivate?: boolean;
  activationLoading?: boolean;
  activationError?: string | null;
  onActivate?: () => void;
  onDeactivate?: () => void;
  currentUser: string;
};

const STATUS_BADGE_CLASS: Record<AgentStatus, string> = {
  Draft: "border-slate-200 bg-slate-100 text-slate-600",
  "Pending Approval": "border-orange-200 bg-orange-50 text-orange-700",
  Approved: "border-blue-200 bg-blue-50 text-blue-700",
  Active: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Deactivated: "border-rose-200 bg-rose-50 text-rose-700",
  Rejected: "border-red-200 bg-red-50 text-red-700",
  "Changes Requested": "border-amber-200 bg-amber-50 text-amber-700",
  Archived: "border-slate-200 bg-slate-100 text-slate-500",
  Published: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Pilot: "border-amber-200 bg-amber-50 text-amber-700",
  Production: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

function DetailField({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={`min-w-0 border-b border-slate-100 pb-4 ${wide ? "md:col-span-2" : ""}`}
    >
      <dt className="text-xs font-semibold text-slate-500">{label}</dt>
      <dd className="mt-1.5 break-words text-sm font-medium leading-6 text-slate-800">
        {children}
      </dd>
    </div>
  );
}

function RunTestButton({ disabled, agent }: { disabled: boolean; agent: AgentCatalogEntry }) {
  const handleRunTest = () => {
    if (disabled) return;
    const inventoryRoutes: Record<string, string> = {
      "ask-inventory": getModuleRouteById("inventory", "inventory-upload", "/inventory/upload"),
      "inventory-training": getModuleRouteById("inventory", "inventory-ai-image-analyzer", "/inventory/inventory-training"),
    };
    const destination = inventoryRoutes[agent.id];
    if (destination) {
      localStorage.removeItem(ASKOPS_SELECTED_AGENT_STORAGE_KEY);
      window.location.assign(destination);
      return;
    }

    const selection = agent.id === "disco"
      ? { agentId: "disco-agent", runtimeUrl: "/api/copilotkit/disco", path: ["AskDisconnect"] }
      : {
          agentId: agent.id,
          runtimeUrl: `/api/copilotkit/agent/${encodeURIComponent(agent.id)}`,
          path: [agent.id],
          label: agent.name ?? agent.id,
        };
    localStorage.setItem(ASKOPS_SELECTED_AGENT_STORAGE_KEY, JSON.stringify(selection));
    window.location.assign(getModuleMeta("home").defaultRoute);
  };

  return (
    <button
      type="button"
      title={disabled ? "Available once agent details are loaded" : "Run test with this agent"}
      disabled={disabled}
      onClick={handleRunTest}
      className="rounded-lg border border-blue-200 bg-white px-4 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
    >
      Run test
    </button>
  );
}

function TagList({ values }: { values?: string[] }) {
  if (!values?.length) return <span className="text-slate-400">—</span>;
  return (
    <div className="flex flex-wrap gap-2">
      {values.map((value, index) => (
        <span
          key={`${value}-${index}`}
          className="break-all rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
        >
          {value}
        </span>
      ))}
    </div>
  );
}

function BooleanValue({ value }: { value?: boolean }) {
  if (value === undefined) return <span className="text-slate-400">—</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={`h-2 w-2 rounded-full ${value ? "bg-emerald-500" : "bg-slate-300"}`}
      />
      {value ? "Yes" : "No"}
    </span>
  );
}

function ControlRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 py-3 text-sm last:border-b-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-semibold text-slate-900">{value}</dd>
    </div>
  );
}

function displayValue(value?: string): string {
  return value?.trim() || "—";
}

function formatDate(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatAction(value?: string): string {
  if (!value) return "Updated";
  return value
    .trim()
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function createFallbackActivities(agent: AgentCatalogEntry): AgentActivity[] {
  const submittedStatuses: AgentStatus[] = [
    "Pending Approval",
    "Approved",
    "Active",
    "Published",
    "Production",
    "Rejected",
    "Changes Requested",
  ];
  const reviewedStatuses: AgentStatus[] = [
    "Approved",
    "Active",
    "Published",
    "Production",
    "Rejected",
    "Changes Requested",
  ];
  const submitted = submittedStatuses.includes(agent.status);
  const reviewed = reviewedStatuses.includes(agent.status);
  const published =
    agent.status === "Active" ||
    agent.status === "Published" ||
    agent.status === "Production" ||
    Boolean(agent.published);
  const date = agent.updated_at ?? agent.lastUpdated;

  return [
    { label: "Created", date, status: "complete" },
    {
      label: "Submitted for review",
      date: submitted ? date : undefined,
      status: submitted ? "complete" : "upcoming",
    },
    {
      label: reviewed ? "Reviewed" : "Awaiting approval",
      date: reviewed ? date : undefined,
      status: reviewed ? "complete" : "upcoming",
    },
    {
      label: "Published",
      date: published ? date : undefined,
      status: published ? "complete" : "upcoming",
    },
  ];
}

function ActivityTimeline({ agent }: { agent: AgentCatalogEntry }) {
  const entries = agent.activities?.length
    ? agent.activities
    : createFallbackActivities(agent);

  return (
    <section className="mt-8 border-t border-slate-100 pt-6">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
        Activity
      </h3>
      <ol className="mt-4 space-y-4">
        {entries.map((entry, index) => {
          const complete = entry.status === "complete";
          return (
            <li
              key={`${entry.label}-${entry.date ?? index}`}
              className="flex items-center gap-3 text-sm"
            >
              {complete ? (
                <Check className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <Clock3 className="h-4 w-4 shrink-0 text-orange-500" />
              )}
              <span
                className={
                  complete ? "font-semibold text-slate-800" : "text-slate-500"
                }
              >
                {entry.label}
              </span>
              {entry.date && (
                <time className="ml-auto text-xs text-slate-400">
                  {formatDate(entry.date)}
                </time>
              )}
            </li>
          );
        })}
      </ol>
      {agent.approvalComment && (
        <p className="mt-4 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-800">
          <span className="font-semibold">Review comment:</span>{" "}
          {agent.approvalComment}
        </p>
      )}
    </section>
  );
}

function CollapsibleText({
  text,
  initialChars = 360,
}: {
  text?: string | null;
  initialChars?: number;
}) {
  const safe = text ?? "";
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);
  const prevScrollHeight = useRef<number | null>(null);
  // Find the closest scrollable ancestor (overflow-y:auto|scroll)
  useLayoutEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    let parent: HTMLElement | null = el.parentElement;
    while (parent) {
      const style = getComputedStyle(parent);
      const overflowY = style.overflowY;
      if (
        (overflowY === "auto" || overflowY === "scroll") &&
        parent.scrollHeight > parent.clientHeight
      ) {
        containerRef.current = parent;
        break;
      }
      parent = parent.parentElement;
    }
  }, []);

  const toggle = () => {
    const container = containerRef.current;
    if (container) {
      prevScrollHeight.current = container.scrollHeight;
    }
    setOpen((v) => !v);
  };

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || prevScrollHeight.current == null) return;
    const before = prevScrollHeight.current;
    const after = container.scrollHeight;
    const delta = after - before;
    // adjust scrollTop so content expansion doesn't push the visible region
    container.scrollTop = Math.max(0, container.scrollTop + delta);
    prevScrollHeight.current = null;
  }, [open]);

  if (!safe) return <span className="text-slate-400">—</span>;

  if (safe.length <= initialChars) {
    return <p className="mt-2 text-sm leading-6 text-slate-700">{safe}</p>;
  }

  return (
    <div className="mt-2" ref={wrapperRef}>
      <p className="text-sm leading-6 text-slate-700">
        {open ? safe : `${safe.slice(0, initialChars).trim()}…`}
      </p>
      <button
        type="button"
        onClick={toggle}
        className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-blue-600 hover:underline"
      >
        {open ? "Show less" : "Show more"}
      </button>
    </div>
  );
}

function HistoryPanel({
  history,
  loading,
  error,
  onRetry,
}: {
  history: AgentHistoryEntry[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <div className="flex min-h-52 items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
        Loading agent history...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Unable to load agent history</p>
            <p className="mt-1">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-100"
            >
              <RefreshCw className="h-4 w-4" />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!history.length) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
        No history has been recorded for this agent.
      </div>
    );
  }

  return (
    <ol className="relative ml-3 border-l border-slate-200">
      {history.map((entry, index) => (
        <li
          key={`${entry.timestamp ?? "history"}-${entry.action ?? index}-${index}`}
          className="relative mb-6 ml-6 last:mb-0"
        >
          <span className="absolute -left-[31px] top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-blue-600" />
          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900">
                  {formatAction(entry.action)}
                </h3>
                {entry.updated_by && (
                  <p className="mt-1 text-xs text-slate-500">
                    By {entry.updated_by}
                  </p>
                )}
              </div>
              <time className="text-xs text-slate-400">
                {formatDate(entry.timestamp)}
              </time>
            </div>

            {(entry.from_status || entry.to_status) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                {entry.from_status && (
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-600">
                    {formatAction(entry.from_status)}
                  </span>
                )}
                {entry.from_status && entry.to_status && (
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                )}
                {entry.to_status && (
                  <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-700">
                    {formatAction(entry.to_status)}
                  </span>
                )}
              </div>
            )}

            {entry.comment && (
              <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm leading-6 text-slate-700">
                {entry.comment}
              </p>
            )}
          </article>
        </li>
      ))}
    </ol>
  );
}

export default function AgentDetailModal({
  agent,
  detailStatus,
  canEdit,
  showClone = false,
  onClose,
  onEdit,
  onClone,
  canActivate = false,
  canDeactivate = false,
  activationLoading = false,
  activationError,
  onActivate,
  onDeactivate,
}: AgentDetailModalProps) {
  useLockBodyScroll(true);
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [history, setHistory] = useState<AgentHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const actionsDisabled = detailStatus !== "loaded";
  const statusBadgeClass = STATUS_BADGE_CLASS[agent.status];

  const loadHistory = async (force = false) => {
    if ((historyLoaded && !force) || historyLoading) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const result = await agentCatalogService.getAgentHistory(agent.id);
      setHistory(result);
      setHistoryLoaded(true);
    } catch (error) {
      console.error("Unable to load agent history", error);
      setHistoryError("The history request failed. Please try again.");
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "history") void loadHistory();
  }, [activeTab, agent.id]);

  const tabs = useMemo<Array<{ id: TabId; label: string; icon?: ReactNode }>>(
    () => [
      { id: "overview", label: "Overview" },
      { id: "details", label: "Full details" },
      {
        id: "history",
        label: "History",
        icon: <History className="h-4 w-4" />,
      },
    ],
    [],
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-detail-title"
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex min-w-0 items-center gap-1 text-xs text-slate-500">
            <span>Registry</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{agent.name}</span>
          </div>
          <button
            type="button"
            title="Close"
            aria-label="Close agent details"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h2
              id="agent-detail-title"
              className="truncate text-xl font-bold text-slate-900"
            >
              {agent.name}
            </h2>
            <span
              className={`inline-block shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusBadgeClass}`}
            >
              {agent.status}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {canActivate && onActivate && (
              <button
                type="button"
                onClick={onActivate}
                disabled={actionsDisabled || activationLoading}
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {activationLoading ? "Activating..." : "Activate"}
              </button>
            )}
            {canDeactivate && onDeactivate && (
              <button
                type="button"
                onClick={onDeactivate}
                disabled={actionsDisabled || activationLoading}
                className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {activationLoading ? "Deactivating..." : "Deactivate"}
              </button>
            )}
            <RunTestButton disabled={actionsDisabled} agent={agent} />
            {showClone && onClone && (
              <button
                type="button"
                title="Clone creates a new independent Draft agent"
                onClick={onClone}
                disabled={actionsDisabled}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
              >
                <Clipboard className="h-4 w-4" />
                Clone
              </button>
            )}
            {/* {canEdit && ( */}
            <button
              type="button"
              onClick={onEdit}
              disabled={actionsDisabled}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              Edit agent
            </button>
            {/* )} */}
          </div>
        </div>

        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6">
          <ul
            className="flex gap-6 overflow-x-auto"
            role="tablist"
            aria-label="Agent details"
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <li key={tab.id}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-block border-b-2 pb-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? "border-orange-500 text-blue-600"
                        : "border-transparent text-slate-700 hover:text-blue-600"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {tab.icon && (
                        <span className="inline-block">{tab.icon}</span>
                      )}
                      <span>{tab.label}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {activationError && (
            <div className="mx-6 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {activationError}
            </div>
          )}
          {detailStatus === "loading" && activeTab !== "history" && (
            <div className="mx-6 mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
              Loading full agent details...
            </div>
          )}
          {detailStatus === "error" && activeTab !== "history" && (
            <div className="mx-6 mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              Failed to load full agent details. Showing limited information.
              Editing is unavailable until the full details load successfully.
            </div>
          )}

          {activeTab === "overview" && (
            <div className="p-6" role="tabpanel">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div>
                  <section>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Purpose
                    </h3>
                    <CollapsibleText
                      text={agent.purpose || agent.description}
                      initialChars={220}
                    />
                  </section>
                  <section className="mt-6 border-t border-slate-100 pt-6">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Agent description
                    </h3>
                    <CollapsibleText
                      text={displayValue(agent.description)}
                      initialChars={220}
                    />
                  </section>
                  <ActivityTimeline agent={agent} />
                </div>

                <aside className="rounded-lg border border-slate-200 bg-slate-50 p-5">
                  <h3 className="text-sm font-bold text-slate-900">
                    Launch details
                  </h3>
                  <dl className="mt-2">
                    <ControlRow
                      label="Execution mode"
                      value={displayValue(agent.executionMode)}
                    />
                    <ControlRow
                      label="Target lifecycle"
                      value={displayValue(agent.targetLifecycle)}
                    />
                    <ControlRow label="Record status" value={agent.status} />
                    <ControlRow
                      label="Connected systems"
                      value={
                        agent.integrations?.length
                          ? `${agent.integrations.length} integrations`
                          : "—"
                      }
                    />
                  </dl>
                  {agent.approvalGateActive && (
                    <div className="mt-4 border-t border-slate-200 pt-4">
                      <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                        <span className="h-3 w-3 rounded-sm bg-emerald-600" />
                        Approval gate active
                      </div>
                      {agent.approvalGateNote && (
                        <p className="mt-1.5 text-xs leading-5 text-slate-500">
                          {agent.approvalGateNote}
                        </p>
                      )}
                    </div>
                  )}
                </aside>
              </div>
            </div>
          )}

          {activeTab === "details" && (
            <div className="space-y-10 p-6" role="tabpanel">
              <section className="border-l-4 border-blue-500 bg-blue-50/50 px-5 py-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Detailed description
                </h3>
                <CollapsibleText
                  text={displayValue(agent.detailedDescription)}
                  initialChars={360}
                />
              </section>

              <section>
                <div className="border-b border-slate-200 pb-3">
                  <h3 className="text-base font-bold text-slate-900">
                    Identity and ownership
                  </h3>
                </div>
                <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
                  <DetailField label="Agent ID">{agent.id}</DetailField>
                  <DetailField label="Domain">
                    {displayValue(agent.domain)}
                  </DetailField>
                  <DetailField label="Owning team">
                    {displayValue(agent.owningTeam ?? agent.team)}
                  </DetailField>
                  <DetailField label="Owner team">
                    {displayValue(agent.ownerTeam ?? agent.team)}
                  </DetailField>
                  <DetailField label="Business owner">
                    {displayValue(agent.businessOwner ?? agent.owner)}
                  </DetailField>
                  <DetailField label="Primary users">
                    {displayValue(agent.primaryUsers)}
                  </DetailField>
                </dl>
              </section>

              <section>
                <div className="border-b border-slate-200 pb-3">
                  <h3 className="text-base font-bold text-slate-900">
                    Governance
                  </h3>
                </div>
                <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
                  <DetailField label="Key KPI / expected benefit" wide>
                    {displayValue(agent.keyKpi)}
                  </DetailField>
                  <DetailField label="Data handled">
                    {displayValue(agent.dataHandled)}
                  </DetailField>
                  <DetailField label="Fallback owner">
                    {displayValue(agent.fallbackOwner)}
                  </DetailField>
                  <DetailField label="Authentication required">
                    <BooleanValue value={agent.authRequired} />
                  </DetailField>
                  <DetailField label="Authentication type">
                    {displayValue(agent.authType)}
                  </DetailField>
                  <DetailField label="Human-in-the-loop required">
                    <BooleanValue value={agent.hitlRequired} />
                  </DetailField>
                  <DetailField label="Published">
                    <BooleanValue value={agent.published} />
                  </DetailField>
                </dl>
              </section>

              <section>
                <div className="border-b border-slate-200 pb-3">
                  <h3 className="text-base font-bold text-slate-900">
                    Technical configuration
                  </h3>
                </div>
                <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
                  <DetailField label="Version">
                    {displayValue(agent.version)}
                  </DetailField>
                  <DetailField label="Last updated">
                    {formatDate(agent.lastUpdated ?? agent.updated_at)}
                  </DetailField>
                  <DetailField label="MCP server endpoint" wide>
                    <span className="break-all font-mono text-xs">
                      {displayValue(agent.mcpServerEndpoint)}
                    </span>
                  </DetailField>
                  <DetailField label="Capabilities" wide>
                    <TagList values={agent.capabilities} />
                  </DetailField>
                  <DetailField label="MCP tools" wide>
                    <TagList values={agent.mcpTools} />
                  </DetailField>
                  <DetailField label="Example queries" wide>
                    <TagList values={agent.exampleQueries} />
                  </DetailField>
                  <DetailField label="Out-of-scope queries" wide>
                    <TagList values={agent.outOfScopeQueries} />
                  </DetailField>
                </dl>
              </section>
            </div>
          )}

          {activeTab === "history" && (
            <div className="p-6" role="tabpanel">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Agent history
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Status transitions and recorded changes for {agent.name}.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={historyLoading}
                  onClick={() => void loadHistory(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${historyLoading ? "animate-spin" : ""}`}
                  />
                  Refresh
                </button>
              </div>
              <HistoryPanel
                history={history}
                loading={historyLoading}
                error={historyError}
                onRetry={() => void loadHistory(true)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
