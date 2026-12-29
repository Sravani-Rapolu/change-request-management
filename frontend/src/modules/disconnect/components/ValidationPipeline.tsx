"use client";

import { Clock } from "lucide-react";
import { useAppStore, PipelineStepStatus, PipelineStepState, ToolPipeline } from "@disconnect/store";
import { TicketStepper } from "./TicketStepper";
import { TicketCard } from "./TicketCard";
import React, { useState } from "react";
import { mapNodeKeyToPipelineId, generateStepLabel } from "@disconnect/utils/pipelineStepMapping";
import { ChevronDown, ChevronUp } from "lucide-react";
import { isFailureStatus, isTerminalStatus, isSuccessStatus } from "@disconnect/utils/statusRules";

function getToolLabel(toolName: string): string {
  if (toolName === "check_status" || toolName === "get_ticket_status") return "Checking Status";
  if (toolName.startsWith("agent_validation")) return "Running Validation";
  if (toolName.startsWith("agent_disconnect")) return "Initiate Disconnect Order";
  return toolName.replace(/_/g, " ");
}

// Map validation node keys to step IDs - uses dynamic pattern-based matching
function mapNodeKeyToStepId(nodeKey: string): string | null {
  return mapNodeKeyToPipelineId(nodeKey);
}

// PipelineStepsRow replaced by TicketStepper for run_workflow

