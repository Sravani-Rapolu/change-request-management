// ============================================================================
// Disconnect Operations - Core Type Definitions
// ============================================================================

// --- Roles & RBAC ---
export type UserRole = "order-entry" | "design" | "asr" | "transport" | "ip" | "admin";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  team: string;
  avatar?: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  "order-entry": "Order Entry",
  design: "Design",
  asr: "ASR",
  transport: "Transport",
  ip: "IP",
  admin: "Admin",
};

// A user that a ticket can be assigned to (populated for the admin-only assignment dropdown)
export interface AssignableUser {
  id: string;
  name: string;
  email?: string;
}

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  "order-entry": ["view_orders", "create_order", "submit_order"],
  design: ["view_orders", "validate_design", "approve_design"],
  asr: ["view_orders", "validate_asr", "approve_asr"],
  transport: ["view_orders", "validate_transport", "execute_disconnect"],
  ip: ["view_orders", "validate_ip", "execute_ip_disconnect"],
  admin: ["view_orders", "create_order", "submit_order", "validate_design", "approve_design", "validate_asr", "approve_asr", "validate_transport", "execute_disconnect", "validate_ip", "execute_ip_disconnect", "manage_users", "view_analytics"],
};

// --- Order & Circuit Types ---
export type OrderStatus =
  | "pending_validation"
  | "validating"
  | "hold"
  | "pending_approval"
  | "approved"
  | "in_progress"
  | "completed"
  | "exception"
  | "rejected"
  | "awaiting_approval"
  | "disconnect_exception"
  | "disconnect_pending";

export type QueueType = "approval" | "exception" | "completed" | "validation_not_triggered";

export type CircuitType = "DS1" | "DS3" | "OCn" | "Ethernet" | "MPLS" | "IP_VPN" | "Dark_Fiber";

/** @deprecated Use `CircuitType` instead */
export type circuit_type = CircuitType;

export type SystemSource = string;

// Widened to allow any string (e.g. "Urgent", "Minor") since the API can return
// values beyond this known set; the literals remain for autocomplete/docs.
export type Priority = "critical" | "urgent" | "high" | "medium" | "minor" | "low" | (string & {});
// Widened to allow any string (e.g. "Urgent", "Minor") since the API can return
// severities beyond this known set; the literals remain for autocomplete/docs.
export type Severity = "critical" | "urgent" | "high" | "medium" | "minor" | "low" | "unknown" | (string & {});

export interface ValidationResult {
  system: SystemSource;
  status: "pass" | "fail" | "warning" | "pending";
  message: string;
  timestamp: string;
  details?: string;
  ticket_status?: OrderStatus; // Added to track status updates from validation results
}

// Raw ticket details from the API (getTicketDetails response)
export interface TicketValidationNode {
  status?: string;
  timestamp?: string;
  data?: Record<string, unknown>;
}

export interface DisconnectResults {
  status?: string;
  request_id?: string;
  message?: string;
  details?: string;
  ubi_id?: string;
  search_by?: string;
  error_type?: string;
  error_message?: string;
  ubi_number?: string;
  debug_info?: {
    ticket_id?: string;
    error_type?: string;
    failed_node?: string;
  };
}

export interface DisconnectDetailsInfo {
  run_id?: string;
  initiated_by?: string | null;
  batch_id?: string | null;
  agent?: string;
  disconnect_current_node?: string;
  disconnect_current_node_status?: string;
  status?: string;
  timestamp?: string;
  completed_at?: string;
  error_type?: string;
  error_message?: string;
  source_portal_id?: string;
  nodes_progress?: Record<string, TicketValidationNode>;
  disconnect_results?: DisconnectResults;
  completion_status?: string;
  validation_results?: Record<string, unknown>;
}

export interface TicketHistoryEntry {
  action_type?: string;
  action?: string;
  reason?: string;
  performed_by?: {
    name?: string;
    email?: string;
  } | string | null;
  performed_at?: string;
}

export interface TicketDetails {
  ticket_id?: string;
  validation_workflow_type?: string;
  source_portal_id?: string;
  ticket_status?: string;
  status_reason?: string;
  updated_at?: string;
  customer_name?: string;
  history?: TicketHistoryEntry[];
  last_validation_progress?: {
    run_id?: string;
    completed_at?: string;
    validation_status?: string;
    initiated_by?: string | null;
    validation_errors?: unknown[] | Record<string, unknown> | null;
  };
  last_validation_nodes_result?: Record<string, TicketValidationNode>;
  failed_at_nodes?: string[];
  disconnect_details?: DisconnectDetailsInfo;
}

export interface DisconnectOrder {
  id: string;
  ticket_id?: string;
  source_portal_id?: string;
  circuitId: string;
  circuit_type: CircuitType;
  customer_name: string;
  customerAccountId: string;
  orderDate: string;
  requestedDisconnectDate: string;
  updated_at: string;
  status: OrderStatus;
  ticket_status: OrderStatus;
  status_reason?: string;
  priority: Priority;
  severity: Severity;
  queue: QueueType;
  assignedTo?: string;
  assigned_to?: string;
  assignee_full_name?: string;
  assignedTeam?: UserRole;
  location: {
    aEnd: string;
    zEnd: string;
  };
  validations: ValidationResult[];
  notes: OrderNote[];
  systemReferences: {
    fusionId?: string;
    swiftId?: string;
    pipelineId?: string;
    eonId?: string;
  };
  createdBy: string;
  updatedAt: string;
  completedAt?: string;
  failed_at_nodes?: string[];
  // Raw ticket details from API — stored so the modal can render them
  ticketDetails?: TicketDetails;
}

export interface OrderNote {
  id: string;
  author: string;
  content: string;
  timestamp: string;
  type: "manual" | "system" | "ai";
}

// --- KPI Types ---
export interface KPIData {
  totalOrders: number;
  pendingApproval: number;
  exception: number;
  completed: number;
  validationNotTriggered: number;
  avgProcessingTime: number; // in hours
  completionRate: number; // percentage
  exceptionRate: number; // percentage
  in_progress: number;
  awaiting_approval: number;
  ready_to_execute: number;
  disconnect_in_progress: number;
}

export interface AnalyticKpiResponse {
    total_tickets: number;
    completed: number;
    awaiting_approval: number;
    exception: number;
    disconnect_exception: number;
    in_progress: number;
    completion_rate: number;
    exception_rate: number;
    avg_processing_time_minutes: number;
}

export interface TrendDataPoint {
  date: string;
  completed: number;
  exceptions: number;
  awaiting_approval: number;
}

export interface WorkloadStatusCounts {
  [status: string]: number;
}

export interface WorkloadDistribution {
  team: string;
  ticketCount: number;
  statusCounts: WorkloadStatusCounts;
}

// --- Activity Log ---
export interface ActivityLogEntry {
  id: string;
  orderId: string;
  action: string;
  performedBy: string;
  timestamp: string;
  details?: string;
}

// --- Chat / AI Validation ---
export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  metadata?: {
    orderId?: string;
    validationResults?: ValidationResult[];
    suggestedAction?: string;
  };
}
