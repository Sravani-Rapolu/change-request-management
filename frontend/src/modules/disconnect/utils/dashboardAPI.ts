import type { DisconnectOrder, OrderStatus, Priority, TicketDetails, KPIData, AnalyticKpiResponse, AssignableUser, WorkloadDistribution } from "@disconnect/types";
import httpClient from "./httpClient";
import { devLog } from "./developmentUtils";

const ORDER_STATUS_MAP: Record<string, OrderStatus> = {
    awaiting_approval: "awaiting_approval",
    pending_approval: "pending_approval",
    pending_validation: "pending_validation",
    validating: "validating",
    hold: "hold",
    approved: "approved",
    in_progress: "in_progress",
    completed: "completed",
    exception: "exception",
    rejected: "rejected",
    failed: "exception",
    disconnect_exception: "disconnect_exception",
    disconnect_pending: "disconnect_pending",
};

const PRIORITY_MAP: Record<string, Priority> = {
    critical: "critical",
    urgent: "urgent",
    high: "high",
    medium: "medium",
    normal: "medium",
    minor: "minor",
    low: "low",
};

function normalizeOrderStatus(value: unknown, fallback: OrderStatus): OrderStatus {
    if (typeof value !== "string") return fallback;
    return ORDER_STATUS_MAP[value.trim().toLowerCase()] ?? fallback;
}

function normalizePriority(value: unknown, fallback: Priority): Priority {
    if (typeof value !== "string") return fallback;
    return PRIORITY_MAP[value.trim().toLowerCase()] ?? fallback;
}

function str(value: unknown): string | undefined {
    if (value == null) return undefined;
    const s = String(value).trim();
    return s === "" ? undefined : s;
}

function inferCircuitType(serviceId: string | undefined): DisconnectOrder["circuit_type"] | undefined {
    if (!serviceId) return undefined;
    const n = serviceId.toUpperCase();
    if (n.startsWith("ETH")) return "Ethernet";
    if (n.startsWith("MPLS")) return "MPLS";
    if (n.startsWith("VPN") || n.startsWith("IP_VPN")) return "IP_VPN";
    if (n.startsWith("DS1")) return "DS1";
    if (n.startsWith("DS3")) return "DS3";
    if (n.startsWith("OC")) return "OCn";
    if (n.startsWith("DARK") || n.startsWith("DF")) return "Dark_Fiber";
    return undefined;
}

/**
 * Merge the raw getTicketDetails response onto a base order so the modal
 * can access both the queue-level fields AND the full API payload.
 */
export function mapTicketDetailsToOrder(
    baseOrder: DisconnectOrder,
    details: TicketDetails,
): DisconnectOrder {
    const ticketData =
        details.last_validation_nodes_result?.retrieve_ticket?.data ?? {};
    const casperData =
        details.last_validation_nodes_result?.validate_casper?.data ?? {};
    const datesData =
        details.last_validation_nodes_result?.validate_dates?.data ?? {};
    const normalizedStatus = normalizeOrderStatus(
        details.ticket_status,
        baseOrder.status,
    );

    const serviceId = str(ticketData.service_id);
    const circuitId =
        serviceId ??
        str(casperData.circuit_id) ??
        baseOrder.circuitId;

    return {
        ...baseOrder,
        id: details.ticket_id ?? baseOrder.id,
        circuitId,
        circuit_type:
            inferCircuitType(serviceId) ?? baseOrder.circuit_type,
        customer_name:
            details.customer_name ??
            str(ticketData.customer_name) ??
            baseOrder.customer_name,
        customerAccountId:
            str(ticketData.billing_account_number) ??
            str(ticketData.customer_number) ??
            baseOrder.customerAccountId,
        orderDate:
            str(ticketData.dispatched_date) ??
            baseOrder.orderDate,
        requestedDisconnectDate:
            str(datesData.bsd_date) ??
            str(ticketData.disconnect_billing_stop_date) ??
            baseOrder.requestedDisconnectDate,
        priority:
            normalizePriority(ticketData.severity, baseOrder.priority) !== baseOrder.priority
                ? normalizePriority(ticketData.severity, baseOrder.priority)
                : normalizePriority(ticketData.priority, baseOrder.priority),
        updated_at: details.updated_at ?? baseOrder.updated_at,
        updatedAt: details.updated_at ?? baseOrder.updatedAt,
        status_reason: details.status_reason ?? baseOrder.status_reason,
        status: normalizedStatus,
        ticket_status: normalizedStatus as DisconnectOrder["ticket_status"],
        // Store the raw payload so the modal can render it
        ticketDetails: details,
    };
}

