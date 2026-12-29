"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type {
  DashboardTabProps,
} from "../../../types/dashboard.types";

import {
  DashboardCard,
  DataTable,
  EmptyState,
  GaugeCard,
  MetricCard,
  getF1Status,
  hasDashboardData,
} from "../DashboardComponents";

export default function OverviewTab({
  data,
}: DashboardTabProps) {
  if (!hasDashboardData(data)) {
    return <EmptyState />;
  }

  const threshold =
    data.threshold || 0.9;

  const deviceRows = (
    data.kpi_device_ranking ?? []
  )
    .slice()
    .sort(
      (left, right) =>
        (right.f1 ?? 0) -
        (left.f1 ?? 0),
    )
    .map((item) => ({
      Status: getF1Status(
        item.f1 ?? 0,
        threshold,
      ),
      Device: item.device,
      F1: item.f1 ?? 0,
      Precision:
        item.precision ?? 0,
      Recall: item.recall ?? 0,
      TP: item.tp ?? 0,
      FP: item.fp ?? 0,
      FN: item.fn ?? 0,
      GT: item.gt ?? 0,
      "Test Images":
        item.test_images ?? 0,
    }));

  const classChartData = (
    data.kpi_class_ranking ?? []
  )
    .slice(0, 10)
    .map((item) => ({
      name: item.class,
      Precision:
        item.precision ?? 0,
      Recall: item.recall ?? 0,
      F1: item.f1 ?? 0,
    }));

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-3">
        <GaugeCard
          value={
            data.overall_f1 ?? 0
          }
          title="Overall F1"
          threshold={threshold}
        />

        <GaugeCard
          value={
            data.overall_precision ??
            0
          }
          title="Precision"
          threshold={threshold}
        />

        <GaugeCard
          value={
            data.overall_recall ??
            0
          }
          title="Recall"
          threshold={threshold}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="F1 Score"
          value={(
            data.overall_f1 ?? 0
          ).toFixed(3)}
          subtext={`${(
            (data.overall_f1 ?? 0) -
            threshold
          ).toFixed(3)} vs threshold`}
        />

        <MetricCard
          label="Threshold"
          value={threshold.toFixed(2)}
        />

        <MetricCard
          label="Model Registered"
          value={
            data.model_registered
              ? "Yes"
              : "No"
          }
        />

        <MetricCard
          label="Poor Devices"
          value={
            data
              .poor_performing_devices
              ?.length ?? 0
          }
        />

        <MetricCard
          label="Poor Classes"
          value={
            data
              .poor_performing_classes
              ?.length ?? 0
          }
        />
      </div>

      <DashboardCard
        title="Device benchmark ranking"
        description={`Devices sorted by F1. Threshold: ${threshold}`}
      >
        <DataTable
          rows={deviceRows}
          emptyMessage="Device ranking is not available."
        />
      </DashboardCard>

      {classChartData.length > 0 && (
        <DashboardCard title="Bottom classes by Precision, Recall, and F1">
          <div className="h-72">
            <ResponsiveContainer
              width="100%"
              height="100%"
            >
              <BarChart
                data={classChartData}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                />

                <XAxis
                  dataKey="name"
                  tick={{
                    fontSize: 10,
                  }}
                />

                <YAxis
                  domain={[0, 1]}
                  tick={{
                    fontSize: 10,
                  }}
                />

                <Tooltip />
                <Legend />

                <ReferenceLine
                  y={threshold}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                />

                <Bar
                  dataKey="Precision"
                  fill="#10b981"
                />

                <Bar
                  dataKey="Recall"
                  fill="#f59e0b"
                />

                <Bar
                  dataKey="F1"
                  fill="#334155"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DashboardCard>
      )}

      {Boolean(
        data.recommendations?.length,
      ) && (
        <DashboardCard title="Top recommendations">
          <ol className="space-y-2 text-xs leading-5 text-slate-700">
            {data.recommendations
              ?.slice(0, 5)
              .map(
                (
                  recommendation,
                  index,
                ) => (
                  <li key={index}>
                    <strong>
                      {index + 1}.
                    </strong>{" "}
                    {recommendation}
                  </li>
                ),
              )}
          </ol>
        </DashboardCard>
      )}
    </div>
  );
}