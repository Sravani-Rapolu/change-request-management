"use client";

import React, { useEffect, useState } from "react";
import agentManifestService from "@disconnect/services/agentManifestService";

import type { AgentManifest, AgentListItem, WorkflowNode } from "@disconnect/types/agentManifest";
import {
  Bot, ChevronDown, ChevronUp, Package, Calendar, HardDrive, Database,
  FlaskConical, Zap, User, ArrowRight, Shield, CheckCircle2, BookOpen,
  Layers, XCircle, GitBranch, Settings, Link2, Server, Eye,
} from "lucide-react";

// ── Helpers ────────────────────────────────────────────────────────────────────

const NODE_ICONS: Record<number, React.ReactNode> = {
  1: <Package className="w-4 h-4" />,
  2: <Calendar className="w-4 h-4" />,
  3: <HardDrive className="w-4 h-4" />,
  4: <Database className="w-4 h-4" />,
  5: <FlaskConical className="w-4 h-4" />,
  6: <Zap className="w-4 h-4" />,
  7: <User className="w-4 h-4" />,
};

const NODE_COLORS: Record<number, string> = {
  1: "bg-violet-50 border-violet-200",
  2: "bg-amber-50 border-amber-200",
  3: "bg-sky-50 border-sky-200",
  4: "bg-orange-50 border-orange-200",
  5: "bg-emerald-50 border-emerald-200",
  6: "bg-cyan-50 border-cyan-200",
  7: "bg-rose-50 border-rose-200",
};

const NODE_ICON_COLORS: Record<number, string> = {
  1: "text-violet-500",
  2: "text-amber-500",
  3: "text-sky-500",
  4: "text-orange-500",
  5: "text-emerald-500",
  6: "text-cyan-500",
  7: "text-rose-500",
};

