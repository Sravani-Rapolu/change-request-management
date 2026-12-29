"use client";

import dynamic from "next/dynamic";
const TrendChart = dynamic(() => import("@disconnect/components/TrendChart"), { ssr: false });
const WorkloadChart = dynamic(() => import("@disconnect/components/WorkloadChart"), { ssr: false });
const ActivityFeed = dynamic(() => import("@disconnect/components/ActivityFeed"), { ssr: false });
import KPICards from "@disconnect/components/KPICards";
import ErrorDisplay from "@shared/components/ErrorDisplay";
import { useEffect, useMemo, useRef, useState } from "react";
import dashboardAPI from "@disconnect/utils/dashboardAPI";
import { ErrorHandler } from "@disconnect/utils/errorHandler";
import { useAppStore } from "@disconnect/store";
import { BarChart3, Loader2, RotateCw } from "lucide-react";
import { DisconnectOrder, WorkloadDistribution } from "@disconnect/types";
import DateRangePicker from "@disconnect/components/DateRangePicker";
import { getSeverityStyle } from "@disconnect/utils/severity";
import { getSelectedWorkflowTypeFromSession } from "@disconnect/utils/validationAndDisconnectConfig";

const todayDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

type TeamWorkload = WorkloadDistribution;

const mapWorkload = (workloadDistData: WorkloadDistribution[]): TeamWorkload[] => workloadDistData || [];

const sameWorkload = (a: TeamWorkload[], b: TeamWorkload[]) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].team !== b[i].team ||
      a[i].ticketCount !== b[i].ticketCount ||
      JSON.stringify(a[i].statusCounts) !== JSON.stringify(b[i].statusCounts)
    ) {
      return false;
    }
  }
  return true;
};

const filterOrdersByStatus = (orders: DisconnectOrder[], status: DisconnectOrder["status"]) =>
  orders.filter((order) => order.ticket_status === status || order.status === status);

