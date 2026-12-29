"use client";

import { useEffect, useRef, useState } from "react";

import {
  Loader2,
  Send,
  Trash2,
} from "lucide-react";

import { dashboardApi } from "../../../services/dashboardApi";
import ChatMessageBubble from "../../ChatMessageBubble";

import type {
  AgUiEvent,
  ChatMessage,
  DashboardTabProps,
} from "../../../types/dashboard.types";

import {
  DashboardCard,
  EmptyState,
  hasDashboardData,
} from "../DashboardComponents";

const EXAMPLES = [
  "Why is the overall recall low?",
  "Which device has the highest F1 score?",
  "Which classes are performing poorly?",
  "Which devices need more training data?",
  "What are the top recommendations?",
  "Which class has the most false negatives?",
  "Is there class imbalance in the dataset?",
];

function resolvePipelineRunId(data: DashboardTabProps["data"]): string | null {
  const raw = data.overview_raw as { pipeline_run_id?: unknown } | undefined;
  const id = raw?.pipeline_run_id ?? data.pipeline_run_id;
  return typeof id === "string" && id ? id : null;
}

export default function KpiChatTab({
  data,
  modelType = "master1",
  device,
}: DashboardTabProps & { modelType?: string; device?: string }) {
  const [messages, setMessages] =
    useState<ChatMessage[]>([]);

  const [question, setQuestion] =
    useState("");

  const [isAnswering, setIsAnswering] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const threadIdRef = useRef<string>(crypto.randomUUID());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  if (!hasDashboardData(data)) {
    return <EmptyState />;
  }

  const clearChat = () => {
    abortRef.current?.abort();
    threadIdRef.current = crypto.randomUUID();
    setMessages([]);
    setError(null);
    setIsAnswering(false);
  };

  const sendQuestion = async (
    suggestedQuestion?: string,
  ) => {
    const finalQuestion = (
      suggestedQuestion ?? question
    ).trim();

    if (
      !finalQuestion ||
      isAnswering
    ) {
      return;
    }

    setMessages((previous) => [
      ...previous,
      { role: "user", content: finalQuestion },
      { role: "assistant", content: "" },
    ]);
    setQuestion("");
    setIsAnswering(true);
    setError(null);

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
      switch (event.type) {
        case "TEXT_MESSAGE_CONTENT":
        case "TEXT_MESSAGE_CHUNK":
          if (event.delta) appendToAnswer(event.delta);
          break;
        case "RUN_ERROR":
          runError = event.message || "The assistant failed to answer.";
          break;
      }
    };

    try {
      await dashboardApi.streamChat(
        {
          threadId: threadIdRef.current,
          runId: crypto.randomUUID(),
          state: {},
          messages: [
            { id: crypto.randomUUID(), role: "user", content: finalQuestion },
          ],
          tools: [],
          context: [],
          forwardedProps: {
            model_type: modelType,
            pipeline_run_id: resolvePipelineRunId(data),
            device: modelType === "downstream" ? (device ?? null) : null,
          },
        },
        handleEvent,
        controller.signal,
      );

      if (runError) setError(runError);
    } catch (requestError) {
      if (controller.signal.aborted) return;
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to answer the question.",
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setIsAnswering(false);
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
    <div className="space-y-3">
      <DashboardCard
        title="KPI Q&A chatbot"
        description="Ask about performance, root causes, dataset quality, and recommendations."
        actions={
          <button
            type="button"
            onClick={clearChat}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500"
          >
            <Trash2 size={12} />

            Clear chat
          </button>
        }
      >
        <div className="min-h-72 space-y-3 rounded-lg bg-slate-50 p-3">
          {messages.length === 0 && (
            <div className="flex min-h-64 flex-col items-center justify-center text-center">
              <p className="text-xs text-slate-500">
                Ask about model KPIs, root causes, or recommendations.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    disabled={isAnswering}
                    onClick={() => void sendQuestion(example)}
                    className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-[11px] text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    {example}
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
                streaming={isAnswering && index === messages.length - 1}
              />
            ) : null,
          )}

          {isAnswering && !messages[messages.length - 1]?.content && (
            <div className="flex max-w-[85%] items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs text-slate-600 shadow-sm">
              <Loader2
                size={14}
                className="animate-spin"
              />

              Thinking...
            </div>
          )}
        </div>

        {error && (
          <p className="mt-2 text-xs text-red-600">
            {error}
          </p>
        )}

        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(event) =>
              setQuestion(
                event.target.value,
              )
            }
            onKeyDown={(event) => {
              if (
                event.key === "Enter"
              ) {
                event.preventDefault();
                void sendQuestion();
              }
            }}
            placeholder="Ask a KPI question..."
            className="h-9 flex-1 rounded-lg border border-slate-300 px-3 text-xs outline-none focus:border-emerald-500"
          />

          <button
            type="button"
            onClick={() =>
              void sendQuestion()
            }
            disabled={
              !question.trim() ||
              isAnswering
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white disabled:bg-slate-300"
          >
            <Send size={14} />

            Send
          </button>
        </div>
      </DashboardCard>
    </div>
  );
}