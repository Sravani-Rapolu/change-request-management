"use client";

import { useState } from "react";
import type { InventoryDetection, InventoryOutputDetails, InventoryUploadFields } from "@/modules/inventory/types";
import inventoryClientService from "@/modules/inventory/services/inventoryClientService";
import { Dropzone, ErrorBanner, PageHeader, ResultCard, SubmitButton } from "@/modules/inventory/components/InventoryUI";
import { Chip, DeviceDetails } from "@/modules/inventory/components/DeviceDetailsPanel";
import { useInventoryAuthStore } from "@/modules/inventory/store/inventoryAuthStore";
import { prepareUploadFile } from "@/modules/inventory/utils/imageUpload";

const NETBUILD_ID_PATTERN = /^(NA|[NS]\d+)$/i;

const INITIAL_FIELDS: InventoryUploadFields = {
  netbuild_id: "",
  work_location: "",
  frab: "",
  power_capacity: "",
  power_consumption: "",
  additional_comment: "",
  master_dropdown: "",
  fuse_panel_type_lumen: "",
  fuse_breaker_type_lumen: "",
  load_on_bdcbb_bdfb: "",
  plant_type: "",
  ip_enabled: "",
  fuse_panel_type_tpc_tier5: "",
  fuse_breaker_type_tpc_tier5: "",
  n_plus_1_redundancy: "",
};

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-slate-700">
        {label} {required && <span aria-hidden="true" className="text-red-500">*</span>}
      </span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function inputClass() {
  return "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500";
}

