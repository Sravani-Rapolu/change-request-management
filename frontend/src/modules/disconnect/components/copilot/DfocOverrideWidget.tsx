"use client";

import React, { useState, useEffect } from "react";
import { CheckCircle2, XCircle, ShieldCheck, Loader2 } from "lucide-react";
import "./DfocOverrideWidget.css";

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Types
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

interface DfocResult {
  status: string;
  ticket_id?: string;
  message?: string;
  error?: string;
  details?: string;
  core_node_status_before?: string;
  action_taken?: string;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Helpers
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function parseDfocResult(raw: any): DfocResult | null {
  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    // Handle backend response format {"success": true/false} alongside
    // structured responses with an explicit "status" field.
    let status = data?.status || "UNKNOWN";
    if (status === "UNKNOWN" && data?.success !== undefined) {
      status = data.success ? "SUCCESS" : "FAILED";
    }
    return {
      status,
      ticket_id: data?.ticket_id || "",
      message: data?.message || "",
      error: data?.error || "",
      details: data?.details || "",
      core_node_status_before: data?.core_node_status_before || data?.core_node_status || "",
      action_taken: data?.action_taken || "",
    };
  } catch {
    return null;
  }
}

function isSuccess(status: string): boolean {
  const s = status.toUpperCase();
  return s === "SUCCESS" || s === "COMPLETED" || s === "OVERRIDDEN" || s === "UPDATED";
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  DfocOverrideProgress — Loading state while DFOC override is in progress
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function DfocOverrideProgress({ ticketId }: { ticketId?: string }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const seconds = elapsed % 60;
  const minutes = Math.floor(elapsed / 60);
  const timeStr =
    minutes > 0
      ? `${minutes}m ${seconds.toString().padStart(2, "0")}s`
      : `${seconds}s`;

  return (
    <div className="my-2 rounded-xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-indigo-50 shadow-sm overflow-hidden">
      {/* Animated indeterminate progress bar */}
      <div className="h-1.5 w-full bg-sky-100 overflow-hidden">
        <div className="h-full rounded-full dfoc-progress-bar dfoc-progress-indeterminate" />
      </div>

      <div className="flex items-start gap-3 p-4">
        {/* Pulsing orb */}
        <div className="relative mt-0.5 flex items-center justify-center w-9 h-9 shrink-0">
          <span className="absolute inset-0 rounded-full bg-sky-400/20 dfoc-ping-ring" />
          <span className="absolute inset-1 rounded-full bg-sky-400/30 dfoc-ping-ring-delayed" />
          <ShieldCheck className="relative w-5 h-5 text-sky-600" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-sm text-slate-800">
              DFOC Override{ticketId ? ` — Ticket #${ticketId}` : ""}
            </span>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {timeStr}
            </span>
          </div>

          <p className="mt-1 text-xs text-slate-500 dfoc-phase-text">
            Updating DFOC information in CORE system…
          </p>

          {/* Step indicators */}
          <div className="flex items-center gap-2 mt-2">
            <Loader2 className="w-3.5 h-3.5 text-sky-500 animate-spin" />
            <span className="text-xs text-sky-600">Processing override request</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  DfocOverrideResultCard — shown when override completes (success or failure)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function DfocOverrideResultCard({ result }: { result: any }) {
  const parsed = parseDfocResult(result);
  if (!parsed) return null;

  const success = isSuccess(parsed.status);

  if (success) {
    return (
      <div className="my-2 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 shadow-sm overflow-hidden dfoc-card-enter">
        <div className="flex items-start gap-3 p-4">
          <div className="relative flex items-center justify-center w-9 h-9 rounded-full bg-emerald-100 shrink-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sm text-emerald-800">
                DFOC Override Successful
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
              {parsed.core_node_status_before && (
                <div>
                  <span className="text-slate-400">Previous Status</span>
                  <div className="font-medium text-slate-700">{parsed.core_node_status_before}</div>
                </div>
              )}
              {parsed.action_taken && (
                <div className="col-span-2">
                  <span className="text-slate-400">Action</span>
                  <div className="font-medium text-slate-700">{parsed.action_taken}</div>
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

  // Error / failure card
  const errorMessage = parsed.error || parsed.message || parsed.details || "DFOC override failed";

  return (
    <div className="my-2 rounded-xl border border-red-200 bg-gradient-to-r from-red-50 to-orange-50 shadow-sm overflow-hidden dfoc-card-enter">
      <div className="flex items-start gap-3 p-4">
        <div className="relative flex items-center justify-center w-9 h-9 rounded-full bg-red-100 shrink-0 mt-0.5">
          <XCircle className="w-5 h-5 text-red-600" />
        </div>
        <div className="flex flex-col flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-sm text-red-800">
              DFOC Override Failed
            </span>
            <span className="text-[10px] font-medium text-red-600 bg-red-100 px-2 py-0.5 rounded-full uppercase tracking-wide">
              {parsed.status}
            </span>
          </div>
          <span className="mt-1 text-xs text-slate-600">
            {errorMessage}
          </span>
          {parsed.ticket_id && (
            <div className="flex gap-3 mt-1.5 text-[11px] text-slate-500">
              <span>Ticket: #{parsed.ticket_id}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
