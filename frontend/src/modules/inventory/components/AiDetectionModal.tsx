"use client";

import { useMemo, useState } from "react";
import useLockBodyScroll from "@/shared/hooks/useLockBodyScroll";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { InventoryImage, InventoryOutputDetails, InventoryProcessedDevice } from "@/modules/inventory/types";
import inventoryClientService from "@/modules/inventory/services/inventoryClientService";
import { Chip, DeviceDetails } from "@/modules/inventory/components/DeviceDetailsPanel";
import ZoomableImage from "@/modules/inventory/components/ZoomableImage";

type DetectionView = {
  key: string;
  label: string;
  imageUrl: string;
  device: InventoryProcessedDevice | null;
  isPartial?: boolean;
};

export default function AiDetectionModal({
  item,
  details,
  status,
  onClose,
}: {
  item: InventoryImage;
  details: InventoryOutputDetails | null;
  status: "loading" | "loaded" | "error";
  onClose: () => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);

  useLockBodyScroll(true);

  // The annotated full image plus one annotated image per detected device, so
  // multi-device results are all reachable (Angular's device tab gallery).
  const views = useMemo<DetectionView[]>(() => {
    const devices = details?.processed_devices ?? [];
    const full: DetectionView = {
      key: "full",
      label: "Full Image",
      imageUrl: inventoryClientService.getVisualizeImageUrl(item.id),
      device: null,
    };
    return [
      full,
      ...devices.map((device, idx) => ({
        key: device.device_input_id || `device-${idx}`,
        label: device.device_name || `Device ${idx + 1}`,
        imageUrl: inventoryClientService.getVisualizeImageUrl(device.device_input_id),
        device,
        isPartial: device.summary?.is_partial_device,
      })),
    ];
  }, [details, item.id]);

  const safeIndex = Math.min(activeIndex, views.length - 1);
  const activeView = views[safeIndex];
  const step = (delta: number) => setActiveIndex((prev) => (prev + delta + views.length) % views.length);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4" onClick={onClose}>
      <div
        className="flex h-[92vh] w-[96vw] max-w-400 flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h3 className="truncate text-sm font-semibold text-slate-900">AI Detection — {item.file_name ?? item.id}</h3>
          <button type="button" onClick={onClose} title="Close" className="rounded p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {status === "loading" && <p className="p-5 text-sm text-slate-500">Loading detection details...</p>}
        {status === "error" && <p className="p-5 text-sm text-red-600">Failed to load AI detection details.</p>}

        {status === "loaded" && details && activeView && (
          <div className="flex min-h-0 flex-1 flex-col">
            {views.length > 1 && (
              <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-2">
                <button type="button" title="Previous image" onClick={() => step(-1)} className="rounded p-1 text-slate-500 hover:bg-slate-100">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex flex-1 flex-wrap gap-1.5">
                  {views.map((view, idx) => (
                    <button
                      key={view.key}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`rounded px-2.5 py-1 text-xs font-semibold ${idx === safeIndex ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
                    >
                      {view.label}
                      {view.isPartial && <span className="ml-1 rounded-full bg-red-500 px-1.5 text-[10px] text-white">P</span>}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-slate-500">{safeIndex + 1} of {views.length}</span>
                <button type="button" title="Next image" onClick={() => step(1)} className="rounded p-1 text-slate-500 hover:bg-slate-100">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <ZoomableImage
                key={activeView.key}
                src={activeView.imageUrl}
                alt={`AI detection visualization — ${activeView.label}`}
                className="lg:flex-3"
              />

              <div className="min-h-0 space-y-4 overflow-y-auto border-t border-slate-200 p-5 text-sm lg:w-105 lg:flex-none lg:border-l lg:border-t-0">
                <dl className="space-y-2">
                  <Chip label="Detection method" value={details.detection_method} />
                  <Chip label="Secondary model type" value={details.secondary_model_type_used} />
                  <Chip label="Result timestamp" value={details.result_timestamp} />
                  <Chip label="Total latency" value={details.total_latency_ms ? `${details.total_latency_ms} ms` : undefined} />
                  <Chip label="Devices detected" value={details.processed_devices?.length} />
                </dl>

                {activeView.device ? (
                  <DeviceDetails device={activeView.device} />
                ) : (
                  <p className="text-xs text-slate-500">
                    Annotated source image. Select a device above to see its port and slot breakdown.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