function normalizeDashboardApiBase(rawBase: string) {
    const base = String(rawBase || "").replace(/\/+$/, "");
    if (!base) return "/api";
    if (base === "/api" || base.endsWith("/api")) return base;
    if (/^https?:\/\//i.test(base)) return `${base}/api`;
    return base;
}

function extractFirstArray(payload: unknown): any[] {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];

    const source = payload as Record<string, unknown>;
    const preferredKeys = [
        "activity_feed",
        "activityFeed",
        "feed",
        "events",
        "items",
        "results",
        "data",
    ];

    for (const key of preferredKeys) {
        const val = source[key];
        if (Array.isArray(val)) return val;
    }

    for (const val of Object.values(source)) {
        if (Array.isArray(val)) return val;
        if (val && typeof val === "object") {
            const nested = extractFirstArray(val);
            if (nested.length > 0) return nested;
        }
    }

    return [];
}

function isNotFoundError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;
    if (!("response" in error)) return false;
    return (error as any).response?.status === 404;
}

/**
 * Normalize the `reasons` payload from /transitions/reasons/list into a flat
 * list of display strings. The backend returns an array of `{ reason: string }`
 * objects, but tolerate plain strings too.
 */
function normalizeTransitionReasons(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    const KEYS = ["reason", "reason_text", "text", "name", "label", "value"];
    for (const item of raw) {
        let value: unknown;
        if (typeof item === "string") {
            value = item;
        } else if (item && typeof item === "object") {
            const record = item as Record<string, unknown>;
            const key = KEYS.find((k) => typeof record[k] === "string");
            // Fall back to the first string property for free-form reason maps.
            value = key
                ? record[key]
                : Object.values(record).find((v) => typeof v === "string");
        }
        const text = typeof value === "string" ? value.trim() : "";
        if (text) out.push(text);
    }
    return Array.from(new Set(out));
}

function emptyAnalyticKpi(): AnalyticKpiResponse {
    return {
        total_tickets: 0,
        completed: 0,
        awaiting_approval: 0,
        exception: 0,
        disconnect_exception: 0,
        in_progress: 0,
        completion_rate: 0,
        exception_rate: 0,
        avg_processing_time_minutes: 0,
    };
}

const API_BASE_URL = normalizeDashboardApiBase(
    process.env.NEXT_PUBLIC_API_URL ?? ""
);

export interface DashboardFeedbackRequest {
    feedback_type: "like" | "dislike" | "bug" | "suggestion";
    feedback_text: string;
    product_line: string;
    thread_id?: string;
    message_id?: string;
    ticket_id?: string;
}

/** Target status a transition reason belongs to. */
export type TransitionDestination = string;

export interface TransitionReasonMutationResponse {
    success?: boolean;
    reason?: string;
    destination?: string;
    message?: string;
}

export interface DashboardTicketsRequest {
    view?: "all" | "mine";
    from_date?: string;
    to_date?: string;
    last_no_of_days?: number;
    validation_workflow_type?: string;
    status?: string;
}

// Debug logging for API configuration (development only)
if (typeof window === 'undefined' && process.env.NODE_ENV === 'development') {
    console.log("Dashboard API Base URL:", API_BASE_URL);
}

