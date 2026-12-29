"use client";

import React, { useState } from "react";
import { useAgent, UseAgentUpdate, useCopilotKit } from "@copilotkit/react-core/v2";
import { useAppStore } from "@disconnect/store";
import { Search, List, Activity, CheckSquare, Play, ChevronDown, ChevronUp } from "lucide-react";

interface ActionResult {
  actionId: string;
  query: string;
  status: "running" | "done" | "error";
  summary?: string;
}

const ACTIONS = [
  {
    id: "lookup",
    label: "Lookup",
    icon: Search,
    placeholder: "Ticket ID (e.g. INC-2045734)",
    buildPrompt: (v: string) => `lookup ${v.trim()}`,
    color: "blue",
  },
  {
    id: "list",
    label: "List Queue",
    icon: List,
    placeholder: "Queue name (approval / exception / completed)",
    buildPrompt: (v: string) => `list ${v.trim()} queue`,
    color: "violet",
  },
  {
    id: "status",
    label: "Status",
    icon: Activity,
    placeholder: "System name (e.g. CASPER)",
    buildPrompt: (v: string) => `check status of system ${v.trim()}`,
    color: "amber",
  },
  {
    id: "check",
    label: "Check Field",
    icon: CheckSquare,
    placeholder: "field ticket_id (e.g. circuit_type INC-2045734)",
    buildPrompt: (v: string) => `check ${v.trim()}`,
    color: "emerald",
  },
] as const;

type ActionId = (typeof ACTIONS)[number]["id"];

const colorMap: Record<string, { badge: string; btn: string; border: string; dot: string }> = {
  blue:   { badge: "bg-blue-50 text-blue-700 border-blue-200",   btn: "bg-blue-600 hover:bg-blue-700 text-white",   border: "border-blue-200", dot: "bg-blue-400" },
  violet: { badge: "bg-violet-50 text-violet-700 border-violet-200", btn: "bg-violet-600 hover:bg-violet-700 text-white", border: "border-violet-200", dot: "bg-violet-400" },
  amber:  { badge: "bg-amber-50 text-amber-700 border-amber-200",  btn: "bg-amber-500 hover:bg-amber-600 text-white",   border: "border-amber-200", dot: "bg-amber-400" },
  emerald:{ badge: "bg-emerald-50 text-emerald-700 border-emerald-200", btn: "bg-emerald-600 hover:bg-emerald-700 text-white", border: "border-emerald-200", dot: "bg-emerald-400" },
};

export default function AtomicActionsPanel() {
  const [expanded] = useState(false);
  const [inputs, setInputs] = useState<Record<ActionId, string>>({ lookup: "", list: "", status: "", check: "" });
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);

  const { agent } = useAgent({
    agentId: "validation_agent",
    updates: [UseAgentUpdate.OnMessagesChanged, UseAgentUpdate.OnRunStatusChanged],
  });
  const { copilotkit } = useCopilotKit();
  const resetAllPipelines = useAppStore((s) => s.resetAllPipelines);

  const runAction = (actionId: ActionId) => {
    const action = ACTIONS.find((a) => a.id === actionId);
    if (!action) return;
    const value = inputs[actionId].trim();
    if (!value) return;

    const prompt = action.buildPrompt(value);
    setLastResult({ actionId, query: prompt, status: "running" });

    resetAllPipelines();
    const msgId = crypto.randomUUID();
    agent.addMessage({ id: msgId, role: "user", content: prompt });
    copilotkit.runAgent({ agent });

    // Mark done after a short delay (agent handles the actual response in chat)
    setTimeout(() => setLastResult((r) => r ? { ...r, status: "done", summary: "Sent to agent — see chat below for response." } : r), 1500);
  };

  return (
    <div className="bg-white border border-sky-200 rounded-xl shadow-sm mb-3">
      {/* Header — always visible */}
      <button
        // onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-sky-50/50 rounded-xl transition-colors"
      >
        <div className="flex items-center gap-2">
          <Play className="w-4 h-4 text-blue-500" />
          <span className="text-sm font-semibold text-slate-700">Atomic Actions</span>
          <span className="text-xs text-slate-400 ml-1">Run primitive operations step-by-step</span>
        </div>
        <div className="flex items-center gap-2">
          {lastResult && (
            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${
              lastResult.status === "running" ? "bg-amber-50 text-amber-600 border-amber-200 animate-pulse" :
              lastResult.status === "done"    ? "bg-emerald-50 text-emerald-600 border-emerald-200" :
                                               "bg-red-50 text-red-600 border-red-200"
            }`}>
              {lastResult.status === "running" ? `Running: ${lastResult.actionId}…` : `Last: ${lastResult.actionId}`}
            </span>
          )}
          {expanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>
      </button>

      {/* Expanded body */}
      {expanded && (
        <div className="px-4 pb-4 border-t border-sky-100">
          <p className="text-xs text-slate-400 mt-3 mb-3">
            Each action is an atomic, independently testable step. Results stream into the pipeline and chat above/below.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {ACTIONS.map((action) => {
              const Icon = action.icon;
              const colors = colorMap[action.color];
              const isRunning = lastResult?.actionId === action.id && lastResult.status === "running";
              return (
                <div key={action.id} className={`border ${colors.border} rounded-lg p-3 flex flex-col gap-2`}>
                  <div className="flex items-center gap-2">
                    <span className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border ${colors.badge}`}>
                      <Icon className="w-3 h-3" />
                      {action.label}
                    </span>
                  </div>
                  <input
                    type="text"
                    className="w-full text-xs border border-sky-200 rounded-md px-2 py-1.5 bg-sky-50/50 text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
                    placeholder={action.placeholder}
                    value={inputs[action.id]}
                    onChange={(e) => setInputs((prev) => ({ ...prev, [action.id]: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === "Enter") runAction(action.id); }}
                    disabled={isRunning}
                  />
                  <button
                    onClick={() => runAction(action.id)}
                    disabled={isRunning || !inputs[action.id].trim()}
                    className={`flex items-center justify-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${colors.btn} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {isRunning ? (
                      <span className="flex items-center gap-1"><span className="animate-spin">⟳</span> Running…</span>
                    ) : (
                      <><Play className="w-3 h-3" /> Run</>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Last result summary */}
          {lastResult?.status === "done" && (
            <div className="mt-3 flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span><span className="font-semibold">{lastResult.actionId}</span> — {lastResult.summary}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
