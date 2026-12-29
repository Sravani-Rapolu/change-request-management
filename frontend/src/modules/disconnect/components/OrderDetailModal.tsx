"use client";

import { AssignableUser, DisconnectOrder, OrderStatus, Priority, TicketHistoryEntry } from "@disconnect/types";
import { PipelineStepStatus, useAppStore } from "@disconnect/store";

import {
  X,
  CheckCircle2,
  AlertTriangle,
  Clock,
  CircleDashed,
  XCircle,
  MapPin,
  User,
  Hash,
  Server,
  MessageSquare,
  Zap,
  FileText,
  Phone,
  Mail,
  Activity,
  Unplug,
  Loader2,
  ThumbsUp,
  ThumbsDown,
  FileX,
  Calendar,
  Eye,
  History,
} from "lucide-react";
import dashboardAPI from "@disconnect/utils/dashboardAPI";
import React, { useState, useEffect, useMemo, useCallback, createContext, useContext } from "react";
import { useQueryClient } from "@tanstack/react-query";
import ConfirmationModal from "@disconnect/components/ConfirmationModal"; // Importing the modal component
import StatusReasonModal from "@disconnect/components/StatusReasonModal";
import ValidationPipeline from "@disconnect/components/ValidationPipeline";
import FeedbackModal from "@disconnect/components/FeedbackModal";
import DateInput from "@disconnect/components/DateInput";
import { ErrorHandler } from "@disconnect/utils/errorHandler";
import { useAgent, UseAgentUpdate, useCopilotKit } from "@copilotkit/react-core/v2";
import { useRenderToolCall } from "@copilotkit/react-core";
import { mapStepNameToPipelineId, mapResultFieldToPipelineId, getNextStepId, generateStepLabel, findMatchingObservedStep, isFrameworkStep } from "@disconnect/utils/pipelineStepMapping";
import { getProductLineFromNetwork, getSelectedOrderingSystemFromSession, isDisconnectInitiationEnvEnabled, isSdpOrderingSystem } from "@disconnect/utils/validationAndDisconnectConfig";
import { asOrderStatus, getStatusLabel, isFailureStatus, isSuccessStatus, isTerminalStatus, normalizeStatus } from "@disconnect/utils/statusRules";
import { useCheckRole } from "@disconnect/hooks/useIsAdmin";

const STATUS_CONFIG: Record<OrderStatus, { color: string; bg: string; icon: React.ElementType }> = {
  pending_validation: { color: "text-purple-600", bg: "bg-purple-50", icon: CircleDashed },
  validating: { color: "text-blue-600", bg: "bg-blue-50", icon: Clock },
  hold: { color: "text-amber-600", bg: "bg-amber-50", icon: Clock },
  pending_approval: { color: "text-amber-600", bg: "bg-amber-50", icon: Clock },
  awaiting_approval: { color: "text-yellow-600", bg: "bg-yellow-50", icon: Clock },
  approved: { color: "text-emerald-600", bg: "bg-emerald-50", icon: CheckCircle2 },
  in_progress: { color: "text-blue-600", bg: "bg-blue-50", icon: Clock },
  completed: { color: "text-emerald-600", bg: "bg-emerald-50", icon: CheckCircle2 },
  exception: { color: "text-red-600", bg: "bg-red-50", icon: AlertTriangle },
  rejected: { color: "text-red-600", bg: "bg-red-50", icon: XCircle },
  disconnect_exception: { color: "text-red-600", bg: "bg-red-50", icon: AlertTriangle },
  disconnect_pending: { color: "text-amber-600", bg: "bg-amber-50", icon: Clock },
};

const NODE_STATUS_STYLE: Record<string, { border: string; bg: string; iconColor: string; icon: React.ElementType }> = {
  completed: { border: "border-emerald-200", bg: "bg-emerald-50", iconColor: "text-emerald-600", icon: CheckCircle2 },
  failed: { border: "border-red-200", bg: "bg-red-50", iconColor: "text-red-600", icon: XCircle },
  pending: { border: "border-slate-200", bg: "bg-slate-50", iconColor: "text-slate-500", icon: Clock },
};