const dashboardAPI = {
    getTickets: async (params: DashboardTicketsRequest): Promise<any[]> => {
        const response = await httpClient.get<any>(
            `${API_BASE_URL}/dashboard/get_all_tickets`,
            { params }
        );
        const tickets = Array.isArray(response.data?.all_tickets)
            ? response.data.all_tickets
            : [];

        return tickets;
    },

    getStatusCounts: async (params?: { from_date?: string; to_date?: string; last_no_of_days?: number; validation_workflow_type?: string }): Promise<KPIData> => {
        const response = await httpClient.get<any>(
            `${API_BASE_URL}/dashboard/get_status_counts`,
            { params }
        );
        return response.data.status_counts || ({} as KPIData);
    },

    updateTicketStatus: async (ticketId: string, targetStatus: "completed" | "rejected" | "hold", reason?: string): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/dashboard/update_ticket_status`,
                { ticket_id: ticketId, target_status: targetStatus, reason }
            );
            return response.data;
        } catch (error) {
            if (isNotFoundError(error)) {
                return { success: true, target_status: targetStatus };
            }
            throw error;
        }
    },

    getTransitionDestinations: async (): Promise<TransitionDestination[]> => {
        const response = await httpClient.get<{
            success: boolean;
            destinations: unknown;
            count: number;
        }>(`${API_BASE_URL}/transitions/destinations`);
        const { success, destinations } = response.data;
        if (
            success !== true ||
            !Array.isArray(destinations) ||
            !destinations.every((value): value is string =>
                typeof value === "string" && value.trim().length > 0
            )
        ) {
            throw new Error("Could not load status destinations: invalid API response.");
        }
        return [...new Set(destinations)];
    },

    getTransitionReasons: async (destinationStatus: TransitionDestination): Promise<string[]> => {
        const response = await httpClient.get<any>(
            `${API_BASE_URL}/transitions/reasons/list`,
            { params: { destination_status: destinationStatus } }
        );
        return normalizeTransitionReasons(response.data?.reasons);
    },

    /** Admin only. Creates a reason for a destination status. 409 when duplicate. */
    createTransitionReason: async (
        destination: TransitionDestination,
        reason: string,
    ): Promise<TransitionReasonMutationResponse> => {
        const response = await httpClient.post<TransitionReasonMutationResponse>(
            `${API_BASE_URL}/transitions/reasons`,
            { destination, reason: reason.trim() }
        );
        return response.data;
    },

    /** Admin only. Renames an existing reason. 404 when missing, 409 when duplicate. */
    updateTransitionReason: async (
        destination: TransitionDestination,
        oldReason: string,
        newReason: string,
    ): Promise<TransitionReasonMutationResponse> => {
        const response = await httpClient.put<TransitionReasonMutationResponse>(
            `${API_BASE_URL}/transitions/reasons`,
            { destination, old_reason: oldReason, new_reason: newReason.trim() }
        );
        return response.data;
    },

    /** Admin only. Deletes a reason. 404 when the destination or reason is unknown. */
    deleteTransitionReason: async (
        destination: TransitionDestination,
        reason: string,
    ): Promise<TransitionReasonMutationResponse> => {
        const response = await httpClient.request<TransitionReasonMutationResponse>({
            method: "delete",
            url: `${API_BASE_URL}/transitions/reasons`,
            data: { destination, reason },
        });
        return response.data;
    },

    submitFeedback: async (payload: DashboardFeedbackRequest): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/feedback/save_user_feedback`,
                payload
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to submit feedback:", error);
            throw error;
        }
    },

    getValidationPerformance: async (params?: { from_date?: string; to_date?: string; last_no_of_days?: number; validation_workflow_type?: string }): Promise<any[]> => {
        try {
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/dashboard/get_validation_performance`,
                { params }
            );
            return response.data.validation_performance || [];
        } catch (error) {
            if (isNotFoundError(error)) {
                devLog.warn("Validation performance endpoint not found; using empty dataset.");
                return [];
            }
            throw error;
        }
    },

    getSeverityDistribution: async (params?: { from_date?: string; to_date?: string; last_no_of_days?: number; validation_workflow_type?: string }): Promise<any[]> => {
        try {
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/dashboard/get_severity_distribution`,
                { params }
            );
            return response.data.severity_distribution || [];
        } catch (error) {
            if (isNotFoundError(error)) {
                devLog.warn("Severity distribution endpoint not found; using empty dataset.");
                return [];
            }
            throw error;
        }
    },

    getAnalyticKpi: async (params?: { from_date?: string; to_date?: string; last_no_of_days?: number; validation_workflow_type?: string }): Promise<AnalyticKpiResponse> => {
        try {
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/dashboard/get_analytics_kpi`,
                { params }
            );
            return response.data.kpi || emptyAnalyticKpi();
        } catch (error) {
            if (isNotFoundError(error)) {
                devLog.warn("Analytics KPI endpoint not found; using empty KPI payload.");
                return emptyAnalyticKpi();
            }
            throw error;
        }

    },
    getActivityFeed: async (params?: { last_hours?: number; limit?: number }): Promise<any[]> => {
        try {
            const lastHours = Math.min(168, Math.max(1, Math.floor(Number(params?.last_hours ?? 24))));
            const limit = Math.min(200, Math.max(1, Math.floor(Number(params?.limit ?? 50))));
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/dashboard/get_activity_feed`,
                {
                    params: {
                        last_hours: lastHours,
                        limit,
                    },
                }
            );
            return extractFirstArray(response.data);
        } catch (error) {
            if (isNotFoundError(error)) {
                devLog.warn("Activity feed endpoint not found; using empty feed.");
                return [];
            }
            throw error;
        }
    },

    getOrderTrend: async (params?: { from_date?: string; to_date?: string; last_no_of_days?: number; validation_workflow_type?: string }): Promise<any[]> => {
        try {
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/dashboard/get_order_trends`,
                { params }
            );
            return response.data.trend_data || [];
        } catch (error) {
            if (isNotFoundError(error)) {
                devLog.warn("Order trend endpoint not found; using empty trend data.");
                return [];
            }
            throw error;
        }

    },
    
    getWorkLoadDistribution: async (params?: { from_date?: string; to_date?: string; last_no_of_days?: number; validation_workflow_type?: string }): Promise<WorkloadDistribution[]> => {
        try {
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/dashboard/get_workload_distribution`,
                { params }
            );
            const workloadData: Record<string, unknown>[] = Array.isArray(response.data?.workload_data)
                ? response.data.workload_data
                : [];

            return workloadData.map((item) => {
                const rawStatusCounts = (item.status_counts ?? {}) as Record<string, unknown>;
                const statusCounts: Record<string, number> = {};
                for (const [status, count] of Object.entries(rawStatusCounts)) {
                    statusCounts[status] = Number(count) || 0;
                }
                return {
                    ...item,
                    team:
                        str(item.name) && str(item.name)?.toLowerCase() !== "none"
                            ? str(item.name)!
                            : "Unassigned",
                    active_orders: Number(item.ticket_count ?? item.active_orders) || 0,
                    ticketCount: Number(item.ticket_count) || 0,
                    statusCounts,
                };
            });
        } catch (error) {
            if (isNotFoundError(error)) {
                devLog.warn("Workload distribution endpoint not found; using empty data.");
                return [];
            }
            throw error;
        }
    },

    // retryValidation: async (payload: Record<string, unknown>): Promise<any> => {
    //     try {
    //         const response = await httpClient.post<any>(
    //             `${API_BASE_URL}/dashboard/retry_validation`,
    //             payload
    //         );
    //         return response;
    //     } catch (error) {
    //         devLog.error("Failed to retry validation:", error);
    //         throw error;
    //     }
    // },

    initiateDisconnectOrder: async (ticket_id: string): Promise<any> => {
        try {
            const { getUserEmail } = await import("./getUserEmail");
            const userEmail = await getUserEmail();
            const payload = { ticket_id, user_id: userEmail };
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/dashboard/approve_validation`,
                payload
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to approve validation:", error);
            throw error;
        }
    },

    getTicketDetails: async (ticketId: string): Promise<TicketDetails> => {
        try {
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/dashboard/get_ticket_details`,
                { params: { ticket_id: ticketId } }
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to fetch ticket details:", error);
            throw error;
        }
    },

    downloadScrubTemplate: async (ticketId: string): Promise<any> => {
        try {
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/dashboard/download_scrub_template`,
                { params: { ticket_id: ticketId }, responseType: "blob" }
            );
            return response;
        } catch (error) {
            devLog.error("Failed to download scrub template:", error);
            throw error;
        }
    },

    downloadTickets: async (params?: DashboardTicketsRequest): Promise<any> => {
        try {
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/dashboard/download_tickets`,
                { params, responseType: "blob" }
            );
            return response;
        } catch (error) {
            devLog.error("Failed to download tickets:", error);
            throw error;
        }
    },

    updateDfocInfo: async (payload: { ticket_id: string; dfoc_data: { data: string } }): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/dashboard/update_dfoc_info`,
                payload
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to update DFOC info:", error);
            throw error;
        }
    },

    updateDateValidationOverride: async (payload: { ticket_id: string; reason?: string; new_bsd?: string }): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/dashboard/update_date_validation_override`,
                payload
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to update date validation override:", error);
            throw error;
        }
    },

    updateFusionOverride: async (payload: {
        ticket_id: string;
        first_name?: string;
        last_name?: string;
        email_id?: string;
        phone_number?: string;
        reason?: string;
    }): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/dashboard/update_fusion_override`,
                payload
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to update fusion override:", error);
            throw error;
        }
    },

    updateXlrOverride: async (payload: {
        ticket_id: string;
        reason?: string;
        xlr_status?: string;
        xlr_hybrid?: boolean;
    }): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/dashboard/update_xlr_override`,
                payload
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to update XLR override:", error);
            throw error;
        }
    },

    updateSwiftOverride: async (payload: {
        ticket_id: string;
        reason?: string;
        has_parent_product?: boolean;
    }): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/dashboard/update_swift_override`,
                payload
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to update Swift override:", error);
            throw error;
        }
    },

    updateInidOverride: async (payload: {
        ticket_id: string;
        reason?: string;
        inid_hybrid?: boolean;
    }): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/dashboard/update_inid_override`,
                payload
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to update INID override:", error);
            throw error;
        }
    },

    getAssignableUsers: async (): Promise<AssignableUser[]> => {
        try {
            const response = await httpClient.get<any>(
                `${API_BASE_URL}/ticket_assignment/users`
            );
            const payload = typeof response.data === "string"
                ? JSON.parse(response.data)
                : response.data;
            const users = Array.isArray(payload)
                ? payload
                : payload?.users || payload?.data || payload?.results || [];

            return Array.isArray(users)
                ? users
                    .map((user) => {
                        if (typeof user === "string") {
                            return { id: user, name: user, email: user };
                        }

                        return {
                            id: String(user.id ?? user.user_id ?? user.object_id ?? user.email ?? ""),
                            name: String(
                                user.name ??
                                user.full_name ??
                                user.user_name ??
                                user.display_name ??
                                user.displayName ??
                                [user.first_name, user.last_name].filter(Boolean).join(" ") ??
                                ""
                            ),
                            email: user.email ?? user.user_email ?? user.mail,
                        };
                    })
                    .filter((user) => user.id && user.name)
                : [];
        } catch (error) {
            devLog.error("Failed to fetch assignable users:", error);
            throw error;
        }
    },

    assignTicket: async (ticketId: string, assignedTo: string): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/ticket_assignment/assign_ticket`,
                { ticket_id: ticketId, user_id: assignedTo }
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to assign ticket:", error);
            throw error;
        }
    },

    assignTickets: async (ticketIds: string[], assignedTo: string): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/ticket_assignment/assign_tickets`,
                { ticket_ids: ticketIds, user_id: assignedTo }
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to assign tickets:", error);
            throw error;
        }
    },

    releaseTicket: async (ticketId: string, reason: string): Promise<any> => {
        try {
            const response = await httpClient.post<any>(
                `${API_BASE_URL}/ticket_assignment/release_ticket`,
                { ticket_id: ticketId, comment: reason }
            );
            return response.data;
        } catch (error) {
            devLog.error("Failed to release ticket:", error);
            throw error;
        }
    },
};

export default dashboardAPI;
