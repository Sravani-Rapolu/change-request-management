"use client";

import { useEffect, useMemo, useState } from "react";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { DashboardTabProps } from "../../../types/dashboard.types";

import { DashboardCard, DataTable, EmptyState, MetricCard, getF1Status } from "../DashboardComponents";

export default function ClassAnalysisTab({ data }: DashboardTabProps) {
  const [remoteData, setRemoteData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const classMetrics = data.kpi_per_class ?? {};

  const classes = useMemo(() => {
    const rankedClasses = data.kpi_class_ranking?.map((item) => item.class).filter(Boolean);
    return rankedClasses?.length ? rankedClasses : Object.keys(classMetrics).sort();
  }, [classMetrics, data.kpi_class_ranking]);

  const defaultClass = data.poor_performing_classes?.find((className) => classes.includes(className)) ?? classes[0] ?? "";

  const [selectedClass, setSelectedClass] = useState(defaultClass);

  useEffect(() => setSelectedClass(defaultClass), [defaultClass]);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setFetchError(null);

      try {
        const modelType = new URL(window.location.href).searchParams.get("model_type") ?? "master1";
        const payload = await (await import("../../../services/dashboardApi")).dashboardApi.getClassAnalysis({ model_type: modelType, class: selectedClass });
        setRemoteData(payload);
      } catch (e) {
        setFetchError((e as Error).message);
        setRemoteData(null);
      } finally {
        setLoading(false);
      }
    };

    void fetchData();
  }, [selectedClass]);

  if (classes.length === 0) {
    return <EmptyState title="No class metrics" description="Class analysis data is not available." />;
  }

  const classMetric = classMetrics[selectedClass] ?? remoteData?.metrics ?? {};

  const effectiveDeviceMetrics = remoteData?.device_metrics ?? data.kpi_device_metrics ?? {};

  const deviceRows = Object.entries(effectiveDeviceMetrics as Record<string, any>)
    .flatMap(([deviceName, device]: [string, any]) => {
      const classValue = (device as any).per_class?.[selectedClass];
      if (!classValue) return [];

      const tp = classValue.tp ?? 0;
      const fp = classValue.fp ?? 0;
      const fn = classValue.fn ?? 0;
      const precision = tp / (tp + fp + 0.000001);
      const recall = tp / (tp + fn + 0.000001);
      const f1 = (2 * precision * recall) / (precision + recall + 0.000001);

      return [
        {
          Status: getF1Status(f1, data.threshold),
          Device: deviceName,
          F1: Number(f1.toFixed(3)),
          Precision: Number(precision.toFixed(3)),
          Recall: Number(recall.toFixed(3)),
          TP: tp,
          FP: fp,
          FN: fn,
          GT: classValue.gt ?? 0,
          "Train Annotations": data.dataset_stats?.[deviceName]?.train_annotation_counts?.[selectedClass] ?? 0,
        },
      ];
    })
    .sort((left, right) => right.F1 - left.F1);

  const imbalance = remoteData?.class_imbalance_report ?? data.class_imbalance_report;

  const annotationCount = imbalance?.class_distribution?.[selectedClass] ?? 0;

  const underrepresented = selectedClass in (imbalance?.underrepresented ?? {});

  return (
    <div className="space-y-3">
      <DashboardCard>
        <label className="text-xs font-semibold text-slate-700">Select Class</label>

        <select
          value={selectedClass}
          onChange={(event) => setSelectedClass(event.target.value)}
          className="mt-1.5 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs outline-none"
        >
          {classes.map((className) => (
            <option key={className} value={className}>
              {getF1Status(classMetrics[className]?.f1 ?? 0, data.threshold)} {className}
            </option>
          ))}
        </select>
      </DashboardCard>

      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <MetricCard label="F1" value={(classMetric.f1 ?? 0).toFixed(3)} />

        <MetricCard label="Precision" value={(classMetric.precision ?? 0).toFixed(3)} />

        <MetricCard label="Recall" value={(classMetric.recall ?? 0).toFixed(3)} />

        <MetricCard label="TP" value={classMetric.tp ?? 0} />

        <MetricCard label="FP" value={classMetric.fp ?? 0} />

        <MetricCard label="FN" value={classMetric.fn ?? 0} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <DashboardCard title={`F1 by device: ${selectedClass}`}>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deviceRows.slice(0, 20)} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" />

                <XAxis type="number" domain={[0, 1]} />

                <YAxis type="category" dataKey="Device" width={100} tick={{ fontSize: 10 }} />

                <Tooltip />

                <ReferenceLine x={data.threshold} stroke="#ef4444" strokeDasharray="4 4" />

                <Bar dataKey="F1" fill="#10b981" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DashboardCard>

        <DashboardCard title="Training annotations versus F1">
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" />

                <XAxis type="number" dataKey="Train Annotations" name="Train Annotations" />

                <YAxis type="number" dataKey="F1" name="F1" domain={[0, 1]} />

                <Tooltip />

                <ReferenceLine y={data.threshold} stroke="#ef4444" strokeDasharray="4 4" />

                <Scatter data={deviceRows} fill="#f59e0b" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </DashboardCard>
      </div>

      <DashboardCard title="Full device ranking">
        <DataTable rows={deviceRows} emptyMessage="No per-device metrics are available for this class." />
      </DashboardCard>

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard label="Train Annotations" value={annotationCount} />

        <MetricCard label="Under-represented" value={underrepresented ? "Yes" : "No"} />

        <MetricCard label="Minimum Threshold" value={imbalance?.min_annotations_threshold ?? 50} />
      </div>
    </div>
  );
}
