import React, { useState, useRef, useEffect } from "react";
import { Package, Calendar, HardDrive, Database, FlaskConical, Zap, User, ArrowRight, MousePointer, Unplug, Send, FileCheck2 } from "lucide-react";
import StepDetailModal, { StepDetailData } from "./StepDetailModal";
import { getStatusLabel, isFailureStatus, isSuccessStatus, isTerminalStatus, normalizeStatus } from "@disconnect/utils/statusRules";

export type TicketStepperStatus = "waiting" | "processing" | "completed" | "error" | "skipped" | "unknown" | "failed";

/**
 * Pick an icon based on keywords found in the step id and/or label.
 * Fully dynamic — no hardcoded step-id → icon table. New backend step names
 * automatically get a reasonable icon based on what the step is called.
 */
function getStepIcon(stepId: string, label: string): React.ReactNode {
  const text = `${stepId} ${label}`.toLowerCase();
  const has = (kw: string) => text.includes(kw);
  // Word-boundary check: avoids 'date' matching inside 'validate'
  const hasWord = (kw: string) => text.split(/[\s_-]+/).includes(kw);

  if (has('ops') || has('orion') || has('ticket') || has('fetch')) return <Package className="w-4 h-4" />;
  // Specific system checks BEFORE the generic date check
  if (has('casper') || has('circuit')) return <HardDrive className="w-4 h-4" />;
  if (has('core') || has('database') || has('db')) return <Database className="w-4 h-4" />;
  if (has('lims') || has('lab') || has('inventory')) return <FlaskConical className="w-4 h-4" />;
  if (has('eflow') || has('flow')) return <Zap className="w-4 h-4" />;
  if (has('fusion') || has('customer') || has('account')) return <User className="w-4 h-4" />;
  // Use word-boundary match for 'date' so 'validate' doesn't trigger Calendar
  if (hasWord('date') || hasWord('dates') || has('bsd') || has('commit') || has('schedule')) return <Calendar className="w-4 h-4" />;
  if (has('disconnect') && has('result')) return <FileCheck2 className="w-4 h-4" />;
  if (has('disconnect')) return <Unplug className="w-4 h-4" />;
  if (has('submit') || has('sales') || has('order')) return <Send className="w-4 h-4" />;
  if (has('response') || has('result') || has('verify')) return <FileCheck2 className="w-4 h-4" />;
  return <Package className="w-4 h-4" />;
}

const statusConfig: Record<TicketStepperStatus, { bg: string; text: string; border: string; label: string; dot: string }> = {
  waiting: {
    bg: "bg-slate-50",
    text: "text-slate-400",
    border: "border-slate-200",
    label: "Waiting",
    dot: "bg-slate-300",
  },
  processing: {
    bg: "bg-amber-50",
    text: "text-amber-600",
    border: "border-amber-300",
    label: "Processing",
    dot: "bg-amber-400 animate-pulse",
  },
  completed: {
    bg: "bg-emerald-50",
    text: "text-emerald-600",
    border: "border-emerald-300",
    label: "Completed",
    dot: "bg-emerald-400",
  },
  error: {
    bg: "bg-red-50",
    text: "text-red-600",
    border: "border-red-300",
    label: "Error",
    dot: "bg-red-400",
  },
  failed: {
    bg: "bg-red-100",
    text: "text-red-700",
    border: "border-red-400",
    label: "Failed",
    dot: "bg-red-500",
  },
  skipped: {
    bg: "bg-gray-50",
    text: "text-gray-400",
    border: "border-gray-200",
    label: "Skipped",
    dot: "bg-gray-300",
  },
  unknown: {
    bg: "bg-yellow-50",
    text: "text-yellow-600",
    border: "border-yellow-300",
    label: "Unknown",
    dot: "bg-yellow-400",
  },
};


// --- Status Icon Renderer ---
function renderStepStatusIcon(status: string) {
  const iconClass = "inline-block align-middle text-[12px] leading-none";
  switch (status) {
    case 'completed':
      return <span title="Completed" className={"text-emerald-500 " + iconClass}>✔️</span>;
    case 'processing':
      return <span title="Processing" className={"text-amber-500 animate-spin " + iconClass}>⏳</span>;
    case 'error':
    case 'failed':
      return <span title="Error" className={"text-rose-500 " + iconClass}>❌</span>;
    case 'skipped':
      return <span title="Skipped" className={"text-slate-400 " + iconClass}>⏭️</span>;
    case 'unknown':
      return <span title="Unknown" className={"text-slate-400 " + iconClass}>❓</span>;
    default:
      return <span title={status} className={"text-slate-400 " + iconClass}>•</span>;
  }
}

