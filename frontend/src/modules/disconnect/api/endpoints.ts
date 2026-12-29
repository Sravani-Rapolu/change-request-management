export const disconnectApiEndpoints = {
  statusCounts: "/api/disconnect/get_status_counts",
  approvalQueue: "/api/disconnect/get_approval_queue",
  exceptionQueue: "/api/disconnect/get_exception_queue",
  completedTickets: "/api/disconnect/get_completed_tickets",
  ticketDetails: "/api/disconnect/get_ticket_details",
  downloadScrubTemplate: "/api/disconnect/download_scrub_template",
  retryValidation: "/api/disconnect/retry_validation",
  approveValidation: "/api/disconnect/approve_validation",
  updateTicketStatus: "/api/disconnect/update_ticket_status",
  agentActions: "/api/disconnect/agent/actions",
  agentManifest: "/api/disconnect/agent/manifest",
} as const;
