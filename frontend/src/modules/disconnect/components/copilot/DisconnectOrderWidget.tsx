"use client";

import React, { useState, useEffect } from "react";
import { Unplug, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import "./DisconnectOrderWidget.css";

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Types
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

interface DisconnectResult {
  status: string;
  request_id?: string | null;
  message?: string;
  details?: string;
  error?: string;
  ticket_id?: string;
  saved_to_db?: boolean;
  ubi_id?: string;
  debug_info?: {
    ticket_id?: string;
    error_type?: string;
    failed_node?: string;
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Helpers
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function parseDisconnectResult(raw: any): DisconnectResult | null {
  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    return {
      status: data?.status || "UNKNOWN",
      request_id: data?.request_id ?? null,
      message: data?.message || "",
      details: data?.details || "",
      error: data?.error || "",
      ticket_id: data?.ticket_id || data?.debug_info?.ticket_id || "",
      saved_to_db: data?.saved_to_db ?? false,
      ubi_id: data?.ubi_id || "",
      debug_info: data?.debug_info ?? undefined,
    };
  } catch {
    return null;
  }
}

function isSuccess(status: string): boolean {
  const s = status.toUpperCase();
  return s === "SUCCESS" || s === "COMPLETED" || s === "DISCONNECTED";
}

function isError(status: string): boolean {
  const s = status.toUpperCase();
  return s === "ERROR" || s === "FAILED" || s === "EXCEPTION";
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Spinner
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Loading State — shown while disconnect is in progress
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function DisconnectProgress({ ticketId }: { ticketId?: string }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;
  const timeStr =
    minutes > 0
      ? `${minutes}m ${seconds.toString().padStart(2, "0")}s`
      : `${seconds}s`;

  return (
    <div className="my-2 rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 shadow-sm overflow-hidden">
      {/* Animated progress bar */}
      <div className="h-1.5 w-full bg-amber-100 overflow-hidden">
        <div className="h-full rounded-full dow-progress-bar dow-progress-indeterminate" />
      </div>

      <div className="flex items-start gap-3 p-4">
        {/* Pulsing orb */}
        <div className="relative mt-0.5 flex items-center justify-center w-9 h-9 shrink-0">
          <span className="absolute inset-0 rounded-full bg-amber-400/20 dow-ping-ring" />
          <span className="absolute inset-1 rounded-full bg-amber-400/30 dow-ping-ring-delayed" />
          <Unplug className="relative w-5 h-5 text-amber-600" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-sm text-slate-800">
              Initiate Disconnect Order{ticketId ? ` — Ticket #${ticketId}` : ""}
            </span>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {timeStr}
            </span>
          </div>

          <p className="mt-1 text-xs text-slate-500 dow-phase-text">
            Processing disconnect order…
          </p>

          {/* Step indicators */}
          <div className="flex items-center gap-2 mt-2">
            <span className="dow-step-dot dow-dot-completed" title="Check status" />
            <span className="dow-step-dot dow-dot-processing" title="Disconnect in progress" />
            <span className="dow-step-dot dow-dot-waiting" title="Result" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Result Card — shown when disconnect completes (success or failure)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function DisconnectResultCard({ result }: { result: any }) {
  const parsed = parseDisconnectResult(result);
  if (!parsed) return null;

  const success = isSuccess(parsed.status);
  const error = isError(parsed.status);

  // Extract a clean error message (remove numbered list formatting if present)
  const errorMessage =
    parsed.error ||
    parsed.message ||
    parsed.details?.replace(/^\d+\.\s*/gm, "").trim() ||
    "";

  if (success) {
    return (
      <div className="my-2 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 shadow-sm overflow-hidden dow-card-enter">
        <div className="flex items-start gap-3 p-4">
          <div className="relative flex items-center justify-center w-9 h-9 rounded-full bg-emerald-100 shrink-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sm text-emerald-800">
                Disconnect Successful
              </span>
              <span className="text-[10px] font-medium text-emerald-600 bg-emerald-100 px-2 py-0.5 rounded-full uppercase tracking-wide">
                {parsed.status}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              {parsed.ticket_id && (
                <div>
                  <span className="text-slate-400">Ticket</span>
                  <div className="font-medium text-slate-700">#{parsed.ticket_id}</div>
                </div>
              )}
              {parsed.request_id && (
                <div>
                  <span className="text-slate-400">Request ID</span>
                  <div className="font-medium text-slate-700">{parsed.request_id}</div>
                </div>
              )}
              {parsed.message && (
                <div className="col-span-2">
                  <span className="text-slate-400">Message</span>
                  <div className="font-medium text-slate-700">{parsed.message}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Error / failure state
  return (
    <div className="my-2 rounded-xl border border-red-200 bg-gradient-to-r from-red-50 to-orange-50 shadow-sm overflow-hidden dow-card-enter">
      <div className="flex items-start gap-3 p-4">
        <div className="relative flex items-center justify-center w-9 h-9 rounded-full bg-red-100 shrink-0">
          <XCircle className="w-5 h-5 text-red-600" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-sm text-red-800">
              Disconnect Failed
            </span>
            <span className="text-[10px] font-medium text-red-600 bg-red-100 px-2 py-0.5 rounded-full uppercase tracking-wide">
              {parsed.status}
            </span>
          </div>

          {/* Error details */}
          {errorMessage && (
            <div className="mt-2 flex items-start gap-2 p-2 rounded-lg bg-red-50/80 border border-red-100">
              <AlertTriangle className="w-3.5 h-3.5 text-red-500 mt-0.5 shrink-0" />
              <p className="text-xs text-red-700 leading-relaxed">{errorMessage}</p>
            </div>
          )}

          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            {parsed.ticket_id && (
              <div>
                <span className="text-slate-400">Ticket</span>
                <div className="font-medium text-slate-700">#{parsed.ticket_id}</div>
              </div>
            )}
            {parsed.ubi_id && (
              <div>
                <span className="text-slate-400">UBI ID</span>
                <div className="font-medium text-slate-700">{parsed.ubi_id}</div>
              </div>
            )}
            {parsed.debug_info?.failed_node && (
              <div>
                <span className="text-slate-400">Failed Node</span>
                <div className="font-medium text-slate-700">{parsed.debug_info.failed_node}</div>
              </div>
            )}
            {parsed.debug_info?.error_type && (
              <div>
                <span className="text-slate-400">Error Type</span>
                <div className="font-medium text-slate-700">{parsed.debug_info.error_type}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
