"use client";

import type { InventoryProcessedDevice } from "@/modules/inventory/types";
import { buildCombinedSlots, getSlotNameHeader } from "@/modules/inventory/utils/slotDetails";

// Shared per-device detection breakdown — used by both the AI Detection modal (catalog)
// and the Inventory upload success result, matching the Angular app's device tab panel.

export function Chip({ label, value, className }: { label: string; value?: React.ReactNode; className?: string }) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className={`rounded px-2.5 py-1.5 text-xs text-slate-800 ${className ?? "bg-slate-50"}`}>
      <strong>{label}:</strong> {value}
    </div>
  );
}

export function DeviceDetails({ device }: { device: InventoryProcessedDevice }) {
  const summary = device.summary;
  const combinedSlots = summary ? buildCombinedSlots(summary.used_slots, summary.un_used_slots) : [];
  const slotNameHeader = summary ? getSlotNameHeader(summary.used_slots, summary.un_used_slots) : "Slot Name";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <strong className="text-sm text-slate-900">{device.device_name}</strong>
        {summary?.is_partial_device && (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">Partial</span>
        )}
      </div>

      {summary?.partial_device_reason && (
        <div className="rounded border-l-2 border-orange-400 bg-orange-50 px-3 py-1.5 text-xs text-slate-700">
          {summary.partial_device_reason}
        </div>
      )}

      {summary && (
        <div className="flex flex-wrap gap-2">
          <Chip label="Total Ports" value={summary.total_count_of_ports_in_device} className="bg-blue-50" />
          <Chip label="Traffic Bearing" value={summary.total_count_of_ports_in_traffic_bearing_slots} className="bg-purple-50" />
          {!!summary.total_count_of_ports_in_management_slots && (
            <Chip label="MGMT" value={summary.total_count_of_ports_in_management_slots} className="bg-amber-50" />
          )}
        </div>
      )}

      {!!summary?.traffic_bearing_ports?.length && (
        <div>
          <p className="text-xs font-semibold text-slate-500">Traffic Bearing Ports</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {summary.traffic_bearing_ports.map((port, idx) => (
              <span key={idx} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-slate-700">{port}</span>
            ))}
          </div>
        </div>
      )}

      {combinedSlots.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-500">Slot Details</p>
          <div className="mt-1 max-h-60 overflow-auto rounded border border-slate-200">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2 py-1 text-left">Slot Number</th>
                  <th className="px-2 py-1 text-left">{slotNameHeader}</th>
                  <th className="px-2 py-1 text-left">Status</th>
                  <th className="px-2 py-1 text-left">Port Count</th>
                  <th className="px-2 py-1 text-left">Ports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {combinedSlots.map((slot, idx) => (
                  <tr key={idx}>
                    <td className="px-2 py-1">{slot.slotNumber}</td>
                    <td className="px-2 py-1">{slot.slotName}</td>
                    <td className="px-2 py-1">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${slot.status === "Used" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                        {slot.status}
                      </span>
                    </td>
                    <td className="px-2 py-1">{slot.portCount}</td>
                    <td className="px-2 py-1">{slot.ports}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {device.port_categories && (
        <div>
          <p className="text-xs font-semibold text-slate-500">Port Categories</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Chip label="AC" value={device.port_categories.AC?.join(", ")} className="bg-emerald-50" />
            <Chip label="CP" value={device.port_categories.CP?.join(", ")} className="bg-pink-50" />
            <Chip label="Not AC" value={device.port_categories.Not_AC?.join(", ")} className="bg-violet-50" />
            <Chip label="Power" value={device.port_categories.Power?.join(", ")} className="bg-yellow-50" />
          </div>
        </div>
      )}

      {device.port_legend && Object.keys(device.port_legend).length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-500">Legend</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {Object.entries(device.port_legend).map(([key, value]) => (
              <span key={key} className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700">
                <strong>{key}:</strong> {value}
              </span>
            ))}
          </div>
        </div>
      )}

      {device.timing && (
        <div className="flex flex-wrap gap-2">
          {device.timing.master_model_2_ms !== undefined && (
            <Chip label="Model 2" value={`${device.timing.master_model_2_ms}ms`} />
          )}
          {device.timing.secondary_model_ms !== undefined && (
            <Chip label="Secondary" value={`${device.timing.secondary_model_ms}ms`} />
          )}
        </div>
      )}
    </div>
  );
}
