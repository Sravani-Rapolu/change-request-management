"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Circle,
  Clock3,
  Database,
  FileImage,
  Gauge,
  Layers3,
  Loader2,
  RefreshCw,
  RotateCcw,
  Tag,
  Target,
  Timer,
  Wifi,
  WifiOff,
} from "lucide-react";

import {
  imageAnalyzerApi,
  type PipelineStreamMessage,
} from "../../services/imageAnalyzerApi";

interface Props {
  runId: string;
  onComplete: (completedData: CompletedRunData) => void;
  onError?: (message: string) => void;
}

interface StreamStage {
  name?: string;
  status?: string;
  started_at?: string | null;
  completed_at?: string | null;
  detail?: string | null;
}

interface StreamLog {
  timestamp?: string;
  level?: string;
  message?: string;
  stage?: string;
}

interface StreamDataset {
  image_count?: number;
  annotation_count?: number;
  scanned_files?: number;
  classes?: string[];
  class_counts?: Record<string, number>;
  extension_counts?: Record<string, number>;
  truncated?: boolean;
  scanned_at?: string;
}

interface PerClassMetric {
  class_name?: string;
  support?: number;
  precision?: number;
  recall?: number;
  f1_score?: number;
}

interface StreamMetrics {
  model_type?: string;
  total_support?: number;
  macro_f1?: number;
  weighted_f1?: number;
  macro_precision?: number;
  macro_recall?: number;
  per_class?: PerClassMetric[];
  evaluated_at?: string;
}

export type CompletedRunData = Omit<
  PipelineStreamMessage,
  "error" | "progress"
> & {
  id?: string;
  run_id?: string;
  input_paths?: string[];
  source_type?: string;
  model_type?: string;
  keep_labels?: string[];
  subscription_id?: string;
  created_at?: string;
  updated_at?: string;
  completed_at?: string | null;
  current_stage?: string | null;
  progress?: number;
  error?: string | null;
  stages?: StreamStage[];
  step_history?: StreamStage[];
  dataset?: StreamDataset | null;
  selected_labels?: string[];
  metrics?: StreamMetrics | null;
  overall_precision?: number;
  overall_recall?: number;
  overall_f1?: number;
  llm_kpi_insight?: string;
  recent_logs?: StreamLog[];
  is_running?: boolean;
  stored_in_cosmos?: boolean;
  cosmos_document_id?: string | null;
};

interface ActivityItem {
  id: string;
  timestamp: string;
  level: string;
  message: string;
  stage?: string;
  raw?: any;
}

const COMPLETED = new Set([
  "completed",
  "complete",
  "succeeded",
  "success",
  "finished",
]);
const FAILED = new Set(["failed", "failure", "error", "cancelled", "canceled"]);
const RUNNING = new Set([
  "running",
  "in_progress",
  "in-progress",
  "processing",
  "started",
  "queued",
]);

