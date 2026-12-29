"use client";

import { UploadCloud, AlertCircle } from "lucide-react";

// Shared building blocks so DEMARC and Inventory pages share one look and feel.

export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      <p className="mt-1 text-slate-500">{subtitle}</p>
    </div>
  );
}

export function Dropzone({
  file,
  previewUrl,
  onFileChange,
  isProcessing,
}: {
  file: File | null;
  previewUrl: string | null;
  onFileChange: (file: File | null) => void;
  isProcessing?: boolean;
}) {
  return (
    <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={previewUrl} alt="Selected upload preview" className="mx-auto max-h-48 rounded-lg object-contain" />
      ) : (
        <UploadCloud className="mx-auto h-8 w-8 text-slate-400" />
      )}
      <label className="mt-3 block cursor-pointer text-sm font-semibold text-blue-600">
        {file ? file.name : "Choose an image"}
        <input
          type="file"
          accept="image/*,.heic,.heif"
          className="hidden"
          onChange={(e) => onFileChange(e.target.files?.[0] ?? null)}
        />
      </label>
      {isProcessing && <p className="mt-2 text-xs text-slate-500">Converting image...</p>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function SubmitButton({
  label,
  loadingLabel,
  isLoading,
  disabled,
  onClick,
}: {
  label: string;
  loadingLabel: string;
  isLoading: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || isLoading}
      className="mt-6 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
    >
      {isLoading ? loadingLabel : label}
    </button>
  );
}

export function ResultCard({ title, data }: { title: string; data: unknown }) {
  return (
    <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-xs text-slate-600">
        {JSON.stringify(data, null, 2)}
      </pre>
    </div>
  );
}
