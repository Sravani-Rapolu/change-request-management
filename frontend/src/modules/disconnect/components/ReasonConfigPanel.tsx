"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  CircleCheck,
  CirclePause,
  Inbox,
  Loader2,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import dashboardAPI, { type TransitionDestination } from "@disconnect/utils/dashboardAPI";
import { useQueryWithError } from "@disconnect/utils/queryHooks";
import { ErrorHandler } from "@disconnect/utils/errorHandler";
import ErrorDisplay from "@shared/components/ErrorDisplay";
import RefreshButton from "@disconnect/components/RefreshButton";

const MAX_REASON_LENGTH = 120;

interface DestinationMeta {
  id: TransitionDestination;
  label: string;
  /** Explains, in the admin's words, where this list of reasons shows up. */
  description: string;
  icon: LucideIcon;
  /** Pre-composed Tailwind classes - never build these dynamically (JIT safety). */
  activeTab: string;
  accentDot: string;
  accentRing: string;
}

const DESTINATION_STYLES: DestinationMeta[] = [
  {
    id: "hold",
    label: "On Hold",
    description:
      'These reasons appear in the "Move to On Hold" dropdown on the ticket details screen.',
    icon: CirclePause,
    activeTab: "bg-amber-500 text-white shadow-sm",
    accentDot: "bg-amber-500",
    accentRing: "focus:border-amber-400 focus:ring-amber-100",
  },
  {
    id: "rejected",
    label: "Rejected",
    description:
      'These reasons appear in the "Move to Rejected" dropdown on the ticket details screen.',
    icon: XCircle,
    activeTab: "bg-red-500 text-white shadow-sm",
    accentDot: "bg-red-500",
    accentRing: "focus:border-red-400 focus:ring-red-100",
  },
  {
    id: "completed",
    label: "Completed",
    description:
      'These reasons appear in the "Move to Completed" dropdown on the ticket details screen.',
    icon: CircleCheck,
    activeTab: "bg-emerald-500 text-white shadow-sm",
    accentDot: "bg-emerald-500",
    accentRing: "focus:border-emerald-400 focus:ring-emerald-100",
  },
];

function destinationMeta(id: TransitionDestination): DestinationMeta {
  const known = DESTINATION_STYLES.find((item) => item.id === id);
  if (known) return known;
  const label = id.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  return {
    id,
    label,
    description: `These reasons apply when a ticket is moved to ${label}.`,
    icon: SlidersHorizontal,
    activeTab: "bg-blue-600 text-white shadow-sm",
    accentDot: "bg-blue-500",
    accentRing: "focus:border-blue-400 focus:ring-blue-100",
  };
}

const destinationsQueryKey = ["transition_destinations"];

export const reasonsQueryKey = (destination: TransitionDestination) => [
  "transition_reasons",
  destination,
];

function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  return (error as { response?: { status?: number } }).response?.status;
}

function mutationMessage(error: unknown, fallback: string): string {
  switch (statusOf(error)) {
    case 409:
      return "That reason already exists for this status.";
    case 404:
      return "This reason no longer exists. Refresh and try again.";
    case 401:
    case 403:
      return "Admin access is required to change reasons.";
    default:
      return fallback;
  }
}

