"use client";

import React, { useMemo, useState, useEffect } from "react";
import { useAppStore } from "@disconnect/store";
import type { PipelineStepState, PipelineStepStatus } from "@disconnect/store";
import { CircuitBoard, CheckCircle2, XCircle, Loader2, Clock, MinusCircle } from "lucide-react";
import "./WorkflowStreamingLoader.css";

const EMPTY_STEPS: PipelineStepState[] = [];

function StepStatusIcon({ status }: { status: PipelineStepStatus }) {
  switch (status) {
    case "completed":
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
    case "error":
    case "failed":
      return <XCircle className="w-4 h-4 text-rose-600 shrink-0" />;
    case "processing":
      return <Loader2 className="w-4 h-4 text-sky-600 shrink-0 animate-spin" />;
    case "skipped":
      return <MinusCircle className="w-4 h-4 text-slate-400 shrink-0" />;
    default:
      return <Clock className="w-4 h-4 text-slate-300 shrink-0" />;
  }
}

const STEP_STATUS_LABEL: Record<PipelineStepStatus, string> = {
  waiting: "Waiting",
  processing: "Running",
  completed: "Passed",
  error: "Failed",
  failed: "Failed",
  skipped: "Skipped",
  unknown: "Unknown",
};

const STEP_STATUS_BADGE: Record<PipelineStepStatus, string> = {
  waiting: "bg-slate-100 text-slate-500",
  processing: "bg-sky-100 text-sky-700",
  completed: "bg-emerald-100 text-emerald-700",
  error: "bg-rose-100 text-rose-700",
  failed: "bg-rose-100 text-rose-700",
  skipped: "bg-slate-100 text-slate-500",
  unknown: "bg-slate-100 text-slate-500",
};

// Parse the final agent_validation tool result into stable step rows so the
// per-step outcome survives tab switches / component remounts (the live
// Zustand pipeline is transient and can be cleared).
function parseResultSteps(result: unknown): PipelineStepState[] {
  if (result == null) return [];
  const text = typeof result === "string" ? result : safeStringify(result);
  if (!text) return [];

  const out: PipelineStepState[] = [];
  const seen = new Set<string>();

  const blocks = text.split(/\n\n+/);
  for (const block of blocks) {
    const nameMatch = block.match(/Node\s+\d+:\s*(.+)/i);
    const statusMatch = block.match(/Status:\s*(.+)/i);
    if (nameMatch && statusMatch) {
      const name = nameMatch[1].trim();
      const status = mapResultStatus(statusMatch[1]);
      const id = name.toLowerCase().replace(/\s+/g, "_");
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, label: name, status });
    }
  }

  if (out.length === 0) {
    const lines = text.split("\n");
    let pendingName: string | null = null;
    for (const line of lines) {
      const nm = line.match(/Node\s+\d+:\s*(.+)/i);
      if (nm) {
        pendingName = nm[1].trim();
        continue;
      }
      const sm = line.match(/Status:\s*(.+)/i);
      if (sm && pendingName) {
        const status = mapResultStatus(sm[1]);
        const id = pendingName.toLowerCase().replace(/\s+/g, "_");
        if (!seen.has(id)) {
          seen.add(id);
          out.push({ id, label: pendingName, status });
        }
        pendingName = null;
      }
    }
  }
  return out;
}

function safeStringify(v: unknown): string {
  try {
    return JSON.stringify(v);
  } catch {
    return "";
  }
}

function mapResultStatus(raw: string): PipelineStepStatus {
  const s = raw.replace(/^[^\w]+/, "").trim().toUpperCase();
  if (s.includes("PASSED") || s.includes("SUCCESS") || s.includes("COMPLETED")) return "completed";
  if (s.includes("FAILED") || s.includes("ERROR")) return "failed";
  if (s.includes("PROGRESS") || s.includes("RUNNING")) return "processing";
  if (s.includes("SKIPPED")) return "skipped";
  return "unknown";
}

/**
 * Inline chat widget rendered by `useRenderToolCall` for `agent_validation`
 * and `agent_disconnect`. Supports both flows via the `toolPrefix` prop.
 *
 * Renders a persistent progress task bar with each pipeline step and its
 * result. Used both while validation is in progress (`isComplete=false`)
 * and after it finishes (`isComplete=true`) so the outcome per step stays
 * visible in chat history even when the user switches tabs.
 */