function SingleToolPipeline({ pipeline, tickets, stepDataMap: externalStepDataMap }: { pipeline: ToolPipeline, tickets?: any[], stepDataMap?: Record<string, { timestamp?: string; data?: Record<string, unknown> }> }) {
  const { toolName, steps } = pipeline;
  const allWaiting = steps.every((s) => s.status === "waiting");
  const allDone = steps.every((s) => isTerminalStatus(s.status));
  const hasFailed = steps.some((s) => isFailureStatus(s.status));
  const validatingTicketId = useAppStore((s) => s.validatingTicketId);
  const headerLabel = getToolLabel(toolName);
  const isDisconnect = toolName.startsWith('agent_disconnect');
  const disconnectTicketId = React.useMemo(() => {
    if (!isDisconnect) return null;
    // Resolve disconnect ticket from step payloads to avoid leaking the previous validation ticket.
    for (let i = steps.length - 1; i >= 0; i--) {
      const data = steps[i].data as Record<string, unknown> | undefined;
      const raw = data?.ticket_id;
      if (typeof raw === 'string' && raw.trim()) return raw;
      if (typeof raw === 'number') return String(raw);
    }
    return null;
  }, [isDisconnect, steps]);
  const displayTicketId = isDisconnect ? disconnectTicketId : validatingTicketId;
  const ticketSuffix = displayTicketId && (toolName.startsWith("agent_validation") || isDisconnect) ? ` — Ticket #${displayTicketId}` : '';
  const headerSub = allWaiting ? "Awaiting trigger" : allDone ? (hasFailed ? "Failed" : "Complete") : "In Progress";

  // Build stepDataMap from the pipeline steps' own data/timestamp
  // (populated by STATE_SNAPSHOT events via the store), merged with any external map
  const mergedStepDataMap = React.useMemo(() => {
    const map: Record<string, { timestamp?: string; data?: Record<string, unknown> }> = { ...(externalStepDataMap || {}) };
    for (const s of steps) {
      if (s.data && Object.keys(s.data).length > 0) {
        map[s.id] = {
          timestamp: s.timestamp ?? map[s.id]?.timestamp,
          data: { ...(map[s.id]?.data || {}), ...(s.data as Record<string, unknown>) },
        };
      } else if (s.timestamp && !map[s.id]) {
        map[s.id] = { timestamp: s.timestamp };
      }
    }
    return map;
  }, [steps, externalStepDataMap]);

  let content = null;
  
  if (toolName.startsWith("agent_validation")) {
    content = (
      <div className="px-5 py-4">
        <TicketStepper
          steps={steps.map((s) => ({ id: s.id, label: s.label, status: s.status, data: s.data as Record<string, unknown> | undefined, timestamp: s.timestamp ?? undefined }))}
          stepDataMap={mergedStepDataMap}
        />
      </div>
    );
  } else if (toolName === "check_status") {
    content = (
      <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {tickets?.map((ticket) => (
          <TicketCard
            key={ticket.id}
            id={ticket.id}
            status={ticket.status}
            summary={ticket.summary || ticket.label}
            // Add onApprove/onView handlers as needed
          />
        ))}
      </div>
    );
  } else {
    // Default content for other tool types (including run_disconnect_order)
    content = (
      <div className="px-5 py-4">
        <TicketStepper
          steps={steps.map((s) => ({ id: s.id, label: s.label, status: s.status, data: s.data as Record<string, unknown> | undefined, timestamp: s.timestamp ?? undefined }))}
          stepDataMap={mergedStepDataMap}
        />
      </div>
    );
  }

  // Use amber theming for disconnect, sky for validation
  const borderColor = isDisconnect ? 'border-amber-100' : 'border-sky-100';
  const headerBg = isDisconnect ? 'bg-amber-50/50' : 'bg-sky-50/50';

  return (
    <div className={`border ${borderColor} rounded-lg overflow-visible`}>
      <div className={`px-4 py-2 border-b ${borderColor} flex items-center justify-between ${headerBg}`}>
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              allDone ? "bg-emerald-400" : allWaiting ? "bg-slate-300" : "bg-amber-400 animate-pulse"
            }`}
          />
          <h4 className="text-xs font-semibold text-slate-700">{headerLabel}{ticketSuffix}</h4>
          <span className="text-[10px] text-slate-400">{headerSub}</span>
        </div>
        <div className="flex items-center gap-1 text-[10px] text-slate-400">
          <Clock className="w-3 h-3" />
          <span>{steps.length} {isDisconnect ? 'steps' : 'systems'}</span>
        </div>
      </div>
      {content}
    </div>
  );
}

export default function ValidationPipeline({ result, validationNodes, steps, pipelineToolName }: { result?: any; validationNodes?: Record<string, any>; steps?: PipelineStepState[]; pipelineToolName?: string }) {
  // All hooks are called unconditionally (Rules of Hooks) — the `steps` prop
  // path below returns early, but the hooks are still declared above it so
  // hook order never changes across renders/prop changes.
  const resetAllPipelines = useAppStore((s) => s.resetAllPipelines);
  const setPipelineSteps = useAppStore((s) => s.setPipelineSteps);
  const toolPipelines = useAppStore((s) => s.toolPipelines);
  const pipelineVisible = useAppStore((s) => s.pipelineVisible);

  const stepDataMap = React.useMemo(() => {
    if (!validationNodes) return {};
    const dataMap: Record<string, { timestamp?: string; data?: Record<string, unknown> }> = {};
    Object.entries(validationNodes).forEach(([nodeKey, nodeData]) => {
      const stepId = mapNodeKeyToStepId(nodeKey);
      if (stepId) {
        dataMap[stepId] = {
          timestamp: nodeData?.timestamp,
          data: nodeData?.data || {}
        };
      }
    });
    return dataMap;
  }, [validationNodes]);

  React.useEffect(() => {
    // When `steps` is provided as a prop, this component renders the "live"
    // path below and must not touch the store-driven pipeline state.
    if (steps && steps.length > 0) return;
    // Only reset + repopulate when a real result payload with steps is passed
    // in. An empty/placeholder result must not wipe the live pipeline, or
    // switching tabs (which re-renders this component with a fresh empty
    // `result` reference) would erase all in-progress steps.
    if (result && Array.isArray(result.steps) && result.steps.length > 0) {
      resetAllPipelines();
      setPipelineSteps(result.steps);
    }
  }, [result, resetAllPipelines, setPipelineSteps, steps]);

  const fallbackPipeline = React.useMemo(() => {
    if (steps && steps.length > 0) return null;
    if (toolPipelines.length > 0) return null;

    // Build steps dynamically from whatever nodes the backend provides
    if (validationNodes && Object.keys(validationNodes).length > 0) {
      const builtSteps: { id: string; label: string; status: PipelineStepStatus }[] = [];

      Object.entries(validationNodes).forEach(([nodeKey, nodeData]) => {
        const stepId = mapNodeKeyToStepId(nodeKey);
        if (!stepId) return;

        const rawStatus = nodeData?.status;
        const status: PipelineStepStatus = isFailureStatus(rawStatus)
          ? 'failed'
          : (isSuccessStatus(rawStatus) || nodeData?.data)
          ? 'completed'
          : 'waiting';

        builtSteps.push({ id: stepId, label: generateStepLabel(stepId), status });
      });

      if (builtSteps.length > 0) {
        return { toolName: "validation_pipeline", steps: builtSteps };
      }
    }

    // No data available — no fallback pipeline
    return null;
  }, [toolPipelines.length, validationNodes, steps]);

  // If steps are provided as a prop, render them directly (no animation — show real status from events)
  if (steps && steps.length > 0) {
    const toolName = pipelineToolName || "validation_pipeline";
    const subtitle = toolName.startsWith("agent_disconnect") ? "Live Disconnect Pipeline" : "Live Validation Pipeline";
    return (
      <div className="bg-white border border-sky-200 rounded-xl shadow-sm">
        <div className="px-5 py-3 border-b border-sky-100 flex items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-700">OE Assistant</h3>
          <span className="text-xs text-slate-400 ml-1">{subtitle}</span>
        </div>
        <div className="px-4 py-3 flex flex-col gap-3">
          <SingleToolPipeline
            pipeline={{ toolName, steps }}
            stepDataMap={{}}
          />
        </div>
      </div>
    );
  }

  if (!fallbackPipeline && (!pipelineVisible || toolPipelines.length === 0)) {
    return (
      <div className="bg-white border border-sky-200 rounded-xl shadow-sm">
        <div className="px-5 py-3 flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-slate-300" />
          <h3 className="text-sm font-semibold text-slate-700">OE Assistant</h3>
          <span className="text-xs text-slate-400 ml-1">Awaiting trigger</span>
        </div>
      </div>
    );
  }

  return <ExpandableValidationPipeline toolPipelines={toolPipelines} fallbackPipeline={fallbackPipeline} result={result} stepDataMap={stepDataMap} />;
}

function ExpandableValidationPipeline({ toolPipelines, fallbackPipeline, result, stepDataMap }: {
  toolPipelines: ToolPipeline[];
  fallbackPipeline: { toolName: string; steps: { id: string; label: string; status: PipelineStepStatus }[] } | null;
  result?: any;
  stepDataMap: Record<string, { timestamp?: string; data?: Record<string, unknown> }>;
}) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="bg-white border border-sky-200 rounded-xl shadow-sm">
      {/* Header — always visible, toggles collapse */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-sky-50/50 rounded-xl transition-colors"
      >
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-700">OE Assistant</h3>
          <span className="text-xs text-slate-400 ml-1">
            {toolPipelines.length > 0
              ? `${toolPipelines.length} tool${toolPipelines.length > 1 ? "s" : ""}`
              : fallbackPipeline ? "Validation Pipeline" : "Awaiting trigger"
            }
          </span>
        </div>
        {expanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>

      {/* Collapsible body */}
      {expanded && (
        <div className="px-4 py-3 flex flex-col gap-3 border-t border-sky-100">
          {toolPipelines.length > 0 ? (
            toolPipelines.map((pipeline) => (
              <SingleToolPipeline
                key={pipeline.toolName}
                pipeline={pipeline}
                tickets={pipeline.toolName === "check_status" ? result?.[pipeline.toolName]?.tickets : undefined}
                stepDataMap={stepDataMap}
              />
            ))
          ) : fallbackPipeline ? (
            <SingleToolPipeline
              key={fallbackPipeline.toolName}
              pipeline={fallbackPipeline}
              stepDataMap={stepDataMap}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}