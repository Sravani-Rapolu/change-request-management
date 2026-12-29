"use client";

import { AssignableUser, DisconnectOrder, OrderStatus } from "@disconnect/types";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CircleDashed,
  XCircle,
  ArrowUpRight,
  ChevronUp,
  ChevronDown,
  Filter,
  Download,
  X,
} from "lucide-react";
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import ConfirmationModal from "./ConfirmationModal";
import { useCheckRole } from "@disconnect/hooks/useIsAdmin";
import { compareSeverityKeys, getSeverityKey, getSeverityStyle } from "@disconnect/utils/severity";
import { asOrderStatus, getStatusLabel, normalizeStatus } from "@disconnect/utils/statusRules";
import { getSelectedOrderingSystemFromSession, isDisconnectInitiationEnvEnabled, isSdpOrderingSystem } from "@disconnect/utils/validationAndDisconnectConfig";

const STATUS_CONFIG: Record<
  OrderStatus,
  { color: string; bg: string; icon: React.ElementType }
> = {
  pending_validation: { color: "text-purple-600", bg: "bg-purple-50", icon: CircleDashed },
  validating: { color: "text-blue-600", bg: "bg-blue-50", icon: Clock },
  hold: { color: "text-amber-600", bg: "bg-amber-50", icon: Clock },
  pending_approval: { color: "text-amber-600", bg: "bg-amber-50", icon: Clock },
  awaiting_approval: { color: "text-amber-600", bg: "bg-amber-50", icon: Clock },
  approved: { color: "text-emerald-600", bg: "bg-emerald-50", icon: CheckCircle2 },
  in_progress: { color: "text-blue-600", bg: "bg-blue-50", icon: Clock },
  completed: { color: "text-emerald-600", bg: "bg-emerald-50", icon: CheckCircle2 },
  exception: { color: "text-red-600", bg: "bg-red-50", icon: AlertTriangle },
  disconnect_exception: { color: "text-red-600", bg: "bg-red-50", icon: AlertTriangle },
  disconnect_pending: { color: "text-amber-600", bg: "bg-amber-50", icon: Clock },
  rejected: { color: "text-red-600", bg: "bg-red-50", icon: XCircle },
};

type SortKey = "id" | "customer_name" | "severity" | "status" | "updated_at" | "ticket_status" | "assignee_full_name";

interface OrderTableProps {
  orders: DisconnectOrder[];
  onSelectOrder: (order: DisconnectOrder) => void;
  showActions?: boolean;
  onApprove?: (orderId: string) => Promise<void> | void;
  onReject?: (orderId: string) => void;
  showScrubDownload?: boolean;
  showUserID?: boolean;
  showFailedNodes?: boolean;
  onRefresh?: () => Promise<unknown> | void;
  downloadParams?: DashboardTicketsRequest;
}

import dashboardAPI from "@disconnect/utils/dashboardAPI";
import type { DashboardTicketsRequest } from "@disconnect/utils/dashboardAPI";

function getAssigneeValue(order: DisconnectOrder): string {
  return order.assignee_full_name?.trim() || order.assigned_to?.trim() || order.assignedTo?.trim() || "";
}

type DownloadResponse = {
  data: BlobPart | Blob;
  headers?: Record<string, string | undefined>;
};

function getDownloadFilename(response: DownloadResponse, fallback: string): string {
  const contentDisposition = response.headers?.["content-disposition"] || response.headers?.["Content-Disposition"] || "";
  const utf8Match = contentDisposition.match(/filename\*=(?:UTF-8''|utf-8'')([^;\n]+)/i);
  const standardMatch = contentDisposition.match(/filename="?([^";\n]+)"?/);

  if (utf8Match) return decodeURIComponent(utf8Match[1].trim());
  if (standardMatch) return standardMatch[1].trim();
  return fallback;
}

