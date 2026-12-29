"use client";

import { useCallback, useState } from "react";
import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import { DisconnectOrder } from "@disconnect/types";
import dashboardAPI from "@disconnect/utils/dashboardAPI";
import OrderTable from "@disconnect/components/OrderTable";
import OrderDetailModal from "@disconnect/components/OrderDetailModal";
import ErrorDisplay from "@shared/components/ErrorDisplay";
import { AlertTriangle, RotateCw, Loader2 } from "lucide-react";
import { useQueryWithError, useMutationWithError } from "@disconnect/utils/queryHooks";
import DateRangePicker from "@disconnect/components/DateRangePicker";
import { useDateFilter } from "@disconnect/hooks/useDateFilter";
import { useTicketDetails } from "@disconnect/hooks/useTicketDetails";
import RefreshButton from "@disconnect/components/RefreshButton";

export default function ExceptionsQueuePage() {
  const queryClient = useQueryClient();
  const [selectedOrder, setSelectedOrder] = useState<DisconnectOrder | null>(null);
  const { fromDate, toDate, noOfDays, workflowType, apiParams, setFromDate, setToDate, setNoOfDays } = useDateFilter();

  const {
    data: exceptionOrders = [],
    isLoading,
    isFetching: isExceptionFetching,
    refetch: refetchExceptions,
    displayError: exceptionsError,
    clearError: clearExceptionsError
  } = useQueryWithError<DisconnectOrder[]>({
    queryKey: ["exception_queue", noOfDays ?? fromDate, noOfDays ?? toDate, workflowType],
    queryFn: () => dashboardAPI.getTickets({ ...apiParams, status: "exception" }),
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

  // Retry validation mutation → calls /api/dashboard/retry_validation + retry_validation_agent via /api/copilotkit
  const {
    mutate: retryValidation,
    isPending: isRetryPending,
    isSuccess: isRetrySuccess,
    displayError: retryError,
    clearError: clearRetryError
  } = useMutationWithError({
    mutationFn: async (ticketId: string) => {
      // const retryRes = await dashboardAPI.retryValidation({ ticketId });

      // Run retry_validation_agent via copilotkit endpoint
      await fetch("/api/copilotkit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `retry_validation for ticket ${ticketId}`,
          threadId: `retry-${ticketId}`,
        }),
      });

      return; // retryRes is commented out
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["exception_queue"] });
      queryClient.invalidateQueries({ queryKey: ["status_counts"] });
    },
  });

  const handleRefresh = useCallback(() => {
    return refetchExceptions();
  }, [refetchExceptions]);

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
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-3">
            <AlertTriangle className="w-7 h-7 text-red-500" />
            Exception Queue
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Orders with validation failures requiring investigation • {exceptionOrders.length} exceptions
          </p>
        </div>
        <div className="flex items-center gap-3">
          <RefreshButton onClick={handleRefresh} isFetching={isExceptionFetching} />
          <DateRangePicker
            fromDate={fromDate}
            toDate={toDate}
            onFromChange={setFromDate}
            onToChange={setToDate}
            noOfDays={noOfDays}
            onNoOfDaysChange={setNoOfDays}
          />
          {selectedOrder && (
            <button
              onClick={() => retryValidation(selectedOrder.id)}
              disabled={isRetryPending}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-lg transition-colors"
            >
              {isRetryPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RotateCw className="w-4 h-4" />
              )}
              Retry Validation
            </button>
          )}
        </div>
      </div>

      {/* Error displays */}
      {exceptionsError && (
        <ErrorDisplay
          error={exceptionsError}
          onRetry={() => refetchExceptions()}
          onDismiss={() => clearExceptionsError()}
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

      {retryError && (
        <ErrorDisplay
          error={retryError}
          onRetry={() => selectedOrder && retryValidation(selectedOrder.id)}
          onDismiss={() => clearRetryError()}
          variant="simple"
        />
      )}

      {/* Retry success feedback */}
      {isRetrySuccess && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-700">
          Validation retry queued successfully — AI agent is re-validating across all systems.
        </div>
      )}

      {/* Summaries */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <p className="text-2xl font-bold text-red-600">{exceptionOrders.length}</p>
          <p className="text-xs text-slate-500">Total Exceptions</p>
        </div>
      </div>

      <OrderTable orders={exceptionOrders} onSelectOrder={setSelectedOrder} showUserID showFailedNodes onRefresh={handleRefresh} downloadParams={{ ...apiParams, status: "exception" }} />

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
