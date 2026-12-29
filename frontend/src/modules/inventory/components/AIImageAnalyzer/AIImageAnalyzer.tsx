"use client";

import { useCallback, useRef, useState, useEffect } from "react";
import {
  AlertCircle,
  ImageIcon,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";

import CompletedDashboard from "./CompletedDashboard";
import RunningDashboard, {
  type CompletedRunData,
} from "./RunningDashboard";
import SetupWizard from "./SetupWizard";

import { imageAnalyzerApi } from "../../services/imageAnalyzerApi";

import type { ImageAnalyzerConfig } from "../../types/imageAnalyzer";

type PageStatus =
  | "setup"
  | "running"
  | "completed";

export default function ImageAnalyzerPage() {
  const [status, setStatus] =
    useState<PageStatus>("setup");

  const [runData, setRunData] =
    useState<ImageAnalyzerConfig | null>(
      null,
    );

  const [completedData, setCompletedData] =
    useState<CompletedRunData | null>(
      null,
    );

  const [runId, setRunId] =
    useState("");

  const [wizardKey, setWizardKey] =
    useState(0);

  const [isStarting, setIsStarting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const contentScrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  /**
   * Scroll only the content below the fixed green header.
   * The page itself does not scroll.
   */
  const scrollContentToTop = useCallback(() => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const headerHeight = headerRef.current?.offsetHeight ?? 0;
        contentScrollRef.current?.scrollTo({
          top: headerHeight,
          behavior: "smooth",
        });
      });
    });
  }, []);

  // Use a CSS sticky header inside the scroll container —
  // programmatic scrolls will offset by the header height
  // (computed in `scrollContentToTop`) so content lands
  // below the header without manual padding adjustments.

  // Note: do not modify global document overflow here — the
  // parent layout controls page scrolling. The component will
  // use flex layout so only its inner content scrolls.

  /**
   * Starts the backend pipeline after SetupWizard
   * completes configuration.
   */
  const handleStart = useCallback(
    async (
      configId: string,
      configuration: ImageAnalyzerConfig,
    ) => {
      if (isStarting) {
        return;
      }

      const normalizedConfigId =
        configId.trim();

      if (!normalizedConfigId) {
        setError(
          "Configuration ID is required.",
        );

        scrollContentToTop();

        return;
      }

      setIsStarting(true);
      setError(null);
      setCompletedData(null);

      try {
        const response =
          await imageAnalyzerApi.startSetup(
            normalizedConfigId,
          );

        const nextRunId =
          response.trainingRunId?.trim();

        if (!nextRunId) {
          throw new Error(
            "The start API did not return a training run ID.",
          );
        }

        setRunData(configuration);
        setRunId(nextRunId);
        setStatus("running");

        scrollContentToTop();
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to start the training pipeline.",
        );

        scrollContentToTop();
      } finally {
        setIsStarting(false);
      }
    },
    [
      isStarting,
      scrollContentToTop,
    ],
  );

    // Ensure the inner scroll resets to the top whenever the
    // visible page changes or the wizard is re-mounted.
    useEffect(() => {
      scrollContentToTop();
    }, [status, wizardKey, runId, completedData, scrollContentToTop]);

  /**
   * Receives the final merged stream payload from
   * RunningDashboard and provides it to CompletedDashboard.
   */
  const handleComplete = useCallback(
    (
      finalData: CompletedRunData,
    ) => {
      setCompletedData(finalData);
      setStatus("completed");
      setError(null);

      scrollContentToTop();
    },
    [scrollContentToTop],
  );

  /**
   * Clears the complete analysis state and forces
   * SetupWizard to mount as a new component instance.
   *
   * This resets:
   * - Files and folders
   * - Config ID
   * - Model selection
   * - Available classes
   * - Selected classes
   * - Class counts
   * - Run ID
   * - Completed payload
   * - Chat history
   * - Errors
   */
  const handleRestart = useCallback(() => {
    setStatus("setup");
    setRunData(null);
    setCompletedData(null);
    setRunId("");
    setError(null);
    setIsStarting(false);

    setWizardKey(
      (previous) => previous + 1,
    );

    scrollContentToTop();
  }, [scrollContentToTop]);

  return (
    <main className="h-full min-h-[560px] overflow-hidden bg-gradient-to-br from-slate-50 via-white to-emerald-50/40">
      <div className="mx-auto flex h-full w-full max-w-[1600px] flex-col px-3 py-3 sm:px-5 lg:px-6">
        {/*
         * Sticky compact green header.
         *
         * Header is inside the scroll container and uses
         * `position: sticky` so it remains visible while
         * avoiding JS layout measurements.
         */}
        <header ref={headerRef} className="shrink-0 sticky top-0 z-20 overflow-hidden rounded-md border border-emerald-500/20 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 shadow-sm">
          <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-white backdrop-blur-sm">
                <ImageIcon size={21} />
              </div>

              <div className="min-w-0">
                <div className="inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-emerald-50">
                  <Sparkles size={9} />

                  AI inventory intelligence
                </div>

                <h1 className="mt-0.5 truncate text-lg font-bold leading-tight text-white sm:text-xl">
                  Inventory Training
                </h1>

                <p className="mt-0.5 hidden text-[11px] leading-4 text-emerald-50 sm:block">
                  Configure datasets, train
                  models, monitor execution,
                  and review final insights.
                </p>
              </div>
            </div>

            <PageStatusBadge
              status={status}
            />
          </div>
        </header>

        {/*
         * Only this content region scrolls.
         *
         * min-h-0 is required for scrolling inside a
         * flex-column layout.
         */}
        <div className="mt-3 min-h-0 flex-1">
          <div
            ref={contentScrollRef}
            className="h-full min-h-0 overflow-y-auto overscroll-contain scroll-smooth pr-1 [scrollbar-gutter:stable]"
          >
          <div className="pb-5">
            {/* Error notification */}

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm"
              >
                <AlertCircle
                  size={18}
                  className="mt-0.5 shrink-0 text-red-600"
                />

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-red-700">
                    Pipeline error
                  </p>

                  <p className="mt-1 break-words text-xs leading-5 text-red-600">
                    {error}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setError(null)
                  }
                  aria-label="Dismiss error"
                  className="rounded-lg p-1 text-slate-500 transition hover:bg-slate-100"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            {/* Pipeline starting notification */}

            {isStarting && (
              <div
                role="status"
                className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-200 bg-white p-4 shadow-sm"
              >
                <Loader2
                  size={19}
                  className="shrink-0 animate-spin text-emerald-600"
                />

                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Starting training pipeline
                  </p>

                  <p className="mt-0.5 text-xs text-slate-500">
                    Validating configuration
                    and preparing the training
                    run.
                  </p>
                </div>
              </div>
            )}

            {/* Setup Wizard */}

            {status === "setup" && (
              <SetupWizard
                key={wizardKey}
                isStarting={isStarting}
                onStart={handleStart}
              />
            )}

            {/* Running Dashboard */}

            {status === "running" &&
              runId && (
                <RunningDashboard
                  runId={runId}
                  onComplete={
                    handleComplete
                  }
                  onError={setError}
                />
              )}

            {/* Completed Dashboard */}

            {status === "completed" && (
              <CompletedDashboard
                runId={runId || null}
                runData={runData}
                completedData={
                  completedData
                }
                onRestart={
                  handleRestart
                }
              />
            )}
          </div>
          </div>
        </div>
      </div>
    </main>
  );
}

function PageStatusBadge({
  status,
}: {
  status: PageStatus;
}) {
  const config = {
    setup: {
      label: "Configuration",
      dotClassName:
        "bg-amber-500",
      className:
        "border-amber-200 bg-amber-50 text-amber-800",
    },

    running: {
      label: "Pipeline running",
      dotClassName:
        "animate-pulse bg-sky-500",
      className:
        "border-sky-200 bg-sky-50 text-sky-800",
    },

    completed: {
      label: "Analysis completed",
      dotClassName:
        "bg-emerald-500",
      className:
        "border-emerald-200 bg-emerald-50 text-emerald-800",
    },
  }[status];

  return (
    <span
      className={`inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold sm:px-3 sm:text-xs ${config.className}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${config.dotClassName}`}
      />

      {config.label}
    </span>
  );
}