function formatNodeLabel(key: string) {
  return key
    .replace(/^validate_/, "")
    .replace(/^retrieve_/, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatFieldLabel(key: string) {
  return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatPerformedBy(performedBy: TicketHistoryEntry["performed_by"]): string {
  if (!performedBy) return "";
  if (typeof performedBy === "string") return performedBy.trim();
  return (performedBy.name || performedBy.email || "").trim();
}

const TOP_TICKET_FIELDS: Array<{
  key: string;
  label: string;
  mono?: boolean;
}> = [
    { key: "ticket_id", label: "Ticket ID", mono: true },
    { key: "service_id", label: "Service ID / Circuit ID", mono: true },
    { key: "billing_account_number", label: "Billing Account", mono: true },
    { key: "ban", label: "BAN", mono: true },
    { key: "billing_account_name", label: "Billing Account Name" },
    { key: "customer_number", label: "Customer Number", mono: true },
    { key: "customer_name", label: "Customer Name" },
    { key: "end_customer_number", label: "End Customer Number", mono: true },
    { key: "end_customer_name", label: "End Customer" },
    { key: "case_type", label: "Case Type" },
    { key: "title", label: "Title" },
    { key: "queue_name", label: "Queue" },
    { key: "severity", label: "Severity" },
    { key: "priority", label: "Priority" },
    { key: "service_disconnect_reason", label: "Disconnect Reason" },
    { key: "dispatched_date", label: "Dispatched Date" },
    { key: "created_date", label: "Created Date" },
    { key: "create_date", label: "Create Date" },
    { key: "commit_date", label: "Commit Date" },
    { key: "disconnect_billing_stop_date", label: "Billing Stop Date" },
    { key: "notes_date", label: "Notes Date" },
    { key: "loa_date", label: "LOA Date" },
  ];

const CONTACT_FIELDS = new Set([
  "primary_contact_name",
  "primary_contact_email",
  "primary_contact_phone",
  "secondary_contact_name",
  "secondary_contact_email",
  "secondary_contact_phone",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasDisplayValue(value: unknown): boolean {
  if (value == null) return false;

  if (Array.isArray(value)) {
    return value.some((item) => hasDisplayValue(item));
  }

  if (isPlainObject(value)) {
    return Object.values(value).some((item) => hasDisplayValue(item));
  }

  return String(value).trim() !== "";
}

function isUnavailableValue(value: unknown): boolean {
  if (!hasDisplayValue(value)) return true;

  const normalized = String(value).trim().toLowerCase();

  return [
    "—",
    "-",
    "n/a",
    "na",
    "none",
    "null",
    "undefined",
    "unavailable",
    "unknown",
  ].includes(normalized);
}

function isDateValue(value: unknown): boolean {
  if (typeof value !== "string") return false;

  const trimmed = value.trim();

  // Avoid converting random IDs/numbers into dates.
  if (!/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return false;

  return !Number.isNaN(Date.parse(trimmed));
}

function formatSmartValue(value: unknown): string {
  if (value === null) return "null";
  if (!hasDisplayValue(value)) return "—";

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (isDateValue(value)) {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value
      .filter((item) => hasDisplayValue(item))
      .map((item) => {
        if (isPlainObject(item)) {
          return JSON.stringify(item);
        }

        return String(item);
      })
      .join(", ");
  }

  if (isPlainObject(value)) {
    return JSON.stringify(value, null, 2);
  }

  return String(value);
}

function nodeFieldLabel(key: string): string {
  const leafKey = key.includes(".") ? key.split(".").pop() ?? key : key;
  return formatFieldLabel(leafKey);
}

// True when any row contains a nested object or array-of-objects value
// (e.g. INID results where each row has a `records` array). Such data is too
// deep to show inline, so it is surfaced through a "View Details" popup.
function hasNestedObjectValue(rows: Record<string, unknown>[]): boolean {
  return rows.some((row) =>
    Object.values(row).some(
      (v) => isPlainObject(v) || (Array.isArray(v) && v.some((item) => isPlainObject(item)))
    )
  );
}

// Nesting depth of tables inside the DetailModal. Each level's sticky header
// pins to the top and layers above shallower ones via z-index.
// Value < 0 means "not inside the scrolling modal" (inline render) — no sticky.
const DetailDepthContext = createContext<number>(-1);

// Renders a single primitive value with PASSED/FAILED coloring.
function DetailPrimitive({ value }: { value: unknown }) {
  const formatted = formatSmartValue(value);
  const upper = formatted.toUpperCase();
  const color =
    upper === "PASSED" ? "text-emerald-600" : upper === "FAILED" ? "text-red-600" : "text-slate-800";
  return <span className={`font-medium wrap-break-word whitespace-pre-wrap ${color}`}>{formatted}</span>;
}

// Recursively visualizes any JSON value (objects, arrays, primitives) as tables
// instead of a raw JSON string.
function DetailValue({ value }: { value: unknown }) {
  if (Array.isArray(value)) {
    const objectItems = value.filter((item) => isPlainObject(item));
    if (value.length > 0 && objectItems.length === value.length) {
      return <DetailRowsTable rows={value as Record<string, unknown>[]} />;
    }
    const items = value.filter((item) => hasDisplayValue(item));
    if (items.length === 0) return <span className="text-slate-400">—</span>;
    return (
      <div className="flex flex-wrap gap-1.5">
        {items.map((item, i) => (
          <span
            key={i}
            className="px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md border border-slate-200"
          >
            {String(item)}
          </span>
        ))}
      </div>
    );
  }

  if (isPlainObject(value)) {
    return <DetailKeyValueTable obj={value} />;
  }

  return <DetailPrimitive value={value} />;
}

// Renders a single object as a vertical key/value table, recursing into nested values.
function DetailKeyValueTable({ obj }: { obj: Record<string, unknown> }) {
  const depth = useContext(DetailDepthContext);
  const inModal = depth >= 0;
  const entries = Object.entries(obj).filter(([, v]) => hasDisplayValue(v));
  if (entries.length === 0) return <span className="text-slate-400">—</span>;

  return (
    <div className={inModal ? "rounded-lg border border-slate-200" : "overflow-x-auto rounded-lg border border-slate-200"}>
      <table className="min-w-full border-collapse text-left text-xs">
        <tbody>
          {entries.map(([key, val]) => (
            <tr key={key} className="odd:bg-white even:bg-slate-50/60 align-top">
              <th className="px-3 py-2 w-48 font-medium text-slate-500 whitespace-nowrap border-b border-slate-100 align-top">
                {formatFieldLabel(key)}
              </th>
              <td className="px-3 py-2 min-w-0 text-slate-800 wrap-break-word border-b border-slate-100">
                <DetailValue value={val} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Renders an array of objects as a table with one row per object, recursing into nested values.
function DetailRowsTable({ rows }: { rows: Record<string, unknown>[] }) {
  const depth = useContext(DetailDepthContext);
  const inModal = depth >= 0;
  const columns = Array.from(
    rows.reduce<Set<string>>((cols, row) => {
      Object.entries(row).forEach(([col, colValue]) => {
        if (hasDisplayValue(colValue)) cols.add(col);
      });
      return cols;
    }, new Set<string>())
  );

  return (
    <div className={inModal ? "rounded-lg border border-slate-200" : "overflow-x-auto rounded-lg border border-slate-200"}>
      <table className="min-w-full border-collapse text-left text-xs">
        <thead>
          <tr className="bg-slate-100">
            {columns.map((col) => (
              <th
                key={col}
                // All headers pin to the top; deeper (nested) headers layer above
                // outer ones so scrolled rows never show between them.
                style={inModal ? { top: 0, zIndex: 10 + depth } : undefined}
                className={
                  "px-3 py-2 min-w-[8rem] font-semibold text-slate-600 whitespace-nowrap border-b border-slate-200" +
                  (inModal ? " sticky bg-slate-100 shadow-[0_1px_0_0_rgb(226_232_240)]" : "")
                }
              >
                {formatFieldLabel(col)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="odd:bg-white even:bg-slate-50/60 align-top">
              {columns.map((col) => (
                <td
                  key={col}
                  className="px-3 py-2 min-w-[8rem] align-top text-slate-800 wrap-break-word border-b border-slate-100"
                >
                  {hasDisplayValue(row[col]) ? (
                    <DetailDepthContext.Provider value={inModal ? depth + 1 : depth}>
                      <DetailValue value={row[col]} />
                    </DetailDepthContext.Provider>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Full-screen popup that displays a field's complete data using DetailValue.
function DetailModal({ title, value, onClose }: { title: string; value: unknown; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {/* Scroll container has no padding so sticky headers pin flush to the
            top edge; spacing lives on the inner wrapper instead. */}
        <div className="flex-1 min-h-0 overflow-auto">
          <div className="px-5 py-4">
            <DetailDepthContext.Provider value={0}>
              <DetailValue value={value} />
            </DetailDepthContext.Provider>
          </div>
        </div>
      </div>
    </div>
  );
}

// Renders a node's flattened data fields. Flat array-of-object values are shown
// as a table; arrays with nested objects (e.g. INID results with records) are
// surfaced through a "View Details" popup instead of a raw JSON string.
function NodeDataFields({ data }: { data: Record<string, unknown> }) {
  const [detailField, setDetailField] = useState<{ key: string; value: unknown } | null>(null);
  const entries = Object.entries(data).filter(([, v]) => hasDisplayValue(v));
  if (entries.length === 0) return null;

  return (
    <div className="mt-2 space-y-2">
      {entries.map(([key, value]) => {
        const objectRows = Array.isArray(value)
          ? (value.filter((item) => isPlainObject(item)) as Record<string, unknown>[])
          : [];

        if (objectRows.length > 0) {
          if (hasNestedObjectValue(objectRows)) {
            return (
              <div key={key} className="grid grid-cols-[11.5rem_minmax(0,1fr)] gap-x-2 text-xs items-start">
                <span className="text-slate-500 leading-5 wrap-break-word">{nodeFieldLabel(key)}:</span>
                <button
                  type="button"
                  onClick={() => setDetailField({ key, value })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors w-fit"
                >
                  <Eye className="w-3.5 h-3.5" />
                  View Details ({objectRows.length})
                </button>
              </div>
            );
          }

          const columns = Array.from(
            objectRows.reduce<Set<string>>((cols, row) => {
              Object.entries(row).forEach(([col, colValue]) => {
                if (hasDisplayValue(colValue)) cols.add(col);
              });
              return cols;
            }, new Set<string>())
          );

          return (
            <div key={key} className="grid grid-cols-[11.5rem_minmax(0,1fr)] gap-x-2 text-xs items-start">
              <span className="text-slate-500 leading-5 wrap-break-word">{nodeFieldLabel(key)}:</span>
              <div className="min-w-0 overflow-x-auto rounded-md border border-slate-200">
                <table className="min-w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-100/70">
                      {columns.map((col) => (
                        <th
                          key={col}
                          className="px-2 py-1 min-w-[7rem] font-semibold text-slate-600 whitespace-nowrap border-b border-slate-200"
                        >
                          {formatFieldLabel(col)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {objectRows.map((row, index) => (
                      <tr key={index} className="odd:bg-white even:bg-slate-50/60">
                        {columns.map((col) => (
                          <td key={col} className="px-2 py-1 min-w-[7rem] align-top text-slate-800 wrap-break-word border-b border-slate-100">
                            {hasDisplayValue(row[col]) ? formatSmartValue(row[col]) : "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        }

        const formattedValue = formatSmartValue(value);
        return (
          <div key={key} className="grid grid-cols-[11.5rem_minmax(0,1fr)] gap-x-2 text-xs items-start">
            <span className="text-slate-500 leading-5 wrap-break-word">{nodeFieldLabel(key)}:</span>
            <span
              className={`leading-5 wrap-break-word whitespace-pre-wrap font-medium ${
                formattedValue.toUpperCase() === "PASSED"
                  ? "text-emerald-600"
                  : formattedValue.toUpperCase() === "FAILED"
                    ? "text-red-600"
                    : "text-slate-800"
              }`}
            >
              {formattedValue}
            </span>
          </div>
        );
      })}
      {detailField && (
        <DetailModal
          title={nodeFieldLabel(detailField.key)}
          value={detailField.value}
          onClose={() => setDetailField(null)}
        />
      )}
    </div>
  );
}

function isMonoField(key: string): boolean {
  const lowerKey = key.toLowerCase();

  return (
    lowerKey.includes("id") ||
    lowerKey.includes("number") ||
    lowerKey === "ban" ||
    lowerKey.includes("account") ||
    lowerKey.includes("circuit") ||
    lowerKey.includes("service") ||
    lowerKey.includes("ubi") ||
    lowerKey.includes("beed")
  );
}

function getArrayFields(ticketData: Record<string, unknown>) {
  const topKeys = new Set(TOP_TICKET_FIELDS.map((field) => field.key));

  return Object.entries(ticketData)
    .filter(([key, value]) => {
      if (topKeys.has(key)) return false;
      if (!Array.isArray(value)) return false;

      return value.length > 0 && value.some((item) => hasDisplayValue(item));
    })
    .sort(([a], [b]) => a.localeCompare(b));
}

function getObjectFields(ticketData: Record<string, unknown>) {
  const topKeys = new Set(TOP_TICKET_FIELDS.map((field) => field.key));

  return Object.entries(ticketData)
    .filter(([key, value]) => {
      if (topKeys.has(key)) return false;
      if (CONTACT_FIELDS.has(key)) return false;
      if (!isPlainObject(value)) return false;

      return hasDisplayValue(value);
    })
    .sort(([a], [b]) => a.localeCompare(b));
}

function getRemainingTicketFields(ticketData: Record<string, unknown>) {
  const topKeys = new Set(TOP_TICKET_FIELDS.map((field) => field.key));

  return Object.entries(ticketData)
    .filter(([key, value]) => {
      if (key === "notes") return false; // Exclude notes field, displayed in Notes & Activity section
      if (topKeys.has(key)) return false;
      if (CONTACT_FIELDS.has(key)) return false;
      if (Array.isArray(value)) return false;
      if (isPlainObject(value)) return false;

      return hasDisplayValue(value);
    })
    .sort(([a], [b]) => a.localeCompare(b));
}

function isErrorField(key: string, value: unknown): boolean {
  const k = key.toLowerCase();

  return (
    k.includes("error") ||
    k.includes("fail") ||
    k.includes("exception") ||
    value === false ||
    String(value).toLowerCase() === "failed"
  );
}

function hasAnyDisplayableField(data: Record<string, unknown>): boolean {
  return Object.values(data).some((value) => hasDisplayValue(value));
}

interface OrderDetailModalProps {
  order: DisconnectOrder;
  onClose: () => void;
  onRefresh?: () => Promise<unknown> | void;
}

export default function OrderDetailModal({ order, onClose, onRefresh }: OrderDetailModalProps) {
  const queryClient = useQueryClient();
  const { role } = useCheckRole();
  const isAdmin = role === "admin";
  // Local state for latest ticket details after retry validation
  const [latestTicketDetails, setLatestTicketDetails] = useState<any>(null);
  const [ticketDetailsError, setTicketDetailsError] = useState<string | null>(null);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUser[]>([]);
  const [isLoadingAssignableUsers, setIsLoadingAssignableUsers] = useState(false);
  const [assignableUsersError, setAssignableUsersError] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [localAssignedTo, setLocalAssignedTo] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [releaseConfirmOpen, setReleaseConfirmOpen] = useState(false);
  const [releaseReason, setReleaseReason] = useState("");
  const [assignmentConfirmation, setAssignmentConfirmation] = useState<{ user: AssignableUser; previousAssignee: string } | null>(null);
  const [targetStatus, setTargetStatus] = useState<"completed" | "rejected" | "hold" | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [statusUpdateError, setStatusUpdateError] = useState<string | null>(null);

  // Use latest ticket details if present, otherwise fallback to order.ticketDetails
  const td = latestTicketDetails || order.ticketDetails;
  const displayedStatus = td?.ticket_status ?? order.ticket_status ?? order.status;
  const normalizedDisplayedStatus = normalizeStatus(displayedStatus);
  const orderStatus = asOrderStatus(displayedStatus);
  const status = orderStatus ? STATUS_CONFIG[orderStatus] : { color: "text-gray-500", bg: "bg-gray-50", icon: XCircle };
  const statusLabel = getStatusLabel(displayedStatus, "Unknown");
  const StatusIcon = status.icon;
  const ticketData = td?.last_validation_nodes_result?.retrieve_ticket?.data as any || td?.last_validation_nodes_result?.retrieve_ticket?.data || {};

  const ticketId = order.ticket_id || order.id;
  const isDisconnectInitiationDisabled = !isDisconnectInitiationEnvEnabled() || !isSdpOrderingSystem(getSelectedOrderingSystemFromSession());

  // Assignment options are restricted to administrators.
  useEffect(() => {
    if (!isAdmin) {
      setAssignableUsers([]);
      setIsLoadingAssignableUsers(false);
      setAssignableUsersError(false);
      return;
    }

    setIsLoadingAssignableUsers(true);
    setAssignableUsersError(false);
    dashboardAPI.getAssignableUsers()
      .then(setAssignableUsers)
      .catch(() => {
        setAssignableUsers([]);
        setAssignableUsersError(true);
      })
      .finally(() => setIsLoadingAssignableUsers(false));
  }, [isAdmin]);

  // Reset the optimistic override whenever a different ticket is opened
  useEffect(() => {
    setLocalAssignedTo(null);
    setAssignError(null);
  }, [ticketId]);

  const handleAssign = async (userId: string, reason = "") => {
    const previous = localAssignedTo ?? td?.assignee_full_name ?? order.assignee_full_name ?? order.assignedTo ?? "";
    setAssignError(null);
    setLocalAssignedTo(userId);
    setIsAssigning(true);
    try {
      if (userId) {
        await dashboardAPI.assignTicket(ticketId, userId);
      } else {
        await dashboardAPI.releaseTicket(ticketId, reason);
      }
      await onRefresh?.();
    } catch {
      setLocalAssignedTo(previous);
      setAssignError(userId ? "Failed to assign ticket." : "Failed to release ticket.");
    } finally {
      setIsAssigning(false);
    }
  };

  const handleRelease = () => {
    setReleaseReason("");
    setReleaseConfirmOpen(true);
  };

  const confirmRelease = async () => {
    if (!releaseReason.trim()) return;
    setReleaseConfirmOpen(false);
    await handleAssign("", releaseReason.trim());
  };

  const requestAssignment = (userId: string) => {
    if (userId.trim().toLowerCase() === currentAssignee.trim().toLowerCase()) return;
    const user = assignableUsers.find((candidate) => candidate.id === userId);
    if (user) setAssignmentConfirmation({ user, previousAssignee: currentAssignee });
  };

  const confirmAssignment = async () => {
    if (!assignmentConfirmation) return;
    const selectedUserId = assignmentConfirmation.user.id;
    setAssignmentConfirmation(null);
    await handleAssign(selectedUserId);
  };

  const currentAssignee = localAssignedTo ?? td?.assignee_full_name ?? order.assignee_full_name ?? order.assignedTo ?? "";
  // Assigned users are looked up by id; fall back to the raw stored value (e.g. a backend-provided name)
  const resolveAssigneeLabel = (value: string) => {
    const normalizedValue = value.trim().toLowerCase();
    const matchedUser = assignableUsers.find((user) =>
      [user.id, user.email, user.name].some((candidate) => candidate?.trim().toLowerCase() === normalizedValue)
    );
    return matchedUser?.name || (value.includes("@") ? "Unassigned" : value);
  };
  // Treat empty/placeholder backend values as "not actually assigned" so the dropdown shows instead of stale text
  const isUnassignedValue = (value: string) => !value.trim() || ["unknown", "unassigned", "n/a", "none"].includes(value.trim().toLowerCase());

  const confirmStatusUpdate = async (reason: string) => {
    if (!targetStatus) return;
    setIsUpdatingStatus(true);
    setStatusUpdateError(null);
    try {
      const result = await dashboardAPI.updateTicketStatus(ticketId, targetStatus, reason);
      if (result?.success === false) {
        throw new Error(result.error || "Status update failed");
      }
      setLatestTicketDetails({ ...(td ?? {}), ticket_status: targetStatus, status_reason: reason });
      try {
        const details = await dashboardAPI.getTicketDetails(ticketId);
        setLatestTicketDetails({
          ...details,
          ticket_status: targetStatus,
          status_reason: details.status_reason ?? reason,
        });
      } catch {
        // The status change remains visible when the detail endpoint is temporarily unavailable.
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tickets"] }),
        queryClient.invalidateQueries({ queryKey: ["approval_queue"] }),
        queryClient.invalidateQueries({ queryKey: ["exception_queue"] }),
        queryClient.invalidateQueries({ queryKey: ["onhold_queue"] }),
        queryClient.invalidateQueries({ queryKey: ["rejected_queue"] }),
        queryClient.invalidateQueries({ queryKey: ["completed_tickets"] }),
        queryClient.invalidateQueries({ queryKey: ["analytic_kpi"] }),
      ]);
      onRefresh?.();
    } catch {
      setStatusUpdateError("Failed to update ticket status.");
    } finally {
      setIsUpdatingStatus(false);
      setTargetStatus(null);
    }
  };
  const nodes = td?.last_validation_nodes_result ?? {};
  const failedNodes: string[] = td?.failed_at_nodes ?? [];
  const progress = td?.last_validation_progress;
  const progressEntries = useMemo(
    () => Object.entries((progress ?? {}) as Record<string, unknown>).filter(([, value]) => hasDisplayValue(value)),
    [progress]
  );
  const disconnectDetails = td?.disconnect_details;
  const disconnectDetailEntries = useMemo(
    () =>
      Object.entries((disconnectDetails ?? {}) as Record<string, unknown>).filter(
        ([key, value]) => key !== "nodes_progress" && hasDisplayValue(value)
      ),
    [disconnectDetails]
  );
  const disconnectResults = disconnectDetails?.disconnect_results;
  const nodes_progress = disconnectDetails?.nodes_progress;

  const [isModalOpen, setIsModalOpen] = useState(false); // State to manage modal visibility
  const [disconnectFeedback, setDisconnectFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [scrubMessage, setScrubMessage] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isDfocLoading, setIsDfocLoading] = useState(false);
  const [dfocMessage, setDfocMessage] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [showDfocConfirm, setShowDfocConfirm] = useState(false);
  const [showDfocResult, setShowDfocResult] = useState(false);
  const [isDateOverrideLoading, setIsDateOverrideLoading] = useState(false);
  const [dateOverrideMessage, setDateOverrideMessage] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [showDateOverrideConfirm, setShowDateOverrideConfirm] = useState(false);
  const [showDateOverrideResult, setShowDateOverrideResult] = useState(false);
  const [dateOverrideReason, setDateOverrideReason] = useState("");
  const [dateOverrideNewBsd, setDateOverrideNewBsd] = useState("");
  const DATE_OVERRIDE_REASON_MAX = 100;
  const [isFusionOverrideLoading, setIsFusionOverrideLoading] = useState(false);
  const [fusionOverrideMessage, setFusionOverrideMessage] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [showFusionOverrideConfirm, setShowFusionOverrideConfirm] = useState(false);
  const [showFusionOverrideResult, setShowFusionOverrideResult] = useState(false);
  const [fusionOverrideFirstName, setFusionOverrideFirstName] = useState("");
  const [fusionOverrideLastName, setFusionOverrideLastName] = useState("");
  const [fusionOverrideEmailId, setFusionOverrideEmailId] = useState("");
  const [fusionOverridePhoneNumber, setFusionOverridePhoneNumber] = useState("");
  const [fusionOverrideReason, setFusionOverrideReason] = useState("");
  const FUSION_OVERRIDE_REASON_MAX = 100;
  const [isXlrOverrideLoading, setIsXlrOverrideLoading] = useState(false);
  const [xlrOverrideMessage, setXlrOverrideMessage] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [showXlrOverrideConfirm, setShowXlrOverrideConfirm] = useState(false);
  const [showXlrOverrideResult, setShowXlrOverrideResult] = useState(false);
  const [xlrOverrideStatus, setXlrOverrideStatus] = useState("");
  const [xlrOverrideHybrid, setXlrOverrideHybrid] = useState(false);
  const [xlrOverrideReason, setXlrOverrideReason] = useState("");
  const XLR_OVERRIDE_REASON_MAX = 100;
  const [isSwiftOverrideLoading, setIsSwiftOverrideLoading] = useState(false);
  const [swiftOverrideMessage, setSwiftOverrideMessage] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [showSwiftOverrideConfirm, setShowSwiftOverrideConfirm] = useState(false);
  const [showSwiftOverrideResult, setShowSwiftOverrideResult] = useState(false);
  const [swiftOverrideHasParentProduct, setSwiftOverrideHasParentProduct] = useState(false);
  const [swiftOverrideReason, setSwiftOverrideReason] = useState("");
  const SWIFT_OVERRIDE_REASON_MAX = 100;
  const [isInidOverrideLoading, setIsInidOverrideLoading] = useState(false);
  const [inidOverrideMessage, setInidOverrideMessage] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [showInidOverrideConfirm, setShowInidOverrideConfirm] = useState(false);
  const [showInidOverrideResult, setShowInidOverrideResult] = useState(false);
  const [inidOverrideHybrid, setInidOverrideHybrid] = useState(false);
  const [inidOverrideReason, setInidOverrideReason] = useState("");
  const INID_OVERRIDE_REASON_MAX = 100;
  const { agent } = useAgent({
    agentId: "retry_validation_agent",
    updates: [
      UseAgentUpdate.OnMessagesChanged,
      UseAgentUpdate.OnStateChanged,
      UseAgentUpdate.OnRunStatusChanged,
    ],
  });
  const { agent: disconnectAgent } = useAgent({
    agentId: "disconnect_agent",
    updates: [
      UseAgentUpdate.OnMessagesChanged,
      UseAgentUpdate.OnStateChanged,
      UseAgentUpdate.OnRunStatusChanged,
    ],
  });
  const { copilotkit } = useCopilotKit();
  const [sessionMsgId, setSessionMsgId] = useState<string | null>(null);
  const [showRetryConfirm, setShowRetryConfirm] = useState(false);
  const [isAgentRunning, setIsAgentRunning] = useState(false);
  const [isRetryFeedbackModalOpen, setIsRetryFeedbackModalOpen] = useState(false);
  const [retryFeedbackType, setRetryFeedbackType] = useState<"thumbsUp" | "thumbsDown" | null>(null);
  const [retryFeedbackText, setRetryFeedbackText] = useState("");
  const [isSubmittingRetryFeedback, setIsSubmittingRetryFeedback] = useState(false);
  const [isRetryFeedbackSubmitted, setIsRetryFeedbackSubmitted] = useState(false);
  const [disconnectSessionMsgId, setDisconnectSessionMsgId] = useState<string | null>(null);
  const [isDisconnectFeedbackModalOpen, setIsDisconnectFeedbackModalOpen] = useState(false);
  const [disconnectFeedbackType, setDisconnectFeedbackType] = useState<"thumbsUp" | "thumbsDown" | null>(null);
  const [disconnectFeedbackText, setDisconnectFeedbackText] = useState("");
  const [isSubmittingDisconnectFeedback, setIsSubmittingDisconnectFeedback] = useState(false);
  const [isDisconnectFeedbackSubmitted, setIsDisconnectFeedbackSubmitted] = useState(false);
  const [hasRetryRunStarted, setHasRetryRunStarted] = useState(false);
  const [hasRetryRunFinalized, setHasRetryRunFinalized] = useState(false);
  const [hasDisconnectRunStarted, setHasDisconnectRunStarted] = useState(false);
  const [hasDisconnectRunFinalized, setHasDisconnectRunFinalized] = useState(false);
  const [isDisconnectAgentRunning, setIsDisconnectAgentRunning] = useState(false);
  const [isRefreshingDisconnectDetails, setIsRefreshingDisconnectDetails] = useState(false);
  const [hasRefreshedDisconnectDetails, setHasRefreshedDisconnectDetails] = useState(false);
  const [isRefreshingRetryDetails, setIsRefreshingRetryDetails] = useState(false);
  const [hasRefreshedRetryDetails, setHasRefreshedRetryDetails] = useState(false);
  // --- Retry Validation: Confirmation and Trigger ---
  const handleRetryValidation = () => {
    setShowRetryConfirm(true);
  };

  // Centralized: Only set isAgentRunning true on confirmation, false when pipeline actually starts
  const doRetryValidation = () => {
    if (order && !isAgentRunning) {
      setIsRetryFeedbackSubmitted(false);
      setHasRetryRunStarted(true);
      setHasRetryRunFinalized(false);
      setHasRefreshedRetryDetails(false);
      setIsAgentRunning(true);
      resetAllPipelines();
      const msgId = crypto.randomUUID();
      setSessionMsgId(msgId);
      try {
        agent.addMessage({
          id: msgId,
          role: "user",
          content: `Retry validation for ticket ${order.id}`,
        });
        copilotkit.runAgent({ agent });
      } catch (error) {
        console.error("Failed to run agent:", error);
        setIsAgentRunning(false);
      }
    }
    setShowRetryConfirm(false);
  };

  useEffect(() => {
    setIsRetryFeedbackSubmitted(false);
    setIsRetryFeedbackModalOpen(false);
    setRetryFeedbackType(null);
    setRetryFeedbackText("");
    setHasRetryRunStarted(false);
    setHasRetryRunFinalized(false);
    setDisconnectSessionMsgId(null);
    setIsDisconnectFeedbackModalOpen(false);
    setDisconnectFeedbackType(null);
    setDisconnectFeedbackText("");
    setIsDisconnectFeedbackSubmitted(false);
    setHasDisconnectRunStarted(false);
    setHasDisconnectRunFinalized(false);
    setIsDisconnectAgentRunning(false);
    setIsRefreshingDisconnectDetails(false);
    setHasRefreshedDisconnectDetails(false);
    setIsRefreshingRetryDetails(false);
    setHasRefreshedRetryDetails(false);
  }, [order.id]);

  // Store actions for pipeline updates
  const addToolPipeline = useAppStore((s) => s.addToolPipeline);
  const appendToolPipelineStep = useAppStore((s) => s.appendToolPipelineStep);
  const updateToolPipelineStep = useAppStore((s) => s.updateToolPipelineStep);
  const resetAllPipelines = useAppStore((s) => s.resetAllPipelines);
  const toolPipelines = useAppStore((s) => s.toolPipelines);

  // Scope pipeline to this specific ticket so different tickets don't share state
  const pipelineKey = `agent_validation_${order.id}`;
  const retryPipeline = toolPipelines.find((p) => p.toolName === pipelineKey);
  const disconnectPipeline = toolPipelines.find((p) => p.toolName.startsWith("agent_disconnect"));
  const isRetryPipelineSuccessful = useMemo(() => {
    if (!retryPipeline || retryPipeline.steps.length === 0) return false;
    return retryPipeline.steps.every((step) => step.status === "completed");
  }, [retryPipeline]);
  const hasRetryPipelineFailed = useMemo(() => {
    if (!retryPipeline || retryPipeline.steps.length === 0) return false;
    return retryPipeline.steps.some((step) => isFailureStatus(step.status));
  }, [retryPipeline]);
  const isRetryPipelineFinalized = useMemo(() => {
    if (!retryPipeline || retryPipeline.steps.length === 0) return false;
    return retryPipeline.steps.every((step) => isTerminalStatus(step.status));
  }, [retryPipeline]);
  const isDisconnectPipelineFinalized = useMemo(() => {
    if (!disconnectPipeline || disconnectPipeline.steps.length === 0) return false;
    return disconnectPipeline.steps.every((step) => isTerminalStatus(step.status));
  }, [disconnectPipeline]);
  const hasRetryValidationPassed = isSuccessStatus(progress?.validation_status);
  const hasRetryValidationFailed = isFailureStatus(progress?.validation_status);
  const hasRetryValidationOutcome =
    hasRetryValidationPassed ||
    hasRetryValidationFailed ||
    isRetryPipelineSuccessful ||
    hasRetryPipelineFailed ||
    isRetryPipelineFinalized;
  const canCollectRetryFeedback =
    ["exception", "hold"].includes(normalizeStatus(order.status)) &&
    hasRetryRunStarted &&
    hasRetryRunFinalized &&
    hasRefreshedRetryDetails &&
    !isRefreshingRetryDetails &&
    hasRetryValidationOutcome;

  // Retry validation is "in progress" from the moment the user triggers it
  // until feedback can be collected (covers: agent spin-up, step streaming,
  // post-end-node finalization, and ticket details refresh).
  const isRetryStreaming =
    hasRetryRunStarted &&
    (isAgentRunning ||
      !hasRetryRunFinalized ||
      isRefreshingRetryDetails ||
      !hasRefreshedRetryDetails) &&
    !canCollectRetryFeedback;
  const canRestartRetryValidation =
    !isRetryStreaming &&
    !isAgentRunning &&
    (!retryPipeline || hasRetryValidationOutcome || hasRetryRunFinalized);
  const isDisconnectStreaming =
    hasDisconnectRunStarted &&
    (isDisconnectAgentRunning ||
      !hasDisconnectRunFinalized ||
      isRefreshingDisconnectDetails ||
      !hasRefreshedDisconnectDetails);
  const hasDisconnectValidationPassed = isSuccessStatus(disconnectResults?.status);
  const hasDisconnectValidationFailed = isFailureStatus(disconnectResults?.status);
  const isDisconnectReinitiateContext = ["disconnect_exception", "disconnect_pending"].includes(normalizeStatus(order.status));
  const hasDisconnectOutcome =
    hasDisconnectValidationPassed ||
    hasDisconnectValidationFailed ||
    isDisconnectPipelineFinalized ||
    hasDisconnectRunFinalized;
  const canRestartDisconnect =
    !isDisconnectStreaming &&
    !isDisconnectAgentRunning &&
    (hasDisconnectOutcome || hasDisconnectRunFinalized || !disconnectPipeline);
  const canCollectDisconnectFeedback =
    hasDisconnectRunStarted &&
    hasDisconnectRunFinalized &&
    hasRefreshedDisconnectDetails &&
    !isRefreshingDisconnectDetails &&
    hasDisconnectOutcome;

  const handleRequestClose = useCallback(() => {
    if (isRetryStreaming || isDisconnectStreaming) return;
    const shouldRefreshOnClose =
      (hasRetryRunStarted && hasRetryRunFinalized && hasRefreshedRetryDetails) ||
      (hasDisconnectRunStarted && hasDisconnectRunFinalized && hasRefreshedDisconnectDetails);

    if (shouldRefreshOnClose) {
      if (onRefresh) {
        onRefresh();
      } else {
        void queryClient.invalidateQueries({ queryKey: ["approval_queue"] });
        void queryClient.invalidateQueries({ queryKey: ["exception_queue"] });
        void queryClient.invalidateQueries({ queryKey: ["completed_tickets"] });
        void queryClient.invalidateQueries({ queryKey: ["analytic_kpi"] });
        void queryClient.invalidateQueries({ queryKey: ["status_counts"] });
      }
    }
    onClose();
  }, [
    isRetryStreaming,
    isDisconnectStreaming,
    hasRetryRunStarted,
    hasRetryRunFinalized,
    hasRefreshedRetryDetails,
    hasDisconnectRunStarted,
    hasDisconnectRunFinalized,
    hasRefreshedDisconnectDetails,
    onRefresh,
    onClose,
    queryClient,
  ]);

  const openRetryFeedbackModal = useCallback((type: "thumbsUp" | "thumbsDown") => {
    setRetryFeedbackType(type);
    setRetryFeedbackText("");
    setIsRetryFeedbackModalOpen(true);
  }, []);

  const closeRetryFeedbackModal = useCallback(() => {
    if (isSubmittingRetryFeedback) return;
    setIsRetryFeedbackModalOpen(false);
    setRetryFeedbackType(null);
    setRetryFeedbackText("");
  }, [isSubmittingRetryFeedback]);

  const openDisconnectFeedbackModal = useCallback((type: "thumbsUp" | "thumbsDown") => {
    setDisconnectFeedbackType(type);
    setDisconnectFeedbackText("");
    setIsDisconnectFeedbackModalOpen(true);
  }, []);

  const closeDisconnectFeedbackModal = useCallback(() => {
    if (isSubmittingDisconnectFeedback) return;
    setIsDisconnectFeedbackModalOpen(false);
    setDisconnectFeedbackType(null);
    setDisconnectFeedbackText("");
  }, [isSubmittingDisconnectFeedback]);

  const submitRetryFeedback = useCallback(async () => {
    if (!retryFeedbackType) {
      closeRetryFeedbackModal();
      return;
    }

    if (!retryFeedbackText.trim()) {
      ErrorHandler.showWarning("Feedback is required.");
      return;
    }

    setIsSubmittingRetryFeedback(true);
    try {
      const selectedNetwork = getSelectedOrderingSystemFromSession();
      const productLine = getProductLineFromNetwork(selectedNetwork);

      await dashboardAPI.submitFeedback({
        feedback_type: retryFeedbackType === "thumbsUp" ? "like" : "dislike",
        feedback_text: retryFeedbackText.trim(),
        product_line: productLine,
        ticket_id: order.id,
        thread_id: agent.threadId || undefined,
        message_id: sessionMsgId || undefined,
      });

      setIsRetryFeedbackSubmitted(true);
      ErrorHandler.showSuccess("Thanks for your feedback on retry validation.");
      closeRetryFeedbackModal();
    } catch (error) {
      ErrorHandler.handleApiError(error, "Failed to submit retry validation feedback");
    } finally {
      setIsSubmittingRetryFeedback(false);
    }
  }, [retryFeedbackType, td, order.id, retryFeedbackText, sessionMsgId, agent.threadId, closeRetryFeedbackModal]);

  const submitDisconnectFeedback = useCallback(async () => {
    if (!disconnectFeedbackType) {
      closeDisconnectFeedbackModal();
      return;
    }

    if (!disconnectFeedbackText.trim()) {
      ErrorHandler.showWarning("Feedback is required.");
      return;
    }

    setIsSubmittingDisconnectFeedback(true);
    try {
      const selectedNetwork = getSelectedOrderingSystemFromSession();
      const productLine = getProductLineFromNetwork(selectedNetwork);

      await dashboardAPI.submitFeedback({
        feedback_type: disconnectFeedbackType === "thumbsUp" ? "like" : "dislike",
        feedback_text: disconnectFeedbackText.trim(),
        product_line: productLine,
        ticket_id: order.id,
        thread_id: disconnectAgent.threadId || undefined,
        message_id: disconnectSessionMsgId || undefined,
      });

      setIsDisconnectFeedbackSubmitted(true);
      ErrorHandler.showSuccess("Thanks for your feedback on disconnect workflow.");
      closeDisconnectFeedbackModal();
    } catch (error) {
      ErrorHandler.handleApiError(error, "Failed to submit disconnect feedback");
    } finally {
      setIsSubmittingDisconnectFeedback(false);
    }
  }, [disconnectFeedbackType, disconnectFeedbackText, order.id, disconnectAgent.threadId, disconnectSessionMsgId, closeDisconnectFeedbackModal]);
  // ── agent_validation: Pipeline Bridge for step-by-step updates ──
  useRenderToolCall({
    name: "agent_validation_green_qcc",
    available: "enabled",
    parameters: [],
    render: ({ status, result }) => {
      return (
        <ToolCallPipelineBridge
          toolName={pipelineKey}
          status={status}
          result={result}
          addToolPipeline={addToolPipeline}
          updateToolPipelineStep={updateToolPipelineStep}
        />
      );
    },
  });


  // ── Real-time streaming: Subscribe to ag-ui events for progressive pipeline updates ──
  // Uses agent.subscribe() to receive STEP_STARTED, STEP_FINISHED, and STATE_SNAPSHOT
  // events directly from the ag-ui protocol stream — works for both CopilotChat and
  // programmatic agent runs.

  // --- Fetch latest ticket details after retry validation completes ---
  const fetchLatestTicketDetails = useCallback(async () => {
    setIsRefreshingRetryDetails(true);
    try {
      setTicketDetailsError(null);
      const details = await dashboardAPI.getTicketDetails(ticketId);
      setLatestTicketDetails(details);
      // Optionally, call onRefresh if provided to refresh parent data
      if (onRefresh) onRefresh();
    } catch {
      setTicketDetailsError('Failed to fetch the latest ticket details. Please try again.');
    } finally {
      setIsRefreshingRetryDetails(false);
      setHasRefreshedRetryDetails(true);
    }
  }, [ticketId, onRefresh]);

  const fetchLatestDisconnectTicketDetails = useCallback(async () => {
    setIsRefreshingDisconnectDetails(true);
    try {
      setTicketDetailsError(null);
      const details = await dashboardAPI.getTicketDetails(ticketId);
      setLatestTicketDetails(details);
      if (onRefresh) onRefresh();
    } catch {
      setTicketDetailsError('Failed to fetch the latest ticket details. Please try again.');
    } finally {
      setIsRefreshingDisconnectDetails(false);
      setHasRefreshedDisconnectDetails(true);
    }
  }, [ticketId, onRefresh]);

  // --- Update DFOC Info: handle PENDING_DFOC resolution ---
  const handleUpdateDfoc = useCallback(async () => {
    setShowDfocConfirm(false);
    setIsDfocLoading(true);
    setDfocMessage(null);
    try {
      const result = await dashboardAPI.updateDfocInfo({
        ticket_id: order.id,
        dfoc_data: { data: "" },
      });
      if (result?.success !== false) {
        setDfocMessage({ type: "success", message: result?.message || "DFOC information updated successfully. Core validation marked as completed." });
        // Refresh ticket details to reflect updated state
        await fetchLatestTicketDetails();
      } else {
        setDfocMessage({ type: "error", message: result?.error || "Failed to update DFOC information." });
      }
    } catch (error: any) {
      const message = error?.response?.data?.error || error?.message || "Failed to update DFOC information.";
      setDfocMessage({ type: "error", message });
    } finally {
      setIsDfocLoading(false);
      setShowDfocResult(true);
    }
  }, [order.id, fetchLatestTicketDetails]);

  // --- Update Date Validation Override: handle date validation failure resolution ---
  const handleUpdateDateValidationOverride = useCallback(async () => {
    setShowDateOverrideConfirm(false);
    setIsDateOverrideLoading(true);
    setDateOverrideMessage(null);
    try {
      const trimmedReason = dateOverrideReason.trim();
      const payload: { ticket_id: string; reason?: string; new_bsd?: string } = {
        ticket_id: order.id,
      };
      if (trimmedReason) payload.reason = trimmedReason;
      if (dateOverrideNewBsd) payload.new_bsd = dateOverrideNewBsd;
      const result = await dashboardAPI.updateDateValidationOverride(payload);
      if (result?.success !== false) {
        setDateOverrideMessage({ type: "success", message: result?.message || "Date validation overridden successfully. Date validation marked as completed with PASSED status." });
        setDateOverrideReason("");
        setDateOverrideNewBsd("");
        // Refresh ticket details to reflect updated state
        await fetchLatestTicketDetails();
      } else {
        setDateOverrideMessage({ type: "error", message: result?.error || "Failed to override date validation." });
      }
    } catch (error: any) {
      const message = error?.response?.data?.error || error?.message || "Failed to override date validation.";
      setDateOverrideMessage({ type: "error", message });
    } finally {
      setIsDateOverrideLoading(false);
      setShowDateOverrideResult(true);
    }
  }, [order.id, dateOverrideReason, dateOverrideNewBsd, fetchLatestTicketDetails]);

  // --- Update Fusion Override: handle fusion validation failure resolution ---
  const handleUpdateFusionOverride = useCallback(async () => {
    setShowFusionOverrideConfirm(false);
    setIsFusionOverrideLoading(true);
    setFusionOverrideMessage(null);
    try {
      const payload: {
        ticket_id: string;
        first_name?: string;
        last_name?: string;
        email_id?: string;
        phone_number?: string;
        reason?: string;
      } = {
        ticket_id: order.id,
      };
      const trimmedFirstName = fusionOverrideFirstName.trim();
      const trimmedLastName = fusionOverrideLastName.trim();
      const trimmedEmailId = fusionOverrideEmailId.trim();
      const trimmedPhoneNumber = fusionOverridePhoneNumber.trim();
      const trimmedReason = fusionOverrideReason.trim();
      if (trimmedFirstName) payload.first_name = trimmedFirstName;
      if (trimmedLastName) payload.last_name = trimmedLastName;
      if (trimmedEmailId) payload.email_id = trimmedEmailId;
      if (trimmedPhoneNumber) payload.phone_number = trimmedPhoneNumber;
      if (trimmedReason) payload.reason = trimmedReason;
      const result = await dashboardAPI.updateFusionOverride(payload);
      if (result?.success !== false) {
        setFusionOverrideMessage({ type: "success", message: result?.message || "Fusion validation overridden successfully. Fusion marked as completed with PASSED status." });
        setFusionOverrideFirstName("");
        setFusionOverrideLastName("");
        setFusionOverrideEmailId("");
        setFusionOverridePhoneNumber("");
        setFusionOverrideReason("");
        // Refresh ticket details to reflect updated state
        await fetchLatestTicketDetails();
      } else {
        setFusionOverrideMessage({ type: "error", message: result?.error || "Failed to override fusion validation." });
      }
    } catch (error: any) {
      const message = error?.response?.data?.error || error?.message || "Failed to override fusion validation.";
      setFusionOverrideMessage({ type: "error", message });
    } finally {
      setIsFusionOverrideLoading(false);
      setShowFusionOverrideResult(true);
    }
  }, [order.id, fusionOverrideFirstName, fusionOverrideLastName, fusionOverrideEmailId, fusionOverridePhoneNumber, fusionOverrideReason, fetchLatestTicketDetails]);

  // --- Update XLR Override: handle XLR validation failure resolution ---
  const handleUpdateXlrOverride = useCallback(async () => {
    setShowXlrOverrideConfirm(false);
    setIsXlrOverrideLoading(true);
    setXlrOverrideMessage(null);
    try {
      const trimmedStatus = xlrOverrideStatus.trim();
      const trimmedReason = xlrOverrideReason.trim();
      const payload: {
        ticket_id: string;
        reason?: string;
        xlr_status?: string;
        xlr_hybrid?: boolean;
      } = {
        ticket_id: order.id,
        xlr_hybrid: xlrOverrideHybrid,
      };
      if (trimmedStatus) payload.xlr_status = trimmedStatus;
      if (trimmedReason) payload.reason = trimmedReason;
      const result = await dashboardAPI.updateXlrOverride(payload);
      if (result?.success !== false) {
        setXlrOverrideMessage({ type: "success", message: result?.message || "XLR validation overridden successfully. XLR marked as completed with PASSED status." });
        setXlrOverrideStatus("");
        setXlrOverrideHybrid(false);
        setXlrOverrideReason("");
        // Refresh ticket details to reflect updated state
        await fetchLatestTicketDetails();
      } else {
        setXlrOverrideMessage({ type: "error", message: result?.error || "Failed to override XLR validation." });
      }
    } catch (error: any) {
      const message = error?.response?.data?.error || error?.message || "Failed to override XLR validation.";
      setXlrOverrideMessage({ type: "error", message });
    } finally {
      setIsXlrOverrideLoading(false);
      setShowXlrOverrideResult(true);
    }
  }, [order.id, xlrOverrideStatus, xlrOverrideHybrid, xlrOverrideReason, fetchLatestTicketDetails]);

  // --- Update Swift Override: handle Swift validation failure resolution ---
  const handleUpdateSwiftOverride = useCallback(async () => {
    setShowSwiftOverrideConfirm(false);
    setIsSwiftOverrideLoading(true);
    setSwiftOverrideMessage(null);
    try {
      const trimmedReason = swiftOverrideReason.trim();
      const payload: {
        ticket_id: string;
        reason?: string;
        has_parent_product?: boolean;
      } = {
        ticket_id: order.id,
        has_parent_product: swiftOverrideHasParentProduct,
      };
      if (trimmedReason) payload.reason = trimmedReason;
      const result = await dashboardAPI.updateSwiftOverride(payload);
      if (result?.success !== false) {
        setSwiftOverrideMessage({ type: "success", message: result?.message || "Swift validation overridden successfully. Swift marked as completed with PASSED status." });
        setSwiftOverrideHasParentProduct(false);
        setSwiftOverrideReason("");
        // Refresh ticket details to reflect updated state
        await fetchLatestTicketDetails();
      } else {
        setSwiftOverrideMessage({ type: "error", message: result?.error || "Failed to override Swift validation." });
      }
    } catch (error: any) {
      const message = error?.response?.data?.error || error?.message || "Failed to override Swift validation.";
      setSwiftOverrideMessage({ type: "error", message });
    } finally {
      setIsSwiftOverrideLoading(false);
      setShowSwiftOverrideResult(true);
    }
  }, [order.id, swiftOverrideHasParentProduct, swiftOverrideReason, fetchLatestTicketDetails]);

  // --- Update INID Override: handle INID validation failure resolution ---
  const handleUpdateInidOverride = useCallback(async () => {
    setShowInidOverrideConfirm(false);
    setIsInidOverrideLoading(true);
    setInidOverrideMessage(null);
    try {
      const trimmedReason = inidOverrideReason.trim();
      const payload: {
        ticket_id: string;
        reason?: string;
        inid_hybrid?: boolean;
      } = {
        ticket_id: order.id,
        inid_hybrid: inidOverrideHybrid,
      };
      if (trimmedReason) payload.reason = trimmedReason;
      const result = await dashboardAPI.updateInidOverride(payload);
      if (result?.success !== false) {
        setInidOverrideMessage({ type: "success", message: result?.message || "INID validation overridden successfully. INID marked as completed with PASSED status." });
        setInidOverrideHybrid(false);
        setInidOverrideReason("");
        // Refresh ticket details to reflect updated state
        await fetchLatestTicketDetails();
      } else {
        setInidOverrideMessage({ type: "error", message: result?.error || "Failed to override INID validation." });
      }
    } catch (error: any) {
      const message = error?.response?.data?.error || error?.message || "Failed to override INID validation.";
      setInidOverrideMessage({ type: "error", message });
    } finally {
      setIsInidOverrideLoading(false);
      setShowInidOverrideResult(true);
    }
  }, [order.id, inidOverrideHybrid, inidOverrideReason, fetchLatestTicketDetails]);

  React.useEffect(() => {
    // Track the actual order of steps as they appear dynamically from backend events
    const observedStepOrder: { id: string }[] = [];

    // Track which steps have confirmed results from STATE_SNAPSHOT (the single source of truth)
    const confirmedResults = new Map<string, PipelineStepStatus>();
    let validationRunActive = false;

    const sub = agent.subscribe({
      onRunInitialized() {
        // Don't reset here — reset only when an actual validation step starts.
      },

      onStepStartedEvent({ event }) {
        const stepId = mapStepNameToPipelineId(event.stepName);
        if (!stepId) return;

        // Reset pipeline only on the first validation step of a new run
        if (!validationRunActive) {
          validationRunActive = true;
          confirmedResults.clear();
          observedStepOrder.length = 0;
          resetAllPipelines();
        }

        // Track step order dynamically
        if (!observedStepOrder.some(s => s.id === stepId)) {
          observedStepOrder.push({ id: stepId });
        }

        // Ensure pipeline exists
        let pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName === pipelineKey);
        if (!pipeline) {
          addToolPipeline(pipelineKey);
          pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName === pipelineKey);
        }

        // Set agent running to false only when the pipeline is actually started (has steps)
        if (pipeline && pipeline.steps && pipeline.steps.length > 0 && isAgentRunning) {
          setIsAgentRunning(false);
        }

        // If step doesn't exist in pipeline yet, append it dynamically
        const currentStep = pipeline?.steps.find((s) => s.id === stepId);
        if (!currentStep) {
          appendToolPipelineStep(pipelineKey, {
            id: stepId,
            label: generateStepLabel(stepId),
            status: 'processing',
          });
          // Set agent running to false now that we have a step
          if (isAgentRunning) setIsAgentRunning(false);
        } else if (currentStep.status !== 'completed' && currentStep.status !== 'error' && currentStep.status !== 'failed') {
          updateToolPipelineStep(pipelineKey, stepId, 'processing');
        }
      },

      onStepFinishedEvent({ event }) {
        const stepId = mapStepNameToPipelineId(event.stepName);
        if (!stepId) return;

        // Do NOT mark as completed here — each validation node fires STEP_FINISHED
        // twice (two-pass subgraph), and the first fires BEFORE results are available.
        // Only STATE_SNAPSHOT determines the final passed/error status.

        // Advance next step to processing ONLY if current step completed or was skipped (valid by rule)
        // (not if it failed — in that case the pipeline won't continue)
        if (confirmedResults.has(stepId) && (confirmedResults.get(stepId) === 'completed' || confirmedResults.get(stepId) === 'skipped')) {
          const nextStepId = getNextStepId(stepId, observedStepOrder);
          if (nextStepId) {
            const nextStep = useAppStore.getState().toolPipelines
              .find((p) => p.toolName === pipelineKey)?.steps
              .find((s) => s.id === nextStepId);
            if (nextStep && nextStep.status !== 'completed' && nextStep.status !== 'error' && nextStep.status !== 'failed') {
              updateToolPipelineStep(pipelineKey, nextStepId, 'processing');
            }
          }
        }
      },

      onStateSnapshotEvent({ event }) {
        // STATE_SNAPSHOT is the single source of truth for validation results.
        const raw = event.rawEvent;
        if (!raw) return;

        // Check both output and input for validation result fields.
        // Output has the current node's results; input has accumulated results from prior nodes.
        const sources = [raw.data?.output, raw.data?.input, event.snapshot].filter(
          (s) => s && typeof s === 'object'
        );

        for (const source of sources) {
          // Dynamically check all fields in the source for validation results
          for (const field of Object.keys(source)) {
            const sid = mapResultFieldToPipelineId(field, observedStepOrder.map(s => s.id));
            if (!sid) continue;
            // Skip if we already have a confirmed result for this step
            if (confirmedResults.has(sid)) continue;

            const fieldData = source[field];
            if (fieldData?.status) {
              const s = String(fieldData.status).toUpperCase();
              const pipelineStatus: PipelineStepStatus =
                (s === 'PASSED' || s === 'SUCCESS' || s === 'COMPLETED') ? 'completed'
                  : (s === 'SKIPPED' || s === 'SKIP') ? 'skipped'
                    : (s === 'UNKNOWN' || s === 'PENDING') ? 'unknown'
                      : (s === 'ERROR' || s === 'FAILED' || s === 'FAILURE' || s === 'EXCEPTION') ? 'failed'
                        : 'failed';
              confirmedResults.set(sid, pipelineStatus);

              // Build step detail data from the validation result.
              // Only include the step's own result fields — do NOT copy global
              // validation_errors / overall_validation_status / completion_status
              // into individual steps, as those belong to the overall ticket and
              // would incorrectly appear in every step's detail modal.
              const stepData: Record<string, unknown> = { ...fieldData };
              if (source.request_id) stepData.request_id = source.request_id;
              if (source.service_id) stepData.service_id = source.service_id;
              if (source.customer_name) stepData.customer_name = source.customer_name;
              if (source.ban) stepData.ban = source.ban;

              updateToolPipelineStep(pipelineKey, sid, pipelineStatus, {
                data: stepData,
                timestamp: new Date().toISOString(),
              });
            }
          }

          // Update existing steps from nodes_progress / previous_nodes_progress in STATE_SNAPSHOT
          // Never create new steps here — steps are only created by STEP_STARTED events
          const progressSource = source.nodes_progress || source.previous_nodes_progress;
          if (progressSource && typeof progressSource === 'object') {
            const observedIds = observedStepOrder.map(os => os.id);
            for (const [nodeKey, nodeData] of Object.entries(progressSource as Record<string, any>)) {
              // Find which existing observed step this node key matches
              const matchedStepId = findMatchingObservedStep(nodeKey, observedIds);
              if (!matchedStepId || confirmedResults.has(matchedStepId)) continue;
              if (nodeData && nodeData.status) {
                const s = String(nodeData.status).toUpperCase();
                const pipelineStatus: PipelineStepStatus =
                  (s === 'COMPLETED' || s === 'PASSED' || s === 'SUCCESS') ? 'completed'
                    : (s === 'SKIPPED' || s === 'SKIP') ? 'skipped'
                      : (s === 'ERROR' || s === 'FAILED' || s === 'FAILURE' || s === 'EXCEPTION') ? 'failed'
                        : 'waiting';
                if (pipelineStatus !== 'waiting') {
                  confirmedResults.set(matchedStepId, pipelineStatus);
                  updateToolPipelineStep(pipelineKey, matchedStepId, pipelineStatus, {
                    data: nodeData.data || {},
                    timestamp: nodeData.timestamp || new Date().toISOString(),
                  });
                }
              }
            }
          }
        }

        // Direct node-name based status detection:
        // Use the STATE_SNAPSHOT's node name to confirm the step's status
        // from the output data. This handles steps whose result field names
        // don't match their step ID (e.g., opsconsole with ticket_details output).
        const nodeName: string | undefined = raw.name || raw.metadata?.langgraph_node;
        if (nodeName) {
          const snapshotStepId = mapStepNameToPipelineId(nodeName);
          if (snapshotStepId && !confirmedResults.has(snapshotStepId)) {
            const output = raw.data?.output;
            if (output && typeof output === 'object') {
              let detectedStatus: PipelineStepStatus | null = null;

              // 1. Explicit top-level status
              const topStatus = output.status || output.node_status;
              if (topStatus && typeof topStatus === 'string') {
                const s = topStatus.toUpperCase();
                detectedStatus =
                  (s === 'PASSED' || s === 'SUCCESS' || s === 'COMPLETED') ? 'completed'
                    : (s === 'SKIPPED' || s === 'SKIP') ? 'skipped'
                      : (s === 'ERROR' || s === 'FAILED' || s === 'FAILURE' || s === 'EXCEPTION') ? 'failed'
                        : null;
              }

              // 2. Check nested result objects for status (e.g., bsd_validation_result.status)
              if (!detectedStatus) {
                for (const val of Object.values(output)) {
                  if (val && typeof val === 'object' && !Array.isArray(val) && (val as any).status) {
                    const s = String((val as any).status).toUpperCase();
                    detectedStatus =
                      (s === 'PASSED' || s === 'SUCCESS' || s === 'COMPLETED') ? 'completed'
                        : (s === 'SKIPPED' || s === 'SKIP') ? 'skipped'
                          : (s === 'ERROR' || s === 'FAILED' || s === 'FAILURE' || s === 'EXCEPTION') ? 'failed'
                            : null;
                    if (detectedStatus) break;
                  }
                }
              }

              // 3. Error indicators
              if (!detectedStatus) {
                if (output.error || output.error_message || output.extraction_successful === false) {
                  detectedStatus = 'failed';
                }
              }

              // 4. If output has substantive data (not just framework metadata), treat as completed
              if (!detectedStatus) {
                const frameworkKeys = ['messages', 'is_last_step', 'remaining_steps', 'previous_nodes_progress', 'nodes_progress'];
                const meaningfulKeys = Object.keys(output).filter(k => !frameworkKeys.includes(k));
                if (meaningfulKeys.length > 0) {
                  detectedStatus = 'completed';
                }
              }

              if (detectedStatus) {
                confirmedResults.set(snapshotStepId, detectedStatus);
                updateToolPipelineStep(pipelineKey, snapshotStepId, detectedStatus, {
                  data: { ...output },
                  timestamp: new Date().toISOString(),
                });
              }
            }
          }
        }

        // If a validation node just finished successfully (or was skipped/valid), advance the next step to processing
        const stepId = nodeName ? mapStepNameToPipelineId(nodeName) : undefined;
        if (stepId && confirmedResults.has(stepId) && (confirmedResults.get(stepId) === 'completed' || confirmedResults.get(stepId) === 'skipped')) {
          const nextSid = getNextStepId(stepId, observedStepOrder);
          if (nextSid && !confirmedResults.has(nextSid)) {
            updateToolPipelineStep(pipelineKey, nextSid, 'processing');
          }
        }
      },

      onRunFinalized() {
        // Mark run as inactive so the next validation trigger resets the pipeline
        validationRunActive = false;
        setHasRetryRunFinalized(true);
        // Always clear the spinner once the run ends — otherwise a run that
        // produced no recognized steps would leave the UI stuck on "Initializing".
        setIsAgentRunning(false);

        // Clean up any steps still in "processing" state — the run has ended,
        // so these steps will never receive further events.
        const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName === pipelineKey);
        if (pipeline) {
          const hasFailedStep = Array.from(confirmedResults.values()).some((s) => s === 'failed');
          for (const step of pipeline.steps) {
            if (step.status === 'processing') {
              const finalStatus: PipelineStepStatus = hasFailedStep ? 'skipped' : 'failed';
              updateToolPipelineStep(pipelineKey, step.id, finalStatus);
            }
          }
        }

        // Fetch latest ticket details after retry validation completes
        fetchLatestTicketDetails();
      },

      onRunErrorEvent({ event }: { event: any }) {
        // Handle fatal agent stream errors (e.g. INCOMPLETE_STREAM)
        const errorMsg = event.message || 'An unexpected error occurred during the retry validation run.';
        const code = event.code || undefined;
        console.error('[OrderDetailModal] Retry validation RUN_ERROR:', { message: errorMsg, code });

        // Show error toast so the user knows something went wrong
        ErrorHandler.showWarning(
          `Retry validation failed: ${errorMsg}${code ? ` (${code})` : ''}. Please try again.`
        );

        // Mark run as finalized so the UI is no longer "in progress"
        validationRunActive = false;
        setHasRetryRunFinalized(true);
        setIsAgentRunning(false);

        // Mark all processing steps as failed
        const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName === pipelineKey);
        if (pipeline) {
          for (const step of pipeline.steps) {
            if (step.status === 'processing') {
              updateToolPipelineStep(pipelineKey, step.id, 'failed');
            }
          }
        }

        // Fetch latest ticket details so the modal reflects the current state
        fetchLatestTicketDetails();
      },
    });

    return () => sub.unsubscribe();
  }, [agent, addToolPipeline, updateToolPipelineStep, resetAllPipelines, pipelineKey, fetchLatestTicketDetails]);

  React.useEffect(() => {
    let disconnectOuterToolCallId: string | null = null;
    const disconnectInnerToolIds = new Set<string>();
    const disconnectSubGraphStepIds = new Map<string, string>();

    function toolNameToLabel(name: string): string {
      return name
        .replace(/^sdp_/, "")
        .replace(/^run_/, "")
        .replace(/Response$/, " Response")
        .replace(/AgentResponse$/, " Result")
        .split("_")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ")
        .trim();
    }

    const sub = disconnectAgent.subscribe({
      onToolCallStartEvent({ event }) {
        const { toolCallName, toolCallId } = event as any;
        if (!toolCallName || !toolCallId) return;

        if (toolCallName.startsWith("agent_disconnect")) {
          disconnectOuterToolCallId = toolCallId;
          disconnectInnerToolIds.clear();
          disconnectSubGraphStepIds.clear();
          setIsDisconnectFeedbackSubmitted(false);
          setHasRefreshedDisconnectDetails(false);
          setHasDisconnectRunStarted(true);
          setHasDisconnectRunFinalized(false);
          setIsDisconnectAgentRunning(true);
          resetAllPipelines();
          addToolPipeline("agent_disconnect", { emptySteps: true });
          return;
        }

        if (disconnectOuterToolCallId && toolCallName !== "check_status" && !toolCallName.startsWith("agent_validation")) {
          if (disconnectSubGraphStepIds.size === 0) {
            disconnectInnerToolIds.add(toolCallId);
            appendToolPipelineStep("agent_disconnect", {
              id: toolCallId,
              label: toolNameToLabel(toolCallName),
              status: "processing",
            }, { emptySteps: true });
          }
        }
      },

      onToolCallEndEvent({ event }) {
        const { toolCallId } = event as any;
        if (!toolCallId) return;
        if (disconnectInnerToolIds.has(toolCallId)) {
          updateToolPipelineStep("agent_disconnect", toolCallId, "completed");
        }
      },

      onToolCallResultEvent({ event }) {
        const ev = event as any;
        const toolCallId = ev.toolCallId;
        if (!toolCallId) return;

        if (toolCallId === disconnectOuterToolCallId) {
          const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith("agent_disconnect"));
          if (pipeline) {
            for (const step of pipeline.steps) {
              if (step.status === "processing") {
                updateToolPipelineStep("agent_disconnect", step.id, "completed");
              }
            }
          }

          disconnectOuterToolCallId = null;
          disconnectInnerToolIds.clear();
          setIsDisconnectAgentRunning(false);
          return;
        }

        if (disconnectInnerToolIds.has(toolCallId)) {
          let parsedData: Record<string, unknown> | null = null;
          try {
            parsedData = typeof ev.content === "string" ? JSON.parse(ev.content) : ev.content;
          } catch {
            parsedData = null;
          }

          updateToolPipelineStep("agent_disconnect", toolCallId, "completed", {
            data: parsedData,
            timestamp: new Date().toISOString(),
          });
        }
      },

      onStepStartedEvent({ event }) {
        const mappedStepId = mapStepNameToPipelineId(event.stepName);
        if (disconnectOuterToolCallId && mappedStepId && !isFrameworkStep(event.stepName)) {
          const stepId = event.stepName;
          disconnectSubGraphStepIds.set(event.stepName, stepId);

          if (!useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith("agent_disconnect"))) {
            addToolPipeline("agent_disconnect", { emptySteps: true });
          }

          appendToolPipelineStep("agent_disconnect", {
            id: stepId,
            label: toolNameToLabel(event.stepName),
            status: "processing",
          }, { emptySteps: true });

          setIsDisconnectAgentRunning(false);
        }
      },

      onStateSnapshotEvent({ event }) {
        const raw = event.rawEvent;
        if (!raw || !disconnectOuterToolCallId) return;

        const nodeName: string | undefined = raw.name || raw.metadata?.langgraph_node;
        if (nodeName && disconnectSubGraphStepIds.has(nodeName)) {
          const stepId = disconnectSubGraphStepIds.get(nodeName)!;
          const output = raw.data?.output;
          if (output && typeof output === "object" && (output as any).node) {
            const status = String((output as any).status || "").toUpperCase();
            const pipelineStatus: PipelineStepStatus =
              (status === "PASSED" || status === "SUCCESS" || status === "COMPLETED") ? "completed"
                : (status === "FAILED" || status === "ERROR" || status === "EXCEPTION") ? "failed"
                  : "failed";

            const stepData: Record<string, unknown> = { ...(output as Record<string, unknown>) };
            const input = raw.data?.input;
            if (input && typeof input === "object") {
              if ((input as any).ticket_id) stepData.ticket_id = (input as any).ticket_id;
              if ((input as any).ubi_number) stepData.ubi_number = (input as any).ubi_number;
              if ((input as any).request_id && !stepData.request_id) stepData.request_id = (input as any).request_id;
            }

            updateToolPipelineStep("agent_disconnect", stepId, pipelineStatus, {
              data: stepData,
              timestamp: new Date().toISOString(),
            });
          }
        }
      },

      onRunFinalized() {
        setHasDisconnectRunFinalized(true);
        setIsDisconnectAgentRunning(false);
        fetchLatestDisconnectTicketDetails();
      },

      onRunErrorEvent({ event }: { event: any }) {
        // Handle fatal agent stream errors for disconnect flow
        const errorMsg = event.message || 'An unexpected error occurred during the disconnect run.';
        const code = event.code || undefined;
        console.error('[OrderDetailModal] Disconnect RUN_ERROR:', { message: errorMsg, code });

        // Show error toast so the user knows something went wrong
        ErrorHandler.showWarning(
          `Disconnect workflow failed: ${errorMsg}${code ? ` (${code})` : ''}. Please try again.`
        );

        // Mark run as finalized
        setHasDisconnectRunFinalized(true);
        setIsDisconnectAgentRunning(false);

        // Mark all processing steps as failed
        const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_disconnect'));
        if (pipeline) {
          for (const step of pipeline.steps) {
            if (step.status === 'processing') {
              updateToolPipelineStep('agent_disconnect', step.id, 'failed');
            }
          }
        }

        // Fetch latest ticket details
        fetchLatestDisconnectTicketDetails();
      },
    });

    return () => sub.unsubscribe();
  }, [disconnectAgent, addToolPipeline, appendToolPipelineStep, updateToolPipelineStep, resetAllPipelines, fetchLatestDisconnectTicketDetails]);

  React.useEffect(() => {
    let disconnectOuterToolCallId: string | null = null;
    const disconnectInnerToolIds = new Set<string>();
    const disconnectSubGraphStepIds = new Map<string, string>();

    function toolNameToLabel(name: string): string {
      return name
        .replace(/^sdp_/, "")
        .replace(/^run_/, "")
        .replace(/Response$/, " Response")
        .replace(/AgentResponse$/, " Result")
        .split("_")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ")
        .trim();
    }

    const sub = disconnectAgent.subscribe({
      onToolCallStartEvent({ event }) {
        const { toolCallName, toolCallId } = event as any;
        if (!toolCallName || !toolCallId) return;

        if (toolCallName.startsWith("agent_disconnect")) {
          disconnectOuterToolCallId = toolCallId;
          disconnectInnerToolIds.clear();
          disconnectSubGraphStepIds.clear();
          setIsDisconnectFeedbackSubmitted(false);
          setHasRefreshedDisconnectDetails(false);
          setHasDisconnectRunStarted(true);
          setHasDisconnectRunFinalized(false);
          setIsDisconnectAgentRunning(true);
          resetAllPipelines();
          addToolPipeline("agent_disconnect", { emptySteps: true });
          return;
        }

        if (disconnectOuterToolCallId && toolCallName !== "check_status" && !toolCallName.startsWith("agent_validation")) {
          if (disconnectSubGraphStepIds.size === 0) {
            disconnectInnerToolIds.add(toolCallId);
            appendToolPipelineStep("agent_disconnect", {
              id: toolCallId,
              label: toolNameToLabel(toolCallName),
              status: "processing",
            }, { emptySteps: true });
          }
        }
      },

      onToolCallEndEvent({ event }) {
        const { toolCallId } = event as any;
        if (!toolCallId) return;
        if (disconnectInnerToolIds.has(toolCallId)) {
          updateToolPipelineStep("agent_disconnect", toolCallId, "completed");
        }
      },

      onToolCallResultEvent({ event }) {
        const ev = event as any;
        const toolCallId = ev.toolCallId;
        if (!toolCallId) return;

        if (toolCallId === disconnectOuterToolCallId) {
          const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith("agent_disconnect"));
          if (pipeline) {
            for (const step of pipeline.steps) {
              if (step.status === "processing") {
                updateToolPipelineStep("agent_disconnect", step.id, "completed");
              }
            }
          }

          disconnectOuterToolCallId = null;
          disconnectInnerToolIds.clear();
          setIsDisconnectAgentRunning(false);
          return;
        }

        if (disconnectInnerToolIds.has(toolCallId)) {
          let parsedData: Record<string, unknown> | null = null;
          try {
            parsedData = typeof ev.content === "string" ? JSON.parse(ev.content) : ev.content;
          } catch {
            parsedData = null;
          }

          updateToolPipelineStep("agent_disconnect", toolCallId, "completed", {
            data: parsedData,
            timestamp: new Date().toISOString(),
          });
        }
      },

      onStepStartedEvent({ event }) {
        const mappedStepId = mapStepNameToPipelineId(event.stepName);
        if (disconnectOuterToolCallId && mappedStepId && !isFrameworkStep(event.stepName)) {
          const stepId = event.stepName;
          disconnectSubGraphStepIds.set(event.stepName, stepId);

          if (!useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith("agent_disconnect"))) {
            addToolPipeline("agent_disconnect", { emptySteps: true });
          }

          appendToolPipelineStep("agent_disconnect", {
            id: stepId,
            label: toolNameToLabel(event.stepName),
            status: "processing",
          }, { emptySteps: true });

          setIsDisconnectAgentRunning(false);
        }
      },

      onStateSnapshotEvent({ event }) {
        const raw = event.rawEvent;
        if (!raw || !disconnectOuterToolCallId) return;

        const nodeName: string | undefined = raw.name || raw.metadata?.langgraph_node;
        if (nodeName && disconnectSubGraphStepIds.has(nodeName)) {
          const stepId = disconnectSubGraphStepIds.get(nodeName)!;
          const output = raw.data?.output;
          if (output && typeof output === "object" && (output as any).node) {
            const status = String((output as any).status || "").toUpperCase();
            const pipelineStatus: PipelineStepStatus =
              (status === "PASSED" || status === "SUCCESS" || status === "COMPLETED") ? "completed"
                : (status === "FAILED" || status === "ERROR" || status === "EXCEPTION") ? "failed"
                  : "failed";

            const stepData: Record<string, unknown> = { ...(output as Record<string, unknown>) };
            const input = raw.data?.input;
            if (input && typeof input === "object") {
              if ((input as any).ticket_id) stepData.ticket_id = (input as any).ticket_id;
              if ((input as any).ubi_number) stepData.ubi_number = (input as any).ubi_number;
              if ((input as any).request_id && !stepData.request_id) stepData.request_id = (input as any).request_id;
            }

            updateToolPipelineStep("agent_disconnect", stepId, pipelineStatus, {
              data: stepData,
              timestamp: new Date().toISOString(),
            });
          }
        }
      },

      onRunFinalized() {
        setHasDisconnectRunFinalized(true);
        setIsDisconnectAgentRunning(false);
        fetchLatestDisconnectTicketDetails();
      },
    });

    return () => sub.unsubscribe();
  }, [disconnectAgent, addToolPipeline, appendToolPipelineStep, updateToolPipelineStep, resetAllPipelines, fetchLatestDisconnectTicketDetails]);

  // No need for agent state effect for loading; pipeline events control isAgentRunning

  const handleScrubDownload = async (orderId: string) => {
    setScrubMessage(null);
    try {
      const response = await dashboardAPI.downloadScrubTemplate(orderId);
      const contentDisposition = response.headers['content-disposition'] || ''
      let filename = `${orderId}_scrub.csv`
      const utf8Match = contentDisposition.match(/filename\*=(?:UTF-8''|utf-8'')([^;\n]+)/i)
      const standardMatch = contentDisposition.match(/filename="?([^";\n]+)"?/)
      if (utf8Match) {
        filename = decodeURIComponent(utf8Match[1].trim())
      } else if (standardMatch) {
        filename = standardMatch[1].trim()
      }

      const blob = new Blob([response.data])
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
      setScrubMessage({ type: "success", message: `Scrub template for Ticket ID ${orderId} downloaded successfully.` });
    } catch (err) {
      setScrubMessage({ type: "error", message: `Failed to download scrub template for Ticket ID ${orderId}.` });
    }
  };

  const flattenData = (data: Record<string, unknown>, parentKey = "", result: Record<string, unknown> = {}) => {
    Object.entries(data).forEach(([key, value]) => {
      const newKey = parentKey ? `${parentKey}.${key}` : key;

      if (typeof value === "object" && value !== null && !Array.isArray(value)) {
        // Recursively flatten
        flattenData(value as Record<string, unknown>, newKey, result);
      } else {
        result[newKey] = value;
      }
    });

    return result;
  };

  const enrichedTicketData = useMemo<Record<string, unknown>>(() => {
    const baseData: Record<string, unknown> = {
      ...(ticketData || {}),
    };

    const casperCircuitId =
      nodes?.validate_casper?.data?.circuit_id;

    const serviceId = baseData.service_id;
    const circuitId = casperCircuitId;

    if (serviceId) {
      baseData.service_id = serviceId;
    } else if (circuitId) {
      baseData.service_id = circuitId;
    } else {
      delete baseData.service_id;
    }

    return baseData;
  }, [ticketData, nodes]);

  const hasTicketDetails =
    enrichedTicketData &&
    Object.keys(enrichedTicketData).length > 0 &&
    hasAnyDisplayableField(enrichedTicketData);

  const historyEntries = useMemo<TicketHistoryEntry[]>(() => {
    const rawHistory = (td as { history?: unknown })?.history;
    if (!Array.isArray(rawHistory)) return [];
    return rawHistory.filter(isPlainObject) as TicketHistoryEntry[];
  }, [td]);


  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={handleRequestClose}
      />

      <div className="relative w-full max-w-2xl bg-white border-l border-sky-200 overflow-y-auto animate-slide-in shadow-xl">
        {/* Header */}
        <div className="sticky top-0 bg-white/95 backdrop-blur border-b border-sky-200 p-6 z-10">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h2 className="text-xl font-bold text-slate-900 font-mono">{order.id}</h2>
                <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg ${status.bg}`}>
                  <StatusIcon className={`w-3.5 h-3.5 ${status.color}`} />
                  <span className={`text-xs font-medium ${status.color}`}>{statusLabel}</span>
                </div>
              </div>
              <p className="text-sm text-slate-500">{order.customer_name} • {order.customerAccountId}</p>
            </div>
            <button
              onClick={handleRequestClose}
              disabled={isRetryStreaming || isDisconnectStreaming}
              aria-disabled={isRetryStreaming || isDisconnectStreaming}
              title={(isRetryStreaming || isDisconnectStreaming) ? "A workflow is running. Please wait until it completes." : "Close"}
              className={`p-2 rounded-lg transition-colors ${(isRetryStreaming || isDisconnectStreaming) ? "cursor-not-allowed opacity-50" : "hover:bg-sky-100"}`}
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>
          </div>


          {(order.status === "completed") && (
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => handleScrubDownload(order.id)}
                className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors flex items-center gap-2"
              >
                Download Scrub Report
              </button>
            </div>
          )}

          {/* Scrub Download Feedback */}
          {scrubMessage && (
            <div className={`mb-3 mt-2 text-sm rounded px-3 py-2 flex items-center justify-between ${scrubMessage.type === "success" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
              <span>{scrubMessage.message}</span>
              <button
                onClick={() => setScrubMessage(null)}
                className="ml-3 p-1 rounded hover:bg-slate-200 focus:outline-none"
                aria-label="Close message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="p-6 space-y-6">
          {["exception", "hold", "pending_approval", "awaiting_approval"].includes(normalizedDisplayedStatus) && (
            <section className="rounded-xl border border-sky-200 bg-sky-50/60 p-4">
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Unplug className="w-4 h-4" /> Update Ticket Status
              </h3>
              <div className="flex flex-wrap gap-2">
                {["exception", "pending_approval", "awaiting_approval"].includes(normalizedDisplayedStatus) && (
                  <button
                    type="button"
                    onClick={() => setTargetStatus("hold")}
                    disabled={isUpdatingStatus}
                    className="px-4 py-2 text-sm font-medium bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 text-white rounded-lg transition-colors"
                  >
                    Move to On Hold
                  </button>
                )}
                {normalizedDisplayedStatus !== "completed" && (
                  <button
                    type="button"
                    onClick={() => setTargetStatus("completed")}
                    disabled={isUpdatingStatus}
                    className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white rounded-lg transition-colors"
                  >
                    Move to Completed
                  </button>
                )}
                {["exception", "hold", "pending_approval", "awaiting_approval"].includes(normalizedDisplayedStatus) && (
                  <button
                    type="button"
                    onClick={() => setTargetStatus("rejected")}
                    disabled={isUpdatingStatus}
                    className="px-4 py-2 text-sm font-medium bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white rounded-lg transition-colors"
                  >
                    Move to Rejected
                  </button>
                )}
              </div>
              {statusUpdateError && <p className="mt-3 text-sm text-red-700">{statusUpdateError}</p>}
            </section>
          )}
          {targetStatus && (
            <StatusReasonModal
              mode={targetStatus}
              message={`Move ticket ${ticketId} to ${getStatusLabel(targetStatus)}?`}
              onConfirm={confirmStatusUpdate}
              onCancel={() => setTargetStatus(null)}
            />
          )}
          {/* ── Initiate Disconnect Order ── */}
          {(order.status === "pending_approval" || order.status === "awaiting_approval" || order.status === "disconnect_exception" || order.status === "disconnect_pending") && !isDisconnectStreaming && !hasDisconnectRunStarted && (
            <div className="flex gap-2 mt-4">
              <div className="inline-flex" title="This feature will be available shortly.">
                <button
                  type="button"
                  disabled
                  aria-label="This feature will be available shortly."
                  className="px-4 py-2 text-sm font-medium bg-slate-300 text-slate-600 rounded-lg cursor-not-allowed flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {(order.status === "disconnect_exception" || order.status === "disconnect_pending") ? "Re-Initiate Disconnect Order" : "Initiate Disconnect Order"}
                  <span className="ml-1 inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-700">
                    <Clock className="h-3 w-3" />
                    Coming soon
                  </span>
                </button>
              </div>
            </div>
          )}
          {isModalOpen && (order.status === "pending_approval" || order.status === "awaiting_approval" || order.status === "disconnect_exception" || order.status === "disconnect_pending") && (
            <ConfirmationModal
              message={`Are you sure you want to ${(order.status === "disconnect_exception" || order.status === "disconnect_pending") ? "re-initiate disconnect" : "initiate disconnect"} for order ${order.id}?`}
              onConfirm={async () => {
                setDisconnectFeedback(null);
                try {
                  setHasDisconnectRunStarted(true);
                  setHasDisconnectRunFinalized(false);
                  setIsDisconnectAgentRunning(true);
                  setHasRefreshedDisconnectDetails(false);
                  setIsDisconnectFeedbackSubmitted(false);
                  setDisconnectFeedbackType(null);
                  setDisconnectFeedbackText("");
                  setIsDisconnectFeedbackModalOpen(false);
                  resetAllPipelines();
                  const msgId = crypto.randomUUID();
                  setDisconnectSessionMsgId(msgId);
                  disconnectAgent.addMessage({
                    id: msgId,
                    role: "user",
                    content: `agent_disconnect_green_qcc for ticket ${order.id}`,
                  });
                  copilotkit.runAgent({ agent: disconnectAgent });

                  setIsModalOpen(false);
                } catch {
                  setDisconnectFeedback({ type: "error", message: `Failed to initiate disconnect for Order ID ${order.id}.` });
                  setIsModalOpen(false);
                }
              }}
              onCancel={() => setIsModalOpen(false)}
            />
          )}
          {disconnectFeedback && (
            <div className={`mt-3 text-sm rounded px-3 py-2 ${disconnectFeedback.type === "success" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
              {disconnectFeedback.message}
            </div>
          )}
          {hasDisconnectRunStarted && (
            <section>
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Activity className="w-4 h-4" /> Disconnect Order Pipeline
              </h3>
              {disconnectPipeline && disconnectPipeline.steps.length > 0 ? (
                <ValidationPipeline
                  result={null}
                  validationNodes={nodes}
                  steps={disconnectPipeline.steps}
                  pipelineToolName="agent_disconnect"
                />
              ) : isDisconnectStreaming ? (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-center">
                  <div className="flex items-center justify-center gap-2 mb-2">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <p className="text-sm font-medium text-blue-700">Initializing disconnect pipeline...</p>
                  </div>
                  <p className="text-xs text-blue-600">Please wait while disconnect order steps are being set up</p>
                </div>
              ) : null}

              {isDisconnectStreaming && disconnectPipeline && (
                <div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <p className="text-sm font-medium text-blue-700">
                    {isRefreshingDisconnectDetails
                      ? "Refreshing latest ticket details..."
                      : hasDisconnectRunFinalized
                        ? "Finalizing disconnect results..."
                        : "Disconnect workflow in progress. Please don't close this window..."}
                  </p>
                </div>
              )}

              {canRestartDisconnect && (
                <div className="mt-4 flex justify-end">
                  <div className="inline-flex" title="This feature will be available shortly.">
                    <button
                      type="button"
                      disabled
                      aria-label="This feature will be available shortly."
                      className="px-4 py-2 text-sm font-medium bg-slate-300 text-slate-600 rounded-lg cursor-not-allowed inline-flex items-center gap-2"
                    >
                      {isDisconnectReinitiateContext ? "Re-Initiate Disconnect Again" : "Initiate Disconnect Again"}
                      <span className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-700">
                        <Clock className="h-3 w-3" />
                        Coming soon
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {canCollectDisconnectFeedback && (
                <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
                  {isDisconnectFeedbackSubmitted ? (
                    <p className="text-sm font-medium text-emerald-700">Feedback submitted. Thank you.</p>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm text-slate-700">How was the disconnect workflow outcome?</p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openDisconnectFeedbackModal("thumbsUp")}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
                          aria-label="Give thumbs up feedback"
                        >
                          <ThumbsUp className="h-4 w-4" />
                          Helpful
                        </button>
                        <button
                          type="button"
                          onClick={() => openDisconnectFeedbackModal("thumbsDown")}
                          className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 transition hover:bg-red-50"
                          aria-label="Give thumbs down feedback"
                        >
                          <ThumbsDown className="h-4 w-4" />
                          Not Helpful
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
          {/* ── Retry Validation Pipeline ── */}
          {["exception", "hold"].includes(normalizedDisplayedStatus) && (
            <section>
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Activity className="w-4 h-4" /> Retry Validation Pipeline
              </h3>
              {retryPipeline ? (
                <>
                  <ValidationPipeline
                    result={null}
                    validationNodes={nodes}
                    steps={retryPipeline.steps}
                    pipelineToolName="agent_validation"
                  />
                  {canRestartRetryValidation && (
                    <div className="mt-4 flex justify-end">
                      <button
                        onClick={handleRetryValidation}
                        className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                      >
                        Retry Validation Again
                      </button>
                    </div>
                  )}
                </>
              ) : isAgentRunning ? (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-center">
                  <div className="flex items-center justify-center gap-2 mb-2">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <p className="text-sm font-medium text-blue-700">Initializing validation pipeline...</p>
                  </div>
                  <p className="text-xs text-blue-600">Please wait while the validation steps are being set up</p>
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
                  <p className="text-sm text-slate-600 mb-3">
                    This order requires retry validation to resolve the exception.
                  </p>
                  <button
                    onClick={handleRetryValidation}
                    className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                  >
                    Start Retry Validation
                  </button>
                </div>
              )}

              {/* Confirm modal for both initial start and "Retry Again" — rendered
                  at the section level so it works whether or not the pipeline is
                  already shown. */}
              {showRetryConfirm && (
                <ConfirmationModal
                  message={`Are you sure you want to retry validation for ticket ${order.id}?`}
                  onConfirm={doRetryValidation}
                  onCancel={() => setShowRetryConfirm(false)}
                />
              )}

              {isRetryStreaming && retryPipeline && (
                <div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <p className="text-sm font-medium text-blue-700">
                    {isRefreshingRetryDetails
                      ? "Refreshing latest ticket details..."
                      : hasRetryRunFinalized
                        ? "Finalizing validation results..."
                        : "Retry validation in progress. Please don't close this window..."}
                  </p>
                </div>
              )}

              {canCollectRetryFeedback && (<div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
                {isRetryFeedbackSubmitted ? (
                  <p className="text-sm font-medium text-emerald-700">Feedback submitted. Thank you.</p>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-slate-700">How was the retry validation outcome?</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openRetryFeedbackModal("thumbsUp")}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
                        aria-label="Give thumbs up feedback"
                      >
                        <ThumbsUp className="h-4 w-4" />
                        Helpful
                      </button>
                      <button
                        type="button"
                        onClick={() => openRetryFeedbackModal("thumbsDown")}
                        className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 transition hover:bg-red-50"
                        aria-label="Give thumbs down feedback"
                      >
                        <ThumbsDown className="h-4 w-4" />
                        Not Helpful
                      </button>
                    </div>
                  </div>
                )}
              </div>
              )}
            </section>
          )}

          <FeedbackModal
            isOpen={isRetryFeedbackModalOpen}
            feedbackType={retryFeedbackType}
            feedbackText={retryFeedbackText}
            isSubmitting={isSubmittingRetryFeedback}
            ticketId={order.id || undefined}
            onChangeFeedbackText={setRetryFeedbackText}
            onSubmit={submitRetryFeedback}
            onClose={closeRetryFeedbackModal}
          />
          <FeedbackModal
            isOpen={isDisconnectFeedbackModalOpen}
            feedbackType={disconnectFeedbackType}
            feedbackText={disconnectFeedbackText}
            isSubmitting={isSubmittingDisconnectFeedback}
            ticketId={order.id || undefined}
            onChangeFeedbackText={setDisconnectFeedbackText}
            onSubmit={submitDisconnectFeedback}
            onClose={closeDisconnectFeedbackModal}
          />

          {/* ── Ticket Information (from retrieve_ticket) ── */}
          {ticketDetailsError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded">
              {ticketDetailsError}
            </div>
          )}

          <section>
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
              <FileText className="w-4 h-4" /> Ticket Information
            </h3>

            {!hasTicketDetails ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center">
                <FileX className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="text-sm text-slate-500">
                  No ticket details are available
                </p>
              </div>
            ) : (
              <>
                {/* Important fields first */}
                <div className="grid grid-cols-2 gap-3">
                  {TOP_TICKET_FIELDS.filter(({ key }) =>
                    hasDisplayValue(enrichedTicketData[key])
                  ).map(({ key, label, mono }) => (
                    <InfoItem
                      key={key}
                      label={label}
                      value={formatSmartValue(enrichedTicketData[key])}
                      mono={mono}
                      isError={isErrorField(key, enrichedTicketData[key])}
                    />
                  ))}
                </div>

                {/* Dynamic array fields */}
                {getArrayFields(enrichedTicketData).length > 0 && (
                  <div className="mt-4 space-y-3">
                    {getArrayFields(enrichedTicketData).map(([key, value]) => (
                      <div
                        key={key}
                        className="bg-sky-50 border border-sky-200 rounded-lg p-3"
                      >
                        <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
                          {formatFieldLabel(key)}
                        </p>

                        <div className="flex flex-wrap gap-2">
                          {(value as unknown[])
                            .filter((item) => hasDisplayValue(item))
                            .map((item, index) => (
                              <span
                                key={`${key}-${index}`}
                                className="px-2 py-1 text-xs font-medium rounded-md bg-sky-100 text-sky-700 break-all"
                              >
                                {isPlainObject(item)
                                  ? JSON.stringify(item)
                                  : formatSmartValue(item)}
                              </span>
                            ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Primary Contact */}
                {(hasDisplayValue(enrichedTicketData.primary_contact_name) ||
                  hasDisplayValue(enrichedTicketData.primary_contact_email) ||
                  hasDisplayValue(enrichedTicketData.primary_contact_phone)) && (
                    <div className="mt-3 bg-sky-50 border border-sky-200 rounded-xl p-4">
                      <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
                        Primary Contact
                      </p>

                      <div className="space-y-1 text-sm text-slate-700">
                        {hasDisplayValue(enrichedTicketData.primary_contact_name) && (
                          <p className="flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="wrap-break-word">
                              {formatSmartValue(enrichedTicketData.primary_contact_name)}
                            </span>
                          </p>
                        )}

                        {hasDisplayValue(enrichedTicketData.primary_contact_email) && (
                          <p className="flex items-center gap-2">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="break-all">
                              {formatSmartValue(enrichedTicketData.primary_contact_email)}
                            </span>
                          </p>
                        )}

                        {hasDisplayValue(enrichedTicketData.primary_contact_phone) && (
                          <p className="flex items-center gap-2">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>
                              {formatSmartValue(enrichedTicketData.primary_contact_phone)}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                {/* Secondary Contact */}
                {(hasDisplayValue(enrichedTicketData.secondary_contact_name) ||
                  hasDisplayValue(enrichedTicketData.secondary_contact_email) ||
                  hasDisplayValue(enrichedTicketData.secondary_contact_phone)) && (
                    <div className="mt-3 bg-sky-50 border border-sky-200 rounded-xl p-4">
                      <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
                        Secondary Contact
                      </p>

                      <div className="space-y-1 text-sm text-slate-700">
                        {hasDisplayValue(enrichedTicketData.secondary_contact_name) && (
                          <p className="flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="wrap-break-word">
                              {formatSmartValue(enrichedTicketData.secondary_contact_name)}
                            </span>
                          </p>
                        )}

                        {hasDisplayValue(enrichedTicketData.secondary_contact_email) && (
                          <p className="flex items-center gap-2">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="break-all">
                              {formatSmartValue(enrichedTicketData.secondary_contact_email)}
                            </span>
                          </p>
                        )}

                        {hasDisplayValue(enrichedTicketData.secondary_contact_phone) && (
                          <p className="flex items-center gap-2">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>
                              {formatSmartValue(enrichedTicketData.secondary_contact_phone)}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                {/* Dynamic nested object fields */}
                {getObjectFields(enrichedTicketData).length > 0 && (
                  <div className="mt-4 space-y-3">
                    <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
                      Detailed Information
                    </p>

                    {getObjectFields(enrichedTicketData).map(([key, value]) => (
                      <div
                        key={key}
                        className="bg-sky-50 border border-sky-200 rounded-lg p-3"
                      >
                        <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
                          {formatFieldLabel(key)}
                        </p>

                        <div className="grid grid-cols-2 gap-3">
                          {Object.entries(value as Record<string, unknown>)
                            .filter(([, nestedValue]) => hasDisplayValue(nestedValue))
                            .map(([nestedKey, nestedValue]) => (
                              <InfoItem
                                key={`${key}-${nestedKey}`}
                                label={formatFieldLabel(nestedKey)}
                                value={formatSmartValue(nestedValue)}
                                mono={isMonoField(nestedKey)}
                                isError={isErrorField(nestedKey, nestedValue)}

                              />
                            ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Remaining scalar fields */}
                {getRemainingTicketFields(enrichedTicketData).length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
                      Additional Details
                    </p>

                    <div className="grid grid-cols-2 gap-3">
                      {getRemainingTicketFields(enrichedTicketData).map(([key, value]) => (
                        <InfoItem
                          key={key}
                          label={formatFieldLabel(key)}
                          value={formatSmartValue(value)}
                          mono={isMonoField(key)}
                          isError={isErrorField(key, value)}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
              <History className="w-4 h-4" /> History
            </h3>

            {historyEntries.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center">
                <FileX className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="text-sm text-slate-500">No history is available</p>
              </div>
            ) : (
              <div className="space-y-2">
                {historyEntries.map((entry, index) => {
                  const performedBy = formatPerformedBy(entry.performed_by);
                  return (
                    <div
                      key={`${entry.performed_at ?? "entry"}-${index}`}
                      className="bg-sky-50 border border-sky-200 rounded-xl p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-sm font-semibold text-slate-900 wrap-break-word">
                          {entry.action_type || "Ticket updated"}
                        </span>
                        {entry.performed_at && (
                          <span className="text-xs text-slate-500 shrink-0">{entry.performed_at}</span>
                        )}
                      </div>

                      {entry.action && (
                        <p className="mt-1 text-sm text-slate-700 wrap-break-word">{entry.action}</p>
                      )}

                      <div className="mt-2 grid grid-cols-2 gap-3">
                        {hasDisplayValue(entry.reason) && (
                          <InfoItem label="Reason" value={formatSmartValue(entry.reason)} />
                        )}
                        {performedBy && <InfoItem label="Performed By" value={performedBy} />}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── Validation Progress ── */}
          {progress && (
            <section>
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Activity className="w-4 h-4" /> Validation Progress
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <InfoItem label="Workflow Type" value={td?.validation_workflow_type ?? "—"} />
                {progressEntries.map(([key, value]) => {
                  const isStatusField = key === "validation_status";
                  const statusValue = String(value ?? "").toUpperCase();

                  return (
                    <InfoItem
                      key={key}
                      label={key === "validation_status" ? "Overall Status" : formatFieldLabel(key)}
                      value={isStatusField ? undefined : formatSmartValue(value)}
                      mono={!isStatusField && isMonoField(key)}
                    >
                      {isStatusField ? (
                        <span className={`text-sm font-semibold ${statusValue === "FAILED" ? "text-red-600" : statusValue === "PASSED" ? "text-emerald-600" : "text-slate-700"}`}>
                          {formatSmartValue(value)}
                        </span>
                      ) : undefined}
                    </InfoItem>
                  );
                })}
              </div>

              {failedNodes.length > 0 && (
                <div className="mt-3 bg-red-50 border border-red-200 rounded-xl p-3">
                  <p className="text-xs font-semibold text-red-600 uppercase mb-1">Failed Nodes</p>
                  <div className="flex flex-wrap gap-2">
                    {failedNodes.map((n) => (
                      <span key={n} className="px-2 py-1 bg-red-100 text-red-700 text-xs font-medium rounded-md">
                        {formatNodeLabel(n)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ── Validation Nodes Results ── */}
          {Object.keys(nodes).length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Server className="w-4 h-4" /> Validation Nodes
              </h3>
              <div className="space-y-2">
                {Object.entries(nodes)
                  .filter(([key]) => key !== "retrieve_ticket")
                  .map(([nodeKey, nodeRaw]) => {
                    // Defensive: nodeRaw may be unknown, so cast
                    const node = nodeRaw as { status?: string; data?: Record<string, any>; timestamp?: string; updated_by?: string; override_reason?: string };
                    const isFailed = failedNodes.includes(nodeKey) || node.status === "failed";
                    const style = NODE_STATUS_STYLE[isFailed ? "failed" : node.status ?? "pending"] ?? NODE_STATUS_STYLE.pending;
                    const Icon = style.icon;
                    const data = flattenData(node.data ?? {});
                    // Surface node-level override metadata (e.g. from fusion/date overrides)
                    if (hasDisplayValue(node.updated_by)) data.updated_by = node.updated_by;
                    if (hasDisplayValue(node.override_reason)) data.override_reason = node.override_reason;
                    return (
                      <div key={nodeKey} className={`border rounded-xl p-4 ${style.border} ${style.bg}`}>
                        <div className="flex items-start gap-3">
                          <Icon className={`w-5 h-5 mt-0.5 ${style.iconColor}`} />
                          <div className="flex-1">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-900 text-sm">{formatNodeLabel(nodeKey)}</span>
                              <span className="text-xs text-slate-500">
                                {node.timestamp || "—"}
                              </span>
                            </div>
                            {/* Render key data fields */}
                            <NodeDataFields data={data} />
                            {/* Update DFOC button — only shown when Core node status is pending_dfoc */}
                            {nodeKey.toLowerCase().includes("core") &&
                              String(node.status || "").toUpperCase() === "PENDING_DFOC" && (
                                <div className="mt-3 flex justify-end">
                                  <button
                                    onClick={() => setShowDfocConfirm(true)}
                                    disabled={isDfocLoading}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                  >
                                    {isDfocLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Update DFOC
                                  </button>
                                  {showDfocConfirm && (
                                    <ConfirmationModal
                                      message={`Are you sure you want to update DFOC information for ticket ${order.id}?`}
                                      onConfirm={handleUpdateDfoc}
                                      onCancel={() => setShowDfocConfirm(false)}
                                    />
                                  )}
                                  {showDfocResult && dfocMessage && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-96">
                                        <div className="flex items-center gap-2 mb-3">
                                          {dfocMessage.type === "success"
                                            ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                            : <XCircle className="w-5 h-5 text-red-600" />}
                                          <span className={`text-lg font-semibold ${dfocMessage.type === "success" ? "text-emerald-700" : "text-red-700"}`}>
                                            {dfocMessage.type === "success" ? "Success" : "Error"}
                                          </span>
                                        </div>
                                        <p className="text-gray-700 text-sm mb-4">{dfocMessage.message}</p>
                                        <div className="flex justify-end">
                                          <button
                                            onClick={() => { setShowDfocResult(false); setDfocMessage(null); }}
                                            className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                                          >
                                            OK
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            {/* Override Date Validation button — only shown when Dates node status is failed */}
                            {nodeKey.toLowerCase().includes("dates") &&
                              String(node.status || "").toUpperCase() === "FAILED" && (
                                <div className="mt-3 flex justify-end">
                                  <button
                                    onClick={() => setShowDateOverrideConfirm(true)}
                                    disabled={isDateOverrideLoading}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                  >
                                    {isDateOverrideLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Override Date Validation
                                  </button>
                                  {showDateOverrideConfirm && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-[28rem]">
                                        <h3 className="text-lg font-semibold text-slate-900 mb-1">Override Date Validation</h3>
                                        <p className="text-gray-600 text-sm mb-4">Optionally provide a reason and new BSD date to override date validation for ticket {order.id}.</p>
                                        <div className="mb-4">
                                          <label className="block text-sm font-medium text-slate-700 mb-1">New BSD Date</label>
                                          <div className="relative">
                                            <DateInput
                                              value={dateOverrideNewBsd}
                                              onChange={setDateOverrideNewBsd}
                                              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                                            />
                                            <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                          </div>
                                        </div>
                                        <div className="mb-4">
                                          <div className="flex items-center justify-between mb-1">
                                            <label className="block text-sm font-medium text-slate-700">Reason</label>
                                            <span className={`text-xs ${dateOverrideReason.length >= DATE_OVERRIDE_REASON_MAX ? "text-red-500" : "text-slate-400"}`}>
                                              {dateOverrideReason.length}/{DATE_OVERRIDE_REASON_MAX}
                                            </span>
                                          </div>
                                          <textarea
                                            value={dateOverrideReason}
                                            onChange={(event) => setDateOverrideReason(event.target.value.slice(0, DATE_OVERRIDE_REASON_MAX))}
                                            maxLength={DATE_OVERRIDE_REASON_MAX}
                                            rows={3}
                                            placeholder="Enter reason for override (max 100 characters)"
                                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                          />
                                        </div>
                                        <div className="flex justify-end gap-2">
                                          <button
                                            onClick={() => setShowDateOverrideConfirm(false)}
                                            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            onClick={handleUpdateDateValidationOverride}
                                            className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                          >
                                            Confirm Override
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                  {showDateOverrideResult && dateOverrideMessage && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-96">
                                        <div className="flex items-center gap-2 mb-3">
                                          {dateOverrideMessage.type === "success"
                                            ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                            : <XCircle className="w-5 h-5 text-red-600" />}
                                          <span className={`text-lg font-semibold ${dateOverrideMessage.type === "success" ? "text-emerald-700" : "text-red-700"}`}>
                                            {dateOverrideMessage.type === "success" ? "Success" : "Error"}
                                          </span>
                                        </div>
                                        <p className="text-gray-700 text-sm mb-4">{dateOverrideMessage.message}</p>
                                        <div className="flex justify-end">
                                          <button
                                            onClick={() => { setShowDateOverrideResult(false); setDateOverrideMessage(null); }}
                                            className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                                          >
                                            OK
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            {/* Override Fusion button — only shown when Fusion node status is failed */}
                            {nodeKey.toLowerCase().includes("fusion") &&
                              String(node.status || "").toUpperCase() === "FAILED" && (
                                <div className="mt-3 flex justify-end">
                                  <button
                                    onClick={() => setShowFusionOverrideConfirm(true)}
                                    disabled={isFusionOverrideLoading}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                  >
                                    {isFusionOverrideLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Override Fusion
                                  </button>
                                  {showFusionOverrideConfirm && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-[28rem]">
                                        <h3 className="text-lg font-semibold text-slate-900 mb-1">Override Fusion</h3>
                                        <p className="text-gray-600 text-sm mb-4">Optionally provide customer details and a reason to override fusion validation for ticket {order.id}.</p>
                                        <div className="grid grid-cols-2 gap-3 mb-4">
                                          <div>
                                            <label className="block text-sm font-medium text-slate-700 mb-1">First Name</label>
                                            <input
                                              type="text"
                                              value={fusionOverrideFirstName}
                                              onChange={(e) => setFusionOverrideFirstName(e.target.value)}
                                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-sm font-medium text-slate-700 mb-1">Last Name</label>
                                            <input
                                              type="text"
                                              value={fusionOverrideLastName}
                                              onChange={(e) => setFusionOverrideLastName(e.target.value)}
                                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                            />
                                          </div>
                                        </div>
                                        <div className="mb-4">
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Email ID</label>
                                          <input
                                            type="email"
                                            value={fusionOverrideEmailId}
                                            onChange={(e) => setFusionOverrideEmailId(e.target.value)}
                                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                          />
                                        </div>
                                        <div className="mb-4">
                                          <label className="block text-sm font-medium text-slate-700 mb-1">Phone Number</label>
                                          <input
                                            type="tel"
                                            value={fusionOverridePhoneNumber}
                                            onChange={(e) => setFusionOverridePhoneNumber(e.target.value)}
                                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                          />
                                        </div>
                                        <div className="mb-4">
                                          <div className="flex items-center justify-between mb-1">
                                            <label className="block text-sm font-medium text-slate-700">
                                              Reason
                                            </label>
                                            <span className={`text-xs ${fusionOverrideReason.length >= FUSION_OVERRIDE_REASON_MAX ? "text-red-500" : "text-slate-400"}`}>
                                              {fusionOverrideReason.length}/{FUSION_OVERRIDE_REASON_MAX}
                                            </span>
                                          </div>
                                          <textarea
                                            value={fusionOverrideReason}
                                            onChange={(e) => setFusionOverrideReason(e.target.value.slice(0, FUSION_OVERRIDE_REASON_MAX))}
                                            maxLength={FUSION_OVERRIDE_REASON_MAX}
                                            rows={3}
                                            placeholder="Enter reason for override (max 100 characters)"
                                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                          />
                                        </div>
                                        <div className="flex justify-end gap-2">
                                          <button
                                            onClick={() => setShowFusionOverrideConfirm(false)}
                                            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            onClick={handleUpdateFusionOverride}
                                            className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                          >
                                            Confirm Override
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                  {showFusionOverrideResult && fusionOverrideMessage && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-96">
                                        <div className="flex items-center gap-2 mb-3">
                                          {fusionOverrideMessage.type === "success"
                                            ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                            : <XCircle className="w-5 h-5 text-red-600" />}
                                          <span className={`text-lg font-semibold ${fusionOverrideMessage.type === "success" ? "text-emerald-700" : "text-red-700"}`}>
                                            {fusionOverrideMessage.type === "success" ? "Success" : "Error"}
                                          </span>
                                        </div>
                                        <p className="text-gray-700 text-sm mb-4">{fusionOverrideMessage.message}</p>
                                        <div className="flex justify-end">
                                          <button
                                            onClick={() => { setShowFusionOverrideResult(false); setFusionOverrideMessage(null); }}
                                            className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                                          >
                                            OK
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            {/* Override Swift button — only shown when Swift node status is failed */}
                            {nodeKey.toLowerCase().includes("swift") &&
                              String(node.status || "").toUpperCase() === "FAILED" && (
                                <div className="mt-3 flex justify-end">
                                  <button
                                    onClick={() => setShowSwiftOverrideConfirm(true)}
                                    disabled={isSwiftOverrideLoading}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                  >
                                    {isSwiftOverrideLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Override Swift
                                  </button>
                                  {showSwiftOverrideConfirm && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-[28rem]">
                                        <h3 className="text-lg font-semibold text-slate-900 mb-1">Override Swift</h3>
                                        <p className="text-gray-600 text-sm mb-4">Optionally provide a reason to override Swift validation for ticket {order.id}.</p>
                                        <div className="mb-4">
                                          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                                            <input
                                              type="checkbox"
                                              checked={swiftOverrideHasParentProduct}
                                              onChange={(e) => setSwiftOverrideHasParentProduct(e.target.checked)}
                                              className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                            />
                                            Has Parent Product
                                          </label>
                                        </div>
                                        <div className="mb-4">
                                          <div className="flex items-center justify-between mb-1">
                                            <label className="block text-sm font-medium text-slate-700">
                                              Reason
                                            </label>
                                            <span className={`text-xs ${swiftOverrideReason.length >= SWIFT_OVERRIDE_REASON_MAX ? "text-red-500" : "text-slate-400"}`}>
                                              {swiftOverrideReason.length}/{SWIFT_OVERRIDE_REASON_MAX}
                                            </span>
                                          </div>
                                          <textarea
                                            value={swiftOverrideReason}
                                            onChange={(e) => setSwiftOverrideReason(e.target.value.slice(0, SWIFT_OVERRIDE_REASON_MAX))}
                                            maxLength={SWIFT_OVERRIDE_REASON_MAX}
                                            rows={3}
                                            placeholder="Enter reason for override (max 100 characters)"
                                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                          />
                                        </div>
                                        <div className="flex justify-end gap-2">
                                          <button
                                            onClick={() => setShowSwiftOverrideConfirm(false)}
                                            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            onClick={handleUpdateSwiftOverride}
                                            className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                          >
                                            Confirm Override
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                  {showSwiftOverrideResult && swiftOverrideMessage && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-96">
                                        <div className="flex items-center gap-2 mb-3">
                                          {swiftOverrideMessage.type === "success"
                                            ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                            : <XCircle className="w-5 h-5 text-red-600" />}
                                          <span className={`text-lg font-semibold ${swiftOverrideMessage.type === "success" ? "text-emerald-700" : "text-red-700"}`}>
                                            {swiftOverrideMessage.type === "success" ? "Success" : "Error"}
                                          </span>
                                        </div>
                                        <p className="text-gray-700 text-sm mb-4">{swiftOverrideMessage.message}</p>
                                        <div className="flex justify-end">
                                          <button
                                            onClick={() => { setShowSwiftOverrideResult(false); setSwiftOverrideMessage(null); }}
                                            className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                                          >
                                            OK
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            {/* Override XLR button — only shown when XLR node status is failed */}
                            {nodeKey.toLowerCase().includes("xlr") &&
                              String(node.status || "").toUpperCase() === "FAILED" && (
                                <div className="mt-3 flex justify-end">
                                  <button
                                    onClick={() => setShowXlrOverrideConfirm(true)}
                                    disabled={isXlrOverrideLoading}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                  >
                                    {isXlrOverrideLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Override XLR
                                  </button>
                                  {showXlrOverrideConfirm && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-[28rem]">
                                        <h3 className="text-lg font-semibold text-slate-900 mb-1">Override XLR</h3>
                                        <p className="text-gray-600 text-sm mb-4">Optionally provide details and a reason to override XLR validation for ticket {order.id}.</p>
                                        <div className="mb-4">
                                          <label className="block text-sm font-medium text-slate-700 mb-1">XLR Status</label>
                                          <input
                                            type="text"
                                            value={xlrOverrideStatus}
                                            onChange={(e) => setXlrOverrideStatus(e.target.value)}
                                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                          />
                                        </div>
                                        <div className="mb-4">
                                          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                                            <input
                                              type="checkbox"
                                              checked={xlrOverrideHybrid}
                                              onChange={(e) => setXlrOverrideHybrid(e.target.checked)}
                                              className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                            />
                                            XLR Hybrid
                                          </label>
                                        </div>
                                        <div className="mb-4">
                                          <div className="flex items-center justify-between mb-1">
                                            <label className="block text-sm font-medium text-slate-700">
                                              Reason
                                            </label>
                                            <span className={`text-xs ${xlrOverrideReason.length >= XLR_OVERRIDE_REASON_MAX ? "text-red-500" : "text-slate-400"}`}>
                                              {xlrOverrideReason.length}/{XLR_OVERRIDE_REASON_MAX}
                                            </span>
                                          </div>
                                          <textarea
                                            value={xlrOverrideReason}
                                            onChange={(e) => setXlrOverrideReason(e.target.value.slice(0, XLR_OVERRIDE_REASON_MAX))}
                                            maxLength={XLR_OVERRIDE_REASON_MAX}
                                            rows={3}
                                            placeholder="Enter reason for override (max 100 characters)"
                                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                          />
                                        </div>
                                        <div className="flex justify-end gap-2">
                                          <button
                                            onClick={() => setShowXlrOverrideConfirm(false)}
                                            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            onClick={handleUpdateXlrOverride}
                                            className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                          >
                                            Confirm Override
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                  {showXlrOverrideResult && xlrOverrideMessage && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-96">
                                        <div className="flex items-center gap-2 mb-3">
                                          {xlrOverrideMessage.type === "success"
                                            ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                            : <XCircle className="w-5 h-5 text-red-600" />}
                                          <span className={`text-lg font-semibold ${xlrOverrideMessage.type === "success" ? "text-emerald-700" : "text-red-700"}`}>
                                            {xlrOverrideMessage.type === "success" ? "Success" : "Error"}
                                          </span>
                                        </div>
                                        <p className="text-gray-700 text-sm mb-4">{xlrOverrideMessage.message}</p>
                                        <div className="flex justify-end">
                                          <button
                                            onClick={() => { setShowXlrOverrideResult(false); setXlrOverrideMessage(null); }}
                                            className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                                          >
                                            OK
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            {/* Override INID button — only shown when INID node status is failed */}
                            {nodeKey.toLowerCase().includes("inid") &&
                              String(node.status || "").toUpperCase() === "FAILED" && (
                                <div className="mt-3 flex justify-end">
                                  <button
                                    onClick={() => setShowInidOverrideConfirm(true)}
                                    disabled={isInidOverrideLoading}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                  >
                                    {isInidOverrideLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Override INID
                                  </button>
                                  {showInidOverrideConfirm && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-[28rem]">
                                        <h3 className="text-lg font-semibold text-slate-900 mb-1">Override INID</h3>
                                        <p className="text-gray-600 text-sm mb-4">Optionally provide details and a reason to override INID validation for ticket {order.id}.</p>
                                        <div className="mb-4">
                                          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                                            <input
                                              type="checkbox"
                                              checked={inidOverrideHybrid}
                                              onChange={(e) => setInidOverrideHybrid(e.target.checked)}
                                              className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                            />
                                            INID Hybrid
                                          </label>
                                        </div>
                                        <div className="mb-4">
                                          <div className="flex items-center justify-between mb-1">
                                            <label className="block text-sm font-medium text-slate-700">
                                              Reason
                                            </label>
                                            <span className={`text-xs ${inidOverrideReason.length >= INID_OVERRIDE_REASON_MAX ? "text-red-500" : "text-slate-400"}`}>
                                              {inidOverrideReason.length}/{INID_OVERRIDE_REASON_MAX}
                                            </span>
                                          </div>
                                          <textarea
                                            value={inidOverrideReason}
                                            onChange={(e) => setInidOverrideReason(e.target.value.slice(0, INID_OVERRIDE_REASON_MAX))}
                                            maxLength={INID_OVERRIDE_REASON_MAX}
                                            rows={3}
                                            placeholder="Enter reason for override (max 100 characters)"
                                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                          />
                                        </div>
                                        <div className="flex justify-end gap-2">
                                          <button
                                            onClick={() => setShowInidOverrideConfirm(false)}
                                            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            onClick={handleUpdateInidOverride}
                                            className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                          >
                                            Confirm Override
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                  {showInidOverrideResult && inidOverrideMessage && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-96">
                                        <div className="flex items-center gap-2 mb-3">
                                          {inidOverrideMessage.type === "success"
                                            ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                            : <XCircle className="w-5 h-5 text-red-600" />}
                                          <span className={`text-lg font-semibold ${inidOverrideMessage.type === "success" ? "text-emerald-700" : "text-red-700"}`}>
                                            {inidOverrideMessage.type === "success" ? "Success" : "Error"}
                                          </span>
                                        </div>
                                        <p className="text-gray-700 text-sm mb-4">{inidOverrideMessage.message}</p>
                                        <div className="flex justify-end">
                                          <button
                                            onClick={() => { setShowInidOverrideResult(false); setInidOverrideMessage(null); }}
                                            className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                                          >
                                            OK
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>
          )}

          {/* ── Validation Nodes Results ── */}
          {nodes_progress && Object.keys(nodes_progress).length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Unplug className="w-4 h-4" /> Disconnect Execution
              </h3>
              <div className="space-y-2">
                {Object.entries(nodes_progress)
                  .filter(([key]) => key !== "retrieve_ticket")
                  .map(([nodeKey, nodeRaw]) => {
                    // Defensive: nodeRaw may be unknown, so cast
                    const node = nodeRaw as { status?: string; data?: Record<string, any>; timestamp?: string; updated_by?: string; override_reason?: string };
                    const isFailed = failedNodes.includes(nodeKey) || node.status === "failed" || node.status === "exception";
                    const style = NODE_STATUS_STYLE[isFailed ? "failed" : node.status ?? "pending"] ?? NODE_STATUS_STYLE.pending;
                    const Icon = style.icon;
                    const data = flattenData(node.data ?? {});
                    // Surface node-level override metadata (e.g. from fusion/date overrides)
                    if (hasDisplayValue(node.updated_by)) data.updated_by = node.updated_by;
                    if (hasDisplayValue(node.override_reason)) data.override_reason = node.override_reason;
                    return (
                      <div key={nodeKey} className={`border rounded-xl p-4 ${style.border} ${style.bg}`}>
                        <div className="flex items-start gap-3">
                          <Icon className={`w-5 h-5 mt-0.5 ${style.iconColor}`} />
                          <div className="flex-1">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-900 text-sm">{formatNodeLabel(nodeKey)}</span>
                              <span className="text-xs text-slate-500">
                                {node.timestamp || "—"}
                              </span>
                            </div>
                            {/* Render key data fields */}
                            <NodeDataFields data={data} />
                            {/* Update DFOC button — only shown when Core node status is pending_dfoc */}
                            {nodeKey.toLowerCase().includes("core") &&
                              String(node.status || "").toUpperCase() === "PENDING_DFOC" && (
                                <div className="mt-3 flex justify-end">
                                  <button
                                    onClick={() => setShowDfocConfirm(true)}
                                    disabled={isDfocLoading}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                                  >
                                    {isDfocLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Update DFOC
                                  </button>
                                  {showDfocConfirm && (
                                    <ConfirmationModal
                                      message={`Are you sure you want to update DFOC information for ticket ${order.id}?`}
                                      onConfirm={handleUpdateDfoc}
                                      onCancel={() => setShowDfocConfirm(false)}
                                    />
                                  )}
                                  {showDfocResult && dfocMessage && (
                                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
                                      <div className="bg-white rounded-lg shadow-lg p-6 w-96">
                                        <div className="flex items-center gap-2 mb-3">
                                          {dfocMessage.type === "success"
                                            ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                            : <XCircle className="w-5 h-5 text-red-600" />}
                                          <span className={`text-lg font-semibold ${dfocMessage.type === "success" ? "text-emerald-700" : "text-red-700"}`}>
                                            {dfocMessage.type === "success" ? "Success" : "Error"}
                                          </span>
                                        </div>
                                        <p className="text-gray-700 text-sm mb-4">{dfocMessage.message}</p>
                                        <div className="flex justify-end">
                                          <button
                                            onClick={() => { setShowDfocResult(false); setDfocMessage(null); }}
                                            className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                                          >
                                            OK
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>
          )}

          {/* ── Disconnect Details (for completed tickets) ── */}
          {/* {disconnectDetails && (
            <section>
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Unplug className="w-4 h-4" /> Disconnect Execution
              </h3>
              <div className={`border rounded-xl p-4 ${disconnectDetails.completion_status === "success"
                ? "border-emerald-200 bg-emerald-50"
                : disconnectDetails.completion_status === "failed"
                  ? "border-red-200 bg-red-50"
                  : "border-slate-200 bg-slate-50"
                }`}>
                <div className="flex items-start gap-3">
                  <PackageCheck className={`w-5 h-5 mt-0.5 ${disconnectDetails.completion_status === "success" ? "text-emerald-600" : "text-red-600"
                    }`} />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className={`text-sm font-semibold ${disconnectDetails.completion_status === "success" ? "text-emerald-700" : "text-red-700"
                        }`}>
                        {disconnectResults?.status === "SUCCESS" ? "Disconnect Order Creation Successful" : "Disconnect " + (disconnectResults?.status ?? "Unknown")}
                      </span>
                      <span className="text-xs text-slate-500">
                        {disconnectDetails.timestamp ? new Date(disconnectDetails.timestamp).toLocaleString() : "—"}
                      </span>
                    </div>
                    {disconnectResults?.message && (
                      <p className="text-sm text-slate-700 mt-1">{disconnectResults.message}</p>
                    )}
                    {disconnectResults?.details && (
                      <p className="text-xs text-slate-600 mt-1 bg-white/60 rounded p-2">{disconnectResults.details}</p>
                    )}
                  </div>
                </div>

                
                {ticketData && (str(ticketData.primary_contact_name) !== "—" || str(ticketData.primary_contact_email) !== "—") && (
                  <div className={`text-sm font-semibold text-emerald-700 --mt-4 flex items-center gap-2`}>
                    <Bell className="w-4 h-4 inline-block mr-2" /> Email notification has been successfully sent to <strong>{ticketData.primary_contact_name} ({ticketData.primary_contact_email})</strong>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 mt-3">
                <InfoItem label="Order ID" value={disconnectResults?.request_id ?? "—"} mono />
                <InfoItem label="UBI ID" value={disconnectResults?.ubi_id ?? "—"} mono />
                <InfoItem label="Agent" value={disconnectDetails.agent ?? "—"} />
                <InfoItem label="Completion Status">
                  <span className={`text-sm font-semibold ${disconnectDetails.completion_status === "success" ? "text-emerald-600" : "text-red-600"
                    }`}>
                    {(disconnectDetails.completion_status ?? "—").toUpperCase()}
                  </span>
                </InfoItem>
                <InfoItem label="Source Portal" value={disconnectDetails.source_portal_id ?? "—"} />
                <InfoItem label="Search By" value={disconnectResults?.search_by ?? "—"} />
              </div>
            </section>
          )} */}


          {/* ── Fallback: Original validations (from queue data, no ticket details) ── */}
          {!td && (order.validations?.length || 0) > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Server className="w-4 h-4" /> System Validations
              </h3>
              <div className="space-y-2">
                {order.validations.map((v, i) => {
                  const cfg = NODE_STATUS_STYLE[v.status === "pass" ? "completed" : v.status === "fail" ? "failed" : "pending"];
                  const Icon = cfg.icon;
                  return (
                    <div key={i} className={`border rounded-xl p-4 ${cfg.border} ${cfg.bg}`}>
                      <div className="flex items-start gap-3">
                        <Icon className={`w-5 h-5 mt-0.5 ${cfg.iconColor}`} />
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-900 text-sm">{v.system}</span>
                            <span className="text-xs text-slate-500">{v.timestamp}</span>
                          </div>
                          <p className="text-sm text-slate-600 mt-1">{v.message}</p>
                          {v.details && <p className="text-xs text-slate-500 mt-1 bg-white/60 rounded p-2">{v.details}</p>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* ── Disconnect Progress Details ── */}
          {disconnectDetailEntries.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Hash className="w-4 h-4" /> Disconnect Progress Details
              </h3>
              <div className="grid grid-cols-2 gap-3">
                {disconnectDetailEntries.map(([key, value]) => {
                  const isStatusField = ["status", "completion_status", "disconnect_current_node_status"].includes(key);
                  const normalizedStatus = String(value ?? "").toUpperCase();

                  return (
                    <InfoItem
                      key={key}
                      label={formatFieldLabel(key)}
                      value={isStatusField ? undefined : formatSmartValue(value)}
                      mono={!isStatusField && isMonoField(key)}
                      isError={isErrorField(key, value)}
                    >
                      {isStatusField ? (
                        <span className={`text-sm font-semibold ${normalizedStatus === "FAILED" || normalizedStatus === "ERROR" || normalizedStatus === "EXCEPTION" ? "text-red-600" : normalizedStatus === "PASSED" || normalizedStatus === "SUCCESS" || normalizedStatus === "COMPLETED" ? "text-emerald-600" : "text-slate-700"}`}>
                          {formatSmartValue(value)}
                        </span>
                      ) : undefined}
                    </InfoItem>
                  );
                })}
              </div>
            </section>
          )}

          {/* ── Location ── */}
          {order.location && (
            <section>
              <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                <MapPin className="w-4 h-4" /> Location
              </h3>
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-3">
                <div>
                  <p className="text-xs text-slate-500 mb-1">A-End</p>
                  <p className="text-sm text-slate-900">{order.location.aEnd || "—"}</p>
                </div>
                <div className="border-t border-sky-200" />
                <div>
                  <p className="text-xs text-slate-500 mb-1">Z-End</p>
                  <p className="text-sm text-slate-900">{order.location.zEnd || "—"}</p>
                </div>
              </div>
            </section>
          )}

          {/* ── Assignment ── */}
          <section>
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
              <User className="w-4 h-4" /> Assignment
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg p-3 min-w-0 border bg-sky-50 border-sky-200">
                <p className="text-xs mb-1 text-slate-500">Current Assignee</p>
                <div className="flex items-center gap-2">
                  <p className="text-sm text-slate-900 flex-1">
                    {!isUnassignedValue(currentAssignee) ? resolveAssigneeLabel(currentAssignee) : "Unassigned"}
                  </p>
                  {!isUnassignedValue(currentAssignee) && (
                    <button
                      onClick={handleRelease}
                      disabled={isAssigning}
                      className="px-2 py-1.5 text-xs font-semibold text-red-600 border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-50"
                    >
                      Release
                    </button>
                  )}
                </div>
                <div className="mt-3">
                  <p className="text-xs mb-1 text-slate-500">Assign To</p>
                  <select
                    value=""
                    onChange={(e) => requestAssignment(e.target.value)}
                    disabled={isAssigning}
                    aria-label="Assign ticket to user"
                    className="w-full px-2 py-1.5 text-sm border border-sky-200 rounded-md bg-white text-slate-900 focus:outline-none focus:border-sky-500 disabled:opacity-50"
                  >
                    <option value="">
                      {isLoadingAssignableUsers ? "Loading users…" : assignableUsersError ? "Unable to load users" : "Select user…"}
                    </option>
                    {assignableUsers.map((user) => (
                      <option
                        key={user.id}
                        value={user.id}
                        disabled={user.id.trim().toLowerCase() === currentAssignee.trim().toLowerCase()}
                      >
                        {user.name}
                      </option>
                    ))}
                  </select>
                </div>
                {assignError && <p className="text-xs text-red-600 mt-1">{assignError}</p>}
              </div>
              <InfoItem label="Team" value={ticketData?.queue_name ? ticketData.queue_name : "—"} />
            </div>
          </section>

          {/* ── Notes & Activity ── */}
          <section>
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-2">
              <MessageSquare className="w-4 h-4" /> Notes & Activity
            </h3>

            {/* Display ticket notes from enrichedTicketData */}
            {hasDisplayValue(enrichedTicketData.notes) && (
              <div className="mb-4 bg-sky-50 border border-sky-200 rounded-xl p-4">
                <p className="text-sm text-slate-700 whitespace-pre-wrap wrap-break-word">{formatSmartValue(enrichedTicketData.notes)}</p>
              </div>
            )}

            {(order.notes?.length || 0) === 0 && !hasDisplayValue(enrichedTicketData.notes) ? (
              <p className="text-sm text-slate-500">No notes yet</p>
            ) : (
              <div className="space-y-3">
                {order.notes && order.notes.map((note) => (
                  <div key={note.id} className="bg-sky-50 border border-sky-200 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                      {note.type === "ai" && <Zap className="w-3.5 h-3.5 text-blue-600" />}
                      {note.type === "system" && <Server className="w-3.5 h-3.5 text-slate-500" />}
                      {note.type === "manual" && <User className="w-3.5 h-3.5 text-green-600" />}
                      <span className="text-sm font-medium text-slate-900">{note.author}</span>
                      <span className="text-xs text-slate-500">{note.timestamp}</span>
                    </div>
                    <p className="text-sm text-slate-600">{note.content}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
      {releaseConfirmOpen && (
        <ConfirmationModal
          message={`Release ticket ${ticketId}?`}
          requireReason
          reason={releaseReason}
          onReasonChange={setReleaseReason}
          confirmLabel="Release Ticket"
          onConfirm={confirmRelease}
          onCancel={() => setReleaseConfirmOpen(false)}
        />
      )}
      {assignmentConfirmation && (
        <ConfirmationModal
          message={(
            <div className="space-y-3">
              <p className="text-base font-semibold text-slate-900">Reassign Ticket</p>
              <p className="text-sm text-slate-500">Ticket {ticketId}</p>
              <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 rounded-lg border border-sky-100 bg-sky-50 p-3 text-sm">
                <span className="font-medium text-slate-500">From</span>
                <span className="font-semibold text-slate-800">{!isUnassignedValue(assignmentConfirmation.previousAssignee) ? resolveAssigneeLabel(assignmentConfirmation.previousAssignee) : "Unassigned"}</span>
                <span className="font-medium text-slate-500">To</span>
                <span className="font-semibold text-sky-700">{assignmentConfirmation.user.name}</span>
                {assignmentConfirmation.user.email && <><span className="font-medium text-slate-500">Email</span><span className="text-slate-700">{assignmentConfirmation.user.email}</span></>}
              </div>
            </div>
          )}
          confirmLabel="Assign Ticket"
          onConfirm={confirmAssignment}
          onCancel={() => setAssignmentConfirmation(null)}
        />
      )}
    </div>
  );
}

function str(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "—";
  const s = String(value).trim();
  return s === "" ? "—" : s;
}

function InfoItem({
  label,
  value,
  mono,
  children,
  isError,
}: {
  label: string;
  value?: string;
  mono?: boolean;
  badge?: boolean;
  children?: React.ReactNode;
  isError?: boolean;
}) {
  return (
    <div className={`rounded-lg p-3 min-w-0 border ${isError ? "bg-red-50 border-red-200" : "bg-sky-50 border-sky-200"}`}>
      <p className={`text-xs mb-1 ${isError ? "text-red-600" : "text-slate-500"}`}>
        {label}
      </p>
      {children ?? (
        <p className={`text-sm wrap-break-word whitespace-pre-wrap ${mono ? "font-mono" : ""} ${isError ? "text-red-700 font-medium" : "text-slate-900"}`}>
          {value ?? "—"}
        </p>
      )}
    </div>
  );
}

// ── Inline chat indicator for agent_validation tool calls ──
// Renders a compact status line inside the chat while the workflow tool runs.
// All pipeline updates flow through the ag-ui subscribe handler in the parent
// component — this bridge only ensures a pipeline entry exists and shows a
// live "running/complete" indicator. No hardcoded step or field mapping.
const EMPTY_PIPELINE_STEPS: any[] = [];
function ToolCallPipelineBridge({
  toolName,
  status,
  addToolPipeline,
}: {
  toolName: string;
  status: "inProgress" | "executing" | "complete";
  result: unknown;
  addToolPipeline: (toolName: string) => void;
  updateToolPipelineStep: (toolName: string, stepId: string, status: PipelineStepStatus) => void;
}) {
  const pipelineSteps = useAppStore(
    (s) => s.toolPipelines.find((p) => p.toolName === toolName)?.steps || EMPTY_PIPELINE_STEPS
  );

  React.useEffect(() => {
    addToolPipeline(toolName);
  }, [toolName, addToolPipeline]);

  const completedCount = pipelineSteps.filter(
    (s) => s.status === 'completed' || s.status === 'error' || s.status === 'failed' || s.status === 'skipped'
  ).length;
  const totalSteps = pipelineSteps.length;
  const displayName = toolName.replace(/_/g, " ");

  if (status === "complete") {
    return (
      <div className="flex items-center gap-2 py-2 px-3 my-1 bg-sky-50 border border-sky-200 rounded-lg text-xs text-slate-600">
        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
        <span>
          <span className="font-medium">{displayName}</span> — complete
          {totalSteps > 0 && ` (${totalSteps} step${totalSteps === 1 ? '' : 's'})`}
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 py-2 px-3 my-1 bg-sky-50 border border-sky-200 rounded-lg text-xs text-slate-600">
      <Loader2 className="w-4 h-4 text-amber-500 animate-spin shrink-0" />
      <span>
        <span className="font-medium">{displayName}</span> — running…
        {totalSteps > 0 && ` (step ${Math.max(1, completedCount + 1)}/${totalSteps})`}
      </span>
    </div>
  );
}
