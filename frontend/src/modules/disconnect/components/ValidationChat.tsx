"use client";

import { useMemo } from "react";
import { useAppStore } from "@disconnect/store";
import type { PipelineStepStatus } from "@disconnect/store";
import { ChatMessage, DisconnectOrder } from "@disconnect/types";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { CopilotChat } from '@copilotkit/react-ui'
import { useAuthStore } from "@disconnect/store/authStore";
import '@copilotkit/react-ui/styles.css'

import {
  useAgent,
  UseAgentUpdate,
  useCopilotKit,
} from "@copilotkit/react-core/v2";
import { useRenderToolCall } from '@copilotkit/react-core'
import { mapStepNameToPipelineId, mapResultFieldToPipelineId, isFrameworkStep, generateStepLabel, getNextStepId, findMatchingObservedStep } from "@disconnect/utils/pipelineStepMapping";

import React, { useState, useRef, useEffect } from 'react';
import { CheckStatusProgress, CheckStatusCard } from './copilot/ValidationWorkflowWidget';
import { WorkflowStreamingLoader } from './copilot/WorkflowStreamingLoader';
import { DfocOverrideProgress, DfocOverrideResultCard } from './copilot/DfocOverrideWidget';
import FeedbackModal from "@disconnect/components/FeedbackModal";
import dashboardAPI from "@disconnect/utils/dashboardAPI";
import { ErrorHandler } from "@disconnect/utils/errorHandler";
import { applyFeedbackToMessageGroup, buildFeedbackPayload, reapplyFeedbackUI } from "@disconnect/utils/feedback";
import { getSelectedWorkflowTypeFromSession } from "@disconnect/utils/validationAndDisconnectConfig";
import { normalizeStatus } from "@disconnect/utils/statusRules";

// ── HITL suggestion constants ──
const CORE_OVERRIDE_MESSAGE = "Override dfoc exception for current ticket";
const CORE_RERUN_MESSAGE = "Re-run the validation again";

// Stable array reference — never changes, so CopilotKit's internal
// useConfigureSuggestions never fires requestReload() / reloadSuggestions().
const HITL_SUGGESTIONS = [
  { title: "Override DFOC", message: CORE_OVERRIDE_MESSAGE },
  { title: "Re-run Validation", message: CORE_RERUN_MESSAGE },
] as const;

function extractTicketIdFromText(text: string): string | null {
  if (!text) return null;

  const explicitTicketToken = text.match(/\bticket(?:\s*id)?\s*[:#-]?\s*([A-Z]{2,}-?\d+|\d{4,})\b/i)?.[1];
  if (explicitTicketToken) return explicitTicketToken;

  const commonTicketFormats = text.match(/\b(?:INC|REQ|SR|CHG|DC)-?\d{3,}\b/i)?.[0];
  if (commonTicketFormats) return commonTicketFormats;

  return null;
}

function extractTextFromMessageContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part && typeof (part as { text?: unknown }).text === "string") {
        return (part as { text: string }).text;
      }
      return "";
    })
    .join(" ")
    .trim();
}

// Module-level component: visibility driven by Zustand store, not by the
// suggestions prop changing.  When coreStageFailedTicketId is null the
// component returns null → buttons hidden.  Clicks use the default
// onSuggestionClick which sends the message to the backend agent.
function HitlSuggestionsList({
  suggestions,
  onSuggestionClick,
  isLoading,
}: {
  suggestions: Array<{ title: string; message: string; isLoading?: boolean; partial?: boolean; className?: string }>;
  onSuggestionClick: (message: string) => void;
  isLoading: boolean;
}) {
  const coreStageFailedTicketId = useAppStore((s) => s.coreStageFailedTicketId);
  const streamErrorActive = useAppStore((s) => s.streamErrorActive);
  const incrementCopilotSessionKey = useAppStore((s) => s.incrementCopilotSessionKey);
  const resetAllPipelines = useAppStore((s) => s.resetAllPipelines);
  const setValidatingTicketId = useAppStore((s) => s.setValidatingTicketId);
  const setCoreStageFailedTicketId = useAppStore((s) => s.setCoreStageFailedTicketId);
  const setStreamErrorActive = useAppStore((s) => s.setStreamErrorActive);

  // Show "New Session" widget when a stream error has occurred
  if (streamErrorActive) {
    return (
      <div className="copilotkit-stream-error-widget" style={{
        margin: '8px 0',
        padding: '16px',
        background: '#FEF2F2',
        border: '1px solid #FECACA',
        borderRadius: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
          <AlertTriangle style={{ width: 20, height: 20, color: '#EF4444', flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            <p style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: '#991B1B' }}>
              Session Interrupted
            </p>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#B91C1C', lineHeight: 1.4 }}>
              {useAppStore.getState().streamErrorMessage || 'The agent run ended unexpectedly.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          style={{
            alignSelf: 'flex-start',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 16px',
            fontSize: '13px',
            fontWeight: 500,
            color: '#FFFFFF',
            background: '#0284C7',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            transition: 'background 0.15s',
          }}
          onMouseOver={(e) => (e.currentTarget.style.background = '#0369A1')}
          onMouseOut={(e) => (e.currentTarget.style.background = '#0284C7')}
          onClick={(e) => {
            e.preventDefault();
            setStreamErrorActive(false);
            resetAllPipelines();
            setValidatingTicketId(null);
            setCoreStageFailedTicketId(null);
            incrementCopilotSessionKey();
          }}
        >
          <RefreshCw style={{ width: 14, height: 14 }} />
          Start New Chat
        </button>
      </div>
    );
  }

  if (!coreStageFailedTicketId) return null;

  return (
    <div className="suggestions">
      {suggestions.map((item, idx) => (
        <button
          key={idx}
          disabled={item.isLoading || item.partial || isLoading}
          className={`suggestion ${item.className ?? ""} ${item.isLoading || item.partial ? "loading" : ""}`}
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onSuggestionClick(item.message);
          }}
        >
          <span>{item.title}</span>
        </button>
      ))}
    </div>
  );
}

// ── Helper component: shows loading for minimum time, then result ──
function ToolCallMinLoader({
  status,
  result,
  streamingRef,
  LoadingComponent,
  ResultComponent,
  minLoadingMs = 2000,
}: {
  status: string;
  result: any;
  streamingRef: React.MutableRefObject<boolean>;
  LoadingComponent: React.ComponentType;
  ResultComponent: React.ComponentType<{ result: any }>;
  minLoadingMs?: number;
}) {
  // Lazy initializer: if this component remounts after the tool already completed
  // (e.g. agent starts streaming its reply and the chat tree re-renders),
  // initialise showResult=true immediately so no loading flash occurs.
  const [showResult, setShowResult] = useState(
    () => status === "complete" && result != null
  );
  const startTimeRef = useRef<number>(0);
  // Guard: ensure the reveal timer is only scheduled once per mount cycle.
  const timerScheduledRef = useRef(false);

  useEffect(() => {
    startTimeRef.current = Date.now();
  }, []);

  useEffect(() => {
    if (timerScheduledRef.current) return;
    if (status === "complete" && result) {
      timerScheduledRef.current = true;
      const elapsed = Date.now() - startTimeRef.current;
      const remaining = Math.max(0, minLoadingMs - elapsed);

      setTimeout(() => {
        streamingRef.current = false;
        setShowResult(true);
      }, remaining);
    }
  }, [status, result, minLoadingMs, streamingRef]);

  if (showResult && result) {
    return <ResultComponent result={result} />;
  }

  return <LoadingComponent />;
}