export interface TicketStepperStep {
  id: string;
  label: string;
  status: TicketStepperStatus;
  timestamp?: string;
  data?: Record<string, unknown>;
}

interface TicketStepperProps {
  steps: TicketStepperStep[];
  stepDataMap?: Record<string, { timestamp?: string; data?: Record<string, unknown> }>;
}

export const TicketStepper: React.FC<TicketStepperProps> = ({ steps, stepDataMap = {} }) => {
  const [selectedStep, setSelectedStep] = useState<StepDetailData | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to the right as new nodes appear
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTo({ left: container.scrollWidth, behavior: 'smooth' });
    }
  }, [steps.length]);

  const handleStepClick = (step: TicketStepperStep) => {
    const stepData = stepDataMap[step.id];
    
    // Use real data from the store (populated by STATE_SNAPSHOT events)
    // Only provide minimal fallback if no streaming data has arrived yet
    const realData = stepData?.data && Object.keys(stepData.data).length > 0
      ? stepData.data
      : step.data && Object.keys(step.data).length > 0
        ? step.data
        : undefined;

    setSelectedStep({
      id: step.id,
      label: step.label,
      status: step.status,
      timestamp: stepData?.timestamp || step.timestamp || undefined,
      data: realData,
    });
  };
  return (
    <>
      <div className="overflow-x-auto py-4 px-2" ref={scrollContainerRef}>
      <div className={`flex items-center justify-between gap-1 py-2 px-1 ${steps.length > 3 ? 'min-w-150' : 'min-w-0'}`}>
        {steps.map((step, idx) => {
          const config = statusConfig[step.status];
          const icon = getStepIcon(step.id, step.label);
          const hasData = (stepDataMap[step.id]?.data && Object.keys(stepDataMap[step.id].data || {}).length > 0) || 
                          (step.data && Object.keys(step.data).length > 0);
          const normalizedStepStatus = normalizeStatus(step.status);
          // Keep in-progress and terminal steps clickable for details/troubleshooting.
          const isClickable = hasData || isTerminalStatus(step.status) || normalizedStepStatus === 'processing' || normalizedStepStatus === 'in_progress';
          return (
            <div key={step.id} className="flex items-center gap-1 flex-1">
              <div
                className={`flex flex-col items-center gap-1.5 px-3 py-2.5 rounded-lg border ${config.border} ${config.bg} flex-1 min-w-0 transition-all duration-200 ${
                  isClickable ? 'cursor-pointer hover:shadow-lg hover:border-blue-300 hover:-translate-y-0.5' : ''
                } relative group`}
                onClick={() => isClickable && handleStepClick(step)}
              >
                <div className={`${config.text}`}>{icon}</div>
                <span className={`text-xs font-medium ${config.text} truncate w-full text-center`}>{step.label}</span>
                <div className="flex items-center gap-1">
                  {/* Status icon and label on the same line */}
                  <span className="ml-1 flex items-center gap-1">
                    {renderStepStatusIcon(step.status)}
                    {(() => {
                      // Determine display label for completed steps based on validation result
                      let displayLabel = getStatusLabel(step.status, config.label);
                      if (step.status === 'completed') {
                        const stepData = stepDataMap[step.id]?.data ?? step.data ?? {};
                        const resolved = stepData?.validation_result ?? stepData?.status ?? '';
                        if (isFailureStatus(resolved)) displayLabel = 'Failed (Validation Result)';
                        else if (isSuccessStatus(resolved)) displayLabel = 'Passed';
                        else displayLabel = 'Passed';
                      }
                      return <span className={`text-[10px] ${config.text}`}>{displayLabel}</span>;
                    })()}
                  </span>
                </div>
                {isClickable && (
                  <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <MousePointer className="w-3 h-3 text-slate-400" />
                  </div>
                )}
              </div>
              {idx < steps.length - 1 && (
                <ArrowRight className={`w-3.5 h-3.5 ${config.text} shrink-0`} />
              )}
            </div>
          );
        })}
      </div>
      </div>
      <StepDetailModal
        step={selectedStep}
        onClose={() => setSelectedStep(null)}
      />
    </>
  );
};
