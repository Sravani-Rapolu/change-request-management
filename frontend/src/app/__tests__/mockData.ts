/**
 * Shared mock data for unit tests.
 * Provides realistic DisconnectOrder objects to exercise code paths
 * that only run when data is present.
 */

const TODAY = new Date().toISOString().slice(0, 10);

export const mockApprovalOrder = {
  id: "TKT-001",
  orderNumber: "ORD-001",
  customerId: "CUST-001",
  customerName: "Acme Corp",
  circuitId: "CKT-001",
  circuit_type: "DS1" as const,
  status: "pending_approval" as const,
  ticket_status: "awaiting_approval" as const,
  priority: "high" as const,
  assignedTeam: "order-entry",
  createdAt: TODAY,
  updatedAt: TODAY,
  updated_at: TODAY,
  completedAt: null,
  location: "New York, NY",
  notes: "Pending approval from manager",
  validations: [],
};

export const mockExceptionOrder = {
  id: "TKT-002",
  orderNumber: "ORD-002",
  customerId: "CUST-002",
  customerName: "Beta Inc",
  circuitId: "CKT-002",
  circuit_type: "Ethernet" as const,
  status: "exception" as const,
  ticket_status: "exception" as const,
  priority: "critical" as const,
  assignedTeam: "design",
  createdAt: TODAY,
  updatedAt: TODAY,
  updated_at: TODAY,
  completedAt: null,
  location: "Los Angeles, CA",
  notes: "Validation failed",
  validations: [],
};

export const mockCompletedOrder = {
  id: "TKT-003",
  orderNumber: "ORD-003",
  customerId: "CUST-003",
  customerName: "Gamma Ltd",
  circuitId: "CKT-003",
  circuit_type: "MPLS" as const,
  status: "completed" as const,
  ticket_status: "completed" as const,
  priority: "medium" as const,
  assignedTeam: "transport",
  createdAt: TODAY,
  updatedAt: TODAY,
  updated_at: TODAY,
  completedAt: TODAY,
  location: "Chicago, IL",
  notes: "Successfully disconnected",
  validations: [],
};

export const mockTicketDetails = {
  id: "TKT-001",
  orderNumber: "ORD-001",
  ticket_status: "awaiting_approval",
  validations: [],
  steps: [],
};

export const mockStatusCounts = {
  totalOrders: 3,
  pendingApproval: 1,
  exception: 1,
  completed: 1,
  validationNotTriggered: 0,
  avgProcessingTime: 2.5,
  completionRate: 33.3,
  exceptionRate: 33.3,
  in_progress: 0,
  awaiting_approval: 1,
  ready_to_execute: 0,
  disconnect_in_progress: 0,
};

export const mockActivityData = [
  {
    id: "ACT-001",
    type: "approval",
    message: "Order TKT-001 approved",
    timestamp: TODAY,
    orderId: "TKT-001",
  },
];
