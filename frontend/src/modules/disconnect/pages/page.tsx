"use client";

import { useCallback, useState, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@disconnect/store";
import { QueueType, DisconnectOrder, AnalyticKpiResponse, WorkloadDistribution } from "@disconnect/types";
import dashboardAPI, { mapTicketDetailsToOrder } from "@disconnect/utils/dashboardAPI";
import { ErrorHandler } from "@disconnect/utils/errorHandler";
import ErrorDisplay from "@shared/components/ErrorDisplay";
import KPICards from "@disconnect/components/KPICards";
import OrderTable from "@disconnect/components/OrderTable";
import OrderDetailModal from "@disconnect/components/OrderDetailModal";
import TrendChart from "@disconnect/components/TrendChart";
import WorkloadChart from "@disconnect/components/WorkloadChart";
import { normalizeStatus } from "@disconnect/utils/statusRules";
import { useCheckRole } from "@disconnect/hooks/useIsAdmin";
import { getSelectedWorkflowTypeFromSession } from "@disconnect/utils/validationAndDisconnectConfig";
import {
  CheckCircle2,
  AlertTriangle,
  CircleCheck,
  CirclePause,
  LayoutDashboard,
  Loader2,
  RotateCw,
  XCircle,
} from "lucide-react";
import DateRangePicker from "@disconnect/components/DateRangePicker";

const todayDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

type DashboardQueueTab = QueueType | "all" | "hold" | "rejected";

const QUEUE_TABS: { key: DashboardQueueTab; label: string; icon: React.ElementType; color: string }[] = [
  { key: "all", label: "All Orders", icon: LayoutDashboard, color: "text-blue-600" },
  { key: "approval", label: "Approval", icon: CheckCircle2, color: "text-amber-600" },
  { key: "exception", label: "Exceptions", icon: AlertTriangle, color: "text-red-600" },
  { key: "hold", label: "On Hold", icon: CirclePause, color: "text-amber-600" },
  { key: "rejected", label: "Rejected", icon: XCircle, color: "text-red-600" },
  { key: "completed", label: "Completed", icon: CircleCheck, color: "text-emerald-600" },
  // { key: "validation_not_triggered", label: "Awaiting Validation", color: "text-purple-600" },
];

export default function DashboardPage() {
  const { role } = useCheckRole();
  const isAdmin = role === "admin";
  const { approveOrder, rejectOrder, loadActivityData } = useAppStore();
  const [selectedOrder, setSelectedOrder] = useState<DisconnectOrder | null>(null);
  const [activeQueue, setActiveQueue] = useState<DashboardQueueTab>("all");
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [dismissedErrors, setDismissedErrors] = useState<Set<string>>(new Set());
  const [fromDate, setFromDate] = useState<string>(todayDate());
  const [toDate, setToDate] = useState<string>(todayDate());
  const [noOfDays, setNoOfDays] = useState<number | null>(30);
  const [orderTrend, setOrderTrend] = useState<any[]>([]);
  const trendRequestRef = useRef(0);
  const workflowType = useMemo(
    () => getSelectedWorkflowTypeFromSession(),
    []
  );

  const apiParams = useMemo(
    () => (
      noOfDays !== null
        ? { last_no_of_days: noOfDays, validation_workflow_type: workflowType }
        : { from_date: fromDate, to_date: toDate, validation_workflow_type: workflowType }
    ),
    [fromDate, toDate, noOfDays, workflowType]
  );

  const trendPeriodLabel = useMemo(() => {
    if (noOfDays !== null) return `Last ${noOfDays} Days`;
    return `${fromDate} to ${toDate}`;
  }, [noOfDays, fromDate, toDate]);

  // Load activity data into store
  useEffect(() => {
    loadActivityData();
  }, [loadActivityData]);

  const apiKey = useMemo(
    () => JSON.stringify(apiParams),
    [apiParams]
  );

  const refreshOrderTrend = useCallback(async () => {
    const requestId = ++trendRequestRef.current;
    try {
      const data = await dashboardAPI.getOrderTrend(apiParams);
      if (requestId === trendRequestRef.current) setOrderTrend(data);
    } catch {
      if (requestId === trendRequestRef.current) setOrderTrend([]);
    }
  }, [apiParams]);

  useEffect(() => {
    void refreshOrderTrend();
  }, [refreshOrderTrend]);

  const handleDismissError = (errorType: string) => {
    setDismissedErrors(prev => new Set([...prev, errorType]));
  };

  // Fetch KPI analytics data
  const { data: kpiData, error: kpiError, refetch: refetchKpiData } = useQuery<AnalyticKpiResponse>({
    queryKey: ["analytic_kpi", apiKey],
    queryFn: async () => dashboardAPI.getAnalyticKpi(apiParams),
    placeholderData: (previousData) => previousData ?? {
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
  });

  const { data: allOrders = [], refetch: refetchTicketsData, isFetching: isTicketsFetching, error: ticketsError } = useQuery<DisconnectOrder[]>({
    queryKey: ["tickets", apiKey],
    queryFn: () => dashboardAPI.getTickets(apiParams),
    placeholderData: (previousData) => previousData ?? [],
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });

  const {
    data: workloadDistData = [],
    refetch: refetchWorkloadData,
    isFetching: isWorkloadFetching,
    error: workloadError,
  } = useQuery<WorkloadDistribution[]>({
    queryKey: ["workload_distribution", apiKey],
    queryFn: () => dashboardAPI.getWorkLoadDistribution(apiParams),
    placeholderData: (previousData) => previousData ?? [],
    staleTime: 5 * 60 * 1000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });

  const workloadData = useMemo(() => workloadDistData || [], [workloadDistData]);

  const handleRefresh = useCallback(async () => {
    setIsManualRefreshing(true);
    try {
      await Promise.all([
        refetchKpiData(),
        refetchTicketsData(),
        refetchWorkloadData(),
        refreshOrderTrend(),
      ]);
    } finally {
      setIsManualRefreshing(false);
    }
  }, [refetchKpiData, refetchTicketsData, refetchWorkloadData, refreshOrderTrend]);
  const approvalData = useMemo(() => {
    return allOrders.filter((order) => normalizeStatus(order.ticket_status ?? order.status) === "awaiting_approval");
  }, [allOrders]);

  const exceptionData = useMemo(() => {
    return allOrders.filter((order) => normalizeStatus(order.ticket_status ?? order.status) === "exception");
  }, [allOrders]);

  const completedData = useMemo(() => {
    return allOrders.filter((order) => normalizeStatus(order.ticket_status ?? order.status) === "completed");
  }, [allOrders]);

  const holdData = useMemo(() => {
    return allOrders.filter((order) => String(normalizeStatus(order.ticket_status ?? order.status)) === "hold");
  }, [allOrders]);

  const rejectedData = useMemo(() => {
    return allOrders.filter((order) => normalizeStatus(order.ticket_status ?? order.status) === "rejected");
  }, [allOrders]);

  const filteredOrders = useMemo(() => {
    switch (activeQueue) {
      case "all":
        return allOrders;
      case "approval":
        return approvalData;
      case "exception":
        return exceptionData;
      case "hold":
        return holdData;
      case "rejected":
        return rejectedData;
      case "completed":
        return completedData;
      default:
        return [];
    }
  }, [activeQueue, allOrders, approvalData, exceptionData, holdData, rejectedData, completedData]);

  const handleSelectOrder = async (order: DisconnectOrder) => {
    setIsLoadingDetails(true);
    try {
      const detailsResponse = await dashboardAPI.getTicketDetails(order.ticket_id || order.id);
      const enrichedOrder = mapTicketDetailsToOrder(order, detailsResponse);
      setSelectedOrder(enrichedOrder);
      // ErrorHandler.showSuccess('Order details loaded successfully');
    } catch (error) {
      ErrorHandler.handleApiError(error, 'Failed to load order details');
      console.error("Failed to fetch ticket details:", error);
      setSelectedOrder(order); // Show order with limited data
    } finally {
      setIsLoadingDetails(false);
    }
  };

  const handleTabClick = (key: DashboardQueueTab) => {
    setActiveQueue(key);
  };

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      {/* Page Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-3">
            <LayoutDashboard className="w-7 h-7 text-blue-600" />
            Command Center
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Centralized view of total orders , awaiting HITL(Human In The Loop), exceptions , completed and granular order insights.
          </p>
        </div>
        <DateRangePicker
          fromDate={fromDate}
          toDate={toDate}
          onFromChange={(val) => { setFromDate(val); if (toDate < val) setToDate(val); }}
          onToChange={setToDate}
          noOfDays={noOfDays}
          onNoOfDaysChange={setNoOfDays}
        />
      </div>

      {/* API Error Display */}
      {(kpiError || ticketsError || workloadError) && (
        <div className="space-y-2">
          {kpiError && !dismissedErrors.has('kpi') && (
            <ErrorDisplay
              error={ErrorHandler.formatError(kpiError)}
              onRetry={refetchKpiData}
              onDismiss={() => handleDismissError('kpi')}
              variant="simple"
            />
          )}
          {ticketsError && !dismissedErrors.has('tickets') && (
            <ErrorDisplay
              error={ErrorHandler.formatError(ticketsError)}
              onRetry={refetchTicketsData}
              onDismiss={() => handleDismissError('tickets')}
              variant="simple"
            />
          )}
          {workloadError && !dismissedErrors.has('workload') && (
            <ErrorDisplay
              error={ErrorHandler.formatError(workloadError)}
              onRetry={refetchWorkloadData}
              onDismiss={() => handleDismissError('workload')}
              variant="simple"
            />
          )}
        </div>
      )}

      {/* KPI Cards - uses Analytic API data */}
      <KPICards apiData={kpiData} />

      {/* Queue Tabs */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto py-1">
        <div className="flex items-center gap-2">
          {QUEUE_TABS.map(({ key, label, icon: Icon, color }) => {
            const count =
              key === "all"
                ? allOrders.length
                : key === "approval"
                  ? approvalData.length
                  : key === "exception"
                    ? exceptionData.length
                    : key === "hold"
                      ? holdData.length
                      : key === "rejected"
                        ? rejectedData.length
                    : key === "completed"
                      ? completedData.length
                      : 0;
            return (
              <button
                key={key}
                onClick={() => handleTabClick(key)}
                disabled={key !== "all" && isManualRefreshing}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${activeQueue === key
                  ? "bg-sky-100 text-sky-800 border border-sky-300"
                  : "text-slate-500 hover:text-sky-700 hover:bg-sky-50 border border-transparent"
                  } ${key !== "all" && isManualRefreshing ? "opacity-50 cursor-not-allowed" : ""}`}
              >
                <Icon className={`w-4 h-4 ${activeQueue === key ? color : ""}`} />
                {label}
                {isManualRefreshing && isTicketsFetching && key !== "all" && (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  )}
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-md ${activeQueue === key
                    ? "bg-sky-200 text-sky-800"
                    : "bg-sky-50 text-slate-500"
                    }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <button
          onClick={handleRefresh}
          disabled={isManualRefreshing}
          className="flex items-center gap-2 px-3 py-2 text-sm font-medium bg-white border border-sky-200 text-sky-700 rounded-lg hover:bg-sky-50 disabled:opacity-50 transition-colors"
        >
          {isManualRefreshing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RotateCw className="w-4 h-4" />
          )}
          Refresh
        </button>
      </div>

      {/* Order Table */}
      <OrderTable
        orders={filteredOrders}
        onSelectOrder={handleSelectOrder}
        // showActions={activeQueue === "approval"}
        showUserID
        showFailedNodes={activeQueue === "exception"}
        onApprove={approveOrder}
        onReject={rejectOrder}
        onRefresh={handleRefresh}
        downloadParams={{
          ...apiParams,
          status: activeQueue === "all" ? undefined : activeQueue === "approval" ? "awaiting_approval" : activeQueue,
        }}
      />

      {/* Charts & Activity Row */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <div className="min-w-0 h-full">
            <TrendChart orderTrendData={orderTrend} periodLabel={trendPeriodLabel} />
          </div>
          <div className="min-w-0 h-full">
            <WorkloadChart workloadData={workloadData} />
            {/* <ActivityFeed limit={8} /> */}
          </div>
        </div>
      )}

      {/* Order Detail Modal */}
      {isLoadingDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-xl p-6 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span className="text-slate-900 font-medium">Loading ticket details...</span>
          </div>
        </div>
      )}
      {selectedOrder && (
        <OrderDetailModal
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onRefresh={handleRefresh}
        />
      )}
    </div>
  );
}
