"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, GitCompare } from "lucide-react";

import { dashboardApi } from "../../../services/dashboardApi";
import ZoomableImage from "../../ZoomableImage";

import type { ModelComparisonData } from "../../../types/dashboard.types";

interface Props {
  data?: ModelComparisonData | null;
  modelTypeProp?: string;
  device?: string;
}

function getNestedString(source: unknown, path: string[]) {
  let current = source;

  for (const key of path) {
    if (!current || typeof current !== "object" || !(key in current)) {
      return undefined;
    }

    current = (current as Record<string, unknown>)[key];
  }

  return typeof current === "string" && current.trim() ? current : undefined;
}

function getComparisonImageUrl(source: unknown, candidatePaths: string[][]) {
  for (const path of candidatePaths) {
    const value = getNestedString(source, path);
    if (value) {
      return value;
    }
  }

  return undefined;
}

function normalizeComparisonImage(item: unknown) {
  if (typeof item === "string" && item.trim()) {
    return item;
  }

  if (!item || typeof item !== "object") {
    return undefined;
  }

  const record = item as Record<string, unknown>;
  const imageBase64 = typeof record.image_base64 === "string" ? record.image_base64.trim() : "";
  const mediaType = typeof record.media_type === "string" && record.media_type.trim()
    ? record.media_type.trim()
    : "image/jpeg";

  if (imageBase64) {
    return imageBase64.startsWith("data:")
      ? imageBase64
      : `data:${mediaType};base64,${imageBase64}`;
  }

  const imageUrl = typeof record.image_url === "string" ? record.image_url.trim() : "";
  if (imageUrl) {
    return imageUrl;
  }

  return undefined;
}

function getNestedStringArray(source: unknown, path: string[]) {
  let current = source;

  for (const key of path) {
    if (!current || typeof current !== "object" || !(key in current)) {
      return [];
    }

    current = (current as Record<string, unknown>)[key];
  }

  if (Array.isArray(current)) {
    return current
      .map((item) => normalizeComparisonImage(item))
      .filter((item): item is string => typeof item === "string" && item.length > 0);
  }

  const normalized = normalizeComparisonImage(current);
  if (normalized) {
    return [normalized];
  }

  return [];
}

function getComparisonImageUrls(source: unknown, candidatePaths: string[][]) {
  for (const path of candidatePaths) {
    const values = getNestedStringArray(source, path);
    if (values.length > 0) {
      return values;
    }
  }

  const singleValue = getComparisonImageUrl(source, candidatePaths);
  return singleValue ? [singleValue] : [];
}

function MetricCard({
  title,
  oldValue,
  newValue,
}: {
  title: string;
  oldValue: number;
  newValue: number;
}) {
  const delta =
    newValue - oldValue;

  const improved =
    delta >= 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-sm font-medium text-slate-500">
        {title}
      </div>

      <div className="mt-4 flex items-center gap-2">
        <span className="text-lg font-medium text-slate-400">
          {oldValue}%
        </span>

        <ArrowRight
          size={14}
          className="text-slate-300"
        />

        <span
          className={`
            rounded-md
            px-3
            py-1
            text-2xl
            font-bold
            ${
              improved
                ? "border border-emerald-200 bg-emerald-100 text-emerald-800"
                : "border border-red-200 bg-red-100 text-red-800"
            }
          `}
        >
          {newValue}%
        </span>
      </div>

      <div
        className={`
          mt-3
          flex
          items-center
          gap-1
          text-sm
          font-semibold
          ${
            improved
              ? "text-emerald-600"
              : "text-red-600"
          }
        `}
      >
        {improved ? (
          <ArrowUp size={14} />
        ) : (
          <ArrowDown size={14} />
        )}

        {delta > 0
          ? `+${delta}%`
          : `${delta}%`}
      </div>
    </div>
  );
}