export default function ReasonConfigPanel() {
  const [selectedDestination, setSelectedDestination] = useState<TransitionDestination | null>(null);
  const {
    data: destinations = [],
    isLoading,
    isFetching,
    refetch,
    displayError,
  } = useQueryWithError<TransitionDestination[]>({
    queryKey: destinationsQueryKey,
    queryFn: () => dashboardAPI.getTransitionDestinations(),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  if (displayError) {
    return (
      <ErrorDisplay
        error={displayError}
        onRetry={() => refetch()}
        variant="banner"
      />
    );
  }

  if (isLoading) {
    return (
      <div role="status" className="flex items-center justify-center gap-2 p-10 text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin" />
        Loading status destinations...
      </div>
    );
  }

  const destination = selectedDestination && destinations.includes(selectedDestination)
    ? selectedDestination
    : destinations[0];

  if (!destination) {
    return (
      <div className="bg-white border border-sky-200 rounded-xl p-6 space-y-3">
        <p className="text-sm text-slate-500">No status destinations are configured.</p>
        <RefreshButton onClick={() => refetch()} isFetching={isFetching} />
      </div>
    );
  }

  return (
    <DestinationReasonConfig
      key={destination}
      destination={destination}
      destinations={destinations}
      onSelectDestination={setSelectedDestination}
      isFetchingDestinations={isFetching}
      refetchDestinations={refetch}
    />
  );
}

function DestinationReasonConfig({
  destination,
  destinations,
  onSelectDestination,
  isFetchingDestinations,
  refetchDestinations,
}: {
  destination: TransitionDestination;
  destinations: TransitionDestination[];
  onSelectDestination: (destination: TransitionDestination) => void;
  isFetchingDestinations: boolean;
  refetchDestinations: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [newReason, setNewReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [editingReason, setEditingReason] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const addInputRef = useRef<HTMLInputElement>(null);

  const meta = destinationMeta(destination);

  const {
    data: reasons = [],
    isLoading,
    isFetching,
    refetch,
    displayError,
    clearError,
  } = useQueryWithError<string[]>({
    queryKey: reasonsQueryKey(destination),
    queryFn: () => dashboardAPI.getTransitionReasons(destination),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: reasonsQueryKey(destination) });
  }, [queryClient, destination]);

  const existsAlready = useCallback(
    (value: string, ignore?: string) =>
      reasons.some(
        (r) =>
          r.toLowerCase() === value.toLowerCase() &&
          r.toLowerCase() !== ignore?.toLowerCase(),
      ),
    [reasons],
  );

  const createMutation = useMutation({
    mutationFn: (reason: string) =>
      dashboardAPI.createTransitionReason(destination, reason),
    onSuccess: (_data, reason) => {
      setNewReason("");
      setFormError(null);
      ErrorHandler.showSuccess(`"${reason}" added to ${meta.label} reasons.`);
      refresh();
      addInputRef.current?.focus();
    },
    onError: (error) => {
      setFormError(mutationMessage(error, "Could not add the reason. Please try again."));
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ oldReason, newValue }: { oldReason: string; newValue: string }) =>
      dashboardAPI.updateTransitionReason(destination, oldReason, newValue),
    onSuccess: (_data, { newValue }) => {
      setEditingReason(null);
      setEditError(null);
      ErrorHandler.showSuccess(`Reason updated to "${newValue}".`);
      refresh();
    },
    onError: (error) => {
      setEditError(mutationMessage(error, "Could not update the reason. Please try again."));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (reason: string) =>
      dashboardAPI.deleteTransitionReason(destination, reason),
    onSuccess: (_data, reason) => {
      setPendingDelete(null);
      ErrorHandler.showSuccess(`"${reason}" removed from ${meta.label} reasons.`);
      refresh();
    },
    onError: (error) => {
      setPendingDelete(null);
      ErrorHandler.handleApiError(
        error,
        mutationMessage(error, "Could not delete the reason"),
      );
    },
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const sorted = [...reasons].sort((a, b) => a.localeCompare(b));
    return term ? sorted.filter((r) => r.toLowerCase().includes(term)) : sorted;
  }, [reasons, search]);

  const handleCreate = () => {
    const value = newReason.trim();
    if (!value) {
      setFormError("Enter a reason before adding.");
      return;
    }
    if (value.length > MAX_REASON_LENGTH) {
      setFormError(`Keep the reason under ${MAX_REASON_LENGTH} characters.`);
      return;
    }
    if (existsAlready(value)) {
      setFormError("That reason already exists for this status.");
      return;
    }
    setFormError(null);
    createMutation.mutate(value);
  };

  const startEdit = (reason: string) => {
    setPendingDelete(null);
    setEditError(null);
    setEditingReason(reason);
    setEditValue(reason);
  };

  const handleUpdate = (oldReason: string) => {
    const value = editValue.trim();
    if (!value) {
      setEditError("Reason cannot be empty.");
      return;
    }
    if (value === oldReason) {
      setEditingReason(null);
      setEditError(null);
      return;
    }
    if (value.length > MAX_REASON_LENGTH) {
      setEditError(`Keep the reason under ${MAX_REASON_LENGTH} characters.`);
      return;
    }
    if (existsAlready(value, oldReason)) {
      setEditError("That reason already exists for this status.");
      return;
    }
    setEditError(null);
    updateMutation.mutate({ oldReason, newValue: value });
  };

  const isBusy = createMutation.isPending || updateMutation.isPending || deleteMutation.isPending;

  return (
    <div className="space-y-5">
      {displayError && (
        <ErrorDisplay
          error={displayError}
          onRetry={() => refetch()}
          onDismiss={clearError}
          variant="simple"
        />
      )}

      {/* Destination switcher */}
      <div className="bg-white border border-sky-200 rounded-xl p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Reason destination status"
            className="inline-flex items-center gap-1 bg-sky-50 border border-sky-200 rounded-xl p-1"
          >
            {destinations.map((id) => {
              const item = destinationMeta(id);
              const Icon = item.icon;
              const isActive = item.id === destination;
              return (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  onClick={() => onSelectDestination(item.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                    isActive
                      ? item.activeTab
                      : "text-slate-600 hover:text-slate-900 hover:bg-white"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                  {isActive && !isLoading && (
                    <span className="ml-1 px-1.5 py-0.5 rounded-md bg-white/25 text-[11px] font-semibold tabular-nums">
                      {reasons.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search reasons"
                aria-label="Search reasons"
                className="w-56 pl-9 pr-3 py-2 text-sm bg-white border border-sky-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-100 focus:border-sky-400 transition"
              />
            </div>
            <RefreshButton
              onClick={() => Promise.all([refetchDestinations(), refetch()])}
              isFetching={isFetching || isFetchingDestinations}
            />
          </div>
        </div>

        <p className="text-xs text-slate-500 mt-3 flex items-start gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
          <span>
            {meta.description} Any change you save here takes effect on the next status update -
            no redeploy needed.
          </span>
        </p>
      </div>

      {/* Add reason */}
      <div className="bg-white border border-sky-200 rounded-xl p-4 shadow-sm">
        <label htmlFor="new-reason" className="block text-sm font-semibold text-slate-900 mb-2">
          Add a new &ldquo;{meta.label}&rdquo; reason
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <input
              id="new-reason"
              ref={addInputRef}
              value={newReason}
              maxLength={MAX_REASON_LENGTH}
              onChange={(e) => {
                setNewReason(e.target.value);
                if (formError) setFormError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreate();
                }
              }}
              placeholder="e.g. Awaiting customer confirmation"
              className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition ${
                formError
                  ? "border-red-300 focus:border-red-400 focus:ring-red-100"
                  : `border-sky-200 ${meta.accentRing}`
              }`}
            />
            <div className="flex items-center justify-between mt-1.5 min-h-[18px]">
              <span className="text-xs text-red-600">{formError}</span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {newReason.length}/{MAX_REASON_LENGTH}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCreate}
            disabled={createMutation.isPending || !newReason.trim()}
            className="h-[42px] shrink-0 inline-flex items-center justify-center gap-2 px-4 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {createMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            Add reason
          </button>
        </div>
      </div>

      {/* Reason list */}
      <div className="bg-white border border-sky-200 rounded-xl shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-sky-100 bg-sky-50/40">
          <h2 className="text-sm font-semibold text-slate-900">
            {meta.label} reasons
            <span className="ml-2 text-xs font-normal text-slate-500 tabular-nums">
              {filtered.length} of {reasons.length}
            </span>
          </h2>
          {isFetching && !isLoading && (
            <Loader2 className="w-4 h-4 text-sky-500 animate-spin" />
          )}
        </div>

        {isLoading ? (
          <ul className="divide-y divide-sky-100">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="px-4 py-4">
                <div className="h-4 bg-sky-100 rounded animate-pulse" style={{ width: `${40 + i * 12}%` }} />
              </li>
            ))}
          </ul>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-14">
            <div className="w-12 h-12 rounded-full bg-sky-50 border border-sky-200 flex items-center justify-center mb-3">
              <Inbox className="w-5 h-5 text-sky-500" />
            </div>
            <p className="text-sm font-medium text-slate-800">
              {search.trim() ? "No matching reasons" : `No "${meta.label}" reasons yet`}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {search.trim()
                ? "Try a different search term."
                : "Add the first reason above so it can be selected during a status update."}
            </p>
            {search.trim() && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="mt-3 text-xs font-medium text-blue-600 hover:underline"
              >
                Clear search
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-sky-100">
            {filtered.map((reason) => {
              const isEditing = editingReason === reason;
              const isDeleting = pendingDelete === reason;

              return (
                <li key={reason} className="group px-4 py-3 hover:bg-sky-50/50 transition-colors">
                  {isEditing ? (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <input
                        autoFocus
                        value={editValue}
                        maxLength={MAX_REASON_LENGTH}
                        onChange={(e) => {
                          setEditValue(e.target.value);
                          if (editError) setEditError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleUpdate(reason);
                          }
                          if (e.key === "Escape") setEditingReason(null);
                        }}
                        aria-label={`Edit reason ${reason}`}
                        className="flex-1 px-3 py-2 text-sm bg-white border border-sky-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-100 focus:border-sky-400"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleUpdate(reason)}
                          disabled={updateMutation.isPending}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                        >
                          {updateMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingReason(null);
                            setEditError(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-sky-200 text-slate-600 rounded-lg hover:bg-sky-50 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      </div>
                      {editError && (
                        <span className="text-xs text-red-600 sm:ml-2">{editError}</span>
                      )}
                    </div>
                  ) : isDeleting ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-sm text-slate-700">
                        <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                        Delete <span className="font-medium">&ldquo;{reason}&rdquo;</span>? It will no
                        longer be selectable.
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => deleteMutation.mutate(reason)}
                          disabled={deleteMutation.isPending}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
                        >
                          {deleteMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(null)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-sky-200 text-slate-600 rounded-lg hover:bg-sky-50 transition-colors"
                        >
                          Keep
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2.5 text-sm text-slate-800 min-w-0">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.accentDot}`} />
                        <span className="truncate">{reason}</span>
                      </span>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => startEdit(reason)}
                          disabled={isBusy}
                          aria-label={`Edit ${reason}`}
                          title="Edit"
                          className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg disabled:opacity-40 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingReason(null);
                            setPendingDelete(reason);
                          }}
                          disabled={isBusy}
                          aria-label={`Delete ${reason}`}
                          title="Delete"
                          className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
