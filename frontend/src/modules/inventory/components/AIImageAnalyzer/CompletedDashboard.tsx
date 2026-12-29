"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Check,
  CheckCircle2,
  Clock3,
  Database,
  FileImage,
  Layers3,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Tag,
  Target,
} from "lucide-react";

import { dashboardApi } from "../../services/dashboardApi";
import ChatMessageBubble from "../ChatMessageBubble";
import type { AgUiEvent } from "../../types/dashboard.types";
import type {
  ChatMessage,
  ImageAnalyzerConfig,
} from "../../types/imageAnalyzer";
import type { CompletedRunData } from "./RunningDashboard";

interface Props {
  runId: string | null;
  runData: ImageAnalyzerConfig | null;
  completedData: CompletedRunData | null;
  onRestart: () => void;
}

const MODEL_LABELS: Record<string, string> = {
  master1: "Master Model 1",
  master2: "Master Model 2",
  downstream: "Downstream Model",
};

export default function CompletedDashboard({
  runId,
  runData,
  completedData,
  onRestart,
}: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [answering, setAnswering] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const threadIdRef = useRef<string>(crypto.randomUUID());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const effectiveRunId = completedData?.run_id ?? completedData?.id ?? runId;
  const modelType = completedData?.model_type ?? runData?.model_type;
  const sourceType = completedData?.source_type ?? runData?.source_type;
  const selectedClasses = useMemo(
    () =>
      uniqueStrings(
        completedData?.selected_labels ??
          completedData?.keep_labels ??
          runData?.keep_labels ??
          [],
      ),
    [
      completedData?.keep_labels,
      completedData?.selected_labels,
      runData?.keep_labels,
    ],
  );
  const dataset = completedData?.dataset;
  const metrics = completedData?.metrics;
  const stages = useMemo(
    () =>
      uniqueBy(
        completedData?.stages ?? completedData?.step_history ?? [],
        (stage) => `${stage.name ?? "stage"}-${stage.status ?? "unknown"}`,
      ),
    [completedData?.stages, completedData?.step_history],
  );
  const recentLogs = useMemo(
    () =>
      uniqueBy(
        completedData?.recent_logs ?? [],
        (log) =>
          `${log.timestamp ?? ""}-${log.stage ?? ""}-${log.level ?? ""}-${log.message ?? ""}`,
      ),
    [completedData?.recent_logs],
  );
  const datasetClasses = useMemo(
    () => uniqueStrings(dataset?.classes ?? []),
    [dataset?.classes],
  );
  const perClassMetrics = useMemo(
    () =>
      uniqueBy(
        metrics?.per_class ?? [],
        (item) => item.class_name ?? "unknown",
      ),
    [metrics?.per_class],
  );

  const model = useMemo(
    () =>
      modelType ? (MODEL_LABELS[modelType] ?? modelType) : "Not available",
    [modelType],
  );

  const source = useMemo(() => {
    if (sourceType === "azure") return "Azure Blob Storage";
    if (sourceType === "local") return "Local folder";
    return "Not available";
  }, [sourceType]);

  const askQuestion = async () => {
    const normalizedQuestion = question.trim();
    if (!normalizedQuestion || answering) return;

    setMessages((previous) => [
      ...previous,
      { role: "user", content: normalizedQuestion },
      { role: "assistant", content: "" },
    ]);
    setQuestion("");
    setAnswering(true);
    setChatError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    const appendToAnswer = (delta: string) =>
      setMessages((previous) => {
        const next = [...previous];
        const last = next[next.length - 1];
        next[next.length - 1] = { ...last, content: last.content + delta };
        return next;
      });

    let runError: string | null = null;

    const handleEvent = (event: AgUiEvent) => {
      if (
        (event.type === "TEXT_MESSAGE_CONTENT" ||
          event.type === "TEXT_MESSAGE_CHUNK") &&
        event.delta
      ) {
        appendToAnswer(event.delta);
      } else if (event.type === "RUN_ERROR") {
        runError = event.message || "The assistant failed to answer.";
      }
    };

    try {
      await dashboardApi.streamChat(
        {
          threadId: threadIdRef.current,
          runId: crypto.randomUUID(),
          state: {},
          messages: [
            { id: crypto.randomUUID(), role: "user", content: normalizedQuestion },
          ],
          tools: [],
          context: [],
          forwardedProps: {
            model_type: modelType ?? "master1",
            pipeline_run_id: effectiveRunId ?? null,
            device: null,
          },
        },
        handleEvent,
        controller.signal,
      );

      if (runError) setChatError(runError);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setChatError(
        cause instanceof Error
          ? cause.message
          : "Unable to answer the question.",
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setAnswering(false);
        // Drop the assistant placeholder if nothing streamed back.
        setMessages((previous) => {
          const last = previous[previous.length - 1];
          return last?.role === "assistant" && !last.content
            ? previous.slice(0, -1)
            : previous;
        });
      }
    }
  };

  return (
    <section className="w-full space-y-4">
      <div className="overflow-hidden rounded-md border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-teal-50 shadow-sm">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 size={22} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-emerald-950">
                  Analysis completed
                </h2>
                <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                  {formatLabel(completedData?.status ?? "completed")}
                </span>
              </div>
              <p className="mt-1 text-xs leading-5 text-emerald-800">
                Review the completed run summary, dataset, KPI performance,
                pipeline stages, and final activity.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRestart}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <RotateCcw size={15} />
            Start new analysis
          </button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        <TopMetric
          icon={<FileImage size={17} />}
          label="Images"
          value={String(dataset?.image_count ?? 0)}
          color="bg-emerald-100 text-emerald-700"
        />
        <TopMetric
          icon={<Target size={17} />}
          label="Annotations"
          value={String(dataset?.annotation_count ?? 0)}
          color="bg-sky-100 text-sky-700"
        />
        <TopMetric
          icon={<BarChart3 size={17} />}
          label="Weighted F1"
          value={formatPercentage(
            completedData?.overall_f1 ??
              metrics?.weighted_f1 ??
              metrics?.macro_f1,
          )}
          color="bg-violet-100 text-violet-700"
        />
        <TopMetric
          icon={<Tag size={17} />}
          label="Selected classes"
          value={String(selectedClasses.length)}
          color="bg-amber-100 text-amber-700"
        />
      </div>

      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-4">
          <div className="grid gap-3 lg:grid-cols-2">
            <Card title="Run summary" icon={<Layers3 size={17} />}>
              <Row label="Run ID" value={effectiveRunId ?? "Not available"} />
              <Row label="Model" value={model} />
              <Row label="Source" value={source} />
              <Row
                label="Dataset"
                value={
                  completedData?.input_paths?.[0] ??
                  runData?.data_path ??
                  "Not available"
                }
              />
              <Row
                label="Subscription"
                value={
                  completedData?.subscription_id ??
                  runData?.subscription ??
                  "Not available"
                }
                last
              />
            </Card>

            <Card title="Selected classes" icon={<Tag size={17} />}>
              {selectedClasses.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {selectedClasses.map((label) => (
                    <span
                      key={label}
                      className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              ) : (
                <EmptyState>No selected classes were returned.</EmptyState>
              )}

              <div className="mt-4 border-t border-slate-100 pt-4">
                <Row
                  label="Stored in Cosmos"
                  value={completedData?.stored_in_cosmos ? "Yes" : "No"}
                />
                <Row
                  label="Document ID"
                  value={completedData?.cosmos_document_id ?? "Not available"}
                  last
                />
              </div>
            </Card>
          </div>

          {dataset && datasetClasses.length > 0 && (
            <Card title="Class distribution" icon={<Database size={17} />}>
              <p className="mb-3 text-xs leading-5 text-slate-500">
                Unique classes and annotation counts discovered in the completed
                dataset.
              </p>
              <div className="flex flex-wrap gap-2">
                {datasetClasses.map((className) => (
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
            </Card>
          )}

          <Card title="Model performance" icon={<BarChart3 size={17} />}>
            <div className="grid gap-3 sm:grid-cols-3">
              <ScoreCard
                label="Precision"
                value={
                  completedData?.overall_precision ?? metrics?.macro_precision
                }
                color="emerald"
              />
              <ScoreCard
                label="Recall"
                value={completedData?.overall_recall ?? metrics?.macro_recall}
                color="sky"
              />
              <ScoreCard
                label="F1 score"
                value={
                  completedData?.overall_f1 ??
                  metrics?.weighted_f1 ??
                  metrics?.macro_f1
                }
                color="violet"
              />
            </div>

            {completedData?.llm_kpi_insight && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center gap-2 text-emerald-700">
                  <Sparkles size={15} />
                  <p className="text-[10px] font-bold uppercase tracking-wider">
                    KPI insight
                  </p>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-700">
                  {completedData.llm_kpi_insight}
                </p>
              </div>
            )}

            {perClassMetrics.length > 0 && (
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
                      {perClassMetrics.map((item) => (
                        <tr key={item.class_name}>
                          <td className="px-3 py-2.5 font-semibold text-slate-900">
                            {item.class_name ?? "Unknown"}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {item.support ?? 0}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {formatPercentage(item.precision)}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {formatPercentage(item.recall)}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {formatPercentage(item.f1_score)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </Card>

          {!!stages.length && (
            <Card title="Pipeline stages" icon={<Activity size={17} />}>
              <div className="grid gap-2.5 lg:grid-cols-2">
                {stages.map((stage, index) => {
                  const completed =
                    normalizeStatus(stage.status) === "completed";

                  return (
                    <div
                      key={`${stage.name}-${index}`}
                      className={[
                        "flex gap-3 rounded-xl border p-3.5",
                        completed
                          ? "border-emerald-200 bg-emerald-50/60"
                          : "border-slate-200 bg-slate-50",
                      ].join(" ")}
                    >
                      <div
                        className={[
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                          completed
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-200 text-slate-500",
                        ].join(" ")}
                      >
                        {completed ? <Check size={14} /> : <Clock3 size={13} />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900">
                            {formatLabel(stage.name ?? `Stage ${index + 1}`)}
                          </p>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[9px] font-bold uppercase text-slate-600">
                            {formatLabel(stage.status ?? "unknown")}
                          </span>
                        </div>
                        {stage.detail && (
                          <p className="mt-1 text-[11px] leading-5 text-slate-600">
                            {stage.detail}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {!!recentLogs.length && (
            <Card title="Final activity log" icon={<Clock3 size={17} />}>
              <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                {recentLogs
                  .slice()
                  .reverse()
                  .map((log, index) => (
                    <div
                      key={`${log.timestamp}-${index}`}
                      className="flex gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3"
                    >
                      <span
                        className={[
                          "mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full",
                          log.level === "success"
                            ? "bg-emerald-500"
                            : log.level === "error"
                              ? "bg-red-500"
                              : "bg-sky-500",
                        ].join(" ")}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium leading-5 text-slate-800">
                          {log.message}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-400">
                          {log.stage && (
                            <span className="rounded-full bg-slate-200 px-2 py-0.5 font-semibold text-slate-600">
                              {formatLabel(log.stage)}
                            </span>
                          )}
                          <span>{formatTimestamp(log.timestamp)}</span>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </Card>
          )}
        </div>

        <AnalysisAssistant
          messages={messages}
          question={question}
          answering={answering}
          error={chatError}
          onQuestionChange={setQuestion}
          onSend={() => void askQuestion()}
        />
      </div>
    </section>
  );
}

function AnalysisAssistant({
  messages,
  question,
  answering,
  error,
  onQuestionChange,
  onSend,
}: {
  messages: ChatMessage[];
  question: string;
  answering: boolean;
  error: string | null;
  onQuestionChange: (value: string) => void;
  onSend: () => void;
}) {
  return (
    <aside className="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-gradient-to-r from-emerald-50 via-white to-sky-50 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
            <MessageSquare size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Analysis assistant
            </h3>
            <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
              Ask about class performance, F1, false negatives, imbalance, or
              next steps.
            </p>
          </div>
        </div>
      </div>

      <div className="min-h-[360px] bg-slate-50/70 p-4">
        <div className="space-y-3">
        {messages.length === 0 && (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-emerald-700 shadow-sm">
              <Sparkles size={22} />
            </div>
            <p className="mt-3 text-sm font-bold text-slate-800">
              Explore the completed run
            </p>
            <p className="mt-1 max-w-[260px] text-xs leading-5 text-slate-500">
              Ask which class performed best, where recall is low, or how to
              improve the next training run.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {[
                "Which class has the lowest F1?",
                "How can recall improve?",
                "Is the dataset imbalanced?",
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onQuestionChange(prompt)}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-medium text-slate-600 hover:border-emerald-200 hover:text-emerald-700"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, index) =>
          message.content ? (
            <ChatMessageBubble
              key={`${message.role}-${index}`}
              role={message.role}
              content={message.content}
              streaming={answering && index === messages.length - 1}
            />
          ) : null,
        )}

        {answering && !messages[messages.length - 1]?.content && (
          <div className="flex max-w-[90%] items-center gap-2 rounded-2xl rounded-bl-md border border-slate-200 bg-white p-3 text-xs text-slate-600 shadow-sm">
            <Loader2 size={14} className="animate-spin" />
            Reviewing the completed analysis...
          </div>
        )}
        </div>
      </div>

      <div className="border-t border-slate-200 bg-white p-3">
        {error && (
          <p role="alert" className="mb-2 text-xs text-red-600">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <input
            value={question}
            onChange={(event) => onQuestionChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onSend();
              }
            }}
            disabled={answering}
            placeholder="Ask about this run..."
            aria-label="Analysis question"
            className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-300 px-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
          />
          <button
            type="button"
            onClick={onSend}
            disabled={!question.trim() || answering}
            aria-label="Send question"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {answering ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Send size={15} />
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}

function Card({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
          {icon}
        </div>
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      </div>
      {children}
    </div>
  );
}

function TopMetric({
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
    <div className="rounded-md border border-slate-200 bg-white p-3 shadow-sm h-full flex flex-col justify-between">
      <div className="flex items-start gap-3">
        <div className={`flex shrink-0 h-8 w-8 items-center justify-center rounded-lg ${color}`}>
          {icon}
        </div>
        <div>
          <p className="text-[11px] font-medium text-slate-500">{label}</p>
        </div>
      </div>
      <p className="mt-2 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  );
}

function ScoreCard({
  label,
  value,
  color,
}: {
  label: string;
  value?: number;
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
      <p className="mt-2 text-2xl font-bold">{formatPercentage(value)}</p>
    </div>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-500">
      {children}
    </div>
  );
}

function Row({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <div
      className={`grid gap-1 py-2 text-xs sm:grid-cols-[120px_1fr] ${
        last ? "" : "border-b border-slate-200"
      }`}
    >
      <span className="font-semibold text-slate-500">{label}</span>
      <span className="break-all text-slate-900">{value}</span>
    </div>
  );
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(
    new Set(values.map((value) => value.trim()).filter(Boolean)),
  );
}

function uniqueBy<T>(values: T[], getKey: (value: T) => string): T[] {
  const seen = new Set<string>();

  return values.filter((value) => {
    const key = getKey(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeStatus(value?: string): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function formatLabel(value: string): string {
  return (value || "unknown")
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatPercentage(value?: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Not available";
  }

  const percentage = value <= 1 ? value * 100 : value;
  return `${percentage.toFixed(1)}%`;
}

function formatTimestamp(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString();
}
