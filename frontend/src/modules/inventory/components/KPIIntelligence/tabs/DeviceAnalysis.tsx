"use client";

import {
  useEffect,
  useMemo,
  useState,
} from "react";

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

import { dashboardApi } from "../../../services/dashboardApi";

import type {
  DashboardTabProps,
} from "../../../types/dashboard.types";

import {
  DashboardCard,
  DataTable,
  EmptyState,
  MetricCard,
  getF1Status,
} from "../DashboardComponents";

export default function DeviceAnalysisTab({ data, modelTypeProp, device: deviceProp }: DashboardTabProps & { modelTypeProp?: string; device?: string }) {
  const [remoteData, setRemoteData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setFetchError(null);

      try {
        const modelType = modelTypeProp ?? "master1";
        const payload = await dashboardApi.getDeviceAnalysis({ model_type: modelType, device: deviceProp });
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

  // Merge remoteData with passed data as fallback
  const deviceMetrics: Record<string, any> = remoteData?.device_metrics ?? (data.kpi_device_metrics ?? {});

  const devices: string[] = useMemo(() => {
    const keys = Object.keys(deviceMetrics);
    if (keys.length) return keys.sort();
    return (remoteData?.devices ?? keys).sort();
  }, [deviceMetrics, remoteData]);

  const defaultDevice = (remoteData?.selected_device) ?? data.poor_performing_devices?.find((d: string) => devices.includes(d)) ?? devices[0] ?? "";

  const [selectedDevice, setSelectedDevice] = useState<string>(defaultDevice);

  useEffect(() => {
    setSelectedDevice(defaultDevice);
  }, [defaultDevice]);


  if (loading) {
    return <EmptyState title="Loading device analysis" description="Please wait..." />;
  }

  if (fetchError) {
    return <EmptyState title="Error" description={fetchError} />;
  }

  if (devices.length === 0) {
    return <EmptyState title="No device metrics" description="Device analysis data is not available." />;
  }

  const metric: any = deviceMetrics[selectedDevice] ?? remoteData?.metrics ?? {};

  const datasetStats: any = remoteData?.dataset_summary ?? data.dataset_stats?.[selectedDevice];

  const annotationCounts =
    datasetStats
      ?.train_annotation_counts ??
    {};

  const classRows = Object.entries((metric.per_class ?? {}) as Record<string, any>)
    .map(([className, value]: [string, any]) => {
      const tp = value?.tp ?? 0;
      const fp = value?.fp ?? 0;
      const fn = value?.fn ?? 0;

      const precision = tp / (tp + fp + 0.000001);
      const recall = tp / (tp + fn + 0.000001);

      const f1 = (2 * precision * recall) / (precision + recall + 0.000001);

      return {
        Status: getF1Status(f1, data.threshold),
        Class: className,
        F1: Number(f1.toFixed(3)),
        Precision: Number(precision.toFixed(3)),
        Recall: Number(recall.toFixed(3)),
        TP: tp,
        FP: fp,
        FN: fn,
        GT: value?.gt ?? 0,
        "Train Annotations": annotationCounts[className] ?? 0,
      };
    })
    .sort((left, right) => left.F1 - right.F1);

  const findings: string[] = remoteData?.root_cause_findings ?? data.root_cause_report?.[selectedDevice]?.findings ?? [];

  return (
    <div className="space-y-3">
      <DashboardCard>
        <label className="text-xs font-semibold text-slate-700">
          Select Device
        </label>

        <select
          value={selectedDevice}
          onChange={(event) =>
            setSelectedDevice(
              event.target.value,
            )
          }
          className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs outline-none focus:border-emerald-500"
        >
          {devices.map((device) => (
            <option
              key={device}
              value={device}
            >
              {getF1Status(
                deviceMetrics[device]
                  ?.f1 ?? 0,
                data.threshold,
              )}{" "}
              {device}
            </option>
          ))}
        </select>
      </DashboardCard>

      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <MetricCard
          label="F1"
          value={(
            metric.f1 ?? 0
          ).toFixed(3)}
        />

        <MetricCard
          label="Precision"
          value={(
            metric.precision ?? 0
          ).toFixed(3)}
        />

        <MetricCard
          label="Recall"
          value={(
            metric.recall ?? 0
          ).toFixed(3)}
        />

        <MetricCard
          label="TP"
          value={metric.tp ?? 0}
        />

        <MetricCard
          label="FP"
          value={metric.fp ?? 0}
        />

        <MetricCard
          label="FN"
          value={metric.fn ?? 0}
        />

        <MetricCard
          label="Test Images"
          value={
            metric.test_images ?? 0
          }
        />
      </div>

      {datasetStats && (
        <DashboardCard title="Dataset summary">
          <p className="text-xs text-slate-600">
            Train:{" "}
            {datasetStats
              .image_counts?.Train ?? 0}
            {" | "}
            Validation:{" "}
            {datasetStats
              .image_counts?.Val ?? 0}
            {" | "}
            Test:{" "}
            {datasetStats
              .image_counts?.Test ?? 0}
            {" | "}
            Classes:{" "}
            {datasetStats.num_classes ??
              0}
            {" | "}
            Annotations:{" "}
            {datasetStats
              .total_annotations ?? 0}
          </p>
        </DashboardCard>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <DashboardCard title="Class-level performance">
          <DataTable
            rows={classRows}
            emptyMessage="No class metrics are available."
          />
        </DashboardCard>

        <DashboardCard
          title={`Class F1 scores: ${selectedDevice}`}
        >
          <div className="h-80">
            <ResponsiveContainer
              width="100%"
              height="100%"
            >
              <BarChart
                data={classRows.slice(
                  0,
                  15,
                )}
                layout="vertical"
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                />

                <XAxis
                  type="number"
                  domain={[0, 1]}
                />

                <YAxis
                  type="category"
                  dataKey="Class"
                  width={100}
                  tick={{
                    fontSize: 10,
                  }}
                />

                <Tooltip />

                <ReferenceLine
                  x={data.threshold}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                />

                <Bar
                  dataKey="F1"
                  fill="#10b981"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DashboardCard>
      </div>

      {findings.length > 0 && (
        <DashboardCard title="Root cause findings">
          <ul className="space-y-1.5 text-xs leading-5 text-slate-700">
            {findings.map((finding: string, index: number) => (
              <li key={index}>• {finding}</li>
            ))}
          </ul>
        </DashboardCard>
      )}

      {data.root_cause_llm_insight && (
        <DashboardCard title="LLM root cause summary">
          <p className="whitespace-pre-wrap text-xs leading-5 text-slate-700">
            {
              data.root_cause_llm_insight
            }
          </p>
        </DashboardCard>
      )}

    </div>
  );
}