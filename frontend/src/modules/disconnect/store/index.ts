import { create } from "zustand";
import { DisconnectOrder, User, UserRole, QueueType, TrendDataPoint, WorkloadDistribution, ActivityLogEntry, AnalyticKpiResponse } from "@disconnect/types";

// --- Pipeline Step types ---
export type PipelineStepStatus = "waiting" | "processing" | "completed" | "error" | "skipped" | "unknown" | "failed";

export interface PipelineStepState {
  id: string;
  label: string;
  status: PipelineStepStatus;
  data?: Record<string, unknown> | null;
  timestamp?: string | null;
}

export interface ToolPipeline {
  toolName: string;
  steps: PipelineStepState[];
}

const DEFAULT_STEPS: PipelineStepState[] = [];

// Deep merge helper: merges plain objects recursively, otherwise incoming replaces existing
function deepMergeObjects(existing: Record<string, unknown> | null | undefined, incoming: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!existing && !incoming) return null;
  if (!existing) return incoming ? { ...incoming } : null;
  if (!incoming) return existing ? { ...existing } : null;

  const out: Record<string, unknown> = { ...existing };
  for (const key of Object.keys(incoming)) {
    const a = existing[key];
    const b = incoming[key];
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
      out[key] = deepMergeObjects(a as Record<string, unknown>, b as Record<string, unknown>);
    } else {
      out[key] = b;
    }
  }
  return out;
}

// Add loader state
interface AppState {
  // Auth
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  login: (role: UserRole) => void;
  logout: () => void;

  // Orders
  orders: DisconnectOrder[];
  selectedOrder: DisconnectOrder | null;
  setSelectedOrder: (order: DisconnectOrder | null) => void;
  getOrdersByQueue: (queue: QueueType) => DisconnectOrder[];
  updateOrderStatus: (orderId: string, updates: Partial<DisconnectOrder>) => void;
  approveOrder: (orderId: string) => void;
  rejectOrder: (orderId: string) => void;
  retryValidation: (orderId: string) => void;

  // KPI
  kpiData: AnalyticKpiResponse;

  // Analytics
  trendData: TrendDataPoint[];
  workloadData: WorkloadDistribution[];

  // Activity
  activityLog: ActivityLogEntry[];
  loadActivityData: () => Promise<void>;

  // UI State
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  activeQueue: QueueType | "all";
  setActiveQueue: (queue: QueueType | "all") => void;

  // Pipeline (multi-tool support)
  toolPipelines: ToolPipeline[];
  pipelineGeneration: number;
  pipelineSteps: PipelineStepState[];
  pipelineClearedAt?: string | null;
  pipelineToolName: string | null;
  pipelineVisible: boolean;
  setPipelineVisible: (visible: boolean) => void;
  validatingTicketId: string | null;
  setValidatingTicketId: (ticketId: string | null) => void;
  coreStageFailedTicketId: string | null;
  setCoreStageFailedTicketId: (ticketId: string | null) => void;
  addToolPipeline: (toolName: string, options?: { emptySteps?: boolean }) => void;
  appendToolPipelineStep: (toolName: string, step: PipelineStepState, options?: { emptySteps?: boolean }) => void;
  updateToolPipelineStep: (toolName: string, stepId: string, status: PipelineStepStatus, payload?: { data?: Record<string, unknown> | null; timestamp?: string | null }) => void;
  setPipelineSteps: (steps: PipelineStepState[]) => void;
  updatePipelineStep: (stepId: string, status: PipelineStepStatus) => void;
  resetPipeline: () => void;
  resetAllPipelines: () => void;
  setPipelineToolName: (name: string | null) => void;

  // Per-tool-call frozen snapshots (survive resets so completed chat widgets
  // keep their own step list even when a new run wipes the live pipeline).
  completedWorkflowSnapshots: Record<string, { steps: PipelineStepState[]; ticketId: string | null }>;
  saveCompletedWorkflowSnapshot: (toolCallId: string, snapshot: { steps: PipelineStepState[]; ticketId: string | null }) => void;

  // Loader state
  isLoading: boolean;
  setLoading: (loading: boolean) => void;

  // Chat feedback
  submittedFeedbackTicketIds: string[];
  addSubmittedFeedbackTicketId: (id: string) => void;
  clearSubmittedFeedbackTicketIds: () => void;

  // CopilotKit session reset (increment to force-remount the CopilotKit provider)
  copilotSessionKey: number;
  incrementCopilotSessionKey: () => void;

