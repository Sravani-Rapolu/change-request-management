import type { OrderStatus } from "@disconnect/types";

export type StatusSeverity = "success" | "warning" | "error" | "in_progress" | "neutral";

interface StatusRule {
  canonical: string;
  label: string;
  aliases: string[];
  terminal: boolean;
  failure: boolean;
  success: boolean;
  severity: StatusSeverity;
}

const STATUS_RULES: StatusRule[] = [
  { canonical: "pending_validation", label: "Pending Validation", aliases: ["pending validation"], terminal: false, failure: false, success: false, severity: "neutral" },
  { canonical: "validating", label: "Validating", aliases: ["running_validation"], terminal: false, failure: false, success: false, severity: "in_progress" },
  { canonical: "hold", label: "Hold", aliases: ["on_hold", "on hold"], terminal: false, failure: false, success: false, severity: "warning" },
  { canonical: "pending_approval", label: "Pending Approval", aliases: [], terminal: false, failure: false, success: false, severity: "warning" },
  { canonical: "awaiting_approval", label: "Awaiting Approval", aliases: [], terminal: false, failure: false, success: false, severity: "warning" },
  { canonical: "approved", label: "Approved", aliases: [], terminal: true, failure: false, success: true, severity: "success" },
  { canonical: "in_progress", label: "In Progress", aliases: ["running", "processing"], terminal: false, failure: false, success: false, severity: "in_progress" },
  { canonical: "completed", label: "Completed", aliases: ["done", "complete"], terminal: true, failure: false, success: true, severity: "success" },
  { canonical: "success", label: "Success", aliases: ["succeeded"], terminal: true, failure: false, success: true, severity: "success" },
  { canonical: "passed", label: "Passed", aliases: ["pass"], terminal: true, failure: false, success: true, severity: "success" },
  { canonical: "skipped", label: "Skipped", aliases: [], terminal: true, failure: false, success: false, severity: "neutral" },
  { canonical: "exception", label: "Exception", aliases: [], terminal: true, failure: true, success: false, severity: "error" },
  { canonical: "disconnect_exception", label: "Disconnect Exception", aliases: [], terminal: true, failure: true, success: false, severity: "error" },
  { canonical: "rejected", label: "Rejected", aliases: [], terminal: true, failure: true, success: false, severity: "error" },
  { canonical: "failed", label: "Failed", aliases: ["failure", "fail"], terminal: true, failure: true, success: false, severity: "error" },
  { canonical: "error", label: "Error", aliases: [], terminal: true, failure: true, success: false, severity: "error" },
  { canonical: "disconnect_pending", label: "Disconnect Pending", aliases: [], terminal: false, failure: false, success: false, severity: "warning" },
  { canonical: "waiting", label: "Waiting", aliases: [], terminal: false, failure: false, success: false, severity: "neutral" },
  { canonical: "unknown", label: "Unknown", aliases: [], terminal: false, failure: false, success: false, severity: "neutral" },
];

const ORDER_STATUS_SET: Set<OrderStatus> = new Set<OrderStatus>([
  "pending_validation",
  "validating",
  "hold",
  "pending_approval",
  "approved",
  "in_progress",
  "completed",
  "exception",
  "rejected",
  "awaiting_approval",
  "disconnect_exception",
  "disconnect_pending",
]);

const RULE_BY_CANONICAL = new Map<string, StatusRule>();
for (const rule of STATUS_RULES) {
  RULE_BY_CANONICAL.set(rule.canonical, rule);
}

const ALIAS_TO_CANONICAL = new Map<string, string>();
for (const rule of STATUS_RULES) {
  ALIAS_TO_CANONICAL.set(rule.canonical, rule.canonical);
  for (const alias of rule.aliases) {
    ALIAS_TO_CANONICAL.set(alias, rule.canonical);
  }
}

function toLookupKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function toTitleCase(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export function normalizeStatus(raw: unknown): string {
  const value = String(raw ?? "").trim();
  if (!value) return "unknown";

  const key = toLookupKey(value);
  return ALIAS_TO_CANONICAL.get(key) ?? key;
}

export function getStatusRule(raw: unknown): StatusRule {
  const canonical = normalizeStatus(raw);
  return (
    RULE_BY_CANONICAL.get(canonical) ?? {
      canonical,
      label: toTitleCase(canonical),
      aliases: [],
      terminal: false,
      failure: false,
      success: false,
      severity: "neutral",
    }
  );
}

export function getStatusLabel(raw: unknown, fallback = "Unknown"): string {
  if (raw == null || String(raw).trim() === "") return fallback;
  return getStatusRule(raw).label;
}

export function isTerminalStatus(raw: unknown): boolean {
  return getStatusRule(raw).terminal;
}

export function isFailureStatus(raw: unknown): boolean {
  const rule = getStatusRule(raw);
  if (rule.failure) return true;

  const canonical = rule.canonical;
  return canonical.includes("fail") || canonical.includes("error") || canonical.includes("exception") || canonical.includes("reject");
}

export function isSuccessStatus(raw: unknown): boolean {
  const rule = getStatusRule(raw);
  if (rule.success) return true;
  return ["completed", "success", "passed", "approved"].includes(rule.canonical);
}

export function asOrderStatus(raw: unknown): OrderStatus | undefined {
  const canonical = normalizeStatus(raw);
  if (ORDER_STATUS_SET.has(canonical as OrderStatus)) {
    return canonical as OrderStatus;
  }
  return undefined;
}