export default function AnalyticsPage() {
  const { orders } = useAppStore();
  const [statusCounts, setStatusCounts] = useState<any>(null);
  const [approvalOrders, setApprovalOrders] = useState<DisconnectOrder[]>([]);
  const [exceptionOrders, setExceptionOrders] = useState<DisconnectOrder[]>([]);
  const [completedOrders, setCompletedOrders] = useState<DisconnectOrder[]>([]);
  const [orderTrend, setOrderTrend] = useState<any[]>([]);
  const [workloadData, setWorkloadData] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isActivityFeedRefreshing, setIsActivityFeedRefreshing] = useState(false);
  const [error, setError] = useState<any>(null);
  const [errorDismissed, setErrorDismissed] = useState(false);
  const [fromDate, setFromDate] = useState<string>(todayDate());
  const [toDate, setToDate] = useState<string>(todayDate());
  const [noOfDays, setNoOfDays] = useState<number | null>(30);
  const [activityFeedLimit, setActivityFeedLimit] = useState<number>(50);
  const [analyticFeed, setAnalyticFeed] = useState<any[]>([]);
  const hasLoadedOnceRef = useRef(false);
  const activeEffectFetchKeyRef = useRef<string | null>(null);
  const analyticsRequestRef = useRef(0);
  const validationRequestRef = useRef(0);

  const workflowType = useMemo(() => 
    getSelectedWorkflowTypeFromSession(),
  []);

  const apiParams = useMemo(() => (
    noOfDays !== null
      ? { last_no_of_days: noOfDays, validation_workflow_type: workflowType }
      : { from_date: fromDate, to_date: toDate, validation_workflow_type: workflowType }
  ), [fromDate, toDate, noOfDays, workflowType]);

  const trendPeriodLabel = useMemo(() => {
    if (noOfDays !== null) return `Last ${noOfDays} Days`;
    return `${fromDate} to ${toDate}`;
  }, [noOfDays, fromDate, toDate]);

  const activityFeedParams = useMemo(
    () => ({ last_hours: 24, limit: activityFeedLimit }),
    [activityFeedLimit]
  );

  const effectFetchKey = useMemo(
    () => JSON.stringify({ apiParams }),
    [apiParams]
  );

  const fetchAllData = async ({ background = false }: { background?: boolean } = {}) => {
    const requestId = ++analyticsRequestRef.current;
    const shouldShowInitialLoader = !background && !hasLoadedOnceRef.current;
    if (shouldShowInitialLoader) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [analyticKpiData, allTicketsData, analyticFeedData, orderTrendData, workloadDistData] = await Promise.all([
        dashboardAPI.getAnalyticKpi(apiParams),
        dashboardAPI.getTickets(apiParams),
        dashboardAPI.getActivityFeed(activityFeedParams),
        dashboardAPI.getOrderTrend(apiParams),
        dashboardAPI.getWorkLoadDistribution(apiParams)
      ]);

      if (requestId !== analyticsRequestRef.current) {
        return;
      }

      setStatusCounts(analyticKpiData);
  setApprovalOrders(filterOrdersByStatus(allTicketsData, "awaiting_approval"));
  setExceptionOrders(filterOrdersByStatus(allTicketsData, "exception"));
  setCompletedOrders(filterOrdersByStatus(allTicketsData, "completed"));
      setAnalyticFeed(analyticFeedData);
      setOrderTrend(orderTrendData);
      
      // Transform workload data (snake_case to camelCase)
      const transformedWorkload = mapWorkload(workloadDistData || []);
      setWorkloadData((prev) => (sameWorkload(prev, transformedWorkload) ? prev : transformedWorkload));
      // ErrorHandler.showSuccess('Analytics data refreshed successfully');
      hasLoadedOnceRef.current = true;
    } catch (error) {
      const formattedError = ErrorHandler.formatError(error);
      setError(formattedError);
      ErrorHandler.handleApiError(error, 'Failed to fetch analytics data');
      console.error('Failed to fetch analytics data:', error);
    } finally {
      if (shouldShowInitialLoader) {
        setIsLoading(false);
      }
    }
  };

  type ValidationPerformance = {
    system: string;
    pass: number;
    fail: number;
    pass_rate: number;
  };

  const [validationPerformance, setValidationPerformance] = useState<ValidationPerformance[]>([]);
  const [severityDistribution, setSeverityDistribution] = useState<any[]>([]);

  useEffect(() => {
    if (activeEffectFetchKeyRef.current === effectFetchKey) {
      return;
    }

    activeEffectFetchKeyRef.current = effectFetchKey;
    fetchAllData({ background: hasLoadedOnceRef.current }).finally(() => {
      if (activeEffectFetchKeyRef.current === effectFetchKey) {
        activeEffectFetchKeyRef.current = null;
      }
    });

    const fetchValidationPerformance = async () => {
      const requestId = ++validationRequestRef.current;
      const data = await dashboardAPI.getValidationPerformance(apiParams);
      if (requestId !== validationRequestRef.current) return;
      setValidationPerformance(data);
      const severityData = await dashboardAPI.getSeverityDistribution(apiParams);
      if (requestId !== validationRequestRef.current) return;
      setSeverityDistribution(severityData);
    };

    fetchValidationPerformance();

  }, [effectFetchKey]);

  useEffect(() => {
    if (!hasLoadedOnceRef.current) {
      return;
    }

    let isCancelled = false;

    const fetchActivityFeedOnly = async () => {
      setIsActivityFeedRefreshing(true);
      try {
        const activityFeedData = await dashboardAPI.getActivityFeed(activityFeedParams);
        if (isCancelled) {
          return;
        }
        setAnalyticFeed(activityFeedData);
      } catch (error) {
        if (isCancelled) {
          return;
        }
        const formattedError = ErrorHandler.formatError(error);
        setError(formattedError);
        ErrorHandler.handleApiError(error, 'Failed to refresh activity feed');
      } finally {
        if (!isCancelled) {
          setIsActivityFeedRefreshing(false);
        }
      }
    };

    fetchActivityFeedOnly();

    return () => {
      isCancelled = true;
    };
  }, [activityFeedParams]);

  const handleRefresh = async () => {
    const requestId = ++analyticsRequestRef.current;
    setIsRefreshing(true);
    setError(null);
    try {
      const [analyticKpiData, allTicketsData, analyticFeedData, orderTrendData, workloadDistData] = await Promise.all([
        dashboardAPI.getAnalyticKpi(apiParams),
        dashboardAPI.getTickets(apiParams),
        dashboardAPI.getActivityFeed(activityFeedParams),
        dashboardAPI.getOrderTrend(apiParams),
        dashboardAPI.getWorkLoadDistribution(apiParams)
      ]);
      if (requestId !== analyticsRequestRef.current) {
        return;
      }
      setStatusCounts(analyticKpiData);
      setApprovalOrders(filterOrdersByStatus(allTicketsData, "awaiting_approval"));
      setExceptionOrders(filterOrdersByStatus(allTicketsData, "exception"));
      setCompletedOrders(filterOrdersByStatus(allTicketsData, "completed"));
      setAnalyticFeed(analyticFeedData);
      setOrderTrend(orderTrendData);
      
      // Transform workload data (snake_case to camelCase)
      const transformedWorkload = mapWorkload(workloadDistData || []);
      setWorkloadData((prev) => (sameWorkload(prev, transformedWorkload) ? prev : transformedWorkload));
    } catch (error) {
      const formattedError = ErrorHandler.formatError(error);
      setError(formattedError);
      ErrorHandler.handleApiError(error, 'Failed to refresh analytics data');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Calculate analytics from API data instead of mock orders
  const allApiOrders = [...approvalOrders, ...exceptionOrders, ...completedOrders];
  const ordersToAnalyze = allApiOrders.length > 0 ? allApiOrders : orders;

  if (isLoading) {
    return (
      <div className="p-6 flex items-center justify-center h-64">
        <div className="text-center">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-2" />
          <p className="text-sm text-slate-500">Loading analytics data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-3">
            <BarChart3 className="w-7 h-7 text-blue-600" />
            Analytics Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Workload distribution, trend analytics, and operational insights • {ordersToAnalyze.length} total orders analyzed
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium bg-white border border-sky-200 text-sky-700 rounded-lg hover:bg-sky-50 disabled:opacity-50 transition-colors"
          >
            {isRefreshing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RotateCw className="w-4 h-4" />
            )}
            Refresh
          </button>
          <DateRangePicker
            fromDate={fromDate}
            toDate={toDate}
            onFromChange={(val) => { setFromDate(val); if (toDate < val) setToDate(val); }}
            onToChange={setToDate}
            noOfDays={noOfDays}
            onNoOfDaysChange={setNoOfDays}
          />
        </div>
      </div>

      {/* Error Display */}
      {error && !errorDismissed && (
        <ErrorDisplay
          error={error}
          onRetry={fetchAllData}
          onDismiss={() => setErrorDismissed(true)}
          variant="simple"
        />
      )}

      <KPICards apiData={statusCounts} />

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="min-w-0 h-full">
          <TrendChart orderTrendData={orderTrend} periodLabel={trendPeriodLabel} />
        </div>
        <div className="min-w-0 h-full">
          <WorkloadChart workloadData={workloadData} />
        </div>
      </div>

      {/* Distribution Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Circuit Type Distribution */}
        {/* <div className="bg-white border border-sky-200 rounded-xl p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Circuit Type Distribution</h3>
          <div className="space-y-3">
            {Object.entries(circuitDist).map(([type, count]) => (
              <div key={type}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm text-slate-500">{type}</span>
                  <span className="text-sm font-mono text-slate-900">{count}</span>
                </div>
                <div className="h-2 bg-sky-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-500 rounded-full transition-all"
                    style={{ width: `${ordersToAnalyze.length > 0 ? (count / ordersToAnalyze.length) * 100 : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div> */}

        {/* Severity Distribution */}
        <div className="bg-white border border-sky-200 rounded-xl p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Severity Distribution</h3>
          <div className="space-y-3">
            {severityDistribution.length > 0 ? (
              severityDistribution.map((item) => (
                <div key={item.severity}>
                  {(() => {
                    const severityStyle = getSeverityStyle(String(item.severity ?? "unknown"));

                    return (
                  <div className="flex items-center justify-between mb-1">
                    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold ${severityStyle.text} bg-slate-50 border-slate-200`}>
                      <span className={`h-2.5 w-2.5 rounded-full ${severityStyle.dot}`} />
                      <span className="capitalize">{severityStyle.label}</span>
                    </span>
                    <span className="text-sm font-mono text-slate-900">{item.count}</span>
                  </div>
                  );
                  })()}
                  <div className="h-2 bg-sky-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${getSeverityStyle(String(item.severity ?? "unknown")).bar} rounded-full transition-all`}
                      style={{ width: `${ordersToAnalyze.length > 0 ? (item.count / ordersToAnalyze.length) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-500 col-span-full text-center">No severity distribution data available for the selected period.</p>
            )}
          </div>
        </div>

        {/* Activity Feed */}
        <ActivityFeed
          entries={analyticFeed}
          limit={activityFeedLimit}
          scrollable
          isLoading={isActivityFeedRefreshing}
          feedWindowLabel="Activity feed window: Last 24 hours"
          selectedLimit={activityFeedLimit}
          onLimitChange={setActivityFeedLimit}
        />
      </div>

      {/* System Validation Performance */}
      <div className="bg-white border border-sky-200 rounded-xl p-4 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-900 mb-4">System Validation Performance</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {validationPerformance.map((item) => {
            const { system, pass, fail, pass_rate } = item;
            return (
              <div
                key={system}
                className="bg-sky-50/50 border border-sky-200 rounded-xl p-4"
              >
                <h4 className="font-semibold text-slate-900 text-sm">{system}</h4>

                <p className="text-3xl font-bold text-emerald-600 mt-2">
                  {pass_rate}%
                </p>
                <p className="text-xs text-slate-500">Pass Rate</p>

                <div className="flex items-center gap-3 mt-2 text-xs">
                  <span className="text-emerald-600">{pass} passed</span>
                  <span className="text-red-600">{fail} failed</span>
                </div>
              </div>
            );
          })}
          {validationPerformance.length === 0 && (
            <p className="text-sm text-slate-500 col-span-full text-center">No validation performance data available for the selected period.</p>
          )}
        </div>

      </div>

    </div>
  );
}