export default function RunningDashboard({
  runId,
  onComplete,
  onError,
}: Props) {
  const normalizedRunId = runId.trim();
  const [data, setData] = useState<CompletedRunData | null>(null);
  const [completedPayload, setCompletedPayload] =
    useState<CompletedRunData | null>(null);
  const [rawMessages, setRawMessages] = useState<any[]>([]);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [startedAt, setStartedAt] = useState(() => new Date());
  const [connectionVersion, setConnectionVersion] = useState(0);
  const completedRef = useRef(false);
  const dataRef = useRef<CompletedRunData | null>(null);

  const status = normalizeStatus(
    data?.status ?? data?.state ?? data?.training_status ?? "running",
  );
  const currentStage =
    data?.current_stage ??
    getStringValue(data, ["currentPhase", "current_phase", "phase"]) ??
    "Preparing pipeline";
  const progress = normalizeProgress(data?.progress ?? 0);
  const stages = data?.stages ?? data?.step_history ?? [];
  const completedStages = stages.filter((stage) =>
    COMPLETED.has(normalizeStatus(stage.status)),
  ).length;
  const dataset = data?.dataset;
  const metrics = data?.metrics;
  const selectedLabels = data?.selected_labels ?? data?.keep_labels ?? [];
  const activity = useMemo(() => normalizeActivity(data), [data]);
  const elapsed = useMemo(
    () =>
      formatElapsed(
        (updatedAt?.getTime() ?? startedAt.getTime()) - startedAt.getTime(),
      ),
    [startedAt, updatedAt],
  );

  const handleMessage = useCallback(
    (message: PipelineStreamMessage) => {
      try {
        // Debug: log incoming parsed message to browser console
        // eslint-disable-next-line no-console
        console.debug("[RunningDashboard] incoming message:", message);
      } catch (e) {}
      // Normalize incoming message so activity extraction is consistent
      const rawIncoming = message as CompletedRunData;
      const src: any = rawIncoming as any;
      const extractLogs = (): StreamLog[] => {
        const out: StreamLog[] = [];
        // incoming can carry recent_logs, events, logs, or a top-level message
        if (Array.isArray(src.recent_logs)) {
          out.push(...src.recent_logs as StreamLog[]);
        }
        if (Array.isArray(src.events)) {
          // events may have {time, level, message}
          out.push(...(src.events as any[]).map(e => ({ timestamp: e.time ?? e.timestamp, level: e.level, message: e.message } as StreamLog)));
        }
        if (Array.isArray(src.logs)) {
          out.push(...(src.logs as StreamLog[]));
        }
        // If there is a top-level message or data object, include as a log
        if (typeof src.message === "string" && src.message.trim()) {
          out.push({ timestamp: src.time ?? new Date().toISOString(), level: src.level ?? "info", message: src.message });
        }
        // If nothing extracted but the payload is an object, dump JSON as a message for visibility
        if (!out.length && src && typeof src === "object") {
          out.push({ timestamp: src.time ?? new Date().toISOString(), level: "info", message: JSON.stringify(src) });
        }
        return out;
      };

      const incoming: CompletedRunData = { ...rawIncoming, recent_logs: extractLogs() } as CompletedRunData;
      setConnected(true);
      setConnecting(false);
      setError(null);
      setUpdatedAt(new Date());

      const mergedData = mergeStreamData(dataRef.current, incoming as CompletedRunData);
      dataRef.current = mergedData;
      setData(mergedData);

      // Capture raw incoming payload for debugging / display (keep a compact copy)
      setRawMessages((prev) => {
        const next = [...prev, rawIncoming];
        // keep last 100 messages to avoid memory growth
        return next.slice(-100);
      });

      const nextStatus = normalizeStatus(
        incoming.status ?? incoming.state ?? incoming.training_status,
      );

      if (COMPLETED.has(nextStatus) && !completedRef.current) {
        completedRef.current = true;
        setCompletedPayload(mergedData);
      }

      if (FAILED.has(nextStatus)) {
        const failure =
          incoming.error?.trim() ||
          incoming.message?.trim() ||
          "The analysis pipeline failed.";
        setError(failure);
        onError?.(failure);
      }
    },
    [onError],
  );

  useEffect(() => {
    completedRef.current = false;
    dataRef.current = null;
    setCompletedPayload(null);
    setData(null);
    setConnected(false);
    setConnecting(true);
    setError(null);
    setUpdatedAt(null);
    setStartedAt(new Date());
  }, [normalizedRunId]);

  useEffect(() => {
    if (!completedPayload) return;
    onComplete(completedPayload);
  }, [completedPayload, onComplete]);

  useEffect(() => {
    if (!normalizedRunId) {
      const message = "A valid training run ID is required.";
      setConnecting(false);
      setError(message);
      onError?.(message);
      return;
    }

    const controller = new AbortController();
    setConnecting(true);

    void imageAnalyzerApi
      .streamSetup(
        normalizedRunId,
        {
          onMessage: handleMessage,
          onClose: () => {
            setConnected(false);
            setConnecting(false);
          },
          onError: (streamError) => {
            setConnected(false);
            setConnecting(false);
            setError(streamError.message);
            onError?.(streamError.message);
          },
        },
        controller.signal,
      )
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to connect to the pipeline stream.",
          );
        }
      });

    return () => controller.abort();
  }, [connectionVersion, handleMessage, normalizedRunId, onError]);

  const reconnect = useCallback(() => {
    setError(null);
    setConnected(false);
    setConnecting(true);
    setConnectionVersion((value) => value + 1);
  }, []);

  return (
    <section className="w-full space-y-4">
      <PipelineOverview
        connected={connected}
        connecting={connecting}
        error={error}
        status={status}
        currentStage={currentStage}
        progress={progress}
        runId={normalizedRunId}
        updatedAt={updatedAt}
        onReconnect={reconnect}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          icon={<Gauge size={17} />}
          label="Completion"
          value={`${progress}%`}
          color="bg-emerald-100 text-emerald-700"
        />
        <MetricCard
          icon={<CheckCircle2 size={17} />}
          label="Completed stages"
          value={stages.length ? `${completedStages} / ${stages.length}` : "0"}
          color="bg-sky-100 text-sky-700"
        />
        <MetricCard
          icon={<Timer size={17} />}
          label="Elapsed"
          value={elapsed}
          color="bg-violet-100 text-violet-700"
        />
        <MetricCard
          icon={<RotateCcw size={17} />}
          label="Status"
          value={formatLabel(status)}
          color="bg-amber-100 text-amber-700"
        />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_390px]">
        <div className="min-w-0 space-y-4">
          {stages.length > 0 && <PipelineStages stages={stages} />}

          <TrainingSummary
            data={data}
            selectedLabels={selectedLabels}
            currentStage={currentStage}
            progress={progress}
          />

          {dataset && <DatasetOverview dataset={dataset} />}

          {metrics && (
            <ModelPerformance
              metrics={metrics}
              precision={data?.overall_precision}
              recall={data?.overall_recall}
              f1={data?.overall_f1}
              insight={data?.llm_kpi_insight}
            />
          )}
        </div>

        <LiveMonitorPanel
          data={data}
          activity={activity}
          connected={connected}
          connecting={connecting}
          currentStage={currentStage}
          progress={progress}
          selectedLabels={selectedLabels}
          rawMessages={rawMessages}
        />
      </div>
    </section>
  );
}

