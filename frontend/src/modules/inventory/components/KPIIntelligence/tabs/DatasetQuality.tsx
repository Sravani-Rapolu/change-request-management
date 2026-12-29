"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type {
  DashboardTabProps,
} from "../../../types/dashboard.types";
import { useEffect, useState } from "react";

import {
  DashboardCard,
  DataTable,
  EmptyState,
  MetricCard,
} from "../DashboardComponents";
import { dashboardApi } from "../../../services/dashboardApi";

export default function DatasetQualityTab({ data, modelTypeProp, device: deviceProp }: DashboardTabProps & { modelTypeProp?: string; device?: string }) {
  const [remoteData, setRemoteData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setFetchError(null);

      try {
        const modelType = modelTypeProp ?? "master1";
        const payload = await dashboardApi.getDatasetQuality({ model_type: modelType, device: deviceProp });
        setRemoteData(payload);
      } catch (e) {
        setFetchError((e as Error).message);
        setRemoteData(null);
      } finally {
        setLoading(false);
      }
    };

    void fetchData();
  }, [modelTypeProp, deviceProp]);

  const imbalance = remoteData?.class_imbalance_report ?? data.class_imbalance_report;

  const datasetStats = remoteData?.device_counts ?? data.dataset_stats ?? {};

  if (loading) {
    return <EmptyState title="Loading dataset analysis" description="Please wait..." />;
  }

  if (fetchError) {
    return <EmptyState title="Error" description={fetchError} />;
  }

  if (!imbalance && Object.keys(datasetStats).length === 0) {
    return <EmptyState title="No dataset analysis" description="Dataset-quality data is not available." />;
  }

  const minimumThreshold =
    imbalance?.min_annotations_threshold ?? imbalance?.summary?.min_annotations_threshold ?? 50;

  // class_distribution can be either a map {class:count} or an array of {class_name, train_annotations}
  const classDistribution = Array.isArray(imbalance?.class_distribution)
    ? (imbalance.class_distribution as any[])
        .map((c) => ({
          Class: c.class_name ?? c.class ?? String(c),
          Count: c.train_annotations ?? c.count ?? 0,
          Underrepresented: (c.underrepresented ?? false) || ((c.train_annotations ?? 0) < minimumThreshold),
        }))
        .sort((l, r) => r.Count - l.Count)
    : Object.entries(imbalance?.class_distribution ?? {})
        .map(([className, count]) => ({
          Class: className,
          Count: Number(count) || 0,
          Underrepresented: Number(count) < minimumThreshold,
        }))
        .sort((l, r) => r.Count - l.Count);

  const underrepresentedRows = classDistribution.filter((item) => item.Underrepresented);

  // device_counts can be an array of device entries or a map of device->stats
  const deviceRows = Array.isArray(datasetStats)
    ? (datasetStats as any[])
        .map((stats) => ({
          Device: stats.device ?? stats.device_name ?? String(stats.device),
          Train: stats.train_images ?? stats.image_counts?.Train ?? 0,
          Val: stats.validation_images ?? stats.image_counts?.Val ?? 0,
          Test: stats.test_images ?? stats.image_counts?.Test ?? 0,
          Total: stats.total_images ?? stats.train_images ?? 0,
          Classes: stats.num_classes ?? 0,
          Annotations: stats.total_annotations ?? stats.total_annotations ?? 0,
        }))
        .sort((a, b) => a.Train - b.Train)
    : Object.entries(datasetStats as Record<string, any>)
        .map(([device, stats]) => ({
          Device: device,
          Train: stats.image_counts?.Train ?? 0,
          Val: stats.image_counts?.Val ?? 0,
          Test: stats.image_counts?.Test ?? 0,
          Total: stats.total_images ?? 0,
          Classes: stats.num_classes ?? 0,
          Annotations: stats.total_annotations ?? 0,
        }))
        .sort((a, b) => a.Train - b.Train);

  // Dataset insight text from remote payload falls back to existing field
  const datasetInsight = remoteData?.dataset_insight ?? data.dataset_llm_insight ?? remoteData?.summary?.dataset_insight;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Total Classes"
          value={
            imbalance
              ?.total_classes ?? 0
          }
        />

        <MetricCard
          label="Train Annotations"
          value={(
            imbalance
              ?.total_annotations ??
            0
          ).toLocaleString()}
        />

        <MetricCard
          label="Imbalance Ratio"
          value={`${(
            imbalance
              ?.imbalance_ratio ??
            0
          ).toFixed(1)}x`}
        />

        <MetricCard
          label="Under-represented"
          value={
            Object.keys(
              imbalance
                ?.underrepresented ??
                {},
            ).length
          }
        />
      </div>

      {classDistribution.length >
        0 && (
        <DashboardCard title="Class distribution">
          <div className="h-80">
            <ResponsiveContainer
              width="100%"
              height="100%"
            >
              <BarChart
                data={
                  classDistribution
                }
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                />

                <XAxis
                  dataKey="Class"
                  tick={{
                    fontSize: 10,
                  }}
                />

                <YAxis />

                <Tooltip />

                <ReferenceLine
                  y={minimumThreshold}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                />

                <Bar
                  dataKey="Count"
                  fill="#10b981"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DashboardCard>
      )}

      {underrepresentedRows.length >
        0 && (
        <DashboardCard
          title="Under-represented classes"
          description={`Classes below ${minimumThreshold} training annotations.`}
        >
          <DataTable
            rows={
              underrepresentedRows
            }
          />
        </DashboardCard>
      )}

      {datasetInsight && (
        <DashboardCard title="LLM dataset-quality insight">
          <p className="whitespace-pre-wrap text-xs leading-5 text-slate-700">{datasetInsight}</p>
        </DashboardCard>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <DashboardCard title="Per-device image counts">
          <DataTable
            rows={deviceRows}
            emptyMessage="No per-device dataset statistics are available."
          />
        </DashboardCard>

        <DashboardCard title="Lowest training-image devices">
          <div className="h-80">
            <ResponsiveContainer
              width="100%"
              height="100%"
            >
              <BarChart
                data={deviceRows.slice(
                  0,
                  20,
                )}
                layout="vertical"
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                />

                <XAxis type="number" />

                <YAxis
                  type="category"
                  dataKey="Device"
                  width={100}
                  tick={{
                    fontSize: 10,
                  }}
                />

                <Tooltip />

                <ReferenceLine
                  x={100}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                />

                <Bar
                  dataKey="Train"
                  fill="#64748b"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DashboardCard>
      </div>
    </div>
  );
}