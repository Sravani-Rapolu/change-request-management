"use client";

import { useState } from "react";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

type TrendPoint = { date: string; completed: number; exceptions: number; awaiting_approval: number; rejected?: number; on_hold?: number };

function TooltipContent({ active, payload, label }: { active?: boolean; payload?: Array<{ color?: string; name?: string; value?: number }>; label?: string }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-xl border border-sky-200 bg-white px-3 py-2 shadow-lg">
      <p className="text-xs font-semibold text-slate-900 mb-2">{label}</p>
      <div className="space-y-1 text-xs">
        {payload.map((item) => (
          <div key={item.name} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2 text-slate-600">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
              {item.name}
            </span>
            <span className="font-semibold text-slate-900">{item.value ?? 0}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface TrendChartProps {
  orderTrendData: TrendPoint[];
  periodLabel?: string;
}

const SERIES = [
  { key: "completed", label: "Completed", stroke: "#10b981", fill: "#10b981" },
  { key: "exceptions", label: "Exceptions", stroke: "#ef4444", fill: "#ef4444" },
  { key: "awaiting_approval", label: "Awaiting Approval", stroke: "#8b5cf6", fill: "#8b5cf6" },
  { key: "on_hold", label: "On Hold", stroke: "#f97316", fill: "#f97316" },
  { key: "rejected", label: "Rejected", stroke: "#e11d48", fill: "#e11d48" },
] as const;

export default function TrendChart({ orderTrendData, periodLabel = "Last 30 Days" }: TrendChartProps) {
  const hasData = orderTrendData.length > 0;
  const [visibleSeries, setVisibleSeries] = useState<Record<string, boolean>>({
    completed: true,
    exceptions: true,
    awaiting_approval: true,
    on_hold: true,
    rejected: true,
  });

  const isEntering = hasData;

  return (
    <div className={`bg-white border border-sky-200 rounded-xl p-4 shadow-sm w-full min-w-0 h-full transition-all duration-500 ${hasData && !isEntering ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}>
      <h3 className="text-sm font-semibold text-slate-900 mb-4">Status Trends ({periodLabel})</h3>
      {hasData ? (
        <div className="w-full min-w-0" style={{ height: 280, minHeight: 280 }}>
          <ResponsiveContainer width="100%" height={280} minWidth={0} minHeight={280}>
            <AreaChart data={orderTrendData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="gradCompleted" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradExceptions" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradAwaitingApproval" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradOnHold" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f97316" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradRejected" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#e11d48" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#e11d48" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey="date"
                stroke="#64748b"
                tick={{ fill: "#94a3b8", fontSize: 11 }}
                tickFormatter={(v: string) => v.slice(5)}
              />
              <YAxis stroke="#64748b" tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <Tooltip content={<TooltipContent />} />
              <Legend
                content={() => (
                  <div className="mt-2 flex w-full flex-wrap justify-center gap-3 text-xs">
                    {SERIES.map((series) => {
                      const isVisible = visibleSeries[series.key];
                      return (
                        <button
                          key={series.key}
                          type="button"
                          onClick={() => setVisibleSeries((current) => ({ ...current, [series.key]: !current[series.key] }))}
                          className={`inline-flex items-center justify-center gap-2 rounded-full border px-3 py-1 text-center transition-colors ${isVisible ? "border-sky-200 bg-sky-50 text-slate-700" : "border-slate-200 bg-slate-50 text-slate-400"}`}
                        >
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: series.stroke }} />
                          <span className={`text-center ${isVisible ? "" : "line-through decoration-2"}`}>{series.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              />
              <Area
                type="monotone"
                dataKey="completed"
                stroke="#10b981"
                fill="url(#gradCompleted)"
                strokeWidth={2}
                name="Completed"
                hide={!visibleSeries.completed}
                isAnimationActive
                animationBegin={0}
                animationDuration={650}
                animationEasing="ease-out"
              />
              <Area
                type="monotone"
                dataKey="exceptions"
                stroke="#ef4444"
                fill="url(#gradExceptions)"
                strokeWidth={2}
                name="Exceptions"
                hide={!visibleSeries.exceptions}
                isAnimationActive
                animationBegin={120}
                animationDuration={700}
                animationEasing="ease-out"
              />
              <Area
                type="monotone"
                dataKey="awaiting_approval"
                stroke="#8b5cf6"
                fill="url(#gradAwaitingApproval)"
                strokeWidth={2}
                name="Awaiting Approval"
                hide={!visibleSeries.awaiting_approval}
                isAnimationActive
                animationBegin={220}
                animationDuration={760}
                animationEasing="ease-out"
              />
              <Area
                type="monotone"
                dataKey="on_hold"
                stroke="#f97316"
                fill="url(#gradOnHold)"
                strokeWidth={2}
                name="On Hold"
                hide={!visibleSeries.on_hold}
                isAnimationActive
                animationBegin={320}
                animationDuration={820}
                animationEasing="ease-out"
              />
              <Area
                type="monotone"
                dataKey="rejected"
                stroke="#e11d48"
                fill="url(#gradRejected)"
                strokeWidth={2}
                name="Rejected"
                hide={!visibleSeries.rejected}
                isAnimationActive
                animationBegin={420}
                animationDuration={880}
                animationEasing="ease-out"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="flex h-70 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-lg font-semibold text-slate-400">
          No data found
        </div>
      )}
    </div>
  );
}