export function WorkflowStreamingLoader({
  ticketId,
  isComplete = false,
  result,
  toolCallId,
  toolPrefix = "agent_validation",
}: {
  ticketId?: string;
  isComplete?: boolean;
  result?: unknown;
  toolCallId?: string;
  toolPrefix?: "agent_validation" | "agent_disconnect" | string;
}) {
  const [elapsed, setElapsed] = useState(0);
  const isDisconnect = toolPrefix.startsWith("agent_disconnect");
  const setValidatingTicketId = useAppStore((s) => s.setValidatingTicketId);
  const saveCompletedWorkflowSnapshot = useAppStore(
    (s) => s.saveCompletedWorkflowSnapshot
  );

  // Live pipeline (only used while running or as a source for the completion snapshot).
  const liveSteps = useAppStore(
    (s) => s.toolPipelines.find((p) => p.toolName.startsWith(toolPrefix))?.steps
  );
  const validatingTicketId = useAppStore((s) => s.validatingTicketId);

  // Frozen per-tool-call snapshot from the persistent store. Once written
  // it never changes, so this widget instance is immune to later runs.
  const persistedSnapshot = useAppStore((s) =>
    toolCallId ? s.completedWorkflowSnapshots[toolCallId] : undefined
  );

  // Steps parsed from the tool call's final result payload (also stable).
  const resultSteps = useMemo(
    () => (isComplete ? parseResultSteps(result) : EMPTY_STEPS),
    [isComplete, result]
  );

  // On the transition to complete, save a snapshot in the store keyed by
  // toolCallId. Prefer the live pipeline (has real per-step statuses),
  // then fall back to parsed result if the store was already reset.
  useEffect(() => {
    if (!isComplete || !toolCallId) return;
    if (persistedSnapshot) return; // already saved

    let snapshotSteps: PipelineStepState[] = [];
    if (liveSteps && liveSteps.length > 0) {
      snapshotSteps = liveSteps.map((s) => ({ ...s }));
    } else if (resultSteps.length > 0) {
      snapshotSteps = resultSteps;
    }
    if (snapshotSteps.length === 0) return;

    saveCompletedWorkflowSnapshot(toolCallId, {
      steps: snapshotSteps,
      ticketId: ticketId ?? validatingTicketId ?? null,
    });
  }, [
    isComplete,
    toolCallId,
    persistedSnapshot,
    liveSteps,
    resultSteps,
    ticketId,
    validatingTicketId,
    saveCompletedWorkflowSnapshot,
  ]);

  // Choose the render source. When complete this widget is fully isolated
  // from the live store — it always reads its own frozen snapshot.
  const steps: PipelineStepState[] = isComplete
    ? persistedSnapshot?.steps && persistedSnapshot.steps.length > 0
      ? persistedSnapshot.steps
      : resultSteps.length > 0
        ? resultSteps
        : liveSteps ?? EMPTY_STEPS
    : liveSteps ?? EMPTY_STEPS;

  const displayTicketId = isComplete
    ? persistedSnapshot?.ticketId ?? ticketId ?? validatingTicketId ?? null
    : validatingTicketId ?? ticketId ?? null;

  useEffect(() => {
    if (isComplete || isDisconnect) return;
    if (ticketId && useAppStore.getState().validatingTicketId !== ticketId) {
      setValidatingTicketId(ticketId);
    }
  }, [isComplete, isDisconnect, ticketId, setValidatingTicketId]);

  useEffect(() => {
    if (isComplete) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [isComplete]);

  const completedCount = steps.filter(
    (s) =>
      s.status === "completed" ||
      s.status === "error" ||
      s.status === "failed" ||
      s.status === "skipped"
  ).length;
  const totalCount = steps.length || 1;
  const rawProgressPct = Math.round((completedCount / totalCount) * 100);
  const progressPct = isComplete ? 100 : rawProgressPct;

  const failedCount = steps.filter(
    (s) => s.status === "error" || s.status === "failed"
  ).length;
  const passedCount = steps.filter((s) => s.status === "completed").length;
  const skippedCount = steps.filter((s) => s.status === "skipped").length;

  const activeStep = steps.find((s) => s.status === "processing");
  const lastDoneStep = [...steps]
    .reverse()
    .find(
      (s) =>
        s.status === "completed" ||
        s.status === "error" ||
        s.status === "failed"
    );

  const workflowLabel = isDisconnect ? "Disconnect" : "Validation";

  const hasFailure = failedCount > 0;
  const phaseMessage = isComplete
    ? hasFailure
      ? `${workflowLabel} completed with ${failedCount} failed step${failedCount === 1 ? "" : "s"}`
      : isDisconnect ? "Disconnect order processed successfully" : "All systems validated successfully"
    : activeStep
      ? `${isDisconnect ? "Processing" : "Validating"} ${activeStep.label}…`
      : lastDoneStep
        ? `${lastDoneStep.label} done — preparing next…`
        : `Initializing ${workflowLabel.toLowerCase()} engine…`;

  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;
  const timeStr =
    minutes > 0
      ? `${minutes}m ${seconds.toString().padStart(2, "0")}s`
      : `${seconds}s`;

  const containerClass = isComplete
    ? hasFailure
      ? "my-2 rounded-xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-orange-50 shadow-sm overflow-hidden"
      : "my-2 rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50 shadow-sm overflow-hidden"
    : "my-2 rounded-xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-indigo-50 shadow-sm overflow-hidden";

  const barTrackClass = isComplete
    ? hasFailure
      ? "h-1.5 w-full bg-rose-100 overflow-hidden"
      : "h-1.5 w-full bg-emerald-100 overflow-hidden"
    : "h-1.5 w-full bg-sky-100 overflow-hidden";

  const barFillClass = isComplete
    ? hasFailure
      ? "h-full rounded-full wsl-progress-bar-failed transition-all duration-700 ease-out"
      : "h-full rounded-full wsl-progress-bar-complete transition-all duration-700 ease-out"
    : "h-full rounded-full wsl-progress-bar transition-all duration-700 ease-out";

  const orbIcon = isComplete ? (
    hasFailure ? (
      <XCircle className="relative w-5 h-5 text-rose-600" />
    ) : (
      <CheckCircle2 className="relative w-5 h-5 text-emerald-600" />
    )
  ) : (
    <CircuitBoard className="relative w-5 h-5 text-sky-600" />
  );

  const title = isComplete
    ? hasFailure
      ? `${workflowLabel} Failed`
      : `${workflowLabel} Complete`
    : `${workflowLabel} Workflow`;

  return (
    <div className={containerClass}>
      <div className={barTrackClass}>
        <div
          className={barFillClass}
          style={{ width: `${Math.max(progressPct, 5)}%` }}
        />
      </div>

      <div className="flex items-start gap-3 p-4">
        <div className="relative mt-0.5 flex items-center justify-center w-9 h-9 shrink-0">
          {!isComplete && (
            <>
              <span className="absolute inset-0 rounded-full bg-sky-400/20 wsl-ping-ring" />
              <span className="absolute inset-1 rounded-full bg-sky-400/30 wsl-ping-ring-delayed" />
            </>
          )}
          {orbIcon}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-semibold text-sm text-slate-800">
              {title}
              {displayTicketId ? ` — Ticket #${displayTicketId}` : ""}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-sky-700 bg-sky-100 px-1.5 py-0.5 rounded-full">
                {completedCount}/{totalCount}
              </span>
              {isComplete && passedCount > 0 && (
                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-full">
                  {passedCount} passed
                </span>
              )}
              {isComplete && failedCount > 0 && (
                <span className="text-[11px] font-medium text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded-full">
                  {failedCount} failed
                </span>
              )}
              {isComplete && skippedCount > 0 && (
                <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-full">
                  {skippedCount} skipped
                </span>
              )}
              {!isComplete && (
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {timeStr}
                </span>
              )}
            </div>
          </div>

          {steps.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {steps.map((step) => {
                const label = step.label || step.id;
                const statusLabel = STEP_STATUS_LABEL[step.status] ?? step.status;
                const badgeClass = STEP_STATUS_BADGE[step.status] ?? STEP_STATUS_BADGE.unknown;
                const rowClass =
                  step.status === "processing"
                    ? "flex items-center justify-between gap-2 rounded-md bg-white/70 border border-sky-100 px-2 py-1.5"
                    : "flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-white/60";
                return (
                  <li key={step.id} className={rowClass}>
                    <div className="flex items-center gap-2 min-w-0">
                      <StepStatusIcon status={step.status} />
                      <span
                        className="text-xs font-medium text-slate-700 truncate"
                        title={label}
                      >
                        {label}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${badgeClass}`}
                    >
                      {statusLabel}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Legacy green confirmation card. Kept for backward compatibility.
 * Prefer `<WorkflowStreamingLoader isComplete />` which preserves per-step
 * results in chat history.
 */
export function WorkflowCompleteCard() {
  return <WorkflowStreamingLoader isComplete />;
}

/**
 * Per-ticket feedback card rendered immediately after WorkflowCompleteCard.
 * Reads submitted state from the Zustand store so it updates reactively
 * even when CopilotKit caches the parent render-tool-call output.
 */
export function WorkflowFeedbackCard({
  completedTicketId,
  messageId,
  onThumbsUp,
  onThumbsDown,
}: {
  completedTicketId: string | null;
  messageId?: string | null;
  onThumbsUp: (ticketId: string | null) => void;
  onThumbsDown: (ticketId: string | null) => void;
}) {
  const submittedFeedbackTicketIds = useAppStore((s) => s.submittedFeedbackTicketIds);
  const feedbackKey =
    completedTicketId && messageId
      ? `${completedTicketId}::${messageId}`
      : completedTicketId ?? "";
  const isSubmitted = feedbackKey ? submittedFeedbackTicketIds.includes(feedbackKey) : false;
  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
      {isSubmitted ? (
        <div className="space-y-1">
          <p className="text-sm font-medium text-emerald-700">Feedback submitted. Thank you.</p>
          {completedTicketId && (
            <p className="text-xs text-slate-600">
              Ticket: <span className="font-semibold">{completedTicketId}</span>
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-slate-700">How was the validation outcome?</p>
            {completedTicketId && (
              <p className="text-xs text-slate-600">
                Ticket: <span className="font-semibold">{completedTicketId}</span>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onThumbsUp(completedTicketId)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
              aria-label="Give thumbs up feedback"
            >
              <span className="text-base leading-none">👍</span>
              Helpful
            </button>
            <button
              type="button"
              onClick={() => onThumbsDown(completedTicketId)}
              className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 transition hover:bg-red-50"
              aria-label="Give thumbs down feedback"
            >
              <span className="text-base leading-none">👎</span>
              Not Helpful
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
