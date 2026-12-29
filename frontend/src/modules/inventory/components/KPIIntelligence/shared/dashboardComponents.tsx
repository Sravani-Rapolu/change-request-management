// src/modules/inventory/components/KPIIntelligence/shared/dashboardComponents.tsx

"use client";

import type {
  ReactNode,
} from "react";

import {
  AlertTriangle,
  Inbox,
} from "lucide-react";

import {
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
} from "recharts";

/* =========================================================
   Card
   ========================================================= */

interface DashboardCardProps {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function DashboardCard({
  title,
  description,
  actions,
  children,
  className = "",
}: DashboardCardProps) {
  return (
    <section
      className={`
        rounded-xl
        border
        border-slate-200
        bg-white
        p-4
        shadow-sm
        ${className}
      `}
    >
      {(title ||
        description ||
        actions) && (
        <div
          className="
            mb-3
            flex
            items-start
            justify-between
            gap-3
          "
        >
          <div>
            {title && (
              <h3 className="text-sm font-bold text-slate-900">
                {title}
              </h3>
            )}

            {description && (
              <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
                {description}
              </p>
            )}
          </div>

          {actions && (
            <div className="shrink-0">
              {actions}
            </div>
          )}
        </div>
      )}

      {children}
    </section>
  );
}

/* =========================================================
   Metric card
   ========================================================= */

interface MetricCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: ReactNode;
  status?:
    | "default"
    | "success"
    | "warning"
    | "danger";
}

export function MetricCard({
  label,
  value,
  subtext,
  icon,
  status = "default",
}: MetricCardProps) {
  const statusClasses = {
    default:
      "border-slate-200 bg-white",
    success:
      "border-emerald-200 bg-emerald-50/40",
    warning:
      "border-amber-200 bg-amber-50/40",
    danger:
      "border-red-200 bg-red-50/40",
  }[status];

  return (
    <div
      className={`
        rounded-xl
        border
        p-3
        ${statusClasses}
      `}
    >
      <div className="flex items-center gap-2">
        {icon && (
          <span className="text-slate-500">
            {icon}
          </span>
        )}

        <p className="text-[11px] font-medium text-slate-500">
          {label}
        </p>
      </div>

      <p className="mt-1 text-lg font-bold text-slate-900">
        {value}
      </p>

      {subtext && (
        <p className="mt-0.5 text-[10px] text-slate-500">
          {subtext}
        </p>
      )}
    </div>
  );
}

/* =========================================================
   Gauge
   ========================================================= */

interface GaugeCardProps {
  value: number;
  title: string;
  threshold: number;
}

export function GaugeCard({
  value,
  title,
  threshold,
}: GaugeCardProps) {
  const normalizedValue = Math.max(
    0,
    Math.min(value, 1),
  );

  const gaugeColor =
    normalizedValue >= threshold
      ? "#10b981"
      : normalizedValue >= 0.7
        ? "#f59e0b"
        : "#ef4444";

  const chartData = [
    {
      value: normalizedValue * 100,
      fill: gaugeColor,
    },
  ];

  return (
    <DashboardCard>
      <div className="relative h-36 w-full">
        <ResponsiveContainer
          width="100%"
          height="100%"
        >
          <RadialBarChart
            data={chartData}
            innerRadius="72%"
            outerRadius="100%"
            startAngle={210}
            endAngle={-30}
          >
            <PolarAngleAxis
              type="number"
              domain={[0, 100]}
              tick={false}
            />

            <RadialBar
              dataKey="value"
              background={{
                fill: "#e2e8f0",
              }}
              cornerRadius={8}
            />
          </RadialBarChart>
        </ResponsiveContainer>

        <div
          className="
            pointer-events-none
            absolute
            inset-x-0
            bottom-4
            text-center
          "
        >
          <p className="text-xl font-bold text-slate-900">
            {formatPercentage(
              normalizedValue,
            )}
          </p>

          <p className="mt-0.5 text-[11px] text-slate-500">
            {title}
          </p>
        </div>
      </div>

      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
        <span>0%</span>

        <span>
          Threshold{" "}
          {formatPercentage(threshold)}
        </span>

        <span>100%</span>
      </div>
    </DashboardCard>
  );
}

