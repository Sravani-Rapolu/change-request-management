"use client";

import { useEffect, useState } from "react";
import { dashboardApi } from "../services/dashboardApi";

import { DashboardData } from "../types/dashboard.types";

function mapOverviewToDashboard(data: any): DashboardData {
  if (!data) return { threshold: 0.8 };
  // Build a device metrics map if the overview payload provides device_ranking
  const kpi_device_metrics: Record<string, any> = {};
  if (data.device_metrics) {
    Object.assign(kpi_device_metrics, data.device_metrics);
  } else if (Array.isArray(data.device_ranking)) {
    for (const item of data.device_ranking) {
      const deviceName = item.device ?? item.device_name ?? item.deviceId ?? null;
      if (!deviceName) continue;

      kpi_device_metrics[deviceName] = {
        f1: item.f1,
        precision: item.precision,
        recall: item.recall,
        tp: item.tp,
        fp: item.fp,
        fn: item.fn,
        gt: item.gt,
        test_images: item.test_images,
        per_class: undefined,
      };
    }
  }

  // Build a per-class map if provided in any of several possible shapes
  let kpi_per_class: Record<string, any> | undefined = undefined;
  if (data.kpi_per_class) {
    kpi_per_class = data.kpi_per_class;
  } else if (Array.isArray(data.class_performance)) {
    kpi_per_class = {};
    for (const c of data.class_performance) {
      const name = c.class_name ?? c.class;
      if (!name) continue;
      kpi_per_class[name] = {
        f1: c.f1,
        precision: c.precision,
        recall: c.recall,
        tp: c.tp,
        fp: c.fp,
        fn: c.fn,
        gt: c.gt,
      };
    }
  }

  // class imbalance and root cause
  const class_imbalance_report = data.class_imbalance_report ?? data.class_imbalance ?? undefined;
  const root_cause_report = data.root_cause_report ?? data.root_cause ?? undefined;

  return {
    overall_f1: data.overall?.f1,
    overall_precision: data.overall?.precision,
    overall_recall: data.overall?.recall,
    threshold: data.threshold ?? 0.8,
    model_registered: data.model_registered,
    poor_performing_devices: data.poor_performing_devices,
    poor_performing_classes: data.poor_performing_classes,
    kpi_device_ranking: data.device_ranking,
    kpi_class_ranking: data.class_ranking,
    kpi_device_metrics: Object.keys(kpi_device_metrics).length ? kpi_device_metrics : undefined,
    dataset_stats: data.dataset_stats ?? data.device_dataset_stats ?? undefined,
    recommendations: data.recommendations,
    // keep original payload for other consumers
    overview_raw: data,
  } as DashboardData;
}

export function useDashboardData() {
  const [data, setData] = useState<DashboardData | null>(null);

  const [isLoading, setLoading] = useState(true);
  const [isRefreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async (opts?: { modelType?: string; device?: string }) => {
    setError(null);
    setLoading(true);

    try {
      const url = new URL(window.location.href);
      const modelType = opts?.modelType ?? url.searchParams.get("model_type") ?? "master1";
      const incomingDevice = opts?.device ?? (url.searchParams.get("device") ?? undefined);

      // Only include device when the requested model_type is downstream
      const device = modelType === "downstream" ? incomingDevice : undefined;

      const payload = await dashboardApi.getOverview({ model_type: modelType, device });
      setData(mapOverviewToDashboard(payload));
    } catch (e) {
      setError((e as Error).message);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchData();
  }, []);

  return {
    data,
    isLoading,
    isRefreshing,
    error,

    reload: async (opts?: { modelType?: string; device?: string }) => {
      setLoading(true);
      await fetchData(opts);
    },

    refresh: async (opts?: { modelType?: string; device?: string }) => {
      setRefreshing(true);
      await fetchData(opts);
      setRefreshing(false);
    },
  };
}