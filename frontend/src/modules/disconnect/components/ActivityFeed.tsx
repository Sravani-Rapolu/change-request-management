"use client";

import { useState } from "react";
import { useAppStore } from "@disconnect/store";
import { ActivityLogEntry } from "@disconnect/types";
import {
  Zap,
  User,
  Server,
  Bot,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Wrench,
  Clock3,
  XCircle,
  Loader2,
  ListChecks,
  ShieldCheck,
  PlayCircle,
  ExternalLink,
  X,
} from "lucide-react";

const ACTION_ICONS: Record<string, { icon: React.ElementType; color: string; bg: string; border: string }> = {
  completed: { icon: CheckCircle2, color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200" },
  exception: { icon: AlertTriangle, color: "text-red-700", bg: "bg-red-50", border: "border-red-200" },
  warning: { icon: AlertTriangle, color: "text-yellow-700", bg: "bg-yellow-50", border: "border-yellow-200" },
  validation: { icon: Zap, color: "text-blue-700", bg: "bg-blue-50", border: "border-blue-200" },
  default: { icon: FileText, color: "text-slate-600", bg: "bg-slate-50", border: "border-slate-200" },
};

function getActionIcon(action: string) {
  const lower = action.toLowerCase();
  if (lower.includes("completed") || lower.includes("removed") || lower.includes("disconnect completed"))
    return ACTION_ICONS.completed;
  if (lower.includes("exception") || lower.includes("mismatch") || lower.includes("block"))
    return ACTION_ICONS.exception;
  if (lower.includes("warning") || lower.includes("maintenance"))
    return ACTION_ICONS.warning;
  if (lower.includes("validation") || lower.includes("passed"))
    return ACTION_ICONS.validation;
  return ACTION_ICONS.default;
}

function getEventTypeVisual(eventType: string, outcome: string) {
  const event = eventType.trim().toLowerCase();
  const result = outcome.trim().toLowerCase();

  if (event.includes("override") || result.includes("awaiting_approval")) {
    return { icon: ShieldCheck, color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200", accent: "before:bg-emerald-500" };
  }
  if (event.includes("initiated") || result.includes("in_progress") || result.includes("disconnect_in_progress")) {
    return { icon: PlayCircle, color: "text-blue-700", bg: "bg-blue-50", border: "border-blue-200", accent: "before:bg-blue-500" };
  }
  if (event.includes("batch")) {
    return { icon: ListChecks, color: "text-indigo-700", bg: "bg-indigo-50", border: "border-indigo-200", accent: "before:bg-indigo-500" };
  }
  if (event.includes("disconnect") && (result.includes("exception") || result.includes("fail"))) {
    return { icon: AlertTriangle, color: "text-red-700", bg: "bg-red-50", border: "border-red-200", accent: "before:bg-red-500" };
  }
  if (event.includes("completed") || result.includes("completed") || result.includes("pass")) {
    return { icon: CheckCircle2, color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200", accent: "before:bg-emerald-500" };
  }
  if (result.includes("exception") || result.includes("error") || result.includes("fail")) {
    return { icon: XCircle, color: "text-red-700", bg: "bg-red-50", border: "border-red-200", accent: "before:bg-red-500" };
  }
  return { icon: FileText, color: "text-slate-600", bg: "bg-slate-50", border: "border-slate-200", accent: "before:bg-slate-300" };
}

function getActorTypeVisual(actorType: string) {
  const normalized = actorType.trim().toLowerCase();
  if (normalized.includes("ai")) return { icon: Bot, color: "text-blue-700", bg: "bg-blue-50", border: "border-blue-200", badge: "text-blue-700 bg-blue-50 border-blue-200" };
  if (normalized.includes("batch")) return { icon: Server, color: "text-indigo-700", bg: "bg-indigo-50", border: "border-indigo-200", badge: "text-indigo-700 bg-indigo-50 border-indigo-200" };
  if (normalized.includes("system")) return { icon: Server, color: "text-slate-600", bg: "bg-slate-100", border: "border-slate-200", badge: "text-slate-700 bg-slate-50 border-slate-200" };
  return { icon: User, color: "text-green-700", bg: "bg-green-50", border: "border-green-200", badge: "text-green-700 bg-green-50 border-green-200" };
}

function getStatusVisual(status: string) {
  const normalized = status.trim().toLowerCase();

  if (normalized.includes("success") || normalized.includes("completed") || normalized.includes("pass")) {
    return {
      icon: CheckCircle2,
      text: "text-emerald-700",
      bg: "bg-emerald-50",
      border: "border-emerald-200",
    };
  }

  if (normalized.includes("pending") || normalized.includes("in_progress") || normalized.includes("processing")) {
    return {
      icon: Clock3,
      text: "text-amber-700",
      bg: "bg-amber-50",
      border: "border-amber-200",
    };
  }

  if (normalized.includes("fail") || normalized.includes("error") || normalized.includes("rejected")) {
    return {
      icon: XCircle,
      text: "text-red-700",
      bg: "bg-red-50",
      border: "border-red-200",
    };
  }

  if (normalized.includes("warn")) {
    return {
      icon: AlertTriangle,
      text: "text-orange-700",
      bg: "bg-orange-50",
      border: "border-orange-200",
    };
  }

  return {
    icon: FileText,
    text: "text-slate-700",
    bg: "bg-slate-50",
    border: "border-slate-200",
  };
}

function timeAgo(ts: string): string {
  const now = new Date();
  const then = new Date(ts);
  if (Number.isNaN(then.getTime())) return "";
  const diff = now.getTime() - then.getTime();
  if (diff < 0) return "just now";
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatLabel(input: string): string {
  return input
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function isPrimitiveValue(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

type EntryLike = ActivityLogEntry | Record<string, unknown>;

type ActivityFeedFieldMap = {
  id?: string;
  action?: string;
  performedBy?: string;
  timestamp?: string;
  orderId?: string;
  toolName?: string;
  status?: string;
  details?: string;
};

type ActivityFeedProps = {
  limit?: number;
  entries?: EntryLike[];
  scrollable?: boolean;
  isLoading?: boolean;
  fieldMap?: ActivityFeedFieldMap;
  feedWindowLabel?: string;
  selectedLimit?: number;
  onLimitChange?: (value: number) => void;
  limitOptions?: number[];
};

const DEFAULT_DYNAMIC_KEYS: Required<ActivityFeedFieldMap> = {
  id: "id",
  action: "action",
  performedBy: "performedBy",
  timestamp: "timestamp",
  orderId: "orderId",
  toolName: "tool_name",
  status: "outcome",
  details: "details",
};

function readField(entry: EntryLike, primaryKey: string, fallbacks: string[]): string | undefined {
  const source = entry as Record<string, unknown>;
  const keys = [primaryKey, ...fallbacks];
  for (const key of keys) {
    const value = source[key];
    if (value == null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return undefined;
}

type ActivityFeedModalData = {
  entryId: string;
  eventType: string;
  performedBy: string;
  actorType: string;
  status: string;
  action: string;
  orderId: string;
  auditId?: string;
  timestamp?: string;
  details?: string;
  batchSummaryRecord: Record<string, unknown> | null;
  extraFields: Array<[string, string | number | boolean]>;
  eventVisual: ReturnType<typeof getEventTypeVisual>;
  performer: ReturnType<typeof getActorTypeVisual>;
  statusVisual: ReturnType<typeof getStatusVisual>;
};

export default function ActivityFeed({
  limit = 10,
  entries: externalEntries,
  scrollable = false,
  isLoading = false,
  fieldMap,
  feedWindowLabel,
  selectedLimit,
  onLimitChange,
  limitOptions = [25, 50, 100, 150, 200],
}: ActivityFeedProps) {
  const activityLog = useAppStore((s) => s.activityLog);
  const [selectedEntry, setSelectedEntry] = useState<ActivityFeedModalData | null>(null);
  const entries = (externalEntries ?? activityLog).slice(0, limit);
  const keyMap = { ...DEFAULT_DYNAMIC_KEYS, ...(fieldMap ?? {}) };

  return (
    <div className="bg-white border border-sky-200 rounded-xl shadow-sm">
      <div className="px-4 py-3 border-b border-sky-200 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Recent Activity</h3>
          {feedWindowLabel && <p className="text-xs text-slate-500 mt-0.5">{feedWindowLabel}</p>}
        </div>
        <div className="flex items-center gap-2">
          {typeof selectedLimit === "number" && onLimitChange && (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              Limit
              <select
                value={selectedLimit}
                onChange={(e) => onLimitChange(Number(e.target.value))}
                className="rounded-md border border-sky-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:border-sky-400"
              >
                {limitOptions.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>
      <div className={`relative divide-y divide-sky-100 ${scrollable ? "max-h-105 overflow-y-auto" : ""}`}>
        {isLoading && entries.length === 0 && (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((s) => (
              <div key={s} className="h-14 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        )}
        {isLoading && entries.length > 0 && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-white/60 backdrop-blur-[1px]">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white px-3 py-1.5 text-xs font-medium text-sky-700 shadow-sm">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Updating activity feed...
            </div>
          </div>
        )}
        {!isLoading && entries.length === 0 && (
          <div className="flex h-64 items-center justify-center">
            <p className="text-sm text-slate-500">No activity feed data available for the selected period.</p>
          </div>
        )}
        {entries.map((entry, idx) => {
          const source = entry as Record<string, unknown>;
          const eventType = readField(entry, "event_type", ["event", "activity", keyMap.action]) ?? "activity";
          const action = readField(entry, keyMap.action, ["event_type", "event", "activity"]) ?? "Activity";
          const performedBy = readField(entry, keyMap.performedBy, ["actor_name", "performed_by", "user_id", "user", "actor"]) ?? "System";
          const actorType = readField(entry, "actor_type", ["actorType"]) ?? "System";
          const timestamp = readField(entry, keyMap.timestamp, ["time", "created_at", "updated_at", "date"]) ?? "";
          const orderId = readField(entry, keyMap.orderId, ["order_id", "ticket_id", "ticketId"]) ?? "N/A";
          const status = readField(entry, keyMap.status, ["status", "result"]) ?? "N/A";
          const details = readField(entry, keyMap.details, ["description", "message", "action"]);
          const auditId = readField(entry, "audit_id", ["auditId"]);
          const entryId = readField(entry, keyMap.id, ["audit_id", "event_id", "activity_id", "ticket_id"])
            ?? `${timestamp || "entry"}-${orderId}-${idx}`;
          const batchSummary = source.batch_summary;

          const renderedKeys = new Set<string>([
            keyMap.id,
            "audit_id",
            keyMap.action,
            keyMap.performedBy,
            "actor_name",
            "actor_type",
            keyMap.timestamp,
            keyMap.orderId,
            "ticket_id",
            keyMap.status,
            "outcome",
            "event_type",
            keyMap.details,
            "description",
            "message",
            "batch_summary",
          ]);
          const extraFields = Object.entries(source).reduce<Array<[string, string | number | boolean]>>((acc, [key, value]) => {
            if (!renderedKeys.has(key) && isPrimitiveValue(value)) {
              acc.push([key, value]);
            }
            return acc;
          }, []);

          const actionCfg = getActionIcon(action);
          const ActionIcon = actionCfg.icon;
          const eventVisual = getEventTypeVisual(eventType, status);
          const EventIcon = eventVisual.icon;
          const performer = getActorTypeVisual(actorType);
          const PerformerIcon = performer.icon;
          const statusVisual = getStatusVisual(status);
          const StatusIcon = statusVisual.icon;
          const batchSummaryRecord = batchSummary && typeof batchSummary === "object" && !Array.isArray(batchSummary)
            ? batchSummary as Record<string, unknown>
            : null;
          const hasExpandableDetails = Boolean(
            auditId || timestamp || details || batchSummaryRecord || extraFields.length > 0
          );
          const modalData: ActivityFeedModalData = {
            entryId,
            eventType,
            performedBy,
            actorType,
            status,
            action,
            orderId,
            auditId,
            timestamp,
            details,
            batchSummaryRecord,
            extraFields,
            eventVisual,
            performer,
            statusVisual,
          };
          return (
            <div key={entryId} className={`relative px-4 py-3 hover:bg-sky-50 transition-colors before:absolute before:left-0 before:top-3 before:bottom-3 before:w-1 before:rounded-r-full ${eventVisual.accent}`}>
              <div className="flex items-start gap-3">
                <div className={`w-8 h-8 rounded-lg border ${performer.bg} ${performer.border} flex items-center justify-center shrink-0 mt-0.5`}>
                  <PerformerIcon className={`w-4 h-4 ${performer.color}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{performedBy}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] ${performer.badge}`}>{actorType}</span>
                    {timestamp && <span className="text-xs text-slate-500">{timeAgo(timestamp)}</span>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${eventVisual.bg} ${eventVisual.border} ${eventVisual.color}`}>
                      <EventIcon className="h-3.5 w-3.5" />
                      <span className="font-medium">{formatLabel(eventType)}</span>
                    </span>
                  </div>
                  <p className="text-sm text-slate-500 mt-0.5 flex items-center gap-1.5">
                    <ActionIcon className={`w-3.5 h-3.5 shrink-0 ${actionCfg.color}`} />
                    {action}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${actionCfg.bg} ${actionCfg.border} ${actionCfg.color}`}>
                      <Wrench className="h-3.5 w-3.5" />
                      <span className="font-medium">Event</span>
                      <span className="text-slate-800">{eventType}</span>
                    </span>
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${statusVisual.bg} ${statusVisual.border} ${statusVisual.text}`}>
                      <StatusIcon className="h-3.5 w-3.5" />
                      <span className="font-medium">Status</span>
                      <span>{status}</span>
                    </span>
                    {orderId !== "N/A" && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700">
                        <span className="font-medium">Ticket</span>
                        <span className="font-mono text-slate-800">{orderId}</span>
                      </span>
                    )}
                  </div>
                  {hasExpandableDetails && (
                    <button
                      type="button"
                      onClick={() => setSelectedEntry(modalData)}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View details
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {selectedEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${selectedEntry.eventVisual.bg} ${selectedEntry.eventVisual.border} ${selectedEntry.eventVisual.color}`}>
                    <selectedEntry.eventVisual.icon className="h-3.5 w-3.5" />
                    {formatLabel(selectedEntry.eventType)}
                  </span>
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${selectedEntry.statusVisual.bg} ${selectedEntry.statusVisual.border} ${selectedEntry.statusVisual.text}`}>
                    <selectedEntry.statusVisual.icon className="h-3.5 w-3.5" />
                    {selectedEntry.status}
                  </span>
                </div>
                <h4 className="mt-3 text-lg font-semibold text-slate-900">{selectedEntry.action}</h4>
                <p className="mt-1 text-sm text-slate-500">{selectedEntry.performedBy} • {selectedEntry.actorType}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
                aria-label="Close details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[calc(85vh-88px)] overflow-y-auto px-5 py-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ticket ID</p>
                  <p className="mt-1 font-mono text-sm text-slate-900 break-all">{selectedEntry.orderId}</p>
                </div>
                {selectedEntry.auditId && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Audit ID</p>
                    <p className="mt-1 font-mono text-sm text-slate-900 break-all">{selectedEntry.auditId}</p>
                  </div>
                )}
              </div>
              {selectedEntry.timestamp && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600">
                  <span className="font-semibold uppercase tracking-wide text-slate-500">Timestamp:</span>{" "}
                  {new Date(selectedEntry.timestamp).toLocaleString()}
                </div>
              )}
              {selectedEntry.details && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Action Details</p>
                  <p className="mt-1 text-sm text-slate-700 wrap-break-word">{selectedEntry.details}</p>
                </div>
              )}
              {selectedEntry.batchSummaryRecord && (
                <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">Batch Summary</p>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    {Object.entries(selectedEntry.batchSummaryRecord).map(([key, value]) => (
                      <div key={key} className="rounded-lg border border-sky-100 bg-white/90 p-3 text-sm text-slate-700">
                        <span className="font-medium text-slate-500">{formatLabel(key)}:</span> {String(value)}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {selectedEntry.extraFields.length > 0 && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">Additional Details</p>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    {selectedEntry.extraFields.map(([key, value]) => (
                      <div key={key} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm text-slate-700 break-all">
                        <span className="font-medium text-slate-500">{formatLabel(key)}:</span> {String(value)}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
