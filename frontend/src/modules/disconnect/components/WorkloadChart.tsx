"use client";

import React from "react";
import { useAppStore } from "@disconnect/store";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

import { useMemo, useState } from "react";
import { ROLE_LABELS, DisconnectOrder, WorkloadDistribution } from "@disconnect/types";
import { ChevronDown } from "lucide-react";
import { normalizeStatus, getStatusLabel } from "@disconnect/utils/statusRules";

type TeamWorkload = WorkloadDistribution;

// Preferred order/colors for well-known statuses; anything else falls back to FALLBACK_COLORS by discovery order.
const STATUS_COLOR_MAP: Record<string, string> = {
  awaiting_approval: "#f59e0b",
  exception: "#ef4444",
  completed: "#10b981",
  hold: "#8b5cf6",
  rejected: "#64748b",
};
const STATUS_ORDER = Object.keys(STATUS_COLOR_MAP);
const FALLBACK_COLORS = ["#0ea5e9", "#f97316", "#22c55e", "#a855f7", "#eab308", "#14b8a6"];

type Props = {
  orders?: DisconnectOrder[];
  workloadData?: TeamWorkload[];
};

function WorkloadChartComponent({ orders, workloadData: workloadDataProp }: Props) {
  const storeWorkload = useAppStore((s) => s.workloadData);

  // If `orders` prop provided, compute workload distribution from it
  const computedFromOrders = useMemo(() => {
    if (!orders || orders.length === 0) return [] as TeamWorkload[];
    const teamMap: Record<string, TeamWorkload> = {};
    for (const o of orders) {
      const team = o.assignedTeam ?? "Unknown";
      const teamLabel = o.assignedTeam ? ROLE_LABELS[o.assignedTeam] : team;
      const normalizedStatus = normalizeStatus(o.ticket_status ?? o.status);
      const statusKey = normalizedStatus === "disconnect_exception" ? "exception" : normalizedStatus;
      if (!teamMap[teamLabel]) {
        teamMap[teamLabel] = {
          team: teamLabel,
          ticketCount: 0,
          statusCounts: {},
        };
      }
      teamMap[teamLabel].ticketCount += 1;
      teamMap[teamLabel].statusCounts[statusKey] = (teamMap[teamLabel].statusCounts[statusKey] ?? 0) + 1;
    }
    return Object.values(teamMap);
  }, [orders]);

  // Determine source: prefer explicit workloadData prop > orders > store
  const filteredData: TeamWorkload[] = useMemo(() => (
    workloadDataProp && workloadDataProp.length > 0
      ? workloadDataProp
      : (orders && orders.length > 0 ? computedFromOrders : storeWorkload as TeamWorkload[])
  ), [workloadDataProp, orders, computedFromOrders, storeWorkload]);

  // State for expanded view
  const [showAllTeams, setShowAllTeams] = useState(false);

  // State for chart view mode
  const [chartViewMode, setChartViewMode] = useState<'grouped' | 'stacked'>('grouped');

  // Derive bars from whatever status keys are actually present in the data (no hardcoded status list)
  const statusBarConfig = useMemo(() => {
    const discovered = new Set<string>();
    filteredData.forEach((item) => {
      Object.keys(item.statusCounts ?? {}).forEach((key) => discovered.add(key));
    });
    const ordered = [
      ...STATUS_ORDER.filter((key) => discovered.has(key)),
      ...[...discovered].filter((key) => !STATUS_ORDER.includes(key)).sort(),
    ];
    return ordered.map((key, index) => ({
      key,
      label: getStatusLabel(key, key),
      color: STATUS_COLOR_MAP[key] ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length],
    }));
  }, [filteredData]);

  // Get data for chart: top 5 teams by total workload, or all if expanded
  const chartData = useMemo(() => {
    const sorted = [...filteredData].sort((a, b) => b.ticketCount - a.ticketCount);

    const displayed = showAllTeams ? sorted : sorted.slice(0, 8);

    return displayed.map(item => {
      const row: Record<string, string | number> = { name: item.team };
      statusBarConfig.forEach(({ key, label }) => {
        row[label] = item.statusCounts?.[key] ?? 0;
      });
      return row;
    });
  }, [filteredData, showAllTeams]);

  const hasMoreTeams = filteredData.length > 5;

  const isEntering = filteredData.length > 0;

  const containerClassName = "bg-white border border-sky-200 rounded-xl shadow-sm p-4 w-full min-w-0 h-full"

  // Dynamic render: only render if data exists
  return (
    <div className={`${containerClassName} transition-all duration-500 ${filteredData.length > 0 && !isEntering ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}>
      {/* Header - Always visible */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-900">Team Workload Distribution</h3>
          {filteredData && filteredData.length > 0 && (
            <div className="flex items-center gap-2">
              {/* Chart View Toggle */}
              <div className="flex items-center gap-1 rounded-lg border border-sky-200 p-0.5">
                <button
                    onClick={() => setChartViewMode('grouped')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded transition-all ${
                      chartViewMode === 'grouped'
                        ? 'bg-sky-600 text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    Grouped
                  </button>
                  <button
                    onClick={() => setChartViewMode('stacked')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded transition-all ${
                      chartViewMode === 'stacked'
                        ? 'bg-sky-600 text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    Stacked
                  </button>
                </div>

                  {hasMoreTeams && (
                    <button
                      onClick={() => setShowAllTeams(!showAllTeams)}
                      className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-sky-600 hover:bg-sky-50 rounded-lg transition-colors"
                    >
                      {showAllTeams ? (
                        <>
                          Show Top 8
                          <ChevronDown className="w-4 h-4 transform rotate-180" />
                        </>
                      ) : (
                        <>
                          View All ({filteredData.length})
                          <ChevronDown className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  )}
                </div>
          )}
          </div>
        </div>

      {/* Chart and Filters - Only visible when data exists */}
      {filteredData && filteredData.length > 0 ? (
        <div className="min-h-70 max-h-70">
          <div>
            <div className="overflow-y-auto min-w-0" style={{ maxHeight: "280px" }}>
              <div className="min-w-0" style={{ height: Math.max(280, chartData.length * 50) }}>
                <ResponsiveContainer width="100%" height={Math.max(280, chartData.length * 50)} minWidth={0} minHeight={280} debounce={120}>
                <BarChart
                  data={chartData}
                  layout="vertical"
                  margin={{ top: 5, right: 30, left: 10, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" stroke="#64748b" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <YAxis
                    dataKey="name"
                    type="category"
                    stroke="#64748b"
                    tick={{ fill: "#64748b", fontSize: 11 }}
                    width={160}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #bae6fd",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                    labelStyle={{ color: "#0f172a" }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
                    iconType="circle"
                    iconSize={8}
                  />
                  {chartViewMode === 'grouped' ? (
                    <>
                      {statusBarConfig.map(({ label, color }, index) => (
                        <Bar
                          key={label}
                          dataKey={label}
                          fill={color}
                          radius={[0, 4, 4, 0]}
                          isAnimationActive
                          animationBegin={index * 100}
                          animationDuration={600 + index * 50}
                          animationEasing="ease-out"
                        />
                      ))}
                    </>
                  ) : (
                    <>
                      {statusBarConfig.map(({ label, color }, index) => (
                        <Bar
                          key={label}
                          dataKey={label}
                          fill={color}
                          stackId="stack"
                          radius={index === statusBarConfig.length - 1 ? [0, 4, 4, 0] : undefined}
                          isAnimationActive
                          animationBegin={index * 100}
                          animationDuration={600 + index * 50}
                          animationEasing="ease-out"
                        />
                      ))}
                    </>
                  )}
                </BarChart>
              </ResponsiveContainer>
              </div>
            </div>

            {showAllTeams && hasMoreTeams && (
              <p className="text-xs text-slate-500 mt-3 text-center">
                Showing all {filteredData.length} teams
              </p>
            )}
          </div>

        </div>
      ) : (
        <div className="flex h-70 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-lg font-semibold text-slate-400">
          No data found
        </div>
      )}
    </div>
  );
}

// Memoize to prevent unnecessary re-renders
const WorkloadChart = React.memo(WorkloadChartComponent);
export default WorkloadChart;