export default function InventoryUpload() {
  const userEmail = useInventoryAuthStore((state) => state.account?.email);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fields, setFields] = useState<InventoryUploadFields>(INITIAL_FIELDS);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InventoryDetection | null>(null);
  const [resultImageUrl, setResultImageUrl] = useState<string | null>(null);
  const [selectedDeviceIndex, setSelectedDeviceIndex] = useState(0);
  const [isUploadVisible, setIsUploadVisible] = useState(true);

  const update = (patch: Partial<InventoryUploadFields>) => setFields((prev) => ({ ...prev, ...patch }));

  const handleFileChange = async (nextFile: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setResult(null);
    setError(null);
    if (!nextFile) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }

    setIsConverting(true);
    try {
      const prepared = await prepareUploadFile(nextFile);
      if (!prepared.file) {
        setError(prepared.error);
        setFile(null);
        setPreviewUrl(null);
        return;
      }
      setFile(prepared.file);
      setPreviewUrl(URL.createObjectURL(prepared.file));
    } finally {
      setIsConverting(false);
    }
  };

  // Required fields mirror the Angular form; n_plus_1_redundancy is only required for TPC/Tier 5.
  const isNetbuildIdValid = NETBUILD_ID_PATTERN.test(fields.netbuild_id.trim());
  const requiresNPlus1 = fields.master_dropdown === "TPC Location" || fields.master_dropdown === "Tier 5 Site";
  const isFormValid =
    !!file &&
    !isConverting &&
    isNetbuildIdValid &&
    fields.work_location.trim().length > 0 &&
    fields.frab.trim().length > 0 &&
    fields.power_capacity.trim().length > 0 &&
    fields.power_consumption.trim().length > 0 &&
    fields.master_dropdown !== "" &&
    (!requiresNPlus1 || fields.n_plus_1_redundancy !== "");

  const handleSubmit = async () => {
    if (!file || !isFormValid) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const detection = await inventoryClientService.detectInventoryDevices(file, fields, userEmail);
      setResult(detection);
      setResultImageUrl(previewUrl);
      setSelectedDeviceIndex(0);
      setIsUploadVisible(false);
      setFields(INITIAL_FIELDS);
      setFile(null);
      setPreviewUrl(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl p-6">
      <PageHeader title="Inventory Device Detection" subtitle="Upload an image to detect and catalog network devices." />

      {isUploadVisible && (
        <>
          <Dropzone file={file} previewUrl={previewUrl} onFileChange={handleFileChange} isProcessing={isConverting} />

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Select an option" required>
              <select className={inputClass()} value={fields.master_dropdown} onChange={(e) => update({ master_dropdown: e.target.value as InventoryUploadFields["master_dropdown"] })}>
                <option value="">Select...</option>
                <option value="Lumen Site">Lumen Site</option>
                <option value="TPC Location">TPC Location</option>
                <option value="Tier 5 Site">Tier 5 Site</option>
              </select>
            </Field>
            <Field label="Netbuild ID / Task ID" required>
              <input className={inputClass()} placeholder="e.g. N91234 or S812345" value={fields.netbuild_id} onChange={(e) => update({ netbuild_id: e.target.value })} />
              {fields.netbuild_id && !isNetbuildIdValid && (
                <p className="mt-1 text-xs text-red-600">Task ID must start with &apos;N&apos; or &apos;S&apos; followed by numbers, or be &apos;NA&apos;.</p>
              )}
            </Field>
            <Field label="Work Location / CLLI Code" required>
              <input className={inputClass()} placeholder="e.g. BFLNY1234" value={fields.work_location} onChange={(e) => update({ work_location: e.target.value })} />
            </Field>
            <Field label="FRAB (Floor.Room.Suite.Aisle.Bay)" required>
              <input className={inputClass()} placeholder="e.g. 001.DATA..001.002" value={fields.frab} onChange={(e) => update({ frab: e.target.value })} />
            </Field>
            <Field label="Power Capacity (DC Plant, Type &amp; No. of Rectifiers)" required>
              <input className={inputClass()} placeholder="e.g., DC plant type and rectifier count" value={fields.power_capacity} onChange={(e) => update({ power_capacity: e.target.value })} />
            </Field>
            <Field label="Power Consumption (Amps Draw)" required>
              <input className={inputClass()} placeholder="e.g. 40 A" value={fields.power_consumption} onChange={(e) => update({ power_consumption: e.target.value })} />
            </Field>

            {fields.master_dropdown === "Lumen Site" && (
              <>
                <Field label="Fuse Panel Type (Type &amp; Amps)">
                  <input className={inputClass()} placeholder="e.g. TRIMM8271001001: FeedA & B, 100 A" value={fields.fuse_panel_type_lumen} onChange={(e) => update({ fuse_panel_type_lumen: e.target.value })} />
                </Field>
                <Field label="Fuse Breaker Type (Type &amp; Amps)">
                  <input className={inputClass()} placeholder="e.g. TPA, 40A" value={fields.fuse_breaker_type_lumen} onChange={(e) => update({ fuse_breaker_type_lumen: e.target.value })} />
                </Field>
                <Field label="Load on BDCBB/BDFB (Type &amp; Amps)">
                  <input className={inputClass()} placeholder="e.g. Omni-ON, 180A" value={fields.load_on_bdcbb_bdfb} onChange={(e) => update({ load_on_bdcbb_bdfb: e.target.value })} />
                </Field>
              </>
            )}

            {(fields.master_dropdown === "TPC Location" || fields.master_dropdown === "Tier 5 Site") && (
              <>
                <Field label="Plant Type">
                  <input className={inputClass()} placeholder="e.g. Unity or Flat-Pack" value={fields.plant_type} onChange={(e) => update({ plant_type: e.target.value })} />
                </Field>
                <Field label="IP Enabled">
                  <select className={inputClass()} value={fields.ip_enabled} onChange={(e) => update({ ip_enabled: e.target.value as InventoryUploadFields["ip_enabled"] })}>
                    <option value="">Select...</option>
                    <option>Yes</option>
                    <option>No</option>
                  </select>
                </Field>
                <Field label="Fuse Panel Type (Type &amp; Amps)">
                  <input className={inputClass()} placeholder="e.g. TRIMM8271001001: FeedA & B, 100 A" value={fields.fuse_panel_type_tpc_tier5} onChange={(e) => update({ fuse_panel_type_tpc_tier5: e.target.value })} />
                </Field>
                <Field label="Fuse Breaker Type (Type &amp; Amps)">
                  <input className={inputClass()} placeholder="e.g. TPA, 40A" value={fields.fuse_breaker_type_tpc_tier5} onChange={(e) => update({ fuse_breaker_type_tpc_tier5: e.target.value })} />
                </Field>
                <Field label="N+1 Power Redundancy?" required>
                  <select className={inputClass()} value={fields.n_plus_1_redundancy} onChange={(e) => update({ n_plus_1_redundancy: e.target.value as InventoryUploadFields["n_plus_1_redundancy"] })}>
                    <option value="">Select...</option>
                    <option>Yes</option>
                    <option>No</option>
                  </select>
                </Field>
              </>
            )}

            <div className="md:col-span-2">
              <Field label="Additional comment">
                <textarea className={`${inputClass()} min-h-20`} value={fields.additional_comment} onChange={(e) => update({ additional_comment: e.target.value })} />
              </Field>
            </div>
          </div>

          <SubmitButton
            label="Run device detection"
            loadingLabel="Detecting..."
            isLoading={isSubmitting}
            disabled={!isFormValid}
            onClick={handleSubmit}
          />

          {error && <ErrorBanner message={error} />}
        </>
      )}

      {!isUploadVisible && result && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Analysis Result</h2>
              <p className="mt-1 text-xs text-slate-500">
                {(result.raw as InventoryOutputDetails | undefined)?.processed_devices?.length
                  ? `${(result.raw as InventoryOutputDetails).processed_devices!.length} device(s) detected`
                  : `${result.devices?.length ?? 0} detections`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsUploadVisible(true);
                setResult(null);
                if (resultImageUrl) URL.revokeObjectURL(resultImageUrl);
                setResultImageUrl(null);
              }}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Upload Another Image
            </button>
          </div>

          {resultImageUrl && (
            <div className="mb-4 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={resultImageUrl} alt="Uploaded result" className="max-h-64 rounded-lg border border-slate-200 object-contain" />
            </div>
          )}

          {(() => {
            const raw = result.raw as InventoryOutputDetails | undefined;
            const devices = raw?.processed_devices ?? [];
            if (devices.length === 0) return <ResultCard title="Detection result" data={result.raw ?? result} />;

            const currentDevice = devices[selectedDeviceIndex] ?? devices[0];
            return (
              <div>
                <div className="mb-4 flex flex-wrap gap-2">
                  <Chip label="Devices Detected" value={devices.length} className="bg-blue-50" />
                  <Chip label="Total Latency" value={raw?.total_latency_ms ? `${raw.total_latency_ms}ms` : undefined} className="bg-emerald-50" />
                </div>

                {devices.length > 1 && (
                  <div className="mb-4 flex flex-wrap gap-1.5 border-b border-slate-200">
                    {devices.map((device, idx) => (
                      <button
                        key={device.device_input_id ?? idx}
                        type="button"
                        onClick={() => setSelectedDeviceIndex(idx)}
                        className={`rounded-t px-3 py-1.5 text-xs font-semibold ${idx === selectedDeviceIndex ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
                      >
                        {idx + 1}. {device.device_name}
                      </button>
                    ))}
                  </div>
                )}

                {currentDevice && <DeviceDetails device={currentDevice} />}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