  // Stream error flag — set when an AG-UI RUN_ERROR event is received
  streamErrorActive: boolean;
  streamErrorMessage: string | null;
  setStreamErrorActive: (active: boolean, message?: string | null) => void;
}

// Hydrate currentUser from sessionStorage at store creation time.
// This ensures all subscribers (Sidebar, Header) see currentUser on the very first render.
function getInitialUser(): User | null {
  if (typeof window === 'undefined') return null;
  const role = sessionStorage.getItem("selectedRole");
  if (!role) return null;
  return {
    id: `user-${role}`,
    name: `${role.charAt(0).toUpperCase()}${role.slice(1)} User`,
    email: `${role}@telecom.com`,
    role: role as UserRole,
    team: role === 'admin' ? 'Operations' : `${role.charAt(0).toUpperCase()}${role.slice(1)} Team`,
    avatar: role.charAt(0).toUpperCase() + role.charAt(1).toUpperCase()
  };
}

export const useAppStore = create<AppState>((set, get) => ({
  // Auth
  currentUser: getInitialUser(),
  setCurrentUser: (user) => set({ currentUser: user }),
  login: (role) => {
    // Create a basic user object based on role
    const user: User = {
      id: `user-${role}`,
      name: `${role.charAt(0).toUpperCase()}${role.slice(1)} User`,
      email: `${role}@telecom.com`,
      role,
      team: role === 'admin' ? 'Operations' : `${role.charAt(0).toUpperCase()}${role.slice(1)} Team`,
      avatar: role.charAt(0).toUpperCase() + role.charAt(1).toUpperCase()
    };
    set({ currentUser: user });
  },
  logout: () => set({ currentUser: null }),

  // Orders
  orders: [],
  selectedOrder: null,
  setSelectedOrder: (order) => set({ selectedOrder: order }),
  getOrdersByQueue: (queue) => {
    return get().orders.filter((o) => o.queue === queue);
  },
  updateOrderStatus: (orderId, updates) => {
    set((state) => ({
      orders: state.orders.map((o) =>
        o.id === orderId ? { ...o, ...updates, updatedAt: new Date().toISOString() } : o
      ),
    }));
  },
  approveOrder: (orderId) => {
    set((state) => ({
      orders: state.orders.map((o) =>
        o.id === orderId
          ? { ...o, status: "approved" as const, queue: "completed" as const, updatedAt: new Date().toISOString() }
          : o
      ),
    }));
  },
  rejectOrder: (orderId) => {
    set((state) => ({
      orders: state.orders.map((o) =>
        o.id === orderId
          ? { ...o, status: "rejected" as const, queue: "exception" as const, updatedAt: new Date().toISOString() }
          : o
      ),
    }));
  },
  retryValidation: (_orderId) => {
    void _orderId;
    // No-op: retry is handled via dashboardAPI service directly
  },

  // KPI
  kpiData: {
    // totalOrders: 0,
    // pendingApproval: 0,
    // exception: 0,
    // completed: 0,
    // validationNotTriggered: 0,
    // avgProcessingTime: 0,
    // completionRate: 0,
    // exceptionRate: 0,
    // in_progress: 0,
    // awaiting_approval: 0,
    // ready_to_execute: 0,
    // disconnect_in_progress: 0,
    total_tickets: 0,
    completed: 0,
    awaiting_approval: 0,
    exception: 0,
    disconnect_exception: 0,
    in_progress: 0,
    completion_rate: 0,
    exception_rate: 0,
    avg_processing_time_minutes: 0,
  },

  // Analytics
  trendData: [],
  workloadData: [],

  // Activity
  activityLog: [],
  loadActivityData: async () => {
    try {
      const response = await fetch('/mock/activity_data.json');
      if (response.ok) {
        const data = await response.json();
        set({ activityLog: data });
      }
    } catch (error) {
      console.error('Failed to load activity data:', error);
    }
  },

  // UI State
  sidebarOpen: true,
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  activeQueue: "all",
  setActiveQueue: (queue) => set({ activeQueue: queue }),

  // Pipeline
  toolPipelines: [],
  pipelineGeneration: 0,
  pipelineSteps: DEFAULT_STEPS.map((s) => ({ ...s })),
  pipelineClearedAt: null,
  pipelineToolName: null,
  pipelineVisible: true,
  setPipelineVisible: (visible) => set({ pipelineVisible: visible }),
  addToolPipeline: (toolName, _options) =>
    set((state) => {
      // Don't add duplicate tool pipelines
      if (state.toolPipelines.some((tp) => tp.toolName === toolName)) return state;
      // Fully dynamic pipeline — no pre-populated steps.
      // Steps are appended as STEP_STARTED events arrive from the backend.
      return {
        toolPipelines: [
          ...state.toolPipelines,
          { toolName, steps: [] },
        ],
      };
    }),
  appendToolPipelineStep: (toolName, step, options) =>
    set((state) => {
      void options;
      const tpIndex = state.toolPipelines.findIndex((tp) => tp.toolName === toolName);
      // If pipeline doesn't exist, create it with empty steps and append
      if (tpIndex === -1) {
        return { toolPipelines: [...state.toolPipelines, { toolName, steps: [step as PipelineStepState] }] };
      }
      // Pipeline exists — append step if not present
      const tp = state.toolPipelines[tpIndex];
      if (tp.steps.some((s) => s.id === step.id)) return state;
      const updated = { ...tp, steps: [...tp.steps, step as PipelineStepState] };
      return {
        toolPipelines: state.toolPipelines.map((p, i) => (i === tpIndex ? updated : p)),
      };
    }),
  updateToolPipelineStep: (toolName, stepId, status, payload) =>
    set((state) => ({
      toolPipelines: state.toolPipelines.map((tp) =>
        tp.toolName === toolName
          ? {
              ...tp,
              steps: tp.steps.map((s) =>
                s.id === stepId
                  ? {
                      ...s,
                      status,
                      data: (() => {
                        const existing = (s.data as Record<string, unknown>) ?? null;
                        const incoming = (payload?.data as Record<string, unknown>) ?? null;
                        return deepMergeObjects(existing, incoming);
                      })(),
                      timestamp: payload?.timestamp ?? s.timestamp ?? new Date().toISOString(),
                    }
                  : s
              ),
            }
          : tp
      ),
    })),
  setPipelineSteps: (steps) => set({ pipelineSteps: steps }),
  updatePipelineStep: (stepId, status) =>
    set((state) => ({
      pipelineSteps: state.pipelineSteps.map((s) =>
        s.id === stepId ? { ...s, status } : s
      ),
    })),
  resetPipeline: () =>
    set({
      pipelineToolName: null,
      pipelineSteps: DEFAULT_STEPS.map((s) => ({ ...s })),
    }),
  validatingTicketId: null,
  setValidatingTicketId: (ticketId) => set({ validatingTicketId: ticketId }),
  coreStageFailedTicketId: null,
  setCoreStageFailedTicketId: (ticketId) => set({ coreStageFailedTicketId: ticketId }),
  resetAllPipelines: () =>
    set((state) => ({
      toolPipelines: [],
      pipelineGeneration: state.pipelineGeneration + 1,
      pipelineToolName: null,
      pipelineVisible: false,
      // Clear pipelineSteps so the UI shows an empty pipeline until a new run creates steps
      pipelineSteps: [],
      pipelineClearedAt: new Date().toISOString(),
      coreStageFailedTicketId: null,
      // NOTE: completedWorkflowSnapshots is intentionally NOT reset here so
      // previously-completed chat widgets keep their frozen step lists.
    })),
  setPipelineToolName: (name) => set({ pipelineToolName: name }),

  completedWorkflowSnapshots: {},
  saveCompletedWorkflowSnapshot: (toolCallId, snapshot) =>
    set((state) => {
      if (!toolCallId) return state;
      if (state.completedWorkflowSnapshots[toolCallId]) return state;
      return {
        completedWorkflowSnapshots: {
          ...state.completedWorkflowSnapshots,
          [toolCallId]: {
            steps: snapshot.steps.map((s) => ({ ...s })),
            ticketId: snapshot.ticketId,
          },
        },
      };
    }),
  isLoading: false,
  setLoading: (loading) => set({ isLoading: loading }),

  submittedFeedbackTicketIds: [],
  addSubmittedFeedbackTicketId: (id) =>
    set((state) => ({
      submittedFeedbackTicketIds: state.submittedFeedbackTicketIds.includes(id)
        ? state.submittedFeedbackTicketIds
        : [...state.submittedFeedbackTicketIds, id],
    })),
  clearSubmittedFeedbackTicketIds: () => set({ submittedFeedbackTicketIds: [] }),

  copilotSessionKey: 0,
  incrementCopilotSessionKey: () =>
    set((state) => ({ copilotSessionKey: state.copilotSessionKey + 1 })),

  streamErrorActive: false,
  streamErrorMessage: null,
  setStreamErrorActive: (active, message) => set({ streamErrorActive: active, streamErrorMessage: active ? (message ?? null) : null }),
}));
