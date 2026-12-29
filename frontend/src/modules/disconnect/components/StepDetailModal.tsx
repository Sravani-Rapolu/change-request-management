"use client";

import React from 'react';
import {
  X, CheckCircle2, XCircle, Clock, AlertTriangle, Package,
  Calendar, HardDrive, Database, FlaskConical, Zap, User,
  FileText, AlertOctagon, Info,
} from 'lucide-react';
import { getStatusLabel, isFailureStatus, isSuccessStatus, normalizeStatus } from '@disconnect/utils/statusRules';

export interface StepDetailData {
  id: string;
  label: string;
  status: string;
  timestamp?: string;
  data?: Record<string, unknown>;
}

interface StepDetailModalProps {
  step: StepDetailData | null;
  onClose: () => void;
}

// ── Status configuration ──

const getStatusConfig = (status: string) => {
  const normalized = normalizeStatus(status);
  if (isSuccessStatus(normalized)) {
      return { icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200', badge: 'bg-emerald-100 text-emerald-700' };
  }
  if (isFailureStatus(normalized)) {
      return { icon: XCircle, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', badge: 'bg-red-100 text-red-700' };
  }
  if (["processing", "in_progress", "validating"].includes(normalized)) {
      return { icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200', badge: 'bg-amber-100 text-amber-700' };
  }
  if (normalized === 'unknown') {
      return { icon: AlertTriangle, color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-200', badge: 'bg-yellow-100 text-yellow-700' };
  }
  return { icon: Package, color: 'text-slate-500', bg: 'bg-slate-50', border: 'border-slate-200', badge: 'bg-slate-100 text-slate-600' };
};

/**
 * Pick a header icon based on keywords in the step id and/or label.
 * Fully dynamic — no hardcoded step-id map. New backend steps automatically
 * receive a sensible icon.
 */
function getStepIcon(stepId: string, label: string): React.ElementType {
  const text = `${stepId} ${label}`.toLowerCase();
  const has = (kw: string) => text.includes(kw);
  // Word-boundary check: avoids 'date' matching inside 'validate'
  const hasWord = (kw: string) => text.split(/[\s_-]+/).includes(kw);

  if (has('ops') || has('orion') || has('ticket') || has('fetch')) return Package;
  // Specific system checks BEFORE the generic date check
  if (has('casper') || has('circuit')) return HardDrive;
  if (has('core') || has('database') || has('db')) return Database;
  if (has('lims') || has('lab') || has('inventory')) return FlaskConical;
  if (has('eflow') || has('flow')) return Zap;
  if (has('fusion') || has('customer') || has('account')) return User;
  // Use word-boundary match for 'date' so 'validate' doesn't trigger Calendar
  if (hasWord('date') || hasWord('dates') || has('bsd') || has('commit') || has('schedule')) return Calendar;
  if (has('error') || has('exception')) return AlertOctagon;
  return Package;
}

// ── Helper: format a field label ──

const formatFieldLabel = (key: string): string =>
  key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

// ── Helper: safe string extraction ──

function str(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  return String(value);
}

// ── Section card component ──

function Section({ title, icon: Icon, children }: { title: string; icon?: React.ElementType; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {Icon && <Icon className="w-4 h-4 text-slate-500" />}
        <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{title}</h4>
      </div>
      <div className="bg-slate-50 rounded-lg p-4 space-y-2">{children}</div>
    </div>
  );
}

// ── Key-value row ──

function Row({ label, value, highlight }: { label: string; value: string; highlight?: 'pass' | 'fail' | 'none' }) {
  if (!value) return null;
  const valueClass =
    highlight === 'pass' ? 'text-emerald-600 font-semibold'
      : highlight === 'fail' ? 'text-red-600 font-semibold'
        : 'text-slate-800';
  return (
    <div className="flex justify-between items-start gap-4 py-1">
      <span className="text-sm text-slate-500 shrink-0">{label}</span>
      <span className={`text-sm text-right break-all ${valueClass}`}>{value}</span>
    </div>
  );
}

// ── Status badge helper ──

function statusHighlight(val: string): 'pass' | 'fail' | 'none' {
  if (isSuccessStatus(val)) return 'pass';
  if (isFailureStatus(val)) return 'fail';
  return 'none';
}

/**
 * Split a data payload into buckets so the modal groups related fields
 * without hardcoding a per-system layout.
 *
 * Buckets:
 *   - primary:   scalar fields (status, reason, dates, ids…)
 *   - errors:    validation_errors array (string[] or object[])
 *   - overall:   overall_validation_status / completion_status
 *   - nested:    object/array values shown as pretty JSON blocks
 */
type Buckets = {
  primary: Array<[string, unknown]>;
  overall: Array<[string, unknown]>;
  errors: unknown[] | null;
  nested: Array<[string, unknown]>;
  metadata: Array<[string, unknown]>;
  progress: Array<[string, unknown]>;
};

const ERROR_KEYS = new Set(['validation_errors', 'errors', 'error_messages', 'disconnect_errors']);
const OVERALL_KEYS = new Set([
  'overall_validation_status',
  'completion_status',
  'overall_status',
]);
// Metadata keys that are shown collapsed/minimized (not primary business data)
const METADATA_KEYS = new Set([
  'tracing_headers', 'trace_headers', 'traceparent', 'tracestate',
  'span_id', 'trace_id', 'correlation_id',
]);
// Keys representing progress/node collections (rendered as grouped sub-sections)
const PROGRESS_KEYS = new Set([
  'nodes_progress', 'previous_nodes_progress', 'node_results',
]);

function isScalar(v: unknown): boolean {
  return v === null || typeof v !== 'object';
}

function bucketize(data: Record<string, unknown>): Buckets {
  const primary: Array<[string, unknown]> = [];
  const overall: Array<[string, unknown]> = [];
  const nested: Array<[string, unknown]> = [];
  const metadata: Array<[string, unknown]> = [];
  const progress: Array<[string, unknown]> = [];
  let errors: unknown[] | null = null;

  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined || value === '') continue;
    const kLower = key.toLowerCase();

    if (ERROR_KEYS.has(kLower) && Array.isArray(value) && value.length > 0) {
      errors = value as unknown[];
      continue;
    }
    if (OVERALL_KEYS.has(kLower)) {
      overall.push([key, value]);
      continue;
    }
    if (METADATA_KEYS.has(kLower)) {
      metadata.push([key, value]);
      continue;
    }
    if (PROGRESS_KEYS.has(kLower) && typeof value === 'object' && !Array.isArray(value)) {
      progress.push([key, value]);
      continue;
    }
    if (isScalar(value)) {
      primary.push([key, value]);
    } else if (Array.isArray(value)) {
      // Arrays that aren't errors — show as nested
      nested.push([key, value]);
    } else {
      // Objects: check if they're flat (all scalar values) → promote to primary section
      const obj = value as Record<string, unknown>;
      const entries = Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== '');
      const allScalar = entries.every(([, v]) => isScalar(v));
      if (allScalar && entries.length <= 8) {
        // Promote flat object fields into primary with prefixed key
        for (const [subKey, subVal] of entries) {
          primary.push([subKey, subVal]);
        }
      } else {
        nested.push([key, value]);
      }
    }
  }

  return { primary, overall, errors, nested, metadata, progress };
}

function toDisplayString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

// ── Progress section: renders nodes_progress as per-node cards ──

function ProgressSection({ title, data }: { title: string; data: Record<string, unknown> }) {
  const entries = Object.entries(data).filter(([, v]) => v !== null && v !== undefined);
  if (entries.length === 0) return null;

  return (
    <Section title={title} icon={Database}>
      <div className="space-y-3">
        {entries.map(([nodeKey, nodeValue]) => {
          const node = (typeof nodeValue === 'object' && nodeValue !== null) ? nodeValue as Record<string, unknown> : {};
          const nodeStatus = str(node.status);
          const highlight = nodeStatus ? statusHighlight(nodeStatus) : 'none';
          const statusColor = highlight === 'pass' ? 'border-emerald-200 bg-emerald-50/50'
            : highlight === 'fail' ? 'border-red-200 bg-red-50/50'
              : 'border-slate-200 bg-slate-50/50';

          // Extract scalar fields from node
          const scalarFields = Object.entries(node)
            .filter(([, v]) => isScalar(v) && v !== null && v !== undefined && v !== '')
            .filter(([k]) => k !== 'data'); // 'data' sub-object handled separately
          const nestedData = node.data as Record<string, unknown> | undefined;
          const nestedFields = nestedData && typeof nestedData === 'object'
            ? Object.entries(nestedData).filter(([, v]) => v !== null && v !== undefined && v !== '')
            : [];

          return (
            <div key={nodeKey} className={`border rounded-lg p-3 ${statusColor}`}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-semibold text-slate-700">{formatFieldLabel(nodeKey)}</span>
                {nodeStatus && (
                  <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${highlight === 'pass' ? 'bg-emerald-100 text-emerald-700' : highlight === 'fail' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>
                    {nodeStatus.toUpperCase()}
                  </span>
                )}
              </div>
              {scalarFields.filter(([k]) => k !== 'status').map(([k, v]) => (
                <Row key={k} label={formatFieldLabel(k)} value={toDisplayString(v)} highlight={k.includes('status') ? statusHighlight(String(v)) : 'none'} />
              ))}
              {nestedFields.map(([k, v]) => (
                <Row key={k} label={formatFieldLabel(k)} value={isScalar(v) ? toDisplayString(v) : JSON.stringify(v)} highlight={k.includes('error') ? 'fail' : 'none'} />
              ))}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

// ── Nested section: renders objects/arrays in a readable format ──

function NestedSection({ title, value }: { title: string; value: unknown }) {
  // Array of scalars
  if (Array.isArray(value)) {
    const items = value.filter(v => v !== null && v !== undefined && v !== '');
    if (items.length === 0) return null;
    const allScalar = items.every(v => isScalar(v));
    if (allScalar) {
      return (
        <Section title={title} icon={FileText}>
          <div className="flex flex-wrap gap-2">
            {items.map((item, i) => (
              <span key={i} className="px-2 py-1 text-xs font-medium rounded-md bg-slate-100 text-slate-700 break-all">
                {String(item)}
              </span>
            ))}
          </div>
        </Section>
      );
    }
    // Array of objects
    return (
      <Section title={title} icon={FileText}>
        <div className="space-y-2">
          {items.map((item, i) => {
            if (typeof item === 'object' && item !== null) {
              const entries = Object.entries(item as Record<string, unknown>).filter(([, v]) => v !== null && v !== undefined && v !== '');
              return (
                <div key={i} className="border border-slate-200 rounded-md p-2 space-y-1">
                  {entries.map(([k, v]) => (
                    <Row key={k} label={formatFieldLabel(k)} value={isScalar(v) ? toDisplayString(v) : JSON.stringify(v)} />
                  ))}
                </div>
              );
            }
            return <div key={i} className="text-sm text-slate-700">{String(item)}</div>;
          })}
        </div>
      </Section>
    );
  }

  // Object with nested values
  if (typeof value === 'object' && value !== null) {
    const obj = value as Record<string, unknown>;
    const entries = Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== '');
    if (entries.length === 0) return null;
    const allScalar = entries.every(([, v]) => isScalar(v));
    if (allScalar) {
      return (
        <Section title={title} icon={FileText}>
          {entries.map(([k, v]) => (
            <Row key={k} label={formatFieldLabel(k)} value={toDisplayString(v)} highlight={k.includes('status') ? statusHighlight(String(v)) : 'none'} />
          ))}
        </Section>
      );
    }
    // Mixed: render scalars as rows, nested as JSON
    return (
      <Section title={title} icon={FileText}>
        {entries.map(([k, v]) => {
          if (isScalar(v)) {
            return <Row key={k} label={formatFieldLabel(k)} value={toDisplayString(v)} highlight={k.includes('status') ? statusHighlight(String(v)) : 'none'} />;
          }
          return (
            <div key={k} className="mt-2">
              <span className="text-xs text-slate-500 font-medium">{formatFieldLabel(k)}</span>
              <pre className="text-xs text-slate-700 font-mono whitespace-pre-wrap break-all mt-1 bg-white rounded p-2 border border-slate-200">
                {JSON.stringify(v, null, 2)}
              </pre>
            </div>
          );
        })}
      </Section>
    );
  }

  return null;
}

// ── Generic dynamic detail renderer ──
//
// Renders any step's data without prior knowledge of the schema. Fields are
// grouped into meaningful sections purely from key names; any additional
// fields the backend introduces are surfaced automatically.

function DynamicStepDetail({ data, label }: { data: Record<string, unknown>; label: string }) {
  const buckets = bucketize(data);
  const hasAny =
    buckets.primary.length > 0 ||
    buckets.overall.length > 0 ||
    (buckets.errors && buckets.errors.length > 0) ||
    buckets.nested.length > 0 ||
    buckets.progress.length > 0 ||
    buckets.metadata.length > 0;

  if (!hasAny) {
    return (
      <div className="text-center py-6">
        <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <p className="text-slate-500">No detailed data available for this step.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {buckets.primary.length > 0 && (
        <Section title={`${label} Details`} icon={Info}>
          {buckets.primary.map(([key, value]) => (
            <Row
              key={key}
              label={formatFieldLabel(key)}
              value={toDisplayString(value)}
              highlight={key.toLowerCase().includes('status') ? statusHighlight(String(value)) : 'none'}
            />
          ))}
        </Section>
      )}

      {buckets.overall.length > 0 && (
        <Section title="Overall Status" icon={CheckCircle2}>
          {buckets.overall.map(([key, value]) => (
            <Row
              key={key}
              label={formatFieldLabel(key)}
              value={toDisplayString(value)}
              highlight={statusHighlight(String(value))}
            />
          ))}
        </Section>
      )}

      {buckets.errors && buckets.errors.length > 0 && (
        <Section title="Disconnect Errors" icon={AlertOctagon}>
          <div className="space-y-1">
            {buckets.errors.map((err, i) => (
              <div key={i} className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                <XCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                <span className="text-sm text-red-700 break-all">
                  {typeof err === 'string' ? err : JSON.stringify(err)}
                </span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {buckets.progress.map(([key, value]) => (
        <ProgressSection key={key} title={formatFieldLabel(key)} data={value as Record<string, unknown>} />
      ))}

      {buckets.nested.map(([key, value]) => (
        <NestedSection key={key} title={formatFieldLabel(key)} value={value} />
      ))}

      {buckets.metadata.length > 0 && (
        <Section title="Tracing Headers" icon={FileText}>
          {buckets.metadata.map(([key, value]) => {
            if (isScalar(value)) {
              return <Row key={key} label={formatFieldLabel(key)} value={toDisplayString(value)} />;
            }
            const obj = value as Record<string, unknown>;
            return Object.entries(obj)
              .filter(([, v]) => v !== null && v !== undefined && v !== '')
              .map(([subKey, subVal]) => (
                <Row key={`${key}-${subKey}`} label={formatFieldLabel(subKey)} value={toDisplayString(subVal)} />
              ));
          })}
        </Section>
      )}
    </div>
  );
}

function StepContent({ step }: { step: StepDetailData }) {
  const data = step.data ?? {};
  if (Object.keys(data).length === 0) {
    return (
      <div className="text-center py-8">
        <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
        <p className="text-slate-500">No detailed data available for this step yet.</p>
        {step.status === 'processing' && (
          <p className="text-xs text-amber-500 mt-2">Validation is in progress. Details will appear once complete.</p>
        )}
      </div>
    );
  }
  return <DynamicStepDetail data={data} label={step.label} />;
}

// ── Main modal ──

export default function StepDetailModal({ step, onClose }: StepDetailModalProps) {
  if (!step) return null;

  const stepData = step.data ?? {};
  const vr = str(stepData.validation_result ?? stepData.status ?? '').toLowerCase();

  // Determine display status
  let displayStatus = step.status;
  if (step.status === 'completed') {
    displayStatus = vr.includes('fail') ? 'Failed' : 'Passed';
  } else if (step.status === 'failed') {
    displayStatus = 'Failed';
  } else {
    displayStatus = getStatusLabel(step.status, 'Unknown');
  }

  const visualStatus = (step.status === 'completed' && vr.includes('fail')) ? 'failed' : step.status;
  const statusConfig = getStatusConfig(visualStatus);
  const StatusIcon = statusConfig.icon;
  const StepIcon = getStepIcon(step.id, step.label);
  const modalTitle = `${step.label} Details`;

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full max-w-2xl bg-white rounded-xl shadow-xl mx-4 max-h-[85vh] overflow-hidden z-10">
        {/* Header */}
        <div className={`px-6 py-4 border-b ${statusConfig.border} ${statusConfig.bg}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${statusConfig.bg} border ${statusConfig.border}`}>
                <StepIcon className={`w-5 h-5 ${statusConfig.color}`} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">{modalTitle}</h2>
                <div className="flex items-center gap-2 mt-0.5">
                  <StatusIcon className={`w-4 h-4 ${statusConfig.color}`} />
                  <span className={`text-sm font-medium ${statusConfig.badge} px-2 py-0.5 rounded-full`}>
                    {displayStatus}
                  </span>
                </div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-white/60 rounded-lg transition-colors"
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>
          </div>
          {step.timestamp && (
            <p className="text-xs text-slate-500 mt-2">
              Last updated: {new Date(step.timestamp).toLocaleString()}
            </p>
          )}
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[60vh]">
          <StepContent step={step} />
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="text-xs text-slate-400">
            Step: {step.id.toUpperCase()}
            {str(stepData.request_id) && ` · Ticket: ${str(stepData.request_id)}`}
            {str(stepData.validation_run_id) && ` · Run: ${str(stepData.validation_run_id).substring(0, 8)}...`}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium bg-slate-600 hover:bg-slate-700 text-white rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