function PipelineOverview({
  connected,
  connecting,
  error,
  status,
  currentStage,
  progress,
  runId,
  updatedAt,
  onReconnect,
}: {
  connected: boolean;
  connecting: boolean;
  error: string | null;
  status: string;
  currentStage: string;
  progress: number;
  runId: string;
  updatedAt: Date | null;
  onReconnect: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-gradient-to-r from-slate-50 to-emerald-50/50 px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              {connected ? (
                <Wifi size={21} />
              ) : connecting ? (
                <Loader2 size={21} className="animate-spin" />
              ) : (
                <WifiOff size={21} />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  Pipeline running
                </h2>
                <ConnectionBadge
                  connected={connected}
                  connecting={connecting}
                />
                <StatusBadge status={status} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Progress is received from the authenticated pipeline stream.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onReconnect}
            disabled={connecting}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={14} className={connecting ? "animate-spin" : ""} />
            Reconnect
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {error && (
          <div
            role="alert"
            className="mb-4 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700"
          >
            <AlertCircle size={17} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Current stage
            </p>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {formatLabel(currentStage)}
            </p>
          </div>
          <p className="text-2xl font-bold text-emerald-700">{progress}%</p>
        </div>

        <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 transition-[width] duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="mt-3 flex flex-col gap-1 text-[11px] text-slate-500 sm:flex-row sm:justify-between">
          <span className="break-all">
            Run ID: <span className="font-mono text-slate-700">{runId}</span>
          </span>
          <span>
            {updatedAt
              ? `Updated ${updatedAt.toLocaleTimeString()}`
              : connecting
                ? "Connecting to stream..."
                : "Waiting for updates"}
          </span>
        </div>
      </div>
    </div>
  );
}

function PipelineStages({ stages }: { stages: StreamStage[] }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <SectionHeading
        icon={<Layers3 size={18} />}
        title="Pipeline stages"
        description="Stage-level progress reported by the backend pipeline."
      />
      <div className="mt-4 grid gap-2.5 lg:grid-cols-2">
        {stages.map((stage, index) => (
          <StageCard
            key={`${stage.name}-${index}`}
            stage={stage}
            index={index}
          />
        ))}
      </div>
    </div>
  );
}

function StageCard({ stage, index }: { stage: StreamStage; index: number }) {
  const status = normalizeStatus(stage.status);
  const done = COMPLETED.has(status);
  const running = RUNNING.has(status);
  const failed = FAILED.has(status);

  return (
    <div
      className={[
        "flex gap-3 rounded-xl border p-3.5",
        done ? "border-emerald-200 bg-emerald-50/60" : "",
        running ? "border-sky-200 bg-sky-50/60" : "",
        failed ? "border-red-200 bg-red-50/60" : "",
        !done && !running && !failed ? "border-slate-200 bg-slate-50" : "",
      ].join(" ")}
    >
      <div
        className={[
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
          done ? "bg-emerald-600 text-white" : "",
          running ? "bg-sky-600 text-white" : "",
          failed ? "bg-red-600 text-white" : "",
          !done && !running && !failed ? "bg-slate-200 text-slate-500" : "",
        ].join(" ")}
      >
        {done ? (
          <Check size={14} />
        ) : running ? (
          <Loader2 size={14} className="animate-spin" />
        ) : failed ? (
          <AlertCircle size={14} />
        ) : (
          <Circle size={12} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-slate-900">
            {formatLabel(stage.name ?? `Stage ${index + 1}`)}
          </p>
          <StageStatus status={status} />
        </div>
        {stage.detail && (
          <p className="mt-1.5 text-[11px] leading-5 text-slate-600">
            {stage.detail}
          </p>
        )}
      </div>
    </div>
  );
}

function TrainingSummary({
  data,
  selectedLabels,
  currentStage,
  progress,
}: {
  data: CompletedRunData | null;
  selectedLabels: string[];
  currentStage: string;
  progress: number;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SectionHeading
          icon={<Target size={18} />}
          title="Training summary"
          description="Current configuration and execution state for this run."
        />
        <StatusBadge status={normalizeStatus(data?.status ?? "running")} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          icon={<Layers3 size={16} />}
          label="Model"
          value={data?.model_type ?? "Not available"}
        />
        <SummaryCard
          icon={<Activity size={16} />}
          label="Current stage"
          value={formatLabel(currentStage)}
        />
        <SummaryCard
          icon={<Gauge size={16} />}
          label="Progress"
          value={`${progress}%`}
        />
        <SummaryCard
          icon={<Tag size={16} />}
          label="Selected labels"
          value={String(selectedLabels.length)}
        />
      </div>
      {selectedLabels.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {selectedLabels.map((label) => (
            <span
              key={label}
              className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700"
            >
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function DatasetOverview({ dataset }: { dataset: StreamDataset }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <SectionHeading
        icon={<Database size={18} />}
        title="Dataset overview"
        description="Latest dataset statistics discovered by the pipeline."
      />
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          icon={<FileImage size={16} />}
          label="Images"
          value={String(dataset.image_count ?? 0)}
        />
        <SummaryCard
          icon={<Target size={16} />}
          label="Annotations"
          value={String(dataset.annotation_count ?? 0)}
        />
        <SummaryCard
          icon={<Database size={16} />}
          label="Scanned files"
          value={String(dataset.scanned_files ?? 0)}
        />
        <SummaryCard
          icon={<Tag size={16} />}
          label="Classes"
          value={String(dataset.classes?.length ?? 0)}
        />
      </div>
      {dataset.classes && dataset.classes.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {dataset.classes.map((className) => (
            <span
              key={className}
              className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-slate-700"
            >
              {className}
              {typeof dataset.class_counts?.[className] === "number" &&
                ` (${dataset.class_counts[className]})`}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ModelPerformance({
  metrics,
  precision,
  recall,
  f1,
  insight,
}: {
  metrics: StreamMetrics;
  precision?: number;
  recall?: number;
  f1?: number;
  insight?: string;
}) {
  const effectivePrecision = precision ?? metrics.macro_precision ?? 0;
  const effectiveRecall = recall ?? metrics.macro_recall ?? 0;
  const effectiveF1 = f1 ?? metrics.weighted_f1 ?? metrics.macro_f1 ?? 0;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <SectionHeading
        icon={<BarChart3 size={18} />}
        title="Model performance"
        description="Evaluation metrics received from the current training run."
      />
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <ScoreCard
          label="Precision"
          value={effectivePrecision}
          color="emerald"
        />
        <ScoreCard label="Recall" value={effectiveRecall} color="sky" />
        <ScoreCard label="F1 score" value={effectiveF1} color="violet" />
      </div>

      {insight && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            KPI insight
          </p>
          <p className="mt-1.5 text-sm leading-6 text-slate-700">{insight}</p>
        </div>
      )}

      {!!metrics.per_class?.length && (
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Class</th>
                  <th className="px-3 py-2.5 font-semibold">Support</th>
                  <th className="px-3 py-2.5 font-semibold">Precision</th>
                  <th className="px-3 py-2.5 font-semibold">Recall</th>
                  <th className="px-3 py-2.5 font-semibold">F1</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.per_class.map((item) => (
                  <tr key={item.class_name} className="text-slate-700">
                    <td className="px-3 py-2.5 font-semibold text-slate-900">
                      {item.class_name ?? "Unknown"}
                    </td>
                    <td className="px-3 py-2.5">{item.support ?? 0}</td>
                    <td className="px-3 py-2.5">
                      {formatPercent(item.precision)}
                    </td>
                    <td className="px-3 py-2.5">
                      {formatPercent(item.recall)}
                    </td>
                    <td className="px-3 py-2.5">
                      {formatPercent(item.f1_score)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function LiveMonitorPanel({
  data,
  activity,
  connected,
  connecting,
  currentStage,
  progress,
  selectedLabels,
  rawMessages,
}: {
  data: CompletedRunData | null;
  activity: ActivityItem[];
  connected: boolean;
  connecting: boolean;
  currentStage: string;
  progress: number;
  selectedLabels: string[];
  rawMessages: any[];
}) {
  const [showAllActivity, setShowAllActivity] = useState(false);
  const RECENT_COUNT = 10;
  // Merge normalized activity with any raw incoming stream messages
  const mergedActivity = useMemo(() => {
    const rawAct = (rawMessages ?? []).map((msg: any, idx: number) => {
      const message = (msg?.message ?? msg?.msg ?? JSON.stringify(msg)).toString();
      const timestamp = msg?.timestamp ?? msg?.time ?? msg?.created_at ?? new Date().toISOString();
      const level = (msg?.level ?? "info").toString();
      const id = `${timestamp}-${level}-raw-${idx}`;
      return {
        id,
        timestamp,
        level,
        message,
        raw: msg,
      } as ActivityItem;
    });

    const combined = [...activity, ...rawAct];
    // sort newest-first by timestamp
    combined.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return combined;
  }, [activity, rawMessages]);

  const visibleActivity = useMemo(() => {
    const list = mergedActivity.slice(0);
    return showAllActivity ? list : list.slice(0, RECENT_COUNT);
  }, [mergedActivity, showAllActivity]);
  const dataset = data?.dataset;

  return (
    <aside className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)]">
      <div className="border-b border-slate-200 bg-gradient-to-r from-emerald-50 via-white to-sky-50 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <SectionHeading
            icon={<Activity size={18} />}
            title="Live monitor"
            description="Real-time status, labels, and pipeline activity."
          />
          <ConnectionBadge connected={connected} connecting={connecting} />
        </div>
      </div>

      <div className="space-y-4 overflow-y-auto p-4 xl:max-h-[calc(100vh-7rem)]">
        <div className="flex items-center justify-between">
          <p className="text-[11px] text-slate-500">
            Showing {visibleActivity.length} of {activity.length} activities
          </p>
          {activity.length > RECENT_COUNT && (
            <button
              type="button"
              onClick={() => setShowAllActivity((v) => !v)}
              className="text-xs text-slate-600 hover:text-slate-800"
            >
              {showAllActivity ? "Show recent" : `Show all (${activity.length})`}
            </button>
          )}
        </div>
        {/* <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Run status
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {formatLabel(normalizeStatus(data?.status ?? "running"))}
              </p>
            </div>
            <StatusBadge status={normalizeStatus(data?.status ?? "running")} />
          </div>

          <div className="mt-3 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Current stage
              </p>
              <p
                className="mt-1 truncate text-xs font-semibold text-slate-800"
                title={formatLabel(currentStage)}
              >
                {formatLabel(currentStage)}
              </p>
            </div>
            <p className="shrink-0 text-xl font-bold text-emerald-700">
              {progress}%
            </p>
          </div>

          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-[width] duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div> */}

        {dataset && (
          <div className="rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center gap-2">
              <Database size={15} className="text-slate-500" />
              <h4 className="text-xs font-bold text-slate-900">
                Dataset snapshot
              </h4>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <MiniMetric label="Images" value={dataset.image_count ?? 0} />
              <MiniMetric
                label="Annotations"
                value={dataset.annotation_count ?? 0}
              />
              <MiniMetric label="Files" value={dataset.scanned_files ?? 0} />
              <MiniMetric
                label="Classes"
                value={dataset.classes?.length ?? 0}
              />
            </div>
          </div>
        )}

        {selectedLabels.length > 0 && (
          <div className="rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center gap-2">
              <Tag size={15} className="text-slate-500" />
              <h4 className="text-xs font-bold text-slate-900">
                Selected labels
              </h4>
              <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                {selectedLabels.length}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {selectedLabels.map((label) => (
                <span
                  key={label}
                  className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Raw stream preview removed - rawMessages are merged into Recent activity */}

        {data?.llm_kpi_insight && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
            <div className="flex items-center gap-2 text-emerald-700">
              <BarChart3 size={15} />
              <p className="text-[10px] font-bold uppercase tracking-wider">
                AI KPI insight
              </p>
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-700">
              {data.llm_kpi_insight}
            </p>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock3 size={15} className="text-slate-500" />
              <h4 className="text-xs font-bold text-slate-900">
                Recent activity
              </h4>
            </div>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              {activity.length}
            </span>
          </div>

          {visibleActivity.length > 0 ? (
            <div className="mt-3 space-y-2.5">
              {visibleActivity.map((item) => (
                <ActivityRow key={item.id} item={item} compact />
              ))}
            </div>
          ) : (
            <div className="py-8 text-center">
              {connecting ? (
                <Loader2
                  size={20}
                  className="mx-auto animate-spin text-emerald-600"
                />
              ) : (
                <Clock3 size={20} className="mx-auto text-slate-400" />
              )}
              <p className="mt-2 text-xs font-semibold text-slate-600">
                Waiting for activity
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function MiniMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-center">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-base font-bold text-slate-900">{value}</p>
    </div>
  );
}

function ActivityRow({
  item,
  compact = false,
}: {
  item: ActivityItem;
  compact?: boolean;
}) {
  const [showRaw, setShowRaw] = useState(false);
  const level = normalizeStatus(item.level);
  const dotClass =
    level === "success"
      ? "bg-emerald-500 ring-emerald-100"
      : level === "error"
        ? "bg-red-500 ring-red-100"
        : level === "warning"
          ? "bg-amber-500 ring-amber-100"
          : "bg-sky-500 ring-sky-100";

  return (
    <div
      className={`flex gap-3 rounded-xl border border-slate-100 bg-slate-50/80 transition hover:border-slate-200 hover:bg-white ${compact ? "p-2.5" : "p-3.5"}`}
    >
      <span
        className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ${dotClass}`}
      />
      <div className="min-w-0 flex-1">
        <p className="break-words text-xs font-medium leading-5 text-slate-800">
          {item.message}
        </p>
        {/* If this activity has a raw object payload, show a compact preview and toggle */}
        {item.raw && typeof item.raw === "object" && (
          <div className="mt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRaw((s) => !s)}
                className="text-xs text-slate-600 hover:text-slate-800"
              >
                {showRaw ? "Hide details" : "Show details"}
              </button>
              <span className="text-[11px] text-slate-400">Object payload</span>
            </div>
            {showRaw && (
              <pre className="mt-2 max-h-44 overflow-auto rounded-md bg-slate-50 p-2 text-[11px] text-slate-700">{JSON.stringify(item.raw, null, 2)}</pre>
            )}
          </div>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {item.stage && (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">
              {formatLabel(item.stage)}
            </span>
          )}
          <span className="text-[10px] text-slate-400">
            {formatTimestamp(item.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  color,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
      <div
        className={`flex h-7 w-7 items-center justify-center rounded-lg ${color}`}
      >
        {icon}
      </div>
      <p className="mt-1 text-[11px] font-medium text-slate-500">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold text-slate-900">{value}</p>
    </div>
  );
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
      <div className="flex items-center gap-2 text-slate-500">
        {icon}
        <p className="text-[10px] font-semibold uppercase tracking-wide">
          {label}
        </p>
      </div>
      <p className="mt-2 break-words text-base font-bold text-slate-900">
        {value}
      </p>
    </div>
  );
}

function ScoreCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: "emerald" | "sky" | "violet";
}) {
  const classes = {
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
    sky: "border-sky-200 bg-sky-50 text-sky-800",
    violet: "border-violet-200 bg-violet-50 text-violet-800",
  }[color];

  return (
    <div className={`rounded-xl border p-4 ${classes}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold">{formatPercent(value)}</p>
    </div>
  );
}

function SectionHeading({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
        {icon}
      </div>
      <div>
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{description}</p>
      </div>
    </div>
  );
}

function ConnectionBadge({
  connected,
  connecting,
}: {
  connected: boolean;
  connecting: boolean;
}) {
  const label = connected ? "Live" : connecting ? "Connecting" : "Disconnected";
  const classes = connected
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : connecting
      ? "border-sky-200 bg-sky-50 text-sky-700"
      : "border-red-200 bg-red-50 text-red-700";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-semibold ${classes}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${connected ? "animate-pulse bg-emerald-500" : connecting ? "animate-pulse bg-sky-500" : "bg-red-500"}`}
      />
      {label}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const failed = FAILED.has(normalizeStatus(status));
  const completed = COMPLETED.has(normalizeStatus(status));
  return (
    <span
      className={`rounded-full border px-2 py-1 text-[10px] font-semibold ${failed ? "border-red-200 bg-red-50 text-red-700" : completed ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-sky-200 bg-sky-50 text-sky-700"}`}
    >
      {formatLabel(status)}
    </span>
  );
}

function StageStatus({ status }: { status: string }) {
  return <StatusBadge status={status || "pending"} />;
}

function mergeStreamData(
  previous: CompletedRunData | null,
  incoming: CompletedRunData,
): CompletedRunData {
  // Helper to merge two arrays of logs/events while keeping most recent
  const mergeLists = (
    a: any[] | undefined,
    b: any[] | undefined,
    limit = 300,
  ): any[] | undefined => {
    const left = a ?? [];
    const right = b ?? [];
    if (!left.length && !right.length) return undefined;
    // concat then dedupe by timestamp+message (best-effort)
    const combined = [...left, ...right];
    const seen = new Set<string>();
    const out: any[] = [];
    for (let i = combined.length - 1; i >= 0; i--) {
      const item: any = combined[i];
      const key = `${String(item?.timestamp ?? item?.time ?? "")}|${String(item?.message ?? item?.level ?? "")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= limit) break;
    }
    // out is newest-first; reverse to oldest-first for chronological order
    return out.reverse();
  };

  return {
    ...previous,
    ...incoming,
    stages: incoming.stages ?? previous?.stages,
    step_history: incoming.step_history ?? previous?.step_history,
    dataset: incoming.dataset ?? previous?.dataset,
    metrics: incoming.metrics ?? previous?.metrics,
    recent_logs: mergeLists(previous?.recent_logs, incoming.recent_logs),
    events: mergeLists(previous?.events as any, incoming.events as any) as any,
    selected_labels: incoming.selected_labels ?? previous?.selected_labels,
  };
}

function normalizeActivity(data: CompletedRunData | null): ActivityItem[] {
  if (!data) return [];
  const items: ActivityItem[] = [];

  // Support multiple possible fields returned by the stream (be permissive)
  const src: any = data as any;
  const logs = src.recent_logs ?? src.recentLogs ?? src.logs ?? src.events ?? [];

  (logs as any[]).forEach((log: any, index: number) => {
    const message = (log?.message ?? log?.msg ?? "").toString().trim();
    if (!message) return;
    items.push({
      id: `${log?.timestamp ?? log?.time ?? "log"}-${message}-${index}`,
      timestamp: log?.timestamp ?? log?.time ?? new Date().toISOString(),
      level: (log?.level ?? "info").toString(),
      message,
      stage: log?.stage,
    });
  });

  return items;
}

function getStringValue(
  value: CompletedRunData | null,
  keys: string[],
): string | undefined {
  if (!value) return undefined;
  const record = value as Record<string, unknown>;
  for (const key of keys) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim())
      return candidate.trim();
  }
  return undefined;
}

function normalizeStatus(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function normalizeProgress(value: number): number {
  const normalized = value > 0 && value <= 1 ? value * 100 : value;
  return Math.max(0, Math.min(100, Math.round(normalized)));
}

function formatLabel(value: string): string {
  return (value || "unknown")
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatPercent(value?: number): string {
  if (typeof value !== "number" || !Number.isFinite(value))
    return "Not available";
  const percentage = value <= 1 ? value * 100 : value;
  return `${percentage.toFixed(1)}%`;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString();
}

function formatElapsed(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}h ${minutes}m`
    : minutes > 0
      ? `${minutes}m ${seconds}s`
      : `${seconds}s`;
}
