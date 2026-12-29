"use client";

import { useCallback, useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { DisconnectOrder, ActivityLogEntry } from "@disconnect/types";
import dashboardAPI from "@disconnect/utils/dashboardAPI";
import OrderTable from "@disconnect/components/OrderTable";
import OrderDetailModal from "@disconnect/components/OrderDetailModal";
import ErrorDisplay from "@shared/components/ErrorDisplay";
import { CircleCheck, Loader2 } from "lucide-react";
import { useQueryWithError } from "@disconnect/utils/queryHooks";
import DateRangePicker from "@disconnect/components/DateRangePicker";
import { useDateFilter } from "@disconnect/hooks/useDateFilter";
import { useTicketDetails } from "@disconnect/hooks/useTicketDetails";
import RefreshButton from "@disconnect/components/RefreshButton";

export default function CompletedQueuePage() {
  const [selectedOrder, setSelectedOrder] = useState<DisconnectOrder | null>(null);
  const [showActivity, setShowActivity] = useState(false);
  const { fromDate, toDate, noOfDays, workflowType, apiParams, setFromDate, setToDate, setNoOfDays } = useDateFilter();

  const { 
    data: completedOrders = [], 
    isLoading, 
    isFetching: isCompletedFetching,
    refetch: refetchCompleted,
    displayError: completedError,
    clearError: clearCompletedError 
  } = useQueryWithError<DisconnectOrder[]>({
    queryKey: ["completed_tickets", noOfDays ?? fromDate, noOfDays ?? toDate, workflowType],
    queryFn: () => dashboardAPI.getTickets({ ...apiParams, status: "completed" }),
      staleTime: 5 * 60 * 1000,
      placeholderData: keepPreviousData,
      refetchOnMount: true,
      refetchOnWindowFocus: false,
  });

  // Fetch ticket details when an order is selected
  const {
    data: ticketDetails,
    displayError: ticketDetailsError,
    clearError: clearTicketDetailsError,
  } = useTicketDetails(selectedOrder);

  // Load mock activity data with React Query
  const { 
    data: activityData = [], 
    displayError: activityError,
    clearError: clearActivityError 
  } = useQueryWithError<ActivityLogEntry[]>({
    queryKey: ["activity_data"],
    queryFn: () => fetch("/mock/activity_data.json").then((r) => r.json()),
    enabled: showActivity,
  });

  const handleRefresh = useCallback(() => {
    return refetchCompleted();
  }, [refetchCompleted]);

  const handleCloseModal = useCallback(() => {
    setSelectedOrder(null);
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      {/* Error displays */}
      {completedError && (
        <ErrorDisplay 
          error={completedError}
          onRetry={() => refetchCompleted()}
          onDismiss={() => clearCompletedError()}
          variant="simple"
        />
      )}
      
      {ticketDetailsError && (
        <ErrorDisplay 
          error={ticketDetailsError}
          onDismiss={() => clearTicketDetailsError()}
          variant="simple"
        />
      )}
      
      {activityError && (
        <ErrorDisplay 
          error={activityError}
          onDismiss={() => clearActivityError()}
          variant="simple"
        />
      )}
      
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-3">
            <CircleCheck className="w-7 h-7 text-emerald-500" />
            Completed Queue
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Successfully processed disconnect orders • {completedOrders.length} completed
          </p>
        </div>
        <div className="flex items-center gap-3">
          <RefreshButton onClick={handleRefresh} isFetching={isCompletedFetching} />
          <DateRangePicker
            fromDate={fromDate}
            toDate={toDate}
            onFromChange={setFromDate}
            onToChange={setToDate}
            noOfDays={noOfDays}
            onNoOfDaysChange={setNoOfDays}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
          <p className="text-2xl font-bold text-emerald-600">{completedOrders.length}</p>
          <p className="text-xs text-slate-500">Total Completed</p>
        </div>
      </div>

      <OrderTable orders={completedOrders} onSelectOrder={setSelectedOrder} showUserID showScrubDownload onRefresh={handleRefresh} downloadParams={{ ...apiParams, status: "completed" }} />

      {selectedOrder && (
        <OrderDetailModal
          order={ticketDetails || selectedOrder}
          onClose={handleCloseModal}
          onRefresh={handleRefresh}
        />
      )}
    </div>
  );
}
