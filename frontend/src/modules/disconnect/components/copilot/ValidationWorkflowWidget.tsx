import React, { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '@disconnect/store';
import { generateStepLabel } from '@disconnect/utils/pipelineStepMapping';
import { isFailureStatus, isSuccessStatus, normalizeStatus } from '@disconnect/utils/statusRules';
import './ValidationWorkflowWidget.css';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Types
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

type NodeStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'skipped' | 'unknown';

interface ValidationNodeDef {
  key: string;
  name: string;
  icon: string;
  color: string;
}


interface ParsedNode {
  name: string;
  icon: string;
  status: NodeStatus;
  statusLabel: string;
  color: string;
  details?: string;
}

interface ParsedResult {
  overallStatus: string;
  overallPassed: boolean;
  nodes: ParsedNode[];
  ticketId: string;
  serviceId: string;
  query: string;
  completionStatus: string;
  ticketDetails: Record<string, string>;
  errors: string[];
}

interface TicketSummary {
  ticketId: string;
  status: string;
  customerName: string;
  billingAccountNumber: string;
  customerNumber: string;
  workflowType: string;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Constants
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// VALIDATION_NODES are built dynamically from pipeline steps — no hardcoded list.
// A default icon and color are used for any step from the backend.
const DEFAULT_NODE_ICON = '🔷';
const DEFAULT_NODE_COLOR = '#6B7280';

const STATUS_CONFIG: Record<NodeStatus, { label: string; bg: string; text: string; border: string; icon: string }> = {
  completed: { label: 'PASSED', bg: '#ECFDF5', text: '#065F46', border: '#A7F3D0', icon: '✅' },
  failed:    { label: 'FAILED', bg: '#FEF2F2', text: '#991B1B', border: '#FECACA', icon: '❌' },
  in_progress: { label: 'IN PROGRESS', bg: '#EFF6FF', text: '#1E40AF', border: '#BFDBFE', icon: '🔄' },
  pending:   { label: 'PENDING', bg: '#F9FAFB', text: '#6B7280', border: '#E5E7EB', icon: '⏳' },
  skipped:   { label: 'SKIPPED', bg: '#FFFBEB', text: '#92400E', border: '#FDE68A', icon: '⏭️' },
  unknown:   { label: 'UNKNOWN', bg: '#F5F3FF', text: '#5B21B6', border: '#DDD6FE', icon: '❓' },
};



// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Parsers
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function mapStatusText(raw: string): NodeStatus {
  const normalized = normalizeStatus(raw);
  if (isSuccessStatus(normalized)) return 'completed';
  if (isFailureStatus(normalized)) return 'failed';
  if (["in_progress", "validating", "processing"].includes(normalized)) return 'in_progress';
  if (normalized === 'skipped') return 'skipped';
  if (normalized === 'unknown') return 'unknown';
  return 'pending';
}

/** Strip leading emoji / non-word characters from a status string */
function stripEmoji(s: string): string {
  // Remove leading non-ASCII + non-word chars, then trim
  return s.replace(/^[^\w]+/, '').trim();
}

function parseWorkflowResult(text: string): ParsedResult {
  const nodes: ParsedNode[] = [];
  const ticketDetails: Record<string, string> = {};
  const errors: string[] = [];
  let m: RegExpExecArray | null;

  // ── Parse nodes by splitting into blocks separated by blank lines ──
  const blocks = text.split(/\n\n+/);
  for (const block of blocks) {
    const nodeMatch = block.match(/Node\s+(\d+):\s*(.+)/);
    const statusMatch = block.match(/Status:\s*(.+)/);

    if (nodeMatch && statusMatch) {
      const name = nodeMatch[2].trim();
      const rawStatus = statusMatch[1].trim();
      const cleanStatus = stripEmoji(rawStatus); // "❌ FAILED" → "FAILED"
      const status = mapStatusText(cleanStatus);

      nodes.push({
        name,
        icon: DEFAULT_NODE_ICON,
        status,
        statusLabel: cleanStatus,
        color: DEFAULT_NODE_COLOR,
      });
    }
  }

  // ── Fallback: if blocks parser didn't match, try line-by-line ──
  if (nodes.length === 0) {
    const lines = text.split('\n');
    let pendingName: string | null = null;
    for (const line of lines) {
      const nm = line.match(/Node\s+(\d+):\s*(.+)/);
      if (nm) {
        pendingName = nm[2].trim();
        continue;
      }
      const sm = line.match(/Status:\s*(.+)/);
      if (sm && pendingName !== null) {
        const clean = stripEmoji(sm[1].trim());
        const status = mapStatusText(clean);
        nodes.push({ name: pendingName, icon: DEFAULT_NODE_ICON, status, statusLabel: clean, color: DEFAULT_NODE_COLOR });
        pendingName = null;
      }
    }
  }

  // ── Final fallback: no nodes parsed — pipeline steps will be built dynamically ──

  // ── Parse overall status ──
  const overallMatch = text.match(/Overall Status:\s*(.+?)(?:\n|$)/i);
  const overallRaw = overallMatch ? stripEmoji(overallMatch[1].trim()) : 'UNKNOWN';
  const overallPassed = /PASSED|SUCCESS/i.test(overallRaw);

  // ── Parse ticket details: "• key: value" ──
  const detailRegex = /•\s*(.+?):\s*(.+?)(?:\n|$)/g;
  while ((m = detailRegex.exec(text)) !== null) {
    ticketDetails[m[1].trim()] = m[2].trim();
  }

  // ── Parse errors ──
  const errorSection = text.match(/VALIDATION ERRORS:\s*\n([\s\S]*?)$/i);
  if (errorSection) {
    const lines = errorSection[1].match(/\d+\.\s*.+/g);
    if (lines) {
      errors.push(...lines.map(l => l.replace(/^\d+\.\s*/, '').trim()));
    }
  }

  return {
    overallStatus: overallRaw,
    overallPassed,
    nodes,
    ticketId: ticketDetails['query']?.match(/\d+/)?.[0] || ticketDetails['ticket_id'] || '',
    serviceId: ticketDetails['service_id'] || '',
    query: ticketDetails['query'] || '',
    completionStatus: ticketDetails['completion_status'] || '',
    ticketDetails,
    errors,
  };
}

function parseCheckStatusResult(raw: string): TicketSummary | null {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;

    // New simplified format: { ticket_status, queue_name }
    // Old detailed format: { Status, details: { ticket_id, ticket_status, validation_data: { validation_runs: [...] } } }
    const details = data?.details || data;
    const runs = details?.validation_data?.validation_runs || [];
    const latestRun = runs.length > 0 ? runs[runs.length - 1] : null;
    const latestRunWithTicketData = [...runs].reverse().find((run: any) => {
      const retrieveTicketData = run?.nodes_progress?.retrieve_ticket?.data;
      return retrieveTicketData && Object.keys(retrieveTicketData).length > 0;
    }) || latestRun;
    const ticketData = latestRunWithTicketData?.nodes_progress?.retrieve_ticket?.data || {};

    // Determine status from either format
    const status = data?.ticket_status || details?.ticket_status || data?.Status || 'unknown';
    const queueName = data?.queue_name || details?.queue_name || details?.validation_workflow_type || '';

    // If we have rich data from validation_runs, show it; otherwise only show what's available
    const hasRichData = Object.keys(ticketData).length > 0;

    return {
      ticketId: details?.ticket_id || details?.id || data?.ticket_id || '',
      status,
      customerName: hasRichData ? (ticketData?.customer_name || 'N/A') : '',
      billingAccountNumber: hasRichData ? (ticketData?.billing_account_number || 'N/A') : '',
      customerNumber: hasRichData ? (ticketData?.customer_number || 'N/A') : '',
      workflowType: queueName || (hasRichData ? 'N/A' : ''),
    };
  } catch {
    return null;
  }
}
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  Sub-components
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function Spinner({ size = 16, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none"
      style={{ animation: 'vww-spin 1s linear infinite', flexShrink: 0 }}
    >
      <circle cx="12" cy="12" r="10" stroke={color} strokeWidth="3" opacity="0.25" />
      <path d="M12 2a10 10 0 019.95 9" stroke={color} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}


function DotLoader() {
  return (
    <span className="vww-dot-loader">
      {[0, 1, 2].map(i => (
        <span
          key={i}
          className="vww-dot"
          style={{ animationDelay: `${i * 0.16}s` }}
        />
      ))}
    </span>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  CheckStatus — Progress (during execution)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function CheckStatusProgress() {
  return (
    <div className="vww-card">
      <div className="vww-cs-header">
        <Spinner size={18} color="#fff" />
        <span className="vww-cs-header-text">
          Fetching Ticket Details
        </span>
        <DotLoader />
      </div>
      <div className="vww-cs-shimmer" />
      <div className="vww-cs-footer">
        <span className="vww-cs-footer-icon">📋</span>
        <span className="vww-cs-footer-text">
          Check Status Tool Call In Progress...
        </span>
      </div>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  CheckStatus — Result Card
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function CheckStatusCard({ result }: { result: any }) {
  const summary = useMemo(() => parseCheckStatusResult(result), [result]);

  if (!summary) return null;

  // Collect only fields that have actual values (not empty strings)
  const detailFields = [
    { label: 'Customer Name', value: summary.customerName },
    { label: 'Billing Account Number', value: summary.billingAccountNumber },
    { label: 'Workflow Type', value: summary.workflowType },
    { label: 'Customer Number', value: summary.customerNumber },
  ].filter(f => f.value && f.value !== '');

  return (
    <div className="vww-card">
      <div className="vww-csr-header">
        <div className="vww-csr-header-left">
          <span className="vww-csr-header-icon">📋</span>
          <span className="vww-csr-header-title">
            {summary.ticketId ? `Ticket #${summary.ticketId}` : 'Ticket Status'}
          </span>
        </div>
        <span className="vww-csr-status-badge">
          {summary.status}
        </span>
      </div>
      {detailFields.length > 0 && (
        <div className="vww-csr-body">
          <div className="vww-csr-grid">
            {detailFields.map(f => (
              <div key={f.label}>
                <span className="vww-csr-label">{f.label}</span>
                <div className="vww-csr-value">{f.value}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  RunWorkflow — Animated Validation Progress (during execution)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function ValidationProgress() {
  const [activeStep, setActiveStep] = useState(0);
  // Track visited steps: these show as "waiting" (in_progress style)
  // During animation we don't know actual results, so visited = in_progress
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set());
  const validatingTicketId = useAppStore((s) => s.validatingTicketId);

  // Build nodes dynamically from the store's pipeline steps
  const toolPipelines = useAppStore((s) => s.toolPipelines);
  const dynamicNodes: ValidationNodeDef[] = useMemo(() => {
    const pipeline = toolPipelines.find((p) => p.toolName.startsWith('agent_validation'));
    if (pipeline && pipeline.steps.length > 0) {
      return pipeline.steps.map((step) => ({
        key: step.id,
        name: step.label || generateStepLabel(step.id),
        icon: DEFAULT_NODE_ICON,
        color: DEFAULT_NODE_COLOR,
      }));
    }
    // Fallback: single placeholder node
    return [{ key: 'validation', name: 'Validation', icon: DEFAULT_NODE_ICON, color: DEFAULT_NODE_COLOR }];
  }, [toolPipelines]);

  useEffect(() => {
    // Use timeout instead of interval to prevent storage issues
    const timer = setTimeout(() => {
      setActiveStep(prev => {
        if (prev + 1 >= dynamicNodes.length) {
          // Reset cycle
          setVisitedSteps(new Set());
          return 0;
        }
        setVisitedSteps(s => {
          const n = new Set(s);
          n.add(prev);
          return n;
        });
        return prev + 1;
      });
    }, 2200);
    return () => clearInterval(timer);
  }, [dynamicNodes.length]);

  const progressPct = Math.round(((visitedSteps.size + 0.5) / dynamicNodes.length) * 100);

  return (
    <div className="vww-card vww-card--progress">
      {/* Header */}
      <div className="vww-vp-header">
        <div className="vww-vp-header-row">
          <Spinner size={20} color="#fff" />
          <span className="vww-vp-header-title">
            Running Validation Agent{validatingTicketId ? ` — Ticket #${validatingTicketId}` : ''}
          </span>
        </div>
        <div className="vww-vp-header-subtitle">
          Executing validation checks across all systems...
        </div>
      </div>

      {/* Progress bar */}
      <div className="vww-vp-progress-bar">
        <div className="vww-vp-progress-fill" style={{ width: `${progressPct}%` }} />
        <div className="vww-vp-progress-stripe" />
      </div>

      {/* Steps */}
      <div className="vww-vp-steps">
        {dynamicNodes.map((node, i) => {
          const isActive = i === activeStep;
          const isVisited = visitedSteps.has(i);
          const isPending = !isActive && !isVisited;

          const stepClass = `vww-vp-step ${isActive ? 'vww-vp-step--active' : isVisited ? 'vww-vp-step--visited' : ''}`;
          const nameClass = `vww-vp-step-name ${isPending ? 'vww-vp-step-name--pending' : isActive ? 'vww-vp-step-name--active' : 'vww-vp-step-name--visited'}`;
          const indicatorClass = `vww-vp-step-indicator ${isActive ? '' : isVisited ? 'vww-vp-step-indicator--visited' : 'vww-vp-step-indicator--pending'}`;

          return (
            <div
              key={node.key}
              className={stepClass}
              style={{
                borderLeftColor: isActive ? node.color : undefined,
                animation: isActive ? 'vww-slideUp 0.3s ease' : undefined,
              }}
            >
              <div
                className={indicatorClass}
                style={isActive ? { background: node.color, border: 'none' } : undefined}
              >
                {isActive ? (
                  <Spinner size={14} color="#fff" />
                ) : isVisited ? (
                  <Spinner size={12} color="#3B82F6" />
                ) : (
                  <span className="vww-vp-step-num">{i + 1}</span>
                )}
              </div>

              <div className="vww-vp-step-label">
                <div className={nameClass}>
                  <span className="vww-vp-step-icon">{node.icon}</span>
                  {node.name}
                </div>
                {isActive && (
                  <div className="vww-vp-validating">
                    Validating<DotLoader />
                  </div>
                )}
              </div>

              <div className="vww-vp-status">
                {isActive && (
                  <span className="vww-vp-running">Running...</span>
                )}
                {isVisited && <StatusBadge status="in_progress" />}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div className="vww-vp-footer">
        <Spinner size={12} color="#9CA3AF" />
        Validating step {activeStep + 1} of {dynamicNodes.length} — Please wait...
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: NodeStatus }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span
      className="vww-status-badge"
      style={{ background: cfg.bg, color: cfg.text, border: `1px solid ${cfg.border}` }}
    >
      <span className="vww-status-badge-icon">{cfg.icon}</span>
      {cfg.label}
    </span>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  RunWorkflow — Beautiful Validation Result Card (on complete)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function ValidationResultCard({ result }: { result: any }) {

  const parsed = useMemo(() => {
    const text = typeof result === 'string' ? result : JSON.stringify(result);
    return parseWorkflowResult(text);
  }, [result]);

  const passedCount = parsed.nodes.filter(n => n.status === 'completed').length;
  const failedCount = parsed.nodes.filter(n => n.status === 'failed').length;

  const statusLabel = parsed.overallPassed ? 'Passed' : 'Failed';
  const badgeClass = parsed.overallPassed ? 'chi-badge -success' : 'chi-badge -danger';
  const dotColor = parsed.overallPassed ? '#048A15' : '#e5533d';
  const iconBg = parsed.overallPassed ? '#e6f9e8' : '#fdecea';
  const iconColor = parsed.overallPassed ? '#048A15' : '#e5533d';
  const iconName = parsed.overallPassed ? 'icon-circle-check' : 'icon-circle-warning';

  return (
    <div className="chi-card vww-card--result">

      {/* Header */}
      <div className="vww-vr-header">
        <div className="vww-vr-header-left">
          <span className="vww-vr-dot" style={{ background: dotColor }} />
          <strong>Validation {statusLabel}</strong>
        </div>
        <span className={badgeClass}>{statusLabel}</span>
      </div>

      {/* Icon + Summary */}
      <div className="vww-vr-icon-section">
        <div className="vww-vr-icon-circle" style={{ background: iconBg, color: iconColor, animation: 'vww-scaleIn 0.4s ease' }}>
          <i className={`chi-icon ${iconName} vww-vr-icon`} style={{ color: iconColor }} aria-hidden="true" />
        </div>
        <h3 className="-mb--1">Validation {statusLabel}</h3>
        <p className="-text--muted vww-vr-summary-text">
          {parsed.overallPassed
            ? 'All system validations completed successfully'
            : 'Issues require attention before proceeding'}
        </p>
        {parsed.ticketId && (
          <p className="-text--muted vww-vr-ticket-id">
            Ticket #{parsed.ticketId}{parsed.serviceId ? ` | ${parsed.serviceId}` : ''}
          </p>
        )}
      </div>

      {/* Summary Stats */}
      <div className="vww-vr-stats">
        <div className="vww-vr-stat vww-vr-stat--bordered">
          <div className="vww-vr-stat-value">{parsed.nodes.length}</div>
          <div className="vww-vr-stat-label">Total</div>
        </div>
        <div className="vww-vr-stat vww-vr-stat--bordered">
          <div className="vww-vr-stat-value vww-vr-stat-value--passed">{passedCount}</div>
          <div className="vww-vr-stat-label">Passed</div>
        </div>
        <div className="vww-vr-stat">
          <div className="vww-vr-stat-value vww-vr-stat-value--failed">{failedCount}</div>
          <div className="vww-vr-stat-label">Failed</div>
        </div>
      </div>

      {/* System Validation Results */}
      <div className="vww-vr-results">
        <h5 className="-mb--2">System Validation Results:</h5>
        {parsed.nodes.map((node, i) => {
          const isFailed = node.status === 'failed';
          const isPassed = node.status === 'completed';
          const alertClass = isFailed ? 'chi-alert -danger' : isPassed ? 'chi-alert -success' : 'chi-alert -muted';
          const nodeBadgeClass = isFailed ? 'chi-badge -danger' : isPassed ? 'chi-badge -success' : 'chi-badge';
          const nodeBadgeLabel = isFailed ? 'Failed' : isPassed ? 'Validated' : STATUS_CONFIG[node.status]?.label || node.statusLabel;

          const iconAnim = isFailed
            ? `vww-iconShake 0.5s ease ${i * 0.06 + 0.2}s both`
            : isPassed
              ? `vww-iconBounce 0.5s ease ${i * 0.06 + 0.2}s both`
              : `vww-iconFadeIn 0.4s ease ${i * 0.06 + 0.2}s both`;

          return (
            <div key={i} className={alertClass} style={{ marginBottom: i < parsed.nodes.length - 1 ? 8 : 0, animation: `vww-slideUp 0.3s ease ${i * 0.06}s both`, padding: '10px 12px' }}>
              <div className="vww-vr-node-row">
                <span><span className="vww-vr-node-icon" style={{ animation: iconAnim }}>{node.icon}</span> {node.name}</span>
                <span className={nodeBadgeClass}>{nodeBadgeLabel}</span>
              </div>
              {node.details && (
                <p className="-mt--1 -mb--0 vww-vr-node-detail">{node.details}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Errors */}
      {parsed.errors.length > 0 && (
        <div className="vww-vr-errors">
          <h5 className="-mb--2">
            <i className="chi-icon icon-warning -mr--1 vww-vr-errors-icon" aria-hidden="true" />
            Validation Errors:
          </h5>
          <ol className="-ml--4 vww-vr-errors-list">
            {parsed.errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Ticket Details */}
      {Object.keys(parsed.ticketDetails).length > 0 && (
        <div className="vww-vr-details">
          <h5 className="-mb--2">
            <i className="chi-icon icon-file -mr--1" aria-hidden="true" />
            Ticket Details:
          </h5>
          <div className="vww-vr-details-grid">
            {Object.entries(parsed.ticketDetails)
              .filter(([k]) => !['query', 'request_id'].includes(k) && k !== 'completion_status')
              .slice(0, 8)
              .map(([k, v]) => (
                <div key={k}>
                  <span className="vww-vr-details-key">{k.replace(/_/g, ' ')}:</span>{' '}
                  <span className="vww-vr-details-val">{v}</span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className={`vww-vr-footer ${parsed.overallPassed ? 'vww-vr-footer--passed' : 'vww-vr-footer--failed'}`}>
        <span>{parsed.overallPassed ? '✅' : '❌'} Overall: {parsed.overallStatus}</span>
        {parsed.completionStatus && (
          <span className="vww-vr-footer-status">{parsed.completionStatus}</span>
        )}
      </div>
    </div>
  );
}
