"use client";

import React, { useCallback, useEffect, useState } from "react";
import { authFetch } from "@disconnect/utils/httpClient";
import { RefreshCw, CheckCircle2, AlertTriangle, XCircle, HelpCircle, Clock, Layers, ChevronDown, ChevronUp } from "lucide-react";

interface HealthItem {
  id: string;
  label: string;
  status: "ok" | "warning" | "error" | "unknown";
  detail: string;
  latencyMs?: number;
}

interface HealthLayer {
  id: string;
  name: string;
  status: "ok" | "warning" | "error" | "unknown";
  items: HealthItem[];
}

interface HealthData {
  timestamp: string;
  layers: HealthLayer[];
  coverage: { inScope: string[]; outOfScope: string[] };
}

const statusConfig = {
  ok:      { dot: "bg-emerald-400", text: "text-emerald-600", badge: "bg-emerald-50 border-emerald-200 text-emerald-700", icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />, label: "OK" },
  warning: { dot: "bg-amber-400",   text: "text-amber-600",   badge: "bg-amber-50 border-amber-200 text-amber-700",       icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />, label: "Warning" },
  error:   { dot: "bg-red-400",     text: "text-red-600",     badge: "bg-red-50 border-red-200 text-red-700",             icon: <XCircle className="w-3.5 h-3.5 text-red-500" />,        label: "Error" },
  unknown: { dot: "bg-slate-300",   text: "text-slate-500",   badge: "bg-slate-50 border-slate-200 text-slate-500",       icon: <HelpCircle className="w-3.5 h-3.5 text-slate-400" />,   label: "Unknown" },
};

function StatusBadge({ status }: { status: HealthItem["status"] }) {
  const cfg = statusConfig[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${cfg.badge}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function OverallStatus({ layers }: { layers: HealthLayer[] }) {
  const hasError   = layers.some((l) => l.status === "error");
  const hasWarning = layers.some((l) => l.status === "warning");
  const allOk      = layers.every((l) => l.status === "ok");

  if (hasError)   return <span className="text-xs font-semibold text-red-600 flex items-center gap-1"><XCircle className="w-4 h-4" /> Degraded</span>;
  if (hasWarning) return <span className="text-xs font-semibold text-amber-600 flex items-center gap-1"><AlertTriangle className="w-4 h-4" /> Warning</span>;
  if (allOk)      return <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> All Systems Operational</span>;
  return <span className="text-xs text-slate-500">Unknown</span>;
}

export default function LayerInspector() {
  const [data, setData] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const runCheck = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/disconnect/agent/health");
      const json: HealthData = await res.json();
      setData(json);
      setLastChecked(new Date());
      // Default: expand layers with issues
      const exp: Record<string, boolean> = {};
      json.layers.forEach((l) => { exp[l.id] = l.status !== "ok"; });
      setExpanded((prev) => ({ ...prev, ...exp }));
    } catch {
      // leave data as-is
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { runCheck(); }, [runCheck]);

  const toggleLayer = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div>{data && <OverallStatus layers={data.layers} />}</div>
          {lastChecked && (
            <span className="text-[11px] text-slate-400 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Last checked: {lastChecked.toLocaleTimeString()}
            </span>
          )}
        </div>
        <button
          onClick={runCheck}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Checking…" : "Run Health Check"}
        </button>
      </div>

      {loading && !data && (
        <div className="space-y-3 animate-pulse">
          {[...Array(4)].map((_, i) => <div key={i} className="bg-slate-100 rounded-xl h-16" />)}
        </div>
      )}

      {data && (
        <>
          {/* Layer cards */}
          <div className="space-y-3">
            {data.layers.map((layer) => {
              const cfg = statusConfig[layer.status];
              const isOpen = !!expanded[layer.id];
              return (
                <div key={layer.id} className="bg-white border border-sky-200 rounded-xl shadow-sm overflow-hidden">
                  <button
                    onClick={() => toggleLayer(layer.id)}
                    className="w-full flex items-center justify-between px-4 py-3 hover:bg-sky-50/40 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${cfg.dot}`} />
                      <span className="text-sm font-semibold text-slate-700">{layer.name}</span>
                      <StatusBadge status={layer.status} />
                      <span className="text-xs text-slate-400">{layer.items.length} items</span>
                    </div>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                  </button>

                  {isOpen && (
                    <div className="border-t border-sky-100 divide-y divide-sky-50">
                      {layer.items.map((item) => (
                        <div key={item.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-sky-50/20">
                          <span className="shrink-0">{statusConfig[item.status].icon}</span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-medium text-slate-700">{item.label}</span>
                              <StatusBadge status={item.status} />
                            </div>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.detail}</p>
                          </div>
                          {item.latencyMs !== undefined && (
                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono border shrink-0 ${
                              item.latencyMs < 100 ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                              item.latencyMs < 500 ? "bg-amber-50 text-amber-700 border-amber-200" :
                                                     "bg-red-50 text-red-700 border-red-200"
                            }`}>
                              {item.latencyMs}ms
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Coverage edges */}
          <div className="bg-white border border-sky-200 rounded-xl shadow-sm p-5">
            <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2 mb-4">
              <Layers className="w-4 h-4 text-blue-500" />
              Coverage Edges
              <span className="text-xs font-normal text-slate-400">What the agent covers and where it stops</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold text-emerald-700 mb-2 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> In Scope
                </p>
                <div className="flex flex-wrap gap-1">
                  {data.coverage.inScope.map((item) => (
                    <span key={item} className="text-[11px] px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">{item}</span>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 mb-2 flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5 text-slate-400" /> Out of Scope
                </p>
                <div className="flex flex-wrap gap-1">
                  {data.coverage.outOfScope.map((item) => (
                    <span key={item} className="text-[11px] px-2 py-0.5 bg-slate-50 text-slate-500 border border-slate-200 rounded-full">{item}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
