"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { InventoryImage } from "@/modules/inventory/types";
import inventoryClientService from "@/modules/inventory/services/inventoryClientService";
import ZoomableImage from "@/modules/inventory/components/ZoomableImage";

// Known fields shown first, in display order. Anything else on the record is rendered
// afterwards by the generic loop, mirroring the Angular preview-modal's keyvalue
// fallback so no detail is silently dropped.
const DETAIL_FIELDS: Array<{ key: string; label: string }> = [
  { key: "netbuild_id", label: "Task ID / Netbuild Id" },
  { key: "work_location", label: "Location (CLLI Code)" },
  { key: "frab", label: "FRAB (Floor.Room.Suite.Aisle.Bay)" },
  { key: "power_capacity", label: "Power Capacity" },
  { key: "power_consumption", label: "Power Consumption" },
  { key: "master_dropdown", label: "Site Type" },
  { key: "plant_type", label: "Plant Type" },
  { key: "ip_enabled", label: "IP Enabled" },
  { key: "fuse_panel_type_lumen", label: "Fuse Panel Type (Lumen)" },
  { key: "fuse_breaker_type_lumen", label: "Fuse / Breaker Type (Lumen)" },
  { key: "load_on_bdcbb_bdfb", label: "Load on BDCBB / BDFB" },
  { key: "fuse_panel_type_tpc_tier5", label: "Fuse Panel Type (TPC / Tier 5)" },
  { key: "fuse_breaker_type_tpc_tier5", label: "Fuse / Breaker Type (TPC / Tier 5)" },
  { key: "n_plus_1_redundancy", label: "N+1 Redundancy" },
  { key: "additional_comment", label: "Additional Comment" },
  { key: "user_name", label: "Updated By" },
  { key: "user_email", label: "User Email" },
  { key: "mimetype", label: "Mimetype" },
];

// Rendered outside the detail list, or not worth showing raw.
const HIDDEN_FIELDS = new Set([
  "id",
  "file_name",
  "upload_timestamp",
  "filesize",
  "width",
  "height",
  "previewUrl",
  "jpegUrl",
  "image_url",
  ...DETAIL_FIELDS.map((field) => field.key),
]);

function formatUpdatedOn(value?: string) {
  if (!value) return null;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function formatFileSize(bytes?: number) {
  if (bytes === undefined || bytes === null) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function humanizeKey(key: string) {
  return key.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function renderValue(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

async function downloadImage(item: InventoryImage) {
  const response = await fetch(inventoryClientService.getInventoryImageUrl(item.id));
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = item.file_name || "image.jpg";
  link.click();
  URL.revokeObjectURL(url);
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="border-b border-slate-100 pb-2">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="wrap-break-word text-sm text-slate-800">{value}</dd>
    </div>
  );
}

export default function UploadedImagePreviewModal({ item, onClose }: { item: InventoryImage; onClose: () => void }) {
  const [showRaw, setShowRaw] = useState(false);
  const updatedOn = formatUpdatedOn(item.upload_timestamp);
  const fileSize = formatFileSize(item.filesize);
  const dimensions = item.width && item.height ? `${item.width} × ${item.height}` : null;

  const extraEntries = Object.entries(item).filter(
    ([key, value]) => !HIDDEN_FIELDS.has(key) && renderValue(value) !== null
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4" onClick={onClose}>
      <div
        className="flex h-[92vh] w-[96vw] max-w-400 flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-slate-900">{item.file_name ?? "Untitled"}</h3>
            <p className="truncate text-xs text-slate-500">{item.id}</p>
          </div>
          <button type="button" onClick={onClose} title="Close" className="rounded p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <ZoomableImage
            src={inventoryClientService.getInventoryImageUrl(item.id)}
            alt={item.file_name ?? "Inventory item"}
            onDownload={() => downloadImage(item)}
            className="lg:flex-3"
          />

          <div className="flex min-h-0 flex-col overflow-y-auto border-t border-slate-200 p-5 lg:w-105 lg:flex-none lg:border-l lg:border-t-0">
            <dl className="space-y-2">
              <DetailRow label="Id" value={<span className="break-all">{item.id}</span>} />
              <DetailRow label="File Name" value={item.file_name ?? "—"} />
              {updatedOn && <DetailRow label="Updated On" value={updatedOn} />}
              {fileSize && <DetailRow label="File Size" value={fileSize} />}
              {dimensions && <DetailRow label="Dimensions" value={dimensions} />}

              {DETAIL_FIELDS.map(({ key, label }) => {
                const value = renderValue(item[key]);
                if (value === null) return null;
                return <DetailRow key={key} label={label} value={value} />;
              })}

              {extraEntries.map(([key, value]) => (
                <DetailRow key={key} label={humanizeKey(key)} value={renderValue(value)} />
              ))}
            </dl>

            <button
              type="button"
              onClick={() => setShowRaw((prev) => !prev)}
              className="mt-4 self-start text-xs font-semibold text-blue-600 hover:underline"
            >
              {showRaw ? "Hide raw record" : "Show raw record"}
            </button>
            {showRaw && (
              <pre className="mt-2 max-h-64 overflow-auto rounded bg-slate-900 p-3 text-[11px] leading-relaxed text-emerald-200">
                {JSON.stringify(item, null, 2)}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
