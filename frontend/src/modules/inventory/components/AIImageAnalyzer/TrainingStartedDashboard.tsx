"use client";

import {
  CheckCircle2,
  Clock3,
  Database,
  RotateCcw,
  Tag,
} from "lucide-react";

interface Props {
  data: any;
  onRestart: () => void;
}

const STATUS_STYLES = {
  QUEUED: {
    badge:
      "border-amber-200 bg-amber-50 text-amber-700",
    dot:
      "bg-amber-500",
  },

  RUNNING: {
    badge:
      "border-blue-200 bg-blue-50 text-blue-700",
    dot:
      "bg-blue-500 animate-pulse",
  },

  COMPLETED: {
    badge:
      "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot:
      "bg-emerald-500",
  },

  FAILED: {
    badge:
      "border-red-200 bg-red-50 text-red-700",
    dot:
      "bg-red-500",
  },
};

export default function TrainingStartedDashboard({
  data,
  onRestart,
}: Props) {
  const status =
    data?.training_status ??
    "QUEUED";

  const style =
    STATUS_STYLES[
      status as keyof typeof STATUS_STYLES
    ] ?? {
      badge:
        "border-slate-200 bg-slate-50 text-slate-700",
      dot:
        "bg-slate-500",
    };

  return (
    <section className="w-full space-y-4">

      {/* Header */}

      <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">

        <div className="flex gap-3">
          <CheckCircle2 className="text-emerald-600" />

          <div>
            <h2 className="font-bold text-emerald-900">
              Training Submitted Successfully
            </h2>

            <p className="text-xs text-emerald-800">
              Your training request has been accepted and queued.
            </p>

            <div
              className={`
                mt-2
                inline-flex
                items-center
                gap-2
                rounded-full
                border
                px-3
                py-1
                text-xs
                font-semibold
                ${style.badge}
              `}
            >
              <span
                className={`h-2 w-2 rounded-full ${style.dot}`}
              />

              {status}
            </div>

          </div>
        </div>

        <button
          type="button"
          onClick={onRestart}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          <RotateCcw size={15} />
          Start New Training
        </button>

      </div>

      {/* Summary Section */}

      <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">

        {/* Training Summary */}

        <div className="rounded-xl border bg-white p-5">

          <h3 className="font-bold">
            Training Summary
          </h3>

          <div className="mt-4">

            <Row
              label="Training Run ID"
              value={
                data?.training_run_id ??
                "-"
              }
            />

            <Row
              label="Status"
              value={status}
            />

            <Row
              label="Model"
              value={
                data?.model_type ??
                "-"
              }
            />

            <Row
              label="Source"
              value={
                data?.source_type ??
                "-"
              }
            />

            <Row
              label="Dataset"
              value={
                data?.input_paths?.[0] ??
                "-"
              }
            />

            <Row
              label="Started"
              value={
                data?.training_started_at
                  ? new Date(
                      data.training_started_at,
                    ).toLocaleString()
                  : "-"
              }
            />

          </div>

        </div>

        {/* Dataset Summary */}

        <div className="rounded-xl border bg-white p-5">

          <h3 className="font-bold">
            Dataset Summary
          </h3>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">

            <Metric
              icon={
                <Database size={18} />
              }
              label="Images"
              value={String(
                data?.dataset_summary
                  ?.image_count ?? 0,
              )}
            />

            <Metric
              icon={
                <Tag size={18} />
              }
              label="Annotations"
              value={String(
                data?.dataset_summary
                  ?.annotation_count ?? 0,
              )}
            />

            <Metric
              icon={
                <Clock3 size={18} />
              }
              label="Files"
              value={String(
                data?.dataset_summary
                  ?.scanned_files ?? 0,
              )}
            />

          </div>

        </div>

      </div>

      {/* Selected Classes */}

      <div className="rounded-xl border bg-white p-5">

        <div className="flex items-center justify-between">

          <h3 className="font-bold">
            Selected Classes
          </h3>

          <span className="text-xs text-slate-500">
            {data?.keep_labels?.length ?? 0} selected
          </span>

        </div>

        <div className="mt-5 flex flex-wrap gap-2">

          {data?.keep_labels?.map(
            (label: string) => (
              <span
                key={label}
                className="
                  rounded-full
                  border
                  border-emerald-200
                  bg-emerald-50
                  px-3
                  py-1
                  text-xs
                  font-medium
                  text-emerald-700
                "
              >
                {label}
              </span>
            ),
          )}

        </div>

      </div>

    </section>
  );
}

function Metric({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border bg-slate-50 p-4">

      <div className="flex items-center gap-2 text-slate-500">
        {icon}

        <span className="text-xs">
          {label}
        </span>
      </div>

      <p className="mt-2 text-lg font-bold text-slate-900">
        {value}
      </p>

    </div>
  );
}

function Row({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="grid gap-1 border-b py-3 text-xs sm:grid-cols-[140px_1fr]">

      <span className="font-semibold text-slate-500">
        {label}
      </span>

      <span className="break-all">
        {value}
      </span>

    </div>
  );
}