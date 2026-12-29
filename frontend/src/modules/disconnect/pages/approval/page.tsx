"use client";

import { useCallback, useMemo, useState } from "react";
import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import { DisconnectOrder } from "@disconnect/types";
import dashboardAPI from "@disconnect/utils/dashboardAPI";
import OrderTable from "@disconnect/components/OrderTable";
import OrderDetailModal from "@disconnect/components/OrderDetailModal";
import ErrorDisplay from "@shared/components/ErrorDisplay";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useQueryWithError, useMutationWithError } from "@disconnect/utils/queryHooks";
import DateRangePicker from "@disconnect/components/DateRangePicker";
import { useDateFilter } from "@disconnect/hooks/useDateFilter";
import { useTicketDetails } from "@disconnect/hooks/useTicketDetails";
import RefreshButton from "@disconnect/components/RefreshButton";

export default function ApprovalQueuePage() {
  const queryClient = useQueryClient();
  const [selectedOrder, setSelectedOrder] = useState<DisconnectOrder | null>(null);
  const { fromDate, toDate, noOfDays, workflowType, apiParams, setFromDate, setToDate, setNoOfDays } = useDateFilter();
  const approvalQueryKey = useMemo(
    () => ["approval_queue", noOfDays ?? fromDate, noOfDays ?? toDate, workflowType],
    [noOfDays, fromDate, toDate, workflowType]
  );

  const { 
    data: approvalOrders = [], 
    isLoading, 
    isFetching: isApprovalFetching,
    refetch: refetchApprovals,
    displayError: approvalsError,
    clearError: clearApprovalsError 
  } = useQueryWithError<DisconnectOrder[]>({
    queryKey: approvalQueryKey,
    queryFn: () => dashboardAPI.getTickets({ ...apiParams, status: "awaiting_approval" }),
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

  // Approve via API → /api/dashboard/approve_validation
  const {
    mutate: approveOrder,
    isPending: isApprovePending,
    displayError: approveError,
    clearError: clearApproveError
  } = useMutationWithError({
    mutationFn: (ticketId: string) =>
      dashboardAPI.initiateDisconnectOrder(ticketId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["approval_queue"] });
      queryClient.invalidateQueries({ queryKey: ["status_counts"] });
    },
  });

  const handleApprove = useCallback(
    (orderId: string) => {
      approveOrder(orderId);
    },
    [approveOrder]
  );

  const handleReject = useCallback(
    (orderId: string) => {
      // Reject could use same endpoint or a dedicated one; reuse for now
      approveOrder(orderId);
    },
    [approveOrder]
  );

  const handleRefresh = useCallback(() => {
    return refetchApprovals();
  }, [refetchApprovals]);

  const handleCloseOrderDetail = useCallback(() => {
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
      {approvalsError && (
        <ErrorDisplay 
          error={approvalsError}
          onRetry={handleRefresh}
          onDismiss={() => clearApprovalsError()}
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
      
      {approveError && (
        <ErrorDisplay 
          error={approveError}
          onDismiss={() => clearApproveError()}
          variant="simple"
        />
      )}
      
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-3">
            <CheckCircle2 className="w-7 h-7 text-amber-500" />
            Approval Queue
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Orders awaiting human review and disconnect approval • {approvalOrders.length} pending
          </p>
        </div>
        <div className="flex items-center gap-3">
          <RefreshButton onClick={handleRefresh} isFetching={isApprovalFetching} />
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

      {/* Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <p className="text-2xl font-bold text-amber-600">{approvalOrders.length}</p>
          <p className="text-xs text-slate-500">Awaiting Approval</p>
        </div>
      </div>

      <OrderTable
        orders={approvalOrders}
        onSelectOrder={setSelectedOrder}
        showUserID
        // showActions
        onApprove={handleApprove}
        onReject={handleReject}
        downloadParams={{ ...apiParams, status: "awaiting_approval" }}
        onRefresh={handleRefresh}
      />

      {selectedOrder && (
        <OrderDetailModal
          order={ticketDetails || selectedOrder}
          onClose={handleCloseOrderDetail}
          onRefresh={handleRefresh}
        />
      )}
    </div>
  );
}