function ComparisonImageGallery({
  title,
  modelName,
  images,
  activeIndex,
  onSelectImage,
}: {
  title: string;
  modelName: string;
  images: string[];
  activeIndex: number;
  onSelectImage: (index: number) => void;
}) {
  const safeIndex = Math.min(activeIndex, Math.max(images.length - 1, 0));
  const activeImage = images[safeIndex];

  if (images.length === 0 || !activeImage) {
    return null;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {title}
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-900">
              {modelName}
            </div>
          </div>

          <div className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
            {images.length} {images.length === 1 ? "image" : "images"}
          </div>
        </div>
      </div>

      <div className="p-4">
        <div className="h-80 overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
          <ZoomableImage
            src={activeImage}
            alt={`${modelName} comparison image ${safeIndex + 1}`}
          />
        </div>

        {images.length > 1 && (
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
              <span>Select image</span>
              <span>{safeIndex + 1} / {images.length}</span>
            </div>

            <div className="grid grid-cols-3 gap-3 xl:grid-cols-4">
              {images.map((imageUrl, index) => {
                const isActive = index === safeIndex;

                return (
                  <button
                    key={`${modelName}-image-${index}`}
                    type="button"
                    onClick={() => onSelectImage(index)}
                    className={`overflow-hidden rounded-lg border text-left transition ${isActive ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200 hover:border-slate-300"}`}
                  >
                    <div className="h-20 bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageUrl}
                        alt={`${modelName} thumbnail ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className={`px-3 py-2 text-xs font-medium ${isActive ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600"}`}>
                      Image {index + 1}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ModelComparisonTab({ data = null, modelTypeProp, device: deviceProp }: Props) {
  const [remoteData, setRemoteData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [activeComparisonImageIndex, setActiveComparisonImageIndex] = useState(0);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setFetchError(null);

      try {
        const modelType = modelTypeProp ?? "master1";
        const payload = await dashboardApi.getModelComparison({ model_type: modelType, device: deviceProp });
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

  const mappedData: any = remoteData ? mapResponseToModelComparison(remoteData) : data ?? null;
  const renderData = mappedData
    ? {
        ...mappedData,
        previousImages: mappedData.previousImages?.length
          ? mappedData.previousImages
          : (mappedData.previousImageUrl ? [mappedData.previousImageUrl] : []),
        currentImages: mappedData.currentImages?.length
          ? mappedData.currentImages
          : (mappedData.currentImageUrl ? [mappedData.currentImageUrl] : []),
      }
    : null;

  useEffect(() => {
    const imageCounts = [renderData?.previousImages?.length ?? 0, renderData?.currentImages?.length ?? 0]
      .filter((count) => count > 0);

    if (imageCounts.length === 0) {
      if (activeComparisonImageIndex !== 0) {
        setActiveComparisonImageIndex(0);
      }
      return;
    }

    const maxSharedIndex = Math.max(...imageCounts) - 1;
    if (activeComparisonImageIndex > maxSharedIndex) {
      setActiveComparisonImageIndex(maxSharedIndex);
    }
  }, [activeComparisonImageIndex, renderData?.currentImages?.length, renderData?.previousImages?.length]);

  function mapResponseToModelComparison(resp: any): any {
    const oldModel = resp.previous_run?.model_name ?? 'Previous';
    const newModel = resp.current_run?.model_name ?? 'Current';
    const previousImages = getComparisonImageUrls(resp, [
      ["previous_run", "images"],
      ["previous_run", "image_urls"],
      ["previous_run", "sample_image_urls"],
      ["previous_run", "annotated_image_urls"],
      ["data_sources", "previous_image_urls"],
      ["data_sources", "previous_run_image_urls"],
      ["data_sources", "old_model_image_urls"],
      ["data_sources", "previous", "image_urls"],
      ["data_sources", "old_model", "image_urls"],
    ]);
    const previousImageUrl = getComparisonImageUrl(resp, [
      ["previous_run", "image_url"],
      ["previous_run", "sample_image_url"],
      ["previous_run", "annotated_image_url"],
      ["data_sources", "previous_image_url"],
      ["data_sources", "previous_run_image_url"],
      ["data_sources", "old_model_image_url"],
      ["data_sources", "previous", "image_url"],
      ["data_sources", "old_model", "image_url"],
    ]);
    const currentImages = getComparisonImageUrls(resp, [
      ["current_run", "images"],
      ["current_run", "image_urls"],
      ["current_run", "sample_image_urls"],
      ["current_run", "annotated_image_urls"],
      ["data_sources", "current_image_urls"],
      ["data_sources", "current_run_image_urls"],
      ["data_sources", "new_model_image_urls"],
      ["data_sources", "current", "image_urls"],
      ["data_sources", "new_model", "image_urls"],
    ]);
    const currentImageUrl = getComparisonImageUrl(resp, [
      ["current_run", "image_url"],
      ["current_run", "sample_image_url"],
      ["current_run", "annotated_image_url"],
      ["data_sources", "current_image_url"],
      ["data_sources", "current_run_image_url"],
      ["data_sources", "new_model_image_url"],
      ["data_sources", "current", "image_url"],
      ["data_sources", "new_model", "image_url"],
    ]);

    const prev = resp.overall?.previous ?? {};
    const curr = resp.overall?.current ?? {};

    const metrics = [
      { name: 'F1 Score', oldValue: Math.round((prev.f1 ?? 0) * 100), newValue: Math.round((curr.f1 ?? 0) * 100) },
      { name: 'Precision', oldValue: Math.round((prev.precision ?? 0) * 100), newValue: Math.round((curr.precision ?? 0) * 100) },
      { name: 'Recall', oldValue: Math.round((prev.recall ?? 0) * 100), newValue: Math.round((curr.recall ?? 0) * 100) },
    ];

    const improvedDevices: { name: string; delta: number }[] = [];
    const regressedDevices: { name: string; delta: number }[] = [];

    (resp.device_comparisons ?? []).forEach((d: any) => {
      const prevF1 = d.previous?.f1 ?? 0;
      const currF1 = d.current?.f1 ?? 0;
      const delta = Math.round((currF1 - prevF1) * 100);
      if (delta > 0) improvedDevices.push({ name: d.device, delta });
      else if (delta < 0) regressedDevices.push({ name: d.device, delta });
    });

    const classes: { name: string; oldValue: number; newValue: number }[] = [];

    return {
      oldModel,
      newModel,
      previousImages,
      currentImages,
      previousImageUrl: previousImageUrl ?? previousImages[0],
      currentImageUrl: currentImageUrl ?? currentImages[0],
      metrics,
      improvedDevices,
      regressedDevices,
      classes,
      previous_run: resp.previous_run ?? null,
      current_run: resp.current_run ?? null,
      devices: resp.devices ?? [],
      available_run_count: resp.available_run_count ?? 0,
      overall: resp.overall ?? {},
    };
  }

  if (loading) {
    return <div className="p-4">Loading model comparison...</div>;
  }

  if (fetchError) {
    return <div className="p-4">Error: {fetchError}</div>;
  }

  if (!mappedData) {
    return <div className="p-4">No model comparison data available.</div>;
  }

  return (
    <div className="space-y-5">

      {/* Compact Header */}

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">

          <div className="flex items-start gap-3">
            <div className="mt-1 flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50">
              <GitCompare
                size={20}
                className="text-indigo-600"
              />
            </div>

            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Model Comparison
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Compare previous model performance
                against the newly trained model.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="text-xs text-slate-500">
                Previous
              </div>

              <div className="font-semibold text-slate-800">
                {renderData.oldModel}
              </div>
              {(renderData as any).previous_run && (
                <div className="mt-1 text-xs text-slate-500">
                  {(renderData as any).previous_run.pipeline_run_id} • {new Date((renderData as any).previous_run.generated_at || (renderData as any).previous_run.uploaded_at || '').toLocaleString()}
                </div>
              )}
            </div>

            <ArrowRight
              size={18}
              className="text-slate-400"
            />

            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
              <div className="text-xs text-emerald-700">
                Current
              </div>

              <div className="font-semibold text-emerald-900">
                {renderData.newModel}
              </div>
              {(renderData as any).current_run && (
                <div className="mt-1 text-xs text-slate-500">
                  {(renderData as any).current_run.pipeline_run_id} • {new Date((renderData as any).current_run.generated_at || (renderData as any).current_run.uploaded_at || '').toLocaleString()}
                </div>
              )}
            </div>
          </div>

        </div>

        {((renderData.previousImages?.length ?? 0) > 0 || (renderData.currentImages?.length ?? 0) > 0) && (
          <div className="mt-5 border-t border-slate-200 pt-5">
            <div className="mb-3 text-sm font-semibold text-slate-900">
              Comparison Images
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {(renderData.previousImages?.length ?? 0) > 0 && (
                <ComparisonImageGallery
                  title="Previous Model Images"
                  modelName={renderData.oldModel}
                  images={renderData.previousImages}
                  activeIndex={activeComparisonImageIndex}
                  onSelectImage={setActiveComparisonImageIndex}
                />
              )}

              {(renderData.currentImages?.length ?? 0) > 0 && (
                <ComparisonImageGallery
                  title="Current Model Images"
                  modelName={renderData.newModel}
                  images={renderData.currentImages}
                  activeIndex={activeComparisonImageIndex}
                  onSelectImage={setActiveComparisonImageIndex}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* KPI Metrics */}

      <div className="grid gap-4 md:grid-cols-4">
        {(renderData.metrics ?? []).map((metric: any) => (
          <MetricCard key={metric.name} title={metric.name} oldValue={metric.oldValue} newValue={metric.newValue} />
        ))}
      </div>

      {/* Devices */}

      <div className="grid gap-4 md:grid-cols-2">

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold">
            Top Improved Devices
          </h3>

          <div className="mt-4 space-y-3">
            {(renderData.improvedDevices ?? []).map((device: any) => (
              <div key={device.name} className="flex items-center justify-between">
                <span>{device.name}</span>
                <span className="font-semibold text-emerald-600">+{device.delta}%</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold">
            Top Regressed Devices
          </h3>

          <div className="mt-4 space-y-3">
            {(renderData.regressedDevices ?? []).map((device: any) => (
              <div key={device.name} className="flex items-center justify-between">
                <span>{device.name}</span>
                <span className="font-semibold text-red-600">{device.delta}%</span>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* Device Comparisons (show previous/current side-by-side with delta) */}

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold mb-4">Device Comparisons</h3>

        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50">
                <th className="px-4 py-3 text-left text-xs font-semibold">Device</th>
                <th className="px-4 py-3 text-left text-xs font-semibold">Previous</th>
                <th className="px-4 py-3 text-left text-xs font-semibold">Current</th>
                <th className="px-4 py-3 text-left text-xs font-semibold">Delta</th>
                <th className="px-4 py-3 text-left text-xs font-semibold">Status</th>
              </tr>
            </thead>

            <tbody>
              {(remoteData?.device_comparisons ?? []).map((entry: any) => {
                const prev = entry.previous ?? {};
                const curr = entry.current ?? {};
                const deltaF1 = (curr.f1 ?? 0) - (prev.f1 ?? 0);
                const deltaPct = Math.round(deltaF1 * 100);
                const improved = deltaPct > 0;

                const f1Badge = (pct: number) => {
                  const frac = pct / 100;
                  let classes = "bg-slate-100 text-slate-800";
                  if (frac >= 0.95) classes = "bg-emerald-100 text-emerald-800";
                  else if (frac >= 0.8) classes = "bg-amber-100 text-amber-800";
                  else if (frac < 0.5) classes = "bg-red-100 text-red-800";

                  return (
                    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-sm font-semibold ${classes}`}>
                      {pct}%
                    </span>
                  );
                };

                const renderMetric = (m: any) => {
                  const f1 = Math.round((m.f1 ?? 0) * 100);
                  return (
                    <div>
                      <div className="mb-1">{f1Badge(f1)}</div>
                      <div className="text-xs text-slate-500">TP: {m.tp ?? 0} • FP: {m.fp ?? 0} • FN: {m.fn ?? 0}</div>
                    </div>
                  );
                };

                return (
                  <tr key={entry.device} className="border-t border-slate-200">
                    <td className="px-4 py-3 text-sm">{entry.device}</td>

                    <td className="px-4 py-3 text-sm">{renderMetric(prev)}</td>

                    <td className="px-4 py-3 text-sm">{renderMetric(curr)}</td>

                    <td className="px-4 py-3 text-sm">
                      <div className={`inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm font-semibold ${improved ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                        {improved ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                        {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                      </div>
                    </td>

                    <td className="px-4 py-3 text-sm">
                      {(() => {
                        const status = entry.status ?? '';
                        const mapping: Record<string, string> = {
                          both_runs: 'bg-slate-100 text-slate-800',
                          new_in_current: 'bg-emerald-100 text-emerald-800',
                          missing_previous: 'bg-red-100 text-red-800',
                        };

                        const cls = mapping[status] ?? 'bg-slate-100 text-slate-800';
                        return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${cls}`}>{status}</span>;
                      })()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Removed duplicate raw device comparisons table (now using the formatted comparisons table above) */}

      {/* Class Comparison */}

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="mb-4 text-sm font-semibold">
          Class Comparison
        </h3>

        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50">
                <th className="px-4 py-3 text-left text-xs font-semibold">
                  Class
                </th>

                <th className="px-4 py-3 text-left text-xs font-semibold">
                  Previous
                </th>

                <th className="px-4 py-3 text-left text-xs font-semibold">
                  Current
                </th>

                <th className="px-4 py-3 text-left text-xs font-semibold">
                  Change
                </th>
              </tr>
            </thead>

            <tbody>
              {(renderData.classes ?? []).map((item: any) => {
                const delta = item.newValue - item.oldValue;
                const improved = delta >= 0;

                return (
                  <tr key={item.name} className="border-t border-slate-200">
                    <td className="px-4 py-3 text-sm">{item.name}</td>

                    <td className="px-4 py-3 text-sm text-slate-500">{item.oldValue}%</td>

                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-md px-2.5 py-1 font-bold ${
                          improved ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                        }`}
                      >
                        {item.newValue}%
                      </span>
                    </td>

                    <td className={`px-4 py-3 text-sm font-semibold ${improved ? "text-emerald-600" : "text-red-600"}`}>
                      {delta > 0 ? `+${delta}%` : `${delta}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}

function formatMetric(v: any) {
  if (v === undefined || v === null) return "-";
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  // show up to 3 decimals, but remove trailing zeros
  return n % 1 === 0 ? String(n) : n.toFixed(3).replace(/\.?0+$/g, "");
}