function SectionHeader({ icon, title, count, open, onToggle }: {
  icon: React.ReactNode; title: string; count?: number; open: boolean; onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      className="w-full flex items-center justify-between px-5 py-3 border-b border-sky-100 bg-sky-50/40 hover:bg-sky-50/80 transition-colors text-left"
    >
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
        <span className="text-blue-500">{icon}</span>
        {title}
        {count !== undefined && (
          <span className="text-xs font-normal text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{count}</span>
        )}
      </div>
      {open ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
    </button>
  );
}

function Chip({ label, variant = "default" }: { label: string; variant?: "default" | "green" | "blue" | "amber" | "red" }) {
  const cls = {
    default: "bg-slate-50 text-slate-600 border-slate-200",
    green:   "bg-emerald-50 text-emerald-700 border-emerald-200",
    blue:    "bg-blue-50 text-blue-700 border-blue-200",
    amber:   "bg-amber-50 text-amber-700 border-amber-200",
    red:     "bg-red-50 text-red-600 border-red-200",
  }[variant];
  return <span className={`text-[11px] px-2 py-0.5 border rounded-full font-mono ${cls}`}>{label}</span>;
}

// ── NodeCard ──────────────────────────────────────────────────────────────────

function NodeCard({ node }: { node: WorkflowNode }) {
  const [expanded, setExpanded] = useState(false);
  const colorBorder = NODE_COLORS[node.stepIndex] ?? "bg-slate-50 border-slate-200";
  const iconColor = NODE_ICON_COLORS[node.stepIndex] ?? "text-slate-500";

  return (
    <div className={`border rounded-xl overflow-hidden ${colorBorder}`}>
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-start gap-3 px-4 py-3 text-left"
      >
        <div className={`mt-0.5 shrink-0 ${iconColor}`}>{NODE_ICONS[node.stepIndex] ?? <Database className="w-4 h-4" />}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Step {node.stepIndex}</span>
            <span className="text-xs font-semibold text-slate-800">{node.label}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{node.description}</p>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <span className="text-[10px] px-2 py-0.5 bg-white/70 border border-slate-200 rounded text-slate-500 font-mono">{node.tool}</span>
            <span className="text-[10px] text-slate-400">{node.toolSource}</span>
          </div>
        </div>
        {expanded ? <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" />}
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-3 border-t border-slate-200 pt-3 bg-white/50">
          {/* Node identifiers */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span className="font-medium text-slate-600">ID:</span>
            <code className="bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded text-slate-600">{node.id}</code>
            <span className="text-slate-300">|</span>
            <span className="font-medium text-slate-600">Function:</span>
            <code className="bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded text-slate-600">{node.name}</code>
          </div>

          {/* Inputs / Outputs */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-1">Inputs</p>
              <div className="flex flex-wrap gap-1">
                {node.inputs.map(i => <Chip key={i} label={i} variant="blue" />)}
              </div>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-1">Outputs</p>
              <div className="flex flex-wrap gap-1">
                {node.outputs.map(o => <Chip key={o} label={o} variant="green" />)}
              </div>
            </div>
          </div>

          {/* Routing */}
          <div className="flex items-center gap-4 text-[11px]">
            <span className="text-slate-500">On success → <span className="font-semibold text-emerald-700">{node.onSuccess}</span></span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-500">On failure → <span className="font-semibold text-red-600">{node.onFailure}</span></span>
          </div>

          {/* Retry */}
          <div className="text-[11px] text-slate-500">
            <span className="font-medium text-slate-600">Retry:</span>{" "}
            {node.retryPolicy.maxAttempts}× — {node.retryPolicy.backoffStrategy}
            {node.retryPolicy.retryOn && (
              <span className="text-slate-400"> ({node.retryPolicy.retryOn.join(", ")})</span>
            )}
          </div>

          {/* Note */}
          {node.note && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">{node.note}</p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

export default function AgentManifestExplorer() {
  const [manifest, setManifest] = useState<AgentManifest | null>(null);
  const [agents, setAgents] = useState<AgentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({
    nodes: true, state: false, workflow: false,
    processSteps: false, rules: false, guardrails: false, coverage: true, deps: true,
  });

  useEffect(() => {
    agentManifestService.getAgents().then(setAgents).catch(() => setAgents([]));
    agentManifestService
      .getManifest()
      .then(setManifest)
      .catch(() => setError("Failed to load agent manifest"))
      .finally(() => setLoading(false));
  }, []);

  const toggle = (key: string) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }));

  if (loading) {
    return (
      <div className="space-y-3 animate-pulse">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-slate-100 rounded-xl h-16" />
        ))}
      </div>
    );
  }

  if (error || !manifest) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-sm text-red-600">
        {error ?? "No manifest data available."}
      </div>
    );
  }

  const reqFields  = manifest.state.fields.filter(f => f.required);
  const optFields  = manifest.state.fields.filter(f => !f.required);

  return (
    <div className="space-y-4">

      {/* ── Agents List ───────────────────────────────────────────────────── */}
      {agents.length > 0 && (
        <div className="bg-white border border-sky-200 rounded-xl shadow-sm p-4">
          <p className="text-[10px] uppercase font-semibold text-slate-400 tracking-wide mb-3 flex items-center gap-1">
            <Bot className="w-3 h-3" /> Available Agents
          </p>
          <div className="flex flex-wrap gap-3">
            {agents.map((a) => {
              const isValidation = a.id.toLowerCase().includes("validation");
              const AgentIcon = isValidation ? CheckCircle2 : Zap;
              const iconColor = isValidation ? "text-emerald-500" : "text-amber-500";
              const iconBg = isValidation ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200";
              return (
                <div
                  key={a.id}
                  className="flex items-start gap-3 px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-xs min-w-65 max-w-sm"
                >
                  <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${iconBg}`}>
                    <AgentIcon className={`w-3.5 h-3.5 ${iconColor}`} />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    {/* Name + version */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold font-mono text-[11px] text-slate-700">
                        {a.display_name}
                      </p>
                      {a.version && (
                        <span className="text-[9px] px-1.5 py-0.5 bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-full font-medium">v{a.version}</span>
                      )}
                    </div>
                    {/* Description */}
                    {a.description && (
                      <p className="text-[10px] text-slate-500 leading-relaxed">{a.description}</p>
                    )}
                    {/* Source / Entry */}
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5">
                      {a.source_file && (
                        <span className="text-[10px] text-slate-400">
                          <span className="font-medium text-slate-500">Source:</span>{" "}
                          <code className="bg-slate-100 px-1 rounded">{a.source_file}</code>
                        </span>
                      )}
                      {a.entry_function && (
                        <span className="text-[10px] text-slate-400">
                          <span className="font-medium text-slate-500">Entry:</span>{" "}
                          <code className="bg-slate-100 px-1 rounded">{a.entry_function}()</code>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="bg-white border border-sky-200 rounded-xl shadow-sm overflow-hidden">

      {/* ── Agent Header ──────────────────────────────────────────────────── */}
      <div className="px-5 py-4 border-b border-sky-100 bg-linear-to-r from-blue-50 to-sky-50">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900">{manifest.agent.name}</h2>
              <span className="text-xs px-2 py-0.5 bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-full font-medium">v{manifest.version}</span>
              <span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 border border-blue-200 rounded-full">{manifest.agent.id}</span>
            </div>
            <p className="text-xs text-slate-500 mt-1">{manifest.agent.description}</p>
            <div className="flex flex-wrap gap-3 mt-2 text-xs text-slate-500">
              <span><span className="font-medium text-slate-600">Source:</span> <code className="bg-slate-100 px-1 rounded">{manifest.agent.sourceFile}</code></span>
              <span><span className="font-medium text-slate-600">Entry:</span> <code className="bg-slate-100 px-1 rounded">{manifest.agent.entryFunction}()</code></span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Pipeline Nodes ────────────────────────────────────────────────── */}
      <SectionHeader icon={<Layers className="w-4 h-4" />} title="Workflow Nodes" count={manifest.nodes.length} open={open.nodes} onToggle={() => toggle("nodes")} />
      {open.nodes && (
        <div className="px-5 py-4 space-y-2">
          {/* Mini pipeline strip */}
          <div className="flex flex-wrap items-center gap-1 mb-3 pb-3 border-b border-sky-50">
            {manifest.nodes.map((node, idx) => (
              <React.Fragment key={node.id}>
                <div className={`text-[10px] font-semibold px-2 py-1 rounded border ${NODE_COLORS[node.stepIndex]} ${NODE_ICON_COLORS[node.stepIndex]}`}>
                  {node.label.split(" ")[0]}
                </div>
                {idx < manifest.nodes.length - 1 && <ArrowRight className="w-3 h-3 text-slate-300 shrink-0" />}
              </React.Fragment>
            ))}
            <ArrowRight className="w-3 h-3 text-slate-300 shrink-0" />
            <span className="text-[10px] px-2 py-1 bg-slate-100 text-slate-500 border border-slate-200 rounded font-semibold">END</span>
          </div>
          {/* Expandable cards */}
          <div className="space-y-2">
            {manifest.nodes.map(node => <NodeCard key={node.id} node={node} />)}
          </div>
        </div>
      )}

      {/* ── State Schema ──────────────────────────────────────────────────── */}
      <SectionHeader icon={<Settings className="w-4 h-4" />} title={`State Schema (${manifest.state.schema})`} count={manifest.state.fields.length} open={open.state} onToggle={() => toggle("state")} />
      {open.state && (
        <div className="px-5 py-4 space-y-4">
          {reqFields.length > 0 && (
            <div>
              <p className="text-[10px] uppercase font-semibold text-amber-600 tracking-wide mb-2">Required Fields</p>
              <div className="space-y-1">
                {reqFields.map(f => (
                  <div key={f.name} className="flex items-start gap-2 text-xs">
                    <code className="shrink-0 text-[11px] font-mono text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">{f.name}</code>
                    <span className="text-[10px] text-slate-400 font-mono">{f.type}</span>
                    <span className="text-slate-600 flex-1">{f.description}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div>
            <p className="text-[10px] uppercase font-semibold text-slate-400 tracking-wide mb-2">Optional Fields ({optFields.length})</p>
            <div className="space-y-1">
              {optFields.map(f => (
                <div key={f.name} className="flex items-start gap-2 text-xs">
                  <code className="shrink-0 text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">{f.name}</code>
                  <span className="text-[10px] text-slate-400 font-mono shrink-0">{f.type}</span>
                  <span className="text-slate-500 flex-1">{f.description}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Workflow Routing ──────────────────────────────────────────────── */}
      <SectionHeader icon={<GitBranch className="w-4 h-4" />} title="Workflow Routing" count={manifest.workflow.edges.length} open={open.workflow} onToggle={() => toggle("workflow")} />
      {open.workflow && (
        <div className="px-5 py-4">
          <div className="flex items-center gap-2 mb-3 text-xs text-slate-500">
            <span className="font-medium text-slate-600">Entry:</span>
            <code className="bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded text-[11px]">{manifest.workflow.entryNode}</code>
            <span className="text-slate-300">|</span>
            <span className="font-medium text-slate-600">Routing:</span>
            <span className="text-slate-500">{manifest.workflow.routing}</span>
          </div>
          <div className="space-y-1">
            {manifest.workflow.edges.map((edge, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-1.5 text-[11px] py-0.5">
                <code className="text-slate-600 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">{edge.from}</code>
                <span className="text-slate-300">→</span>
                <span className={`px-2 py-0.5 rounded border text-[10px] ${["unconditional", "any"].includes(edge.condition) ? "bg-slate-50 text-slate-400 border-slate-200 italic" : "bg-amber-50 text-amber-700 border-amber-200 font-medium"}`}>{edge.condition}</span>
                <span className="text-slate-300">→</span>
                <code className={`px-1.5 py-0.5 rounded border text-[11px] ${edge.to === "END" ? "bg-slate-100 text-slate-600 border-slate-300 font-bold" : "bg-blue-50 text-blue-600 border-blue-200"}`}>{edge.to}</code>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Process Flow ──────────────────────────────────────────────────── */}
      <SectionHeader icon={<ArrowRight className="w-4 h-4" />} title="Process Flow" count={manifest.processSteps.length} open={open.processSteps} onToggle={() => toggle("processSteps")} />
      {open.processSteps && (
        <div className="px-5 py-4 space-y-2">
          {manifest.processSteps.map((ps) => (
            <div key={ps.step} className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{ps.step}</div>
              <div>
                <p className="text-xs font-semibold text-slate-700">{ps.name}</p>
                <p className="text-[11px] text-slate-500">{ps.description}</p>
                <span className="text-[10px] text-slate-400">Source: {ps.inputFrom}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Rules ─────────────────────────────────────────────────────────── */}
      <SectionHeader icon={<Shield className="w-4 h-4" />} title="Rules" count={manifest.rules.length} open={open.rules} onToggle={() => toggle("rules")} />
      {open.rules && (
        <div className="px-5 py-4 space-y-2">
          {manifest.rules.map((r) => (
            <div key={r.id} className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
              <div>
                <span className="text-[10px] uppercase tracking-wide text-slate-400 font-medium mr-2">{r.category}</span>
                <span className="text-xs text-slate-700">{r.rule}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Guardrails ────────────────────────────────────────────────────── */}
      <SectionHeader icon={<Shield className="w-4 h-4" />} title="Guardrails" count={manifest.guardrails.length} open={open.guardrails} onToggle={() => toggle("guardrails")} />
      {open.guardrails && (
        <div className="px-5 py-4 space-y-2">
          {manifest.guardrails.map((g) => (
            <div key={g.id} className="flex items-start gap-2">
              <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-700">{g.description}</p>
            </div>
          ))}
        </div>
      )}

      {/* ── Coverage ──────────────────────────────────────────────────────── */}
      <SectionHeader icon={<Eye className="w-4 h-4" />} title="Coverage" open={open.coverage} onToggle={() => toggle("coverage")} />
      {open.coverage && (
        <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <p className="text-xs font-semibold text-emerald-700 mb-2 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> In Scope</p>
            <div className="flex flex-wrap gap-1">
              {manifest.coverage.inScope.map((item) => (
                <span key={item} className="text-[11px] px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">{item}</span>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 mb-2 flex items-center gap-1"><XCircle className="w-3.5 h-3.5 text-slate-400" /> Out of Scope</p>
            <div className="flex flex-wrap gap-1">
              {manifest.coverage.outOfScope.map((item) => (
                <span key={item} className="text-[11px] px-2 py-0.5 bg-slate-50 text-slate-500 border border-slate-200 rounded-full">{item}</span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Dependencies ──────────────────────────────────────────────────── */}
      <SectionHeader icon={<Link2 className="w-4 h-4" />} title="Dependencies" open={open.deps} onToggle={() => toggle("deps")} />
      {open.deps && (
        <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <p className="text-[10px] uppercase font-semibold text-slate-500 tracking-wide mb-2 flex items-center gap-1"><Server className="w-3 h-3" /> MCP Tools</p>
            <div className="flex flex-wrap gap-1">
              {manifest.dependencies.mcpTools.map(t => <Chip key={t} label={t} variant="blue" />)}
            </div>
          </div>
          <div>
            <p className="text-[10px] uppercase font-semibold text-slate-500 tracking-wide mb-2 flex items-center gap-1"><BookOpen className="w-3 h-3" /> Downstream Agents</p>
            <div className="flex flex-wrap gap-1">
              {manifest.dependencies.downstreamAgents.map(a => <Chip key={a} label={a} variant="amber" />)}
            </div>
            <p className="text-[10px] uppercase font-semibold text-slate-500 tracking-wide mb-2 mt-3 flex items-center gap-1"><Database className="w-3 h-3" /> Databases</p>
            <div className="flex flex-wrap gap-1">
              {manifest.dependencies.databases.map(d => <Chip key={d} label={d} variant="green" />)}
            </div>
          </div>
          <div className="md:col-span-2">
            <p className="text-[10px] uppercase font-semibold text-slate-500 tracking-wide mb-2">Environment Variables</p>
            <div className="flex flex-wrap gap-1">
              {manifest.dependencies.envVars.map(v => <Chip key={v} label={v} />)}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