function saveBlobResponse(response: DownloadResponse, fallbackFilename: string) {
  const filename = getDownloadFilename(response, fallbackFilename);
  const blob = response.data instanceof Blob
    ? response.data
    : new Blob([response.data], { type: "text/csv;charset=utf-8" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

function OrderTable({
  orders,
  onSelectOrder,
  showActions = false,
  onApprove,
  onReject,
  showScrubDownload = false,
  showUserID = false,
  showFailedNodes = false,
  onRefresh,
  downloadParams,
}: OrderTableProps) {
  const { role } = useCheckRole();
  const isAdmin = role === "admin";
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [scrubMessage, setScrubMessage] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [tableDownloadMessage, setTableDownloadMessage] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isDownloadingTickets, setIsDownloadingTickets] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<DisconnectOrder | null>(null);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUser[]>([]);
  const [isLoadingAssignableUsers, setIsLoadingAssignableUsers] = useState(false);
  const [assignableUsersError, setAssignableUsersError] = useState(false);
  const [assigningOrderId, setAssigningOrderId] = useState<string | null>(null);
  const [localAssignments, setLocalAssignments] = useState<Record<string, string>>({});
  const [assignError, setAssignError] = useState<string | null>(null);
  const [releaseOrder, setReleaseOrder] = useState<DisconnectOrder | null>(null);
  const [releaseReason, setReleaseReason] = useState("");
  const [assignmentConfirmation, setAssignmentConfirmation] = useState<{ order: DisconnectOrder; user: AssignableUser; previousAssignee: string } | null>(null);
  const [selectedTicketIds, setSelectedTicketIds] = useState<string[]>([]);
  const [bulkAssigneeId, setBulkAssigneeId] = useState("");
  const [bulkAssignmentConfirmation, setBulkAssignmentConfirmation] = useState<{ orders: DisconnectOrder[]; user: AssignableUser } | null>(null);
  const [isBulkAssigning, setIsBulkAssigning] = useState(false);

  // Assignment dropdown options are admin-only, so only fetch them when needed
  useEffect(() => {
    if (!isAdmin || !showUserID) return;
    setIsLoadingAssignableUsers(true);
    setAssignableUsersError(false);
    dashboardAPI.getAssignableUsers()
      .then(setAssignableUsers)
      .catch(() => {
        setAssignableUsers([]);
        setAssignableUsersError(true);
      })
      .finally(() => setIsLoadingAssignableUsers(false));
  }, [isAdmin, showUserID]);

  const handleAssign = async (order: DisconnectOrder, userId: string, reason = "") => {
    const orderId = order.ticket_id || order.id;
    const previous = localAssignments[orderId] ?? getAssigneeValue(order);
    setAssignError(null);
    setLocalAssignments((prev) => ({ ...prev, [orderId]: userId }));
    setAssigningOrderId(orderId);
    try {
      if (userId) {
        await dashboardAPI.assignTicket(orderId, userId);
      } else {
        await dashboardAPI.releaseTicket(orderId, reason);
      }
      await onRefresh?.();
    } catch {
      setLocalAssignments((prev) => ({ ...prev, [orderId]: previous }));
      setAssignError(userId ? `Failed to assign Ticket ID ${orderId}.` : `Failed to release Ticket ID ${orderId}.`);
    } finally {
      setAssigningOrderId(null);
    }
  };

  const requestRelease = (order: DisconnectOrder) => {
    setReleaseReason("");
    setReleaseOrder(order);
  };

  const requestAssignment = (order: DisconnectOrder, userId: string) => {
    const orderId = order.ticket_id || order.id;
    const currentAssignee = localAssignments[orderId] ?? getAssigneeValue(order);
    if (userId.trim().toLowerCase() === currentAssignee.trim().toLowerCase()) return;
    const user = assignableUsers.find((candidate) => candidate.id === userId);
    const previousAssignee = localAssignments[orderId] ?? getAssigneeValue(order);
    if (user) setAssignmentConfirmation({ order, user, previousAssignee });
  };

  const confirmAssignment = async () => {
    if (!assignmentConfirmation) return;
    const { order, user } = assignmentConfirmation;
    setAssignmentConfirmation(null);
    await handleAssign(order, user.id);
  };

  const requestBulkAssignment = (userId: string) => {
    const user = assignableUsers.find((candidate) => candidate.id === userId);
    const selectedOrders = orders.filter((order) => selectedTicketIds.includes(order.ticket_id || order.id));
    if (user && selectedOrders.length > 0) {
      setBulkAssignmentConfirmation({ orders: selectedOrders, user });
    }
  };

  const confirmBulkAssignment = async () => {
    if (!bulkAssignmentConfirmation) return;
    const { orders: selectedOrders, user } = bulkAssignmentConfirmation;
    const ticketIds = selectedOrders.map((order) => order.ticket_id || order.id);
    setBulkAssignmentConfirmation(null);
    setIsBulkAssigning(true);
    setAssignError(null);
    setActionSuccess(null);

    try {
      await dashboardAPI.assignTickets(ticketIds, user.id);
      setLocalAssignments((previous) => ({
        ...previous,
        ...Object.fromEntries(ticketIds.map((ticketId) => [ticketId, user.id])),
      }));
      setSelectedTicketIds([]);
      setActionSuccess(`Assigned ${ticketIds.length} ticket${ticketIds.length === 1 ? "" : "s"} to ${user.name}.`);
      try {
        await onRefresh?.();
      } catch {
        setAssignError("Assignments were saved, but the table could not be refreshed.");
      }
    } catch {
      setAssignError(`Failed to assign selected tickets: ${ticketIds.join(", ")}.`);
    } finally {
      setIsBulkAssigning(false);
    }
  };

  const confirmRelease = async () => {
    if (!releaseOrder || !releaseReason.trim()) return;
    const order = releaseOrder;
    setReleaseOrder(null);
    await handleAssign(order, "", releaseReason.trim());
  };

  // Assigned users are looked up by id; fall back to the raw stored value (e.g. a backend-provided name)
  const resolveAssigneeLabel = (value: string) => {
    const normalizedValue = value.trim().toLowerCase();
    const matchedUser = assignableUsers.find((user) =>
      [user.id, user.email, user.name].some((candidate) => candidate?.trim().toLowerCase() === normalizedValue)
    );
    return matchedUser?.name || (value.includes("@") ? "Unassigned" : value);
  };

  const resolveAssigneeUserId = (value: string) => {
    const normalizedValue = value.trim().toLowerCase();
    return assignableUsers.find((user) =>
      [user.id, user.email, user.name].some((candidate) => candidate?.trim().toLowerCase() === normalizedValue)
    )?.id || "";
  };

  // Treat empty/placeholder backend values as "not actually assigned" so the dropdown shows instead of stale text
  const isUnassignedValue = (value: string) => !value.trim() || ["unknown", "unassigned", "n/a", "none"].includes(value.trim().toLowerCase());

  // Download handler for scrub template
  const handleScrubDownload = async (orderId: string) => {
    setScrubMessage(null);
    try {
      const response = await dashboardAPI.downloadScrubTemplate(orderId);
      saveBlobResponse(response, `${orderId}_scrub.csv`);
      setScrubMessage({ type: "success", message: `Scrub template for Ticket ID ${orderId} downloaded successfully.` });
    } catch {
      setScrubMessage({ type: "error", message: `Failed to download scrub template for Ticket ID ${orderId}.` });
    }
  };

  const handleTicketsDownload = async () => {
    setTableDownloadMessage(null);
    setIsDownloadingTickets(true);
    try {
      const response = await dashboardAPI.downloadTickets(downloadParams);
      saveBlobResponse(response, "tickets.csv");
      setTableDownloadMessage({ type: "success", message: "Ticket records downloaded successfully." });
    } catch {
      setTableDownloadMessage({ type: "error", message: "Failed to download ticket records." });
    } finally {
      setIsDownloadingTickets(false);
    }
  };
  const [sortKey, setSortKey] = useState<SortKey>("updated_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [search, setSearch] = useState("");
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState<string[]>([]);
  const [isAssigneeFilterOpen, setIsAssigneeFilterOpen] = useState(false);
  const assigneeFilterRef = useRef<HTMLTableCellElement>(null);
  const deferredSearch = useDeferredValue(search);
  const deferredAssigneeSearch = useDeferredValue(assigneeSearch);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const tableAssignees = useMemo(() => {
    const assignees = new Map<string, { id: string; name: string }>();

    orders.forEach((order) => {
      const orderId = order.ticket_id || order.id;
      const currentAssignee = localAssignments[orderId] ?? getAssigneeValue(order);
      if (isUnassignedValue(currentAssignee)) return;

      const normalizedAssignee = currentAssignee.trim().toLowerCase();
      if (!assignees.has(normalizedAssignee)) {
        assignees.set(normalizedAssignee, {
          id: normalizedAssignee,
          name: resolveAssigneeLabel(currentAssignee),
        });
      }
    });

    return [...assignees.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [orders, localAssignments]);

  const visibleTableAssignees = useMemo(() => {
    const query = deferredAssigneeSearch.trim().toLowerCase();
    if (!query) return tableAssignees;

    return tableAssignees.filter((assignee) =>
      [assignee.id, assignee.name].some((value) => value.includes(query))
    );
  }, [tableAssignees, deferredAssigneeSearch]);

  const toggleAssigneeFilter = (assigneeId: string) => {
    setSelectedAssigneeIds((selected) =>
      selected.includes(assigneeId)
        ? selected.filter((id) => id !== assigneeId)
        : [...selected, assigneeId]
    );
    setCurrentPage(1);
  };

  const clearAssigneeFilter = () => {
    setSelectedAssigneeIds([]);
    setCurrentPage(1);
  };

  useEffect(() => {
    if (!isAssigneeFilterOpen) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!assigneeFilterRef.current?.contains(event.target as Node)) {
        setIsAssigneeFilterOpen(false);
      }
    };

    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [isAssigneeFilterOpen]);

  const filteredOrders = useMemo(() => {
    let result = [...orders];
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      result = result.filter((order) => {
        const orderId = order.ticket_id || order.id;
        const currentAssignee = localAssignments[orderId] ?? getAssigneeValue(order);
        const assigneeLabel = resolveAssigneeLabel(currentAssignee);

        return [
          order.id,
          order.ticket_id,
          order.customer_name,
          order.status,
          order.ticket_status,
          currentAssignee,
          assigneeLabel,
        ].some((value) => value?.toLowerCase().includes(q));
      });
    }
    if (selectedAssigneeIds.length > 0) {
      result = result.filter((order) => {
        const orderId = order.ticket_id || order.id;
        const currentAssignee = localAssignments[orderId] ?? getAssigneeValue(order);
        if (isUnassignedValue(currentAssignee)) {
          return selectedAssigneeIds.includes("__unassigned__");
        }

        return selectedAssigneeIds.includes(currentAssignee.trim().toLowerCase());
      });
    }
    result.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "severity") {
        cmp = compareSeverityKeys(getSeverityKey(a.severity), getSeverityKey(b.severity));
      } else {
        const aVal = a[sortKey] ?? "";
        const bVal = b[sortKey] ?? "";
        cmp = String(aVal).localeCompare(String(bVal));
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return result;
  }, [orders, deferredSearch, selectedAssigneeIds, localAssignments, assignableUsers, sortKey, sortDir]);

  const totalPages = Math.ceil(filteredOrders.length / itemsPerPage);
  const effectivePage = totalPages > 0 && currentPage > totalPages ? 1 : currentPage;

  const paginatedOrders = useMemo(() => {
    const startIndex = (effectivePage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return filteredOrders.slice(startIndex, endIndex);
  }, [filteredOrders, effectivePage]);

  const pageTicketIds = paginatedOrders.map((order) => order.ticket_id || order.id);
  const allPageTicketsSelected = pageTicketIds.length > 0 && pageTicketIds.every((ticketId) => selectedTicketIds.includes(ticketId));
  const togglePageSelection = (shouldSelect: boolean) => {
    setSelectedTicketIds((selected) => shouldSelect
      ? [...new Set([...selected, ...pageTicketIds])]
      : selected.filter((ticketId) => !pageTicketIds.includes(ticketId))
    );
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const SortIcon = ({ column }: { column: SortKey }) => {
    if (sortKey !== column) return null;
    return sortDir === "asc" ? (
      <ChevronUp className="w-3.5 h-3.5 inline ml-1" />
    ) : (
      <ChevronDown className="w-3.5 h-3.5 inline ml-1" />
    );
  };

  const onAction = (order: DisconnectOrder) => {
    setActionError(null);
    const normalized = normalizeStatus(order.ticket_status ?? order.status);
    if (onApprove && ["awaiting_approval", "disconnect_exception", "disconnect_pending"].includes(normalized)) {
      setPendingOrder(order);
      setConfirmOpen(true);
    } else if (onReject && normalized === "pending_validation") {
      onReject(order.ticket_id || order.id);
    }
  };

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
    }
  };

  const visiblePages = useMemo<(number | string)[]>(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }

    const pages: (number | string)[] = [1];
    const start = Math.max(2, effectivePage - 1);
    const end = Math.min(totalPages - 1, effectivePage + 1);

    if (start > 2) {
      pages.push("ellipsis-left");
    }

    for (let page = start; page <= end; page += 1) {
      pages.push(page);
    }

    if (end < totalPages - 1) {
      pages.push("ellipsis-right");
    }

    pages.push(totalPages);
    return pages;
  }, [effectivePage, totalPages]);

  const tableColumnCount = 6
    + (showFailedNodes ? 1 : 0)
    + (isAdmin && showUserID ? 1 : 0)
    + (isAdmin && showUserID ? 2 : 0)
    + (!isAdmin ? 1 : 0)
    + (showScrubDownload ? 1 : 0)
    + (showActions ? 1 : 0);

  return (
    <div className="space-y-3">
      {/* Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          <input
            type="text"
            placeholder="Search by Order ID, Circuit ID, or Customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 w-full md:w-96 px-4 py-2.5 bg-white border border-sky-200 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-sky-500 transition-colors"
          />
          {selectedAssigneeIds.length > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700">
              <Filter className="h-4 w-4" />
              <span>
                Assignee filter active ({selectedAssigneeIds.length})
              </span>
              <button
                type="button"
                onClick={clearAssigneeFilter}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                Clear filter
              </button>
            </div>
          )}
          {isAdmin && showUserID && selectedTicketIds.length > 0 && (
            <div className="flex min-h-11 max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1">
              <span className="whitespace-nowrap border-r border-sky-200 pr-4 text-sm text-slate-500">{selectedTicketIds.length} selected</span>
              <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                <span className="whitespace-nowrap text-sm font-medium text-slate-600">Bulk Assign To</span>
                <select
                  value={bulkAssigneeId}
                  onChange={(event) => {
                    const userId = event.target.value;
                    setBulkAssigneeId(userId);
                    if (userId) requestBulkAssignment(userId);
                  }}
                  disabled={selectedTicketIds.length === 0 || isLoadingAssignableUsers || assignableUsersError || isBulkAssigning}
                  aria-label="Assign selected tickets to user"
                  className="h-8 w-48 max-w-full rounded-md border border-sky-200 bg-white px-3 py-1 text-sm text-slate-700 focus:outline-none focus:border-sky-500 disabled:opacity-50"
                >
                  <option value="">Select user...</option>
                  {assignableUsers.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
                </select>
              </label>
              {isBulkAssigning && <span className="text-sm text-sky-700">Assigning...</span>}
              {selectedTicketIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTicketIds([]);
                    setBulkAssigneeId("");
                  }}
                  disabled={isBulkAssigning}
                  className="px-2 py-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
                >
                  Clear selection
                </button>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={handleTicketsDownload}
          disabled={isDownloadingTickets}
          className="ml-auto inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          title="Download table records"
        >
          <Download className="h-4 w-4" />
          {isDownloadingTickets ? "Downloading..." : "Download CSV"}
        </button>
      </div>

      {/* Assignment Feedback */}
      {assignError && (
        <div className="mb-3 text-sm rounded px-3 py-2 flex items-center justify-between bg-red-50 text-red-700 border border-red-200">
          <span>{assignError}</span>
          <button
            onClick={() => setAssignError(null)}
            className="ml-3 p-1 rounded hover:bg-slate-200 focus:outline-none"
            aria-label="Close message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {tableDownloadMessage && (
        <div className={`mb-3 text-sm rounded px-3 py-2 flex items-center justify-between ${tableDownloadMessage.type === "success" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
          <span>{tableDownloadMessage.message}</span>
          <button
            onClick={() => setTableDownloadMessage(null)}
            className="ml-3 p-1 rounded hover:bg-slate-200 focus:outline-none"
            aria-label="Close message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {/* Scrub Download Feedback */}
      {scrubMessage && (
        <div className={`mb-3 text-sm rounded px-3 py-2 flex items-center justify-between ${scrubMessage.type === "success" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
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
      {/* Table */}
      <div className="bg-white border border-sky-200 rounded-xl shadow-sm">
        <div className="overflow-x-auto overflow-y-visible rounded-xl min-h-105">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-sky-200">
                {isAdmin && showUserID && (
                  <th className="px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={allPageTicketsSelected}
                      onChange={(event) => togglePageSelection(event.target.checked)}
                      disabled={isBulkAssigning || pageTicketIds.length === 0}
                      aria-label="Select all tickets on this page"
                      className="h-4 w-4 rounded border-sky-300 text-sky-600 focus:ring-sky-500"
                    />
                  </th>
                )}
                {[
                  { key: "id" as const, label: "Ticket ID" },
                  { key: "customer_name" as const, label: "Customer" },
                  { key: "severity" as const, label: "Severity" },
                  { key: "ticket_status" as const, label: "Status" },
                ].map(({ key, label }) => (
                  <th
                    key={key as SortKey}
                    onClick={() => toggleSort(key as SortKey)}
                    className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:text-slate-900 transition-colors"
                  >
                    {label}
                    <SortIcon column={key as SortKey} />
                  </th>
                ))}
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Reason
                </th>
                {showFailedNodes && (
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Failed Nodes
                  </th>
                )}
                {isAdmin && showUserID && (
                  <th ref={assigneeFilterRef} className="relative px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleSort("assignee_full_name")}
                        className="hover:text-slate-900 transition-colors"
                      >
                        Current Assignee
                        <SortIcon column="assignee_full_name" />
                      </button>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setIsAssigneeFilterOpen((open) => !open);
                        }}
                        className={`rounded p-1 hover:bg-sky-100 ${selectedAssigneeIds.length > 0 ? "text-sky-700" : "text-slate-500"}`}
                        aria-label="Filter current assignee"
                        title="Filter current assignee"
                      >
                        <Filter className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {isAssigneeFilterOpen && (
                      <div
                        className="absolute left-0 top-full z-30 mt-1 w-72 rounded-lg border border-sky-200 bg-white p-3 text-left normal-case shadow-lg"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <input
                          type="search"
                          value={assigneeSearch}
                          onChange={(event) => setAssigneeSearch(event.target.value)}
                          placeholder="Search assignees..."
                          aria-label="Search assignees"
                          className="w-full rounded-md border border-sky-200 px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-sky-500"
                        />
                        <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                          <label className="flex cursor-pointer items-center gap-2 px-1 py-1.5 text-sm text-slate-700">
                            <input type="checkbox" checked={selectedAssigneeIds.includes("__unassigned__")} onChange={() => toggleAssigneeFilter("__unassigned__")} />
                            Unassigned
                          </label>
                          {visibleTableAssignees.map((assignee) => (
                            <label key={assignee.id} className="flex cursor-pointer items-center gap-2 px-1 py-1.5 text-sm text-slate-700">
                              <input type="checkbox" checked={selectedAssigneeIds.includes(assignee.id)} onChange={() => toggleAssigneeFilter(assignee.id)} />
                              <span>{assignee.name}</span>
                            </label>
                          ))}
                          {visibleTableAssignees.length === 0 && <p className="px-1 py-1.5 text-sm text-slate-500">No assignees found</p>}
                        </div>
                        {selectedAssigneeIds.length > 0 && (
                          <button type="button" onClick={clearAssigneeFilter} className="mt-2 text-xs font-semibold text-sky-700 hover:underline">
                            Clear filter
                          </button>
                        )}
                      </div>
                    )}
                  </th>
                )}
                {[{ key: "updated_at" as const, label: "Updated At" }].map(({ key, label }) => (
                  <th
                    key={key as SortKey}
                    onClick={() => toggleSort(key as SortKey)}
                    className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:text-slate-900 transition-colors"
                  >
                    {label}
                    <SortIcon column={key as SortKey} />
                  </th>
                ))}
                {isAdmin && showUserID && (
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Assign To
                  </th>
                )}
                {!isAdmin && (
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    My Assignment
                  </th>
                )}
                {!showUserID && (
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Release Ticket
                  </th>
                )}
                {showScrubDownload && (
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Scrub Download
                  </th>
                )}
                {showActions && (
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-100">
              {paginatedOrders.length === 0 ? (
                <tr>
                  <td colSpan={tableColumnCount} className="px-4 py-12 text-center text-slate-400">
                    No orders found
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((order) => {
                  const rawStatus = order.ticket_status ?? order.status;
                  const normalizedStatus = normalizeStatus(rawStatus);
                  const orderStatus = asOrderStatus(rawStatus);
                  const status = orderStatus ? STATUS_CONFIG[orderStatus] : undefined;
                  const severity = getSeverityStyle(order.severity);
                  const canInitiateOrReinitiate = ["awaiting_approval", "disconnect_exception", "disconnect_pending"].includes(normalizedStatus);
                  const isDisconnectInitiationDisabled = !isDisconnectInitiationEnvEnabled() || !isSdpOrderingSystem(getSelectedOrderingSystemFromSession());
                  const actionLabel = normalizedStatus === "awaiting_approval" ? "Initiate Disconnect Order" : "Action";
                  const StatusIcon = status?.icon;
                  const statusLabel = getStatusLabel(rawStatus, "-");
                  const orderId = order.ticket_id || order.id;
                  const currentAssignee = localAssignments[orderId] ?? getAssigneeValue(order);
                  const isTicketSelected = selectedTicketIds.includes(orderId);
                  return (
                    <tr
                      key={order.ticket_id || order.id}
                      onClick={() => onSelectOrder(order)}
                      className="hover:bg-sky-50 cursor-pointer transition-colors"
                    >
                      {isAdmin && showUserID && (
                        <td className="px-3 py-3 text-center" onClick={(event) => event.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isTicketSelected}
                            onChange={(event) => setSelectedTicketIds((selected) => event.target.checked
                              ? [...new Set([...selected, orderId])]
                              : selected.filter((ticketId) => ticketId !== orderId)
                            )}
                            disabled={isBulkAssigning}
                            aria-label={`Select ticket ${orderId}`}
                            className="h-4 w-4 rounded border-sky-300 text-sky-600 focus:ring-sky-500"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-slate-900">
                            {order.ticket_id || order.id}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-900">{order.customer_name}</p>
                        <p className="text-xs text-slate-500">{order.customerAccountId}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-1 text-xs font-medium rounded-md ${severity.color}`}>
                          {severity.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {StatusIcon && <StatusIcon className={`w-4 h-4 ${status?.color ?? "text-gray-500"}`} />}
                          <span className="text-sm font-medium text-slate-700">
                            {statusLabel}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-700">
                        {order.status_reason?.trim() ? (
                          <span className="wrap-break-word">{order.status_reason}</span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      {showFailedNodes && (
                        <td className="px-4 py-3">
                          {order.failed_at_nodes && order.failed_at_nodes.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {order.failed_at_nodes.map((node) => (
                                <span
                                  key={node}
                                  className="px-1.5 py-0.5 text-xs font-medium rounded bg-red-50 text-red-700 border border-red-200"
                                >
                                  {node.replace("validate_", "").replace(/_/g, " ")}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      )}
                      {isAdmin && showUserID && (
                        <td className="px-4 py-3 text-sm text-slate-700">
                          {!isUnassignedValue(currentAssignee) ? (
                            <div className="flex items-center gap-2">
                              <span>{resolveAssigneeLabel(currentAssignee)}</span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  requestRelease(order);
                                }}
                                disabled={assigningOrderId === orderId}
                                className="px-2 py-0.5 text-xs font-semibold text-red-600 border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-50"
                              >
                                Release
                              </button>
                            </div>
                          ) : "—"}
                        </td>
                      )}
                      <td className="px-4 py-3 text-sm text-slate-700">
                        {order.updated_at}
                      </td>
                      {isAdmin && showUserID && (
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={resolveAssigneeUserId(currentAssignee)}
                            onChange={(e) => requestAssignment(order, e.target.value)}
                            disabled={selectedTicketIds.length > 1 || assigningOrderId === orderId}
                            aria-label="Assign ticket to user"
                            className="w-full max-w-40 px-2 py-1.5 text-xs border border-sky-200 rounded-md bg-white text-slate-700 focus:outline-none focus:border-sky-500 disabled:opacity-50"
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
                        </td>
                      )}
                      {!isAdmin && (
                        <td className="px-4 py-3 text-sm text-slate-700">
                          {!isUnassignedValue(currentAssignee) ? currentAssignee : "—"}
                        </td>
                      )}
                      {!showUserID && (
                        <td className="px-4 py-3 text-sm text-slate-700" onClick={(e) => e.stopPropagation()}>
                          {!isUnassignedValue(currentAssignee) && (
                            <button
                              onClick={() => requestRelease(order)}
                              disabled={assigningOrderId === orderId}
                              className="px-2 py-0.5 text-xs font-semibold text-red-600 border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-50"
                            >
                              Release
                            </button>
                          )}
                        </td>
                      )}
                      {showScrubDownload && (
                        <td className="px-4 py-3">
                          <button
                            onClick={e => {
                              e.stopPropagation();
                              handleScrubDownload(order.ticket_id || order.id);
                            }}
                            className="inline-flex items-center gap-2 px-3 py-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-700 transition-colors text-xs font-semibold shadow-sm"
                            title="Download Scrub Template"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4" /></svg>
                            Download
                          </button>
                        </td>
                      )}
                      {showActions && (
                        <td className="px-4 py-3">
                          <div className="inline-flex" title={isDisconnectInitiationDisabled ? "This feature is currently available for SDP only." : undefined}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isDisconnectInitiationDisabled) return;
                                onAction(order);
                              }}
                              disabled={isDisconnectInitiationDisabled}
                              aria-label={isDisconnectInitiationDisabled ? "This feature is currently available for SDP only." : undefined}
                              className={isDisconnectInitiationDisabled
                                ? "bg-slate-300 text-slate-600 px-3 py-1.5 rounded text-xs font-semibold cursor-not-allowed inline-flex items-center gap-1.5"
                                : order.queue === "approval"
                                  ? "bg-emerald-600 text-white px-3 py-1.5 rounded hover:bg-emerald-700 transition-colors text-xs font-semibold shadow-sm"
                                  : "text-sky-600 hover:underline"}
                            >
                              {canInitiateOrReinitiate ? actionLabel : "Action"}
                              {isDisconnectInitiationDisabled && (
                                <span className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-700">
                                  <Clock className="h-3 w-3" />
                                  Coming soon
                                </span>
                              )}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      {orders.length > 0 && (
        <>
          <p className="text-xs text-slate-500 text-right">
            Showing {paginatedOrders.length} of {orders.length} orders
          </p>
          {/* Combined Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex justify-center items-center mt-4 gap-2">
              <button
                onClick={() => handlePageChange(effectivePage - 1)}
                disabled={effectivePage === 1}
                className="px-4 py-2 bg-sky-100 text-sky-600 rounded disabled:opacity-50"
              >
                Previous
              </button>
              {visiblePages.map((page) =>
                typeof page === "number" ? (
                  <button
                    key={page}
                    onClick={() => handlePageChange(page)}
                    className={`px-3 py-1 rounded ${page === effectivePage ? "bg-sky-600 text-white" : "bg-sky-100 text-sky-600"
                      }`}
                  >
                    {page}
                  </button>
                ) : (
                  <span key={page} className="px-2 text-slate-400">
                    ...
                  </span>
                )
              )}
              <button
                onClick={() => handlePageChange(effectivePage + 1)}
                disabled={effectivePage === totalPages}
                className="px-4 py-2 bg-sky-100 text-sky-600 rounded disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
      {/* Confirmation Modal for Approve Disconnect */}
      {confirmOpen && pendingOrder && (
        <ConfirmationModal
          message={`Are you sure you want to Initiate Disconnect for order ${pendingOrder.ticket_id || pendingOrder.id}?`}
          onConfirm={async () => {
            setConfirmOpen(false);
            setPendingOrder(null);
            setActionError(null);
            setActionSuccess(null);
            try {
              await onApprove?.(pendingOrder.ticket_id || pendingOrder.id);
              setActionSuccess("Disconnect order initiated successfully.");
              if (onRefresh) onRefresh();
            } catch (e) {
              setActionError("Failed to initiate disconnect order. Please try again.");
            }
          }}
          onCancel={() => {
            setConfirmOpen(false);
            setPendingOrder(null);
          }}
        />
      )}
      {releaseOrder && (
        <ConfirmationModal
          message={`Release ticket ${releaseOrder.ticket_id || releaseOrder.id}?`}
          requireReason
          reason={releaseReason}
          onReasonChange={setReleaseReason}
          confirmLabel="Release Ticket"
          onConfirm={confirmRelease}
          onCancel={() => setReleaseOrder(null)}
        />
      )}
      {assignmentConfirmation && (
        <ConfirmationModal
          message={(
            <div className="space-y-3">
              <p className="text-base font-semibold text-slate-900">Assign Ticket</p>
              <p className="text-sm text-slate-500">Ticket {assignmentConfirmation.order.ticket_id || assignmentConfirmation.order.id}</p>
              <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 rounded-lg border border-sky-100 bg-sky-50 p-3 text-sm">
                <span className="font-medium text-slate-500">From</span>
                <span className="font-semibold text-slate-800">{resolveAssigneeLabel(assignmentConfirmation.previousAssignee) || "Unassigned"}</span>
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
      {bulkAssignmentConfirmation && (
        <ConfirmationModal
          message={(
            <div className="space-y-3">
              <p className="text-base font-semibold text-slate-900">Assign {bulkAssignmentConfirmation.orders.length} tickets?</p>
              <p className="text-sm text-slate-600">Tickets: {bulkAssignmentConfirmation.orders.map((order) => order.ticket_id || order.id).join(", ")}</p>
              <p className="text-sm text-slate-600">Assign to <span className="font-semibold text-sky-700">{bulkAssignmentConfirmation.user.name}</span></p>
            </div>
          )}
          confirmLabel="Assign Tickets"
          onConfirm={confirmBulkAssignment}
          onCancel={() => setBulkAssignmentConfirmation(null)}
        />
      )}
      {actionError && (
        <div className="mt-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div className="mt-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-3 py-2">
          {actionSuccess}
        </div>
      )}
    </div>
  );
}

export default memo(OrderTable);