/* =========================================================
   Table
   ========================================================= */

interface DataTableProps {
  rows: Array<
    Record<string, unknown>
  >;

  emptyMessage?: string;
}

export function DataTable({
  rows,
  emptyMessage =
    "No data is available.",
}: DataTableProps) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="No data"
        description={emptyMessage}
      />
    );
  }

  const columns = Object.keys(
    rows[0],
  );

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-max text-left text-xs">
        <thead className="bg-slate-50">
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                className="
                  whitespace-nowrap
                  border-b
                  border-slate-200
                  px-3
                  py-2
                  font-semibold
                  text-slate-600
                "
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map(
            (row, rowIndex) => (
              <tr
                key={rowIndex}
                className="
                  border-b
                  border-slate-100
                  last:border-b-0
                  hover:bg-slate-50
                "
              >
                {columns.map(
                  (column) => (
                    <td
                      key={column}
                      className="
                        whitespace-nowrap
                        px-3
                        py-2
                        text-slate-700
                      "
                    >
                      {formatTableValue(
                        row[column],
                      )}
                    </td>
                  ),
                )}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}

/* =========================================================
   Empty and error states
   ========================================================= */

export function EmptyState({
  title = "No analysis data",
  description =
    "Run Phase 3 before opening the KPI Intelligence Dashboard.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div
      className="
        flex
        min-h-44
        flex-col
        items-center
        justify-center
        rounded-xl
        border
        border-dashed
        border-slate-300
        bg-slate-50
        px-4
        text-center
      "
    >
      <Inbox
        size={24}
        className="text-slate-400"
      />

      <p className="mt-2 text-sm font-semibold text-slate-800">
        {title}
      </p>

      <p className="mt-1 max-w-md text-xs leading-5 text-slate-500">
        {description}
      </p>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="
        rounded-xl
        border
        border-red-200
        bg-red-50
        p-4
      "
    >
      <div className="flex items-start gap-3">
        <AlertTriangle
          size={18}
          className="mt-0.5 shrink-0 text-red-600"
        />

        <div>
          <p className="text-sm font-semibold text-red-900">
            Unable to load dashboard
          </p>

          <p className="mt-1 text-xs text-red-700">
            {message}
          </p>

          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="
                mt-3
                rounded-md
                border
                border-red-300
                bg-white
                px-3
                py-1.5
                text-xs
                font-semibold
                text-red-700
                hover:bg-red-50
              "
            >
              Try again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   Helpers
   ========================================================= */

export function hasDashboardData(
  data: {
    kpi_per_class?: Record<
      string,
      unknown
    >;
    overall_f1?: number;
  },
) {
  return Boolean(
    Object.keys(
      data.kpi_per_class ?? {},
    ).length ||
      data.overall_f1,
  );
}

export function getMetricStatus(
  value: number,
  threshold: number,
): "success" | "warning" | "danger" {
  if (value >= threshold) {
    return "success";
  }

  if (value >= 0.7) {
    return "warning";
  }

  return "danger";
}

export function formatPercentage(
  value: number | undefined,
) {
  if (
    value === undefined ||
    Number.isNaN(value)
  ) {
    return "0.0%";
  }

  return `${(value * 100).toFixed(
    1,
  )}%`;
}

function formatTableValue(
  value: unknown,
): string {
  if (
    value === undefined ||
    value === null
  ) {
    return "";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (
    typeof value === "number"
  ) {
    return Number.isInteger(value)
      ? String(value)
      : value.toFixed(3);
  }

  if (Array.isArray(value)) {
    return value.join(", ");
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}