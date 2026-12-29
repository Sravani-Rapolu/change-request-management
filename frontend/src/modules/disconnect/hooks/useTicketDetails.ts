import { DisconnectOrder } from "@disconnect/types";
import dashboardAPI, { mapTicketDetailsToOrder } from "@disconnect/utils/dashboardAPI";
import { useQueryWithError } from "@disconnect/utils/queryHooks";

/**
 * Shared hook for fetching ticket details when an order is selected.
 * Used across approval, completed, and exception queue pages.
 */
export function useTicketDetails(selectedOrder: DisconnectOrder | null) {
  const ticketId = selectedOrder?.ticket_id || selectedOrder?.id;
  return useQueryWithError<DisconnectOrder>({
    queryKey: ["ticket_details", ticketId],
    queryFn: async () => {
      const response = await dashboardAPI.getTicketDetails(selectedOrder!.ticket_id || selectedOrder!.id);
      return mapTicketDetailsToOrder(selectedOrder!, response);
    },
    enabled: !!selectedOrder,
  });
}
