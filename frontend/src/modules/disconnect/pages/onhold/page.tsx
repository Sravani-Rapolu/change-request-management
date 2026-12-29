"use client";

import { useCallback, useMemo, useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { CirclePause, Loader2 } from "lucide-react";
import type { DisconnectOrder } from "@disconnect/types";
import dashboardAPI from "@disconnect/utils/dashboardAPI";
import { useQueryWithError } from "@disconnect/utils/queryHooks";
import { useDateFilter } from "@disconnect/hooks/useDateFilter";
import { useTicketDetails } from "@disconnect/hooks/useTicketDetails";
import OrderTable from "@disconnect/components/OrderTable";
import OrderDetailModal from "@disconnect/components/OrderDetailModal";
import DateRangePicker from "@disconnect/components/DateRangePicker";
import RefreshButton from "@disconnect/components/RefreshButton";
import ErrorDisplay from "@shared/components/ErrorDisplay";

export default function OnHoldQueuePage() {
  const [selectedOrder, setSelectedOrder] = useState<DisconnectOrder | null>(null);
  const { fromDate, toDate, noOfDays, workflowType, apiParams, setFromDate, setToDate, setNoOfDays } = useDateFilter();
  const queryKey = useMemo(() => ["onhold_queue", noOfDays ?? fromDate, noOfDays ?? toDate, workflowType], [noOfDays, fromDate, toDate, workflowType]);
  const { data: orders = [], isLoading, isFetching, refetch, displayError, clearError } = useQueryWithError<DisconnectOrder[]>({
    queryKey,
    queryFn: () => dashboardAPI.getTickets({ ...apiParams, status: "hold" }),
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });
  const { data: ticketDetails, displayError: ticketDetailsError, clearError: clearTicketDetailsError } = useTicketDetails(selectedOrder);
  const handleRefresh = useCallback(() => { void refetch(); }, [refetch]);

  if (isLoading) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-amber-600" /></div>;

  return <div className="animate-fade-in space-y-6 p-6">
    {displayError && <ErrorDisplay error={displayError} onRetry={handleRefresh} onDismiss={clearError} variant="simple" />}
    {ticketDetailsError && <ErrorDisplay error={ticketDetailsError} onDismiss={clearTicketDetailsError} variant="simple" />}
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="flex items-center gap-3 text-2xl font-bold text-slate-900"><CirclePause className="h-7 w-7 text-amber-500" />On Hold Queue</h1><p className="mt-1 text-sm text-slate-500">Disconnect orders paused pending action - {orders.length} on hold</p></div>
      <div className="flex items-center gap-3"><RefreshButton onClick={handleRefresh} isFetching={isFetching} /><DateRangePicker fromDate={fromDate} toDate={toDate} onFromChange={setFromDate} onToChange={setToDate} noOfDays={noOfDays} onNoOfDaysChange={setNoOfDays} /></div>
    </div>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-2xl font-bold text-amber-600">{orders.length}</p><p className="text-xs text-slate-500">Total On Hold</p></div>
    </div>
    <OrderTable orders={orders} onSelectOrder={setSelectedOrder} showUserID onRefresh={handleRefresh} downloadParams={{ ...apiParams, status: "hold" }} />
    {selectedOrder && <OrderDetailModal order={ticketDetails || selectedOrder} onClose={() => setSelectedOrder(null)} onRefresh={handleRefresh} />}
  </div>;
}