export default function ValidationChat({ useCopilotApi = false, open, exception }: { useCopilotApi?: boolean; open: boolean; exception?: DisconnectOrder }) {
  const PROMPT_HISTORY_KEY = "validation_chat_prompt_history";
  const MAX_PROMPT_HISTORY = 50;
  const orders = useAppStore((s) => s.orders);
  const [approvalOrders, setApprovalOrders] = useState<DisconnectOrder[]>([]);
  const [exceptionOrders, setExceptionOrders] = useState<DisconnectOrder[]>([]);
  const [completedOrders, setCompletedOrders] = useState<DisconnectOrder[]>([]);

  const workflowType = useMemo(() => {
    return getSelectedWorkflowTypeFromSession();
  }, []);

  const apiParams = useMemo(() => ({
    last_no_of_days: 1,
    validation_workflow_type: workflowType,
  }), [workflowType]);

  const fetchAllData = async () => {
    try {
      const [, ticketsData] = await Promise.all([
        dashboardAPI.getStatusCounts(apiParams),
        dashboardAPI.getTickets(apiParams)
      ]);

      setApprovalOrders(ticketsData.filter((order) => normalizeStatus(order.ticket_status ?? order.status) === "awaiting_approval"));
      setExceptionOrders(ticketsData.filter((order) => normalizeStatus(order.ticket_status ?? order.status) === "exception"));
      setCompletedOrders(ticketsData.filter((order) => normalizeStatus(order.ticket_status ?? order.status) === "completed"));
      // ErrorHandler.showSuccess('Analytics data refreshed successfully');
    } catch (error) {
      ErrorHandler.handleApiError(error, 'Failed to fetch analytics data');
      console.error('Failed to fetch analytics data:', error);
    }
  };

  // Guard against React Strict Mode's dev-only double-invoke of mount effects,
  // which would otherwise fire this fetch twice on every mount in development.
  const hasFetchedInitialDataRef = useRef(false);
  useEffect(() => {
    if (hasFetchedInitialDataRef.current) return;
    hasFetchedInitialDataRef.current = true;
    fetchAllData();
  }, []);

  // Calculate analytics from API data instead of mock orders
  const allApiOrders = [...approvalOrders, ...exceptionOrders, ...completedOrders];
  const ordersToAnalyze = allApiOrders.length > 0 ? allApiOrders : orders;
  const authAccount = useAuthStore((s) => s.account);
  const username = authAccount?.displayName ?? authAccount?.email ?? undefined;
  const approvalCount = ordersToAnalyze.filter((o) => normalizeStatus(o.ticket_status ?? o.status) === "awaiting_approval").length;
  const exceptionCount = ordersToAnalyze.filter((o) => normalizeStatus(o.ticket_status ?? o.status) === "exception").length;
  const totalCount = ordersToAnalyze.length;
  const greeting = [
    `Hi **${username}**!. Here's your queue summary for today (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}):  `,
    '',
    `   **OpsConsole Inbox**:       ${totalCount} tickets (0 unassigned, 0 new since 6PM)  `,
    `   **Approval Queue**:         ${approvalCount} tickets ready for SDP order creation  `,
    `   **Exception Queue**:        ${exceptionCount} tickets need your attention  `,
    '',
    'What would you like to start with today?'
  ].join('\n');

  // NOTE: CopilotKit's useAgent does not support a custom fetch property.
  // Bearer token logic must be handled in the backend or by patching CopilotKit's fetch globally.
  const { agent } = useAgent({
    agentId: "validation_agent",
    updates: [
      UseAgentUpdate.OnMessagesChanged,
      UseAgentUpdate.OnStateChanged,
      UseAgentUpdate.OnRunStatusChanged,
    ],
  });
  const { copilotkit } = useCopilotKit();

  // Store actions to drive the ValidationPipeline above
  const addToolPipeline = useAppStore((s) => s.addToolPipeline);
  const appendToolPipelineStep = useAppStore((s) => s.appendToolPipelineStep);
  const updateToolPipelineStep = useAppStore((s) => s.updateToolPipelineStep);
  const resetAllPipelines = useAppStore((s) => s.resetAllPipelines);
  const setValidatingTicketId = useAppStore((s) => s.setValidatingTicketId);
  const setCoreStageFailedTicketId = useAppStore((s) => s.setCoreStageFailedTicketId);

  // Track whether the user has sent a message since this mount.
  // Prevents replayed CopilotKit events from making stale pipelines visible.
  const userSentMessage = useRef(false);
  // Tracks when a validation run just completed — next assistant message is the validation reply.
  const pendingValidationReplyRef = useRef(false);
  // Set of assistant message IDs that are direct replies to a validation run.
  const validationReplyMsgIdsRef = useRef<Set<string>>(new Set());
  // Per-message ticket ID map: messageId -> ticketId snapshotted at reply-capture time
  const msgTicketMapRef = useRef<Map<string, string>>(new Map());
  // Ticket ID inferred from the user's latest ticket query; consumed by next assistant reply.
  const pendingUserQueryTicketIdRef = useRef<string | null>(null);
  const lastAssistantMsgIdRef = useRef<string | null>(null);
  // The exact .copilotKitMessageControls element for the clicked thumbs button.
  // Captured via document.activeElement at click time — the button has focus at that instant,
  // so this always points to the correct message regardless of position in the list.
  const pendingFeedbackGroupRef = useRef<HTMLElement | null>(null);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [feedbackType, setFeedbackType] = useState<"thumbsUp" | "thumbsDown" | null>(null);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackTargetTicketId, setFeedbackTargetTicketId] = useState<string | null>(null);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const addSubmittedFeedbackTicketId = useAppStore((s) => s.addSubmittedFeedbackTicketId);
  const clearSubmittedFeedbackTicketIds = useAppStore((s) => s.clearSubmittedFeedbackTicketIds);
  const [sessionMsgId, setSessionMsgId] = useState<string | null>(null);
  const [messageFeedback, setMessageFeedback] = useState<Record<string, "thumbsUp" | "thumbsDown">>({});
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const feedbackSubmissionSeqRef = useRef(0);
  const promptHistoryRef = useRef<string[]>([]);
  const promptHistoryIndexRef = useRef<number>(-1);
  const draftBeforeHistoryRef = useRef<string>("");



  // Re-apply feedback badges for groups marked with data-feedback-submitted.
  // Uses data attributes (set at submission time) instead of fragile positional
  // .active-class matching, so it works correctly across multiple messages and
  // survives CopilotKit DOM re-renders.
  const applyFeedbackUI = React.useCallback(() => {
    const container = chatContainerRef.current;
    if (!container) return;
    reapplyFeedbackUI(container);
  }, []); // stable — reads only from DOM attributes, not React state

  // Re-apply when CopilotKit re-renders messages (structural DOM mutations only)
  useEffect(() => {
    const container = chatContainerRef.current;
    if (!container) return;

    let rafId: number | null = null;

    const observer = new MutationObserver((mutations) => {
      // Only react to element additions/removals (not text/attribute changes from streaming)
      const hasStructuralChange = mutations.some(
        (m) => m.type === 'childList' && (m.addedNodes.length > 0 || m.removedNodes.length > 0)
      );
      if (!hasStructuralChange) return;

      // Debounce with rAF to batch rapid re-renders into one pass
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        applyFeedbackUI();
        rafId = null;
      });
    });

    observer.observe(container, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [applyFeedbackUI]);

  const openFeedbackModal = React.useCallback((type: "thumbsUp" | "thumbsDown", ticketId?: string | null) => {
    setFeedbackType(type);
    setFeedbackTargetTicketId(ticketId ? String(ticketId) : '');
    setFeedbackText("");
    setIsFeedbackModalOpen(true);
  }, []);

  const closeFeedbackModal = React.useCallback(() => {
    if (isSubmittingFeedback) return;
    setIsFeedbackModalOpen(false);
    setFeedbackType(null);
    setFeedbackTargetTicketId('');
    setFeedbackText("");
  }, [isSubmittingFeedback]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(PROMPT_HISTORY_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        promptHistoryRef.current = parsed.filter((v) => typeof v === "string").slice(-MAX_PROMPT_HISTORY);
      }
    } catch {
      // Ignore malformed storage payloads.
    }
  }, []);

  useEffect(() => {
    const container = chatContainerRef.current;
    if (!container) return;

    const textarea = container.querySelector("textarea");
    if (!textarea) return;

    const applyInputValue = (value: string) => {
      const input = textarea as HTMLTextAreaElement;
      // Use native setter so React-controlled inputs detect the update.
      const valueSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      valueSetter?.call(input, value);
      textarea.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
      textarea.dispatchEvent(new Event("change", { bubbles: true }));
      // Keep caret at end, mirroring typical chat input history UX.
      input.setSelectionRange(input.value.length, input.value.length);
    };

    const onKeyDown = (event: Event) => {
      const e = event as KeyboardEvent;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;

      const history = promptHistoryRef.current;
      if (!history.length) return;

      const input = textarea as HTMLTextAreaElement;
      const caretAtEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;

      if (e.key === "ArrowUp") {
        // Always intercept ArrowUp for history recall so first press works immediately.
        e.preventDefault();

        if (promptHistoryIndexRef.current === -1) {
          draftBeforeHistoryRef.current = input.value;
          promptHistoryIndexRef.current = history.length - 1;
        } else if (promptHistoryIndexRef.current > 0) {
          promptHistoryIndexRef.current -= 1;
        }

        applyInputValue(history[promptHistoryIndexRef.current] ?? "");
        return;
      }

      if (promptHistoryIndexRef.current === -1) return;

      // While traversing history, ArrowDown should navigate history (not caret movement).
      e.preventDefault();

      // If user is not in history mode, keep native caret behavior.
      if (!caretAtEnd) return;

      if (promptHistoryIndexRef.current < history.length - 1) {
        promptHistoryIndexRef.current += 1;
        applyInputValue(history[promptHistoryIndexRef.current] ?? "");
      } else {
        promptHistoryIndexRef.current = -1;
        applyInputValue(draftBeforeHistoryRef.current);
      }
    };

    textarea.addEventListener("keydown", onKeyDown);
    return () => textarea.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const submitValidationFeedback = React.useCallback(async () => {
    if (!feedbackType) {
      closeFeedbackModal();
      return;
    }
    if (!feedbackText.trim()) {
      ErrorHandler.showWarning("Feedback is required.");
      return;
    }

    const mappedTicketId = sessionMsgId ? msgTicketMapRef.current.get(sessionMsgId) : null;
    const ticketId = (feedbackTargetTicketId ?? mappedTicketId ?? "").trim();

    setIsSubmittingFeedback(true);
    try {
      const selectedOrderingSystem = (typeof window !== "undefined" ? sessionStorage.getItem("selectedOrderingSystem") : "") || "";
      const payload = buildFeedbackPayload({
        feedbackType,
        feedbackText,
        selectedOrderingSystem,
        threadId: agent.threadId || undefined,
        messageId: sessionMsgId || undefined,
        ticketId,
      });

      await dashboardAPI.submitFeedback(payload);
      if (ticketId) {
        addSubmittedFeedbackTicketId(String(ticketId));
      }
      // Track feedback state for the message to disable buttons
      const feedbackKey = sessionMsgId ?? `anonymous-feedback-${feedbackSubmissionSeqRef.current++}`;
      setMessageFeedback((prev) => ({ ...prev, [feedbackKey]: feedbackType }));

      // Use the exact DOM group captured at click time — no positional guessing.
      const targetGroup = pendingFeedbackGroupRef.current;
      if (targetGroup) {
        applyFeedbackToMessageGroup(targetGroup, feedbackType, ticketId);
      }
      pendingFeedbackGroupRef.current = null;

      closeFeedbackModal();
    } catch (error) {
      ErrorHandler.handleApiError(error, "Failed to submit validation feedback");
    } finally {
      setIsSubmittingFeedback(false);
    }
  }, [feedbackType, feedbackText, feedbackTargetTicketId, agent.threadId, sessionMsgId, closeFeedbackModal, addSubmittedFeedbackTicketId]);

  // ── On unmount (tab switch), clear only the "currently validating" flag.
  // We intentionally do NOT reset toolPipelines here so completed agent_validation
  // steps stay visible when the user comes back to the tab. A new validation
  // run resets the pipeline itself at its own entry points.
  useEffect(() => {
    return () => {
      useAppStore.getState().setValidatingTicketId(null);
    };
  }, []);

  // ── check_status: shows loading until streaming finishes, then result card ──
  const streamingRef = useRef(false);
  useRenderToolCall({
    name: "get_ticket_status",
    available: "enabled",
    parameters: [],
    render: ({ status, result }: { status: string; result: any }) => (
      <ToolCallMinLoader
        status={status}
        result={result}
        streamingRef={streamingRef}
        LoadingComponent={CheckStatusProgress}
        ResultComponent={CheckStatusCard}
        minLoadingMs={2000}
      />
    ),
  });

  // ── agent_validation & agent_disconnect: wildcard renderer with prefix matching ──
  // Uses name: "*" so any future tool variant (agent_validation_red_qcc,
  // agent_disconnect_orange_qcc, etc.) is automatically handled without UI changes.
  // Specific renderers (get_ticket_status, update_dfoc_info_core) take priority over "*".
  useRenderToolCall({
    name: "*",
    available: "enabled",
    parameters: [],
    render: (props: any) => {
      const toolName: string = props?.name || "";
      if (toolName.startsWith("agent_validation")) {
        return (
          <WorkflowStreamingLoader
            ticketId={props?.args?.ticket_id}
            isComplete={props?.status === "complete"}
            result={props?.result}
            toolCallId={props?.toolCallId}
          />
        );
      }
      if (toolName.startsWith("agent_disconnect")) {
        return (
          <WorkflowStreamingLoader
            ticketId={props?.args?.ticket_id}
            isComplete={props?.status === "complete"}
            result={props?.result}
            toolCallId={props?.toolCallId}
            toolPrefix="agent_disconnect"
          />
        );
      }
      // Unhandled tools — return empty fragment (specific renderers handle them)
      return <></>;
    },
  });

  // ── update_dfoc_info_core: DFOC override progress → success/failure result card ──
  useRenderToolCall({
    name: "update_dfoc_info_core",
    available: "enabled",
    parameters: [],
    render: ({ status, result, args }: { status: string; result: any; args: any }) => {
      if (status === "complete") {
        return <DfocOverrideResultCard result={result} />;
      }
      return <DfocOverrideProgress ticketId={args?.ticket_id} />;
    },
  });

  // ── Render all tool calls → update the ValidationPipeline widget above ──
  // useRenderTool(
  //   {
  //     name: "*",
  //     render: ({ name: toolName, status, result }) => (
  //       <ToolCallPipelineBridge
  //         toolName={toolName}
  //         status={status}
  //         result={result}
  //         addToolPipeline={addToolPipeline}
  //         updateToolPipelineStep={updateToolPipelineStep}
  //       />
  //     ),
  //   },
  //   [],
  // );

  // ── Helper: extract structured ORION data from ticket_details text ──
  function extractOrionData(source: Record<string, unknown>): Record<string, unknown> {
    const orionData: Record<string, unknown> = {};
    // Copy top-level metadata fields
    const metaFields = [
      'request_id', 'validation_run_id', 'created_date', 'ban',
      'customer_name', 'service_id', 'circuit_id', 'busorg',
      'overall_validation_status', 'completion_status',
    ];
    for (const f of metaFields) {
      if (source[f] !== undefined && source[f] !== null) {
        orionData[f] = source[f];
      }
    }

    // Try to parse JSON from the ticket_details string
    const td = source.ticket_details;
    if (typeof td === 'string') {
      const jsonMatch = td.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          // Pick the most useful fields for display
          const displayFields = [
            'ticket_id', 'billing_account_number', 'service_id',
            'dispatched_date', 'customer_name', 'end_customer_name',
            'queue_name', 'title', 'case_type', 'status', 'severity', 'priority',
            'primary_contact_name', 'primary_contact_email',
            'service_disconnect_reason', 'disconnect_billing_stop_date',
            'missing_fields', 'error_message',
          ];
          for (const f of displayFields) {
            if (parsed[f] !== undefined && parsed[f] !== null && parsed[f] !== '') {
              orionData[f] = parsed[f];
            }
          }
        } catch {
          // If JSON parsing fails, store the raw text summary
          orionData.ticket_summary = td.substring(0, 500);
        }
      } else {
        orionData.ticket_summary = td.substring(0, 500);
      }
    } else if (typeof td === 'object' && td !== null) {
      Object.assign(orionData, td);
    }

    // Also check for structured_response in snapshot
    const sr = source.structured_response;
    if (sr && typeof sr === 'object') {
      const srObj = sr as Record<string, unknown>;
      const srFields = [
        'ticket_id', 'billing_account_number', 'service_id',
        'customer_name', 'case_type', 'status', 'severity', 'priority',
        'primary_contact_name', 'primary_contact_email',
        'service_disconnect_reason', 'disconnect_billing_stop_date',
      ];
      for (const f of srFields) {
        if (srObj[f] !== undefined && srObj[f] !== null && srObj[f] !== '' && !orionData[f]) {
          orionData[f] = srObj[f];
        }
      }
    }

    return orionData;
  }

  // On modal open, send the retry message and run the agent
  React.useEffect(() => {
    if (open && exception) {
      resetAllPipelines();
      setValidatingTicketId(exception.id);
      const msgId = crypto.randomUUID();
      setSessionMsgId(msgId);
      agent.addMessage({
        id: msgId,
        role: "user",
        content: `Retry validation for ticket ${exception.id}`,
      });
      // Acquire token and POST to /api/copilotkit with Authorization header
      import("@disconnect/utils/httpClient").then(async ({ acquireToken }) => {
        try {
          const token = await acquireToken();
          console.log("[ValidationChat] Acquired token:", token);
          const fetchHeaders = {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`,
          };
          console.log("[ValidationChat] Fetch headers:", fetchHeaders);
          await fetch("/api/copilotkit", {
            method: "POST",
            headers: fetchHeaders,
            body: JSON.stringify({
              message: `retry_validation for ticket ${exception.id}`,
              threadId: `retry-${exception.id}`,
            }),
          });
        } catch (e) {
          // Optionally handle token acquisition or fetch errors
          console.error("Failed to send retry validation with token", e);
        } finally {
          copilotkit.runAgent({ agent });
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, exception]);

  // ── Real-time streaming: Subscribe to ag-ui events for progressive pipeline updates ──
  // Uses agent.subscribe() to receive STEP_STARTED, STEP_FINISHED, and STATE_SNAPSHOT
  // events directly from the ag-ui protocol stream — works for both CopilotChat and
  // programmatic agent runs.
  React.useEffect(() => {
    clearSubmittedFeedbackTicketIds();
    setIsFeedbackModalOpen(false);
    setFeedbackType(null);
    setFeedbackTargetTicketId(null);
    setFeedbackText("");
  }, [open, exception?.id, clearSubmittedFeedbackTicketIds]);

  React.useEffect(() => {
    // Dynamically built from events - no hardcoded mapping needed
    // mapStepNameToPipelineId handles all pattern matching
    // mapResultFieldToPipelineId handles all pattern matching dynamically

    // Track which steps have confirmed results from STATE_SNAPSHOT (the single source of truth)
    const confirmedResults = new Map<string, PipelineStepStatus>();
    // Track the actual order of steps as they appear dynamically from backend events
    const observedStepOrder: { id: string }[] = [];
    let validationRunActive = false;
    // Tracks whether the currently finalizing run was an actual validation run.
    let thisRunWasValidation = false;

    // ── Disconnect order inner-agent tracking ──
    // Track inner tool calls dynamically when agent_disconnect is executing.
    let disconnectOuterToolCallId: string | null = null;
    const disconnectInnerToolIds = new Set<string>();
    // Track disconnect sub-graph STEP events (new LangGraph sub-graph workflow)
    const disconnectSubGraphStepIds = new Map<string, string>(); // stepName → pipeline step id
    // Track DFOC override tool call so we can update the CORE pipeline step on success
    let dfocOverrideToolCallId: string | null = null;

    /** Check if a step name is a LangGraph/CopilotKit framework step (not a business logic step). */
    function isFrameworkStepLocal(stepName: string): boolean {
      return isFrameworkStep(stepName);
    }

    /** Convert any tool name to a human-friendly label (dynamic, not hardcoded). */
    function toolNameToLabel(name: string): string {
      return name
        .replace(/^sdp_/, '')
        .replace(/^run_/, '')
        .replace(/Response$/, ' Response')
        .replace(/AgentResponse$/, ' Result')
        .split('_')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
        .trim();
    }

    const sub = agent.subscribe({
      onRunInitialized() {
        // Don't reset here — reset only when an actual validation step starts.
        // This prevents non-validation prompts (e.g. "ok thank you") from
        // wiping the pipeline and then re-populating it with stale state.
      },

      // ── Dynamic disconnect order: track inner tool calls ──
      onToolCallStartEvent({ event }) {
        const { toolCallName, toolCallId } = event as any;
        if (!toolCallName || !toolCallId) return;

        // Track DFOC override tool call for pipeline sync
        if (toolCallName === 'update_dfoc_info_core') {
          dfocOverrideToolCallId = toolCallId;
          return;
        }

        if (toolCallName.startsWith('agent_disconnect')) {
          // Outer disconnect tool call started
          disconnectOuterToolCallId = toolCallId;
          disconnectInnerToolIds.clear();
          // Clear any previous pipelines (e.g. validation) so only the latest flow is visible
          resetAllPipelines();
          // Make pipeline visible only for user-initiated actions
          if (userSentMessage.current) {
            useAppStore.getState().setPipelineVisible(true);
          }
          // Create disconnect pipeline with empty steps
          addToolPipeline('agent_disconnect', { emptySteps: true });
          return;
        }

        // If disconnect is active and this is NOT the outer call or check_status/agent_validation,
        // treat it as an inner agent tool call.
        // However, once we've seen real sub-graph steps (via STEP_STARTED, e.g. fetch_sdp_disconnect_order),
        // suppress ALL subsequent tool calls — they are internal implementation details of those
        // sub-graph steps (e.g., sdp_submit_sales_order_disconnect, SDPDisconnectOrderResponse)
        // and should not appear as pipeline nodes.
        if (disconnectOuterToolCallId && toolCallName !== 'check_status' && toolCallName !== 'get_ticket_status' && !toolCallName.startsWith('agent_validation')) {
          if (disconnectSubGraphStepIds.size === 0) {
            // No sub-graph steps seen yet — show tool calls as pipeline nodes (legacy behavior)
            disconnectInnerToolIds.add(toolCallId);
            appendToolPipelineStep('agent_disconnect', {
              id: toolCallId,
              label: toolNameToLabel(toolCallName),
              status: 'processing',
            }, { emptySteps: true });
          }
        }
      },

      onToolCallEndEvent({ event }) {
        const { toolCallId } = event as any;
        if (!toolCallId) return;

        if (disconnectInnerToolIds.has(toolCallId)) {
          // Inner tool call finished — mark as completed
          updateToolPipelineStep('agent_disconnect', toolCallId, 'completed');
        }
      },

      onToolCallResultEvent({ event }) {
        const ev = event as any;
        const toolCallId = ev.toolCallId;
        if (!toolCallId) return;

        // ── DFOC override result: update CORE pipeline step on success ──
        if (toolCallId === dfocOverrideToolCallId) {
          dfocOverrideToolCallId = null;
          try {
            const data = typeof ev.content === 'string' ? JSON.parse(ev.content) : ev.content;
            const isDfocSuccess = data?.success === true ||
              (() => { const s = String(data?.status || '').toUpperCase(); return s === 'SUCCESS' || s === 'COMPLETED' || s === 'OVERRIDDEN' || s === 'UPDATED'; })();
            if (isDfocSuccess) {
              // Locate the CORE validation step dynamically — search by keyword
              // in id/label rather than a hardcoded 'core' id, so backend renaming
              // (e.g. 'validate_core', 'core_check', 'node_core') keeps working.
              const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_validation'));
              if (pipeline) {
                const coreStep = pipeline.steps.find((s) => {
                  const text = `${s.id} ${s.label}`.toLowerCase();
                  return text.includes('core');
                });
                if (coreStep && (coreStep.status === 'failed' || coreStep.status === 'error')) {
                  updateToolPipelineStep('agent_validation', coreStep.id, 'completed', {
                    data: {
                      status: 'PASSED',
                      reason: 'DFOC exception overridden successfully',
                      dfoc_override: true,
                      override_result: data,
                      // Clear stale fields from the original failed validation
                      validation_errors: null,
                      overall_validation_status: null,
                      completion_status: null,
                    },
                    timestamp: new Date().toISOString(),
                  });
                }
              }
              // Clear the HITL suggestion buttons since override succeeded
              useAppStore.getState().setCoreStageFailedTicketId(null);
            }
          } catch { /* ignore parse errors */ }
          return;
        }

        // If this is the outer disconnect result
        if (toolCallId === disconnectOuterToolCallId) {
          // Mark any still-processing inner steps as completed
          const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_disconnect'));
          if (pipeline) {
            for (const step of pipeline.steps) {
              if (step.status === 'processing') {
                updateToolPipelineStep('agent_disconnect', step.id, 'completed');
              }
            }
          }
          disconnectOuterToolCallId = null;
          disconnectInnerToolIds.clear();
          return;
        }

        // If this is an inner tool call result, store data on the step
        if (disconnectInnerToolIds.has(toolCallId)) {
          let parsedData: Record<string, unknown> | null = null;
          try {
            parsedData = typeof ev.content === 'string' ? JSON.parse(ev.content) : ev.content;
          } catch { /* ignore */ }
          updateToolPipelineStep('agent_disconnect', toolCallId, 'completed', {
            data: parsedData,
            timestamp: new Date().toISOString(),
          });
        }
      },

      onStepStartedEvent({ event }) {
        // ── Disconnect sub-graph step tracking ──
        // When disconnect is active and step is not a framework step,
        // treat it as a disconnect sub-graph step (e.g., fetch_sdp_disconnect_order).
        const mappedStepId = mapStepNameToPipelineId(event.stepName);
        if (disconnectOuterToolCallId && mappedStepId && !isFrameworkStepLocal(event.stepName)) {
          const stepId = event.stepName;
          disconnectSubGraphStepIds.set(event.stepName, stepId);

          if (!useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_disconnect'))) {
            addToolPipeline('agent_disconnect', { emptySteps: true });
          }

          appendToolPipelineStep('agent_disconnect', {
            id: stepId,
            label: toolNameToLabel(event.stepName),
            status: 'processing',
          }, { emptySteps: true });
          return;
        }

        // ── Validation step tracking ──
        const stepId = mappedStepId;
        if (!stepId) return;

        // Reset pipeline only on the first validation step of a new run
        if (!validationRunActive) {
          validationRunActive = true;
          thisRunWasValidation = true;
          confirmedResults.clear();
          observedStepOrder.length = 0;
          resetAllPipelines();
          // Make pipeline visible only for user-initiated actions
          if (userSentMessage.current) {
            useAppStore.getState().setPipelineVisible(true);
          }
        }

        // Ensure pipeline exists
        const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_validation'));
        if (!pipeline) addToolPipeline('agent_validation');

        // Track step order dynamically
        if (!observedStepOrder.some(s => s.id === stepId)) {
          observedStepOrder.push({ id: stepId });
        }

        // If step doesn't exist in pipeline yet, append it dynamically
        const currentStep = useAppStore.getState().toolPipelines
          .find((p) => p.toolName.startsWith('agent_validation'))?.steps
          .find((s) => s.id === stepId);
        if (!currentStep) {
          appendToolPipelineStep('agent_validation', {
            id: stepId,
            label: generateStepLabel(stepId),
            status: 'processing',
          });
        } else if (currentStep.status !== 'completed' && currentStep.status !== 'error' && currentStep.status !== 'failed') {
          updateToolPipelineStep('agent_validation', stepId, 'processing');
        }
      },

      onStepFinishedEvent({ event }) {
        // ── Disconnect sub-graph step finished ──
        // Do NOT mark as completed here — STATE_SNAPSHOT is the single source of
        // truth for disconnect step status. Marking completed prematurely causes
        // a flash of "passed" before the actual failed status arrives.
        if (disconnectOuterToolCallId && disconnectSubGraphStepIds.has(event.stepName)) {
          return;
        }

        // ── Validation step finished ──
        const stepId = mapStepNameToPipelineId(event.stepName);
        if (!stepId) return;

        // Do NOT mark as completed here — each validation node fires STEP_FINISHED
        // twice (two-pass subgraph), and the first fires BEFORE results are available.
        // Only STATE_SNAPSHOT determines the final passed/error status.

        // Advance next step to processing ONLY if current step completed or was skipped (valid by rule)
        // (not if it failed — in that case the pipeline won't continue)
        if (confirmedResults.has(stepId) && (confirmedResults.get(stepId) === 'completed' || confirmedResults.get(stepId) === 'skipped')) {
          const nextStepId = getNextStepId(stepId, observedStepOrder);
          if (nextStepId) {
            const nextStep = useAppStore.getState().toolPipelines
              .find((p) => p.toolName.startsWith('agent_validation'))?.steps
              .find((s) => s.id === nextStepId);
            if (nextStep && nextStep.status !== 'completed' && nextStep.status !== 'error' && nextStep.status !== 'failed') {
              updateToolPipelineStep('agent_validation', nextStepId, 'processing');
            }
          }
        }
      },

      onStateSnapshotEvent({ event }) {
        // STATE_SNAPSHOT is the single source of truth for validation results.
        const raw = event.rawEvent;
        if (!raw) return;

        // ── Disconnect sub-graph STATE_SNAPSHOT processing ──
        // When disconnect is active and the snapshot comes from a known sub-graph node,
        // extract the step output data (status, node, sdp_details, error_type, etc.)
        // and update the corresponding disconnect pipeline step.
        if (disconnectOuterToolCallId) {
          const nodeName: string | undefined = raw.name || raw.metadata?.langgraph_node;
          if (nodeName && disconnectSubGraphStepIds.has(nodeName)) {
            const stepId = disconnectSubGraphStepIds.get(nodeName)!;
            const output = raw.data?.output;
            if (output && typeof output === 'object' && output.node) {
              const status = String(output.status || '').toUpperCase();
              const pipelineStatus: PipelineStepStatus =
                (status === 'PASSED' || status === 'SUCCESS' || status === 'COMPLETED') ? 'completed'
                  : (status === 'FAILED' || status === 'ERROR' || status === 'EXCEPTION') ? 'failed'
                    : 'failed';

              const stepData: Record<string, unknown> = { ...output };
              const input = raw.data?.input;
              if (input && typeof input === 'object') {
                if (input.ticket_id) stepData.ticket_id = input.ticket_id;
                if (input.ubi_number) stepData.ubi_number = input.ubi_number;
                if (input.request_id && !stepData.request_id) stepData.request_id = input.request_id;
              }

              updateToolPipelineStep('agent_disconnect', stepId, pipelineStatus, {
                data: stepData,
                timestamp: new Date().toISOString(),
              });
            }
          }
        }

        // Check both output and input for validation result fields.
        // Output has the current node's results; input has accumulated results from prior nodes.
        const sources = [raw.data?.output, raw.data?.input, event.snapshot].filter(
          (s) => s && typeof s === 'object'
        );

        for (const source of sources) {
          // Dynamically check all fields in the source for validation results
          for (const field of Object.keys(source)) {
            const sid = mapResultFieldToPipelineId(field, observedStepOrder.map(s => s.id));
            if (!sid) continue;
            // Skip if we already have a confirmed result for this step
            if (confirmedResults.has(sid)) continue;

            const fieldData = source[field];
            if (fieldData?.status) {
              const s = String(fieldData.status).toUpperCase();
              const pipelineStatus: PipelineStepStatus =
                (s === 'PASSED' || s === 'SUCCESS' || s === 'COMPLETED') ? 'completed'
                  : (s === 'SKIPPED' || s === 'SKIP') ? 'skipped'
                    : (s === 'UNKNOWN' || s === 'PENDING') ? 'unknown'
                      : (s === 'ERROR' || s === 'FAILED' || s === 'FAILURE' || s === 'EXCEPTION') ? 'failed'
                        : 'failed';
              confirmedResults.set(sid, pipelineStatus);

              // Build step detail data from the validation result.
              // Only include the step's own result fields — do NOT copy global
              // validation_errors / overall_validation_status / completion_status
              // into individual steps, as those belong to the overall ticket and
              // would incorrectly appear in every step's detail modal.
              const stepData: Record<string, unknown> = { ...fieldData };
              // Include ticket metadata for context
              if (source.request_id) stepData.request_id = source.request_id;
              if (source.service_id) stepData.service_id = source.service_id;
              if (source.customer_name) stepData.customer_name = source.customer_name;
              if (source.ban) stepData.ban = source.ban;

              updateToolPipelineStep('agent_validation', sid, pipelineStatus, {
                data: stepData,
                timestamp: new Date().toISOString(),
              });
            }
          }

          // Update existing steps from nodes_progress / previous_nodes_progress in STATE_SNAPSHOT
          // Never create new steps here — steps are only created by STEP_STARTED events
          const progressSource = source.nodes_progress || source.previous_nodes_progress;
          if (progressSource && typeof progressSource === 'object') {
            const observedIds = observedStepOrder.map(os => os.id);
            for (const [nodeKey, nodeData] of Object.entries(progressSource as Record<string, any>)) {
              // Find which existing observed step this node key matches
              const matchedStepId = findMatchingObservedStep(nodeKey, observedIds);
              if (!matchedStepId || confirmedResults.has(matchedStepId)) continue;
              if (nodeData && nodeData.status) {
                const s = String(nodeData.status).toUpperCase();
                const pipelineStatus: PipelineStepStatus =
                  (s === 'COMPLETED' || s === 'PASSED' || s === 'SUCCESS') ? 'completed'
                    : (s === 'SKIPPED' || s === 'SKIP') ? 'skipped'
                      : (s === 'ERROR' || s === 'FAILED' || s === 'FAILURE' || s === 'EXCEPTION') ? 'failed'
                        : 'waiting';
                if (pipelineStatus !== 'waiting') {
                  confirmedResults.set(matchedStepId, pipelineStatus);
                  updateToolPipelineStep('agent_validation', matchedStepId, pipelineStatus, {
                    data: nodeData.data || {},
                    timestamp: nodeData.timestamp || new Date().toISOString(),
                  });
                }
              }
            }
          }

          // Extract ticket ID from available fields in STATE_SNAPSHOT data
          if (!useAppStore.getState().validatingTicketId) {
            const extractedTicketId =
              source.request_id ||
              source.ticket_id ||
              (typeof source.ticket_details === 'string' && source.ticket_details.match(/"ticket_id"\s*:\s*"(\d+)"/)?.[1]) ||
              (typeof source.ticket_details === 'object' && source.ticket_details?.ticket_id) ||
              '';
            if (extractedTicketId) {
              setValidatingTicketId(String(extractedTicketId));
            }
          }
        }

        // Direct node-name based status detection:
        // Use the STATE_SNAPSHOT's node name to confirm the step's status
        // from the output data. This handles steps whose result field names
        // don't match their step ID (e.g., opsconsole with ticket_details output).
        const nodeName: string | undefined = raw.name || raw.metadata?.langgraph_node;
        if (nodeName) {
          const snapshotStepId = mapStepNameToPipelineId(nodeName);
          if (snapshotStepId && !confirmedResults.has(snapshotStepId)) {
            const output = raw.data?.output;
            if (output && typeof output === 'object') {
              let detectedStatus: PipelineStepStatus | null = null;

              // 1. Explicit top-level status
              const topStatus = output.status || output.node_status;
              if (topStatus && typeof topStatus === 'string') {
                const s = topStatus.toUpperCase();
                detectedStatus =
                  (s === 'PASSED' || s === 'SUCCESS' || s === 'COMPLETED') ? 'completed'
                    : (s === 'SKIPPED' || s === 'SKIP') ? 'skipped'
                      : (s === 'ERROR' || s === 'FAILED' || s === 'FAILURE' || s === 'EXCEPTION') ? 'failed'
                        : null;
              }

              // 2. Check nested result objects for status (e.g., bsd_validation_result.status)
              if (!detectedStatus) {
                for (const val of Object.values(output)) {
                  if (val && typeof val === 'object' && !Array.isArray(val) && (val as any).status) {
                    const s = String((val as any).status).toUpperCase();
                    detectedStatus =
                      (s === 'PASSED' || s === 'SUCCESS' || s === 'COMPLETED') ? 'completed'
                        : (s === 'SKIPPED' || s === 'SKIP') ? 'skipped'
                          : (s === 'ERROR' || s === 'FAILED' || s === 'FAILURE' || s === 'EXCEPTION') ? 'failed'
                            : null;
                    if (detectedStatus) break;
                  }
                }
              }

              // 3. Error indicators
              if (!detectedStatus) {
                if (output.error || output.error_message || output.extraction_successful === false) {
                  detectedStatus = 'failed';
                }
              }

              // 4. If output has substantive data (not just framework metadata), treat as completed
              if (!detectedStatus) {
                const frameworkKeys = ['messages', 'is_last_step', 'remaining_steps', 'previous_nodes_progress', 'nodes_progress'];
                const meaningfulKeys = Object.keys(output).filter(k => !frameworkKeys.includes(k));
                if (meaningfulKeys.length > 0) {
                  detectedStatus = 'completed';
                }
              }

              if (detectedStatus) {
                confirmedResults.set(snapshotStepId, detectedStatus);
                updateToolPipelineStep('agent_validation', snapshotStepId, detectedStatus, {
                  data: { ...output },
                  timestamp: new Date().toISOString(),
                });
              }
            }
          }
        }

        // If a validation node just finished successfully (or was skipped/valid), advance the next step to processing
        const stepId = nodeName ? mapStepNameToPipelineId(nodeName) : undefined;
        if (stepId && confirmedResults.has(stepId) && (confirmedResults.get(stepId) === 'completed' || confirmedResults.get(stepId) === 'skipped')) {
          const nextSid = getNextStepId(stepId, observedStepOrder);
          if (nextSid && !confirmedResults.has(nextSid)) {
            updateToolPipelineStep('agent_validation', nextSid, 'processing');
          }
        }
      },

      onRunFinalized() {
        // Mark run as inactive so the next validation trigger resets the pipeline
        const wasValidationRun = thisRunWasValidation;
        validationRunActive = false;
        thisRunWasValidation = false;

        // Clean up any steps still in "processing" state — the run has ended,
        // so these steps will never receive further events.
        const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_validation'));
        if (pipeline) {
          // Determine if any step failed (which means subsequent steps won't run)
          const hasFailedStep = Array.from(confirmedResults.values()).some((s) => s === 'failed');

          for (const step of pipeline.steps) {
            if (step.status === 'processing') {
              // If a prior step failed, remaining steps are skipped; otherwise mark as failed
              const finalStatus: PipelineStepStatus = hasFailedStep ? 'skipped' : 'failed';
              updateToolPipelineStep('agent_validation', step.id, finalStatus);
            }
          }

          // ── HITL: Detect core stage PENDING_DFOC and surface action prompt ──
          // Locate the CORE step dynamically by keyword match so any backend
          // renaming still triggers the HITL action.
          const coreStep = pipeline.steps.find((s) => {
            const text = `${s.id} ${s.label}`.toLowerCase();
            return text.includes('core');
          });
          if (coreStep && (coreStep.status === 'failed' || coreStep.status === 'error')) {
            const coreData = coreStep.data as Record<string, unknown> | null;
            const coreRawStatus = String(coreData?.status || '').toUpperCase();
            if (coreRawStatus === 'PENDING_DFOC') {
              const ticketId = useAppStore.getState().validatingTicketId;
              if (ticketId) {
                useAppStore.getState().setCoreStageFailedTicketId(ticketId);
              }
            }
          }
        }

        // Clean up disconnect pipeline — mark any remaining processing steps
        const disconnectPipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_disconnect'));
        if (disconnectPipeline) {
          const hasDisconnectFailed = disconnectPipeline.steps.some((s) => s.status === 'failed');
          for (const step of disconnectPipeline.steps) {
            if (step.status === 'processing') {
              updateToolPipelineStep('agent_disconnect', step.id, hasDisconnectFailed ? 'skipped' : 'failed');
            }
          }
        }
        disconnectOuterToolCallId = null;
        disconnectInnerToolIds.clear();
        disconnectSubGraphStepIds.clear();
        dfocOverrideToolCallId = null;
        confirmedResults.clear();

        // Flag that the next assistant message belongs to this validation run.
        // Only set if this run actually processed validation steps.
        if (wasValidationRun) {
          pendingValidationReplyRef.current = true;
        }
      },

      onRunErrorEvent({ event }) {
        // Handle fatal agent stream errors (e.g. INCOMPLETE_STREAM).
        // After this error the chat is unresponsive. Inject an assistant
        // message into the chat via agent.addMessage() and activate the
        // "New Session" suggestion so the user can recover.
        const ev = event as any;
        const errorMsg = ev.message || 'An unexpected error occurred during the agent run.';
        const code = ev.code || undefined;
        //console.error('[ValidationChat] RUN_ERROR event received:', { message: errorMsg, code, event });

        // Activate the "New Session" widget inside the chat
        useAppStore.getState().setStreamErrorActive(true, `${errorMsg}${code ? ` (${code})` : ''}`);

        // Clean up any pipelines still in processing state
        const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_validation'));
        if (pipeline) {
          for (const step of pipeline.steps) {
            if (step.status === 'processing') {
              updateToolPipelineStep('agent_validation', step.id, 'failed');
            }
          }
        }
        const disconnectPipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_disconnect'));
        if (disconnectPipeline) {
          for (const step of disconnectPipeline.steps) {
            if (step.status === 'processing') {
              updateToolPipelineStep('agent_disconnect', step.id, 'failed');
            }
          }
        }
      },
    });

    return () => sub.unsubscribe();
  }, [agent, addToolPipeline, appendToolPipelineStep, updateToolPipelineStep, resetAllPipelines, setValidatingTicketId, setCoreStageFailedTicketId]);

  // ── Capture the assistant message ID that follows a validation run ──
  // When pendingValidationReplyRef is set, the next new assistant message is the
  // validation summary reply — add its ID to validationReplyMsgIdsRef and snapshot
  // the ticket ID in msgTicketMapRef so each message carries its own ticket context.
  React.useEffect(() => {
    const lastAssistantMsg = [...agent.messages].reverse().find((m) => m.role === 'assistant');
    if (lastAssistantMsg?.id && lastAssistantMsg.id !== lastAssistantMsgIdRef.current) {
      let ticketIdToMap: string | null = null;

      if (pendingValidationReplyRef.current) {
        pendingValidationReplyRef.current = false;
        validationReplyMsgIdsRef.current.add(lastAssistantMsg.id);
        ticketIdToMap = useAppStore.getState().validatingTicketId || null;
      } else if (pendingUserQueryTicketIdRef.current) {
        ticketIdToMap = pendingUserQueryTicketIdRef.current;
        pendingUserQueryTicketIdRef.current = null;
      }

      if (ticketIdToMap) {
        msgTicketMapRef.current.set(lastAssistantMsg.id, String(ticketIdToMap));
      }

      lastAssistantMsgIdRef.current = lastAssistantMsg.id;
    }
  }, [agent.messages]);

  // ── Fallback: Watch agent.state for validation results ──
  // CopilotKit updates agent.state on state changes via UseAgentUpdate.OnStateChanged.
  // This catches cases where state snapshots arrive but subscriber doesn't fire.
  // Fully dynamic: iterates over every field in agent.state and maps it to whatever
  // pipeline steps have been observed. No hardcoded field → step mapping.
  React.useEffect(() => {
    const state = agent.state;
    if (!state || typeof state !== 'object') return;

    const pipeline = useAppStore.getState().toolPipelines.find((p) => p.toolName.startsWith('agent_validation'));
    if (!pipeline || pipeline.steps.length === 0) return;

    const observedStepIds = pipeline.steps.map((st) => st.id);
    const stateObj = state as Record<string, unknown>;

    for (const [field, value] of Object.entries(stateObj)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const fieldData = value as Record<string, unknown>;
      if (!fieldData.status) continue;

      const stepId = mapResultFieldToPipelineId(field, observedStepIds);
      if (!stepId) continue;

      const s = String(fieldData.status).toUpperCase();
      const pipelineStatus: PipelineStepStatus =
        (s === 'PASSED' || s === 'SUCCESS' || s === 'COMPLETED') ? 'completed'
          : (s === 'ERROR' || s === 'FAILED' || s === 'FAILURE' || s === 'EXCEPTION') ? 'failed'
            : (s === 'SKIPPED' || s === 'SKIP') ? 'skipped'
              : 'completed';

      const currentStep = pipeline.steps.find((st) => st.id === stepId);
      if (currentStep && currentStep.status !== pipelineStatus) {
        const stepData: Record<string, unknown> = { ...fieldData };
        if (stateObj.overall_validation_status) {
          stepData.overall_validation_status = stateObj.overall_validation_status;
        }
        if (Array.isArray(stateObj.validation_errors) && stateObj.validation_errors.length > 0) {
          stepData.validation_errors = stateObj.validation_errors;
        }
        updateToolPipelineStep('agent_validation', stepId, pipelineStatus, {
          data: stepData,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Fallback: populate first-node data from agent.state if the step exists
    // and has no data yet (dynamic — matches whichever step ID the backend uses
    // for the initial data-fetch node).
    if (stateObj.ticket_details) {
      const firstStep = pipeline.steps[0];
      if (firstStep && (!firstStep.data || Object.keys(firstStep.data).length === 0)) {
        const firstData = extractOrionData(stateObj);
        updateToolPipelineStep('agent_validation', firstStep.id, firstStep.status, {
          data: firstData,
          timestamp: new Date().toISOString(),
        });
      }
    }
     
  }, [agent.state, updateToolPipelineStep]);

  // Pipeline reset is now handled by the subscriber when the first validation
  // step starts (onStepStartedEvent). No reset on every message — this prevents
  // non-validation prompts from wiping and corrupting the pipeline display.
  const handleCopilotSubmit = React.useCallback((messageText: string) => {
    const normalizedMessage = (messageText || "").trim();
    if (normalizedMessage) {
      const history = promptHistoryRef.current;
      if (history[history.length - 1] !== normalizedMessage) {
        const nextHistory = [...history, normalizedMessage].slice(-MAX_PROMPT_HISTORY);
        promptHistoryRef.current = nextHistory;
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(PROMPT_HISTORY_KEY, JSON.stringify(nextHistory));
        }
      }
    }
    promptHistoryIndexRef.current = -1;
    draftBeforeHistoryRef.current = "";

    userSentMessage.current = true;
    pendingUserQueryTicketIdRef.current = extractTicketIdFromText(messageText);
    // Clear any previous stream error when user sends a new message
    useAppStore.getState().setStreamErrorActive(false);

    // Capture the message ID after CopilotKit adds it to agent.messages
    setTimeout(() => {
      const lastUserMsg = [...agent.messages].reverse().find(m => m.role === 'user');
      if (lastUserMsg?.id) setSessionMsgId(lastUserMsg.id);
    }, 0);

    // ── HITL: Clear suggestion buttons when user clicks override or rerun ──
    // The message goes to the backend agent via ag-ui protocol.
    // Pipeline updates will come from backend STATE_SNAPSHOT / STEP events.
    if (messageText === CORE_OVERRIDE_MESSAGE || messageText === CORE_RERUN_MESSAGE) {
      setCoreStageFailedTicketId(null);
      if (messageText === CORE_RERUN_MESSAGE) {
        const ticketId = useAppStore.getState().validatingTicketId || useAppStore.getState().coreStageFailedTicketId;
        resetAllPipelines();
        if (ticketId) setValidatingTicketId(ticketId);
      }
    }
  }, [
    setCoreStageFailedTicketId,
    resetAllPipelines,
    setValidatingTicketId,
    agent.messages,
    MAX_PROMPT_HISTORY,
    PROMPT_HISTORY_KEY,
  ]);

  return (
    <div ref={chatContainerRef} className="flex flex-col h-full min-h-0 bg-white border border-sky-200 rounded-xl shadow-sm">
      <CopilotChat
        className="validation-not-triggered-chat"
        onSubmitMessage={handleCopilotSubmit}
        suggestions={HITL_SUGGESTIONS as any}
        RenderSuggestionsList={HitlSuggestionsList}
        onThumbsUp={(message) => {
          if (message.id && messageFeedback[message.id]) return;
          if (message.id) setSessionMsgId(message.id);

          const messageText = extractTextFromMessageContent((message as any)?.content);
          const extractedFromMessage = extractTicketIdFromText(messageText);

          // Use per-message ticket ID snapshotted at reply-capture time (not global store).
          // This prevents ticket IDs from mixing up when multiple validations run in one session.
          const ticketIdForFeedback = message.id
            ? (msgTicketMapRef.current.get(message.id) || extractedFromMessage || null)
            : (extractedFromMessage || null);
          if (message.id && ticketIdForFeedback && !msgTicketMapRef.current.has(message.id)) {
            msgTicketMapRef.current.set(message.id, String(ticketIdForFeedback));
          }

          // Capture the exact control group for the clicked message via the active element.
          // document.activeElement is the thumbs button at the moment this callback fires.
          pendingFeedbackGroupRef.current =
            (document.activeElement?.closest('.copilotKitMessageControls') as HTMLElement) ?? null;
          openFeedbackModal("thumbsUp", ticketIdForFeedback);
        }}
        onThumbsDown={(message) => {
          if (message.id && messageFeedback[message.id]) return;
          if (message.id) setSessionMsgId(message.id);

          const messageText = extractTextFromMessageContent((message as any)?.content);
          const extractedFromMessage = extractTicketIdFromText(messageText);

          const ticketIdForFeedback = message.id
            ? (msgTicketMapRef.current.get(message.id) || extractedFromMessage || null)
            : (extractedFromMessage || null);
          if (message.id && ticketIdForFeedback && !msgTicketMapRef.current.has(message.id)) {
            msgTicketMapRef.current.set(message.id, String(ticketIdForFeedback));
          }

          pendingFeedbackGroupRef.current =
            (document.activeElement?.closest('.copilotKitMessageControls') as HTMLElement) ?? null;
          openFeedbackModal("thumbsDown", ticketIdForFeedback);
        }}
        instructions={
          "You are assisting the user with order validation. When the user provides circuit IDs and an effective date, you should start the validation process and update the validation steps as you receive responses from the API. Use the available actions to update validation progress. IMPORTANT: When you see a [SYSTEM: ...] message in your response, parse the validation data and immediately call the appropriate actions (like updateMultipleValidationSteps) to update the UI. Parse validation statuses from your responses: ERROR/FAILED = 'failed' status, SUCCESS/COMPLETED = 'succeeded' status, PENDING = 'pending' status."
        }
        labels={{
          title: "Your Assistant",
          initial: greeting,
        }}
      />

      <FeedbackModal
        isOpen={isFeedbackModalOpen}
        feedbackType={feedbackType}
        feedbackText={feedbackText}
        isSubmitting={isSubmittingFeedback}
        ticketId={feedbackTargetTicketId || undefined}
        onChangeFeedbackText={setFeedbackText}
        onSubmit={submitValidationFeedback}
        onClose={closeFeedbackModal}
      />
    </div>
  );
}

