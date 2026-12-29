import React from "react";

interface TicketCardProps {
  id: string;
  status: string;
  summary: string;
  onApprove?: (id: string) => void;
  onView?: (id: string) => void;
}

const statusColors: Record<string, string> = {
  Approved: "bg-green-100 text-green-800",
  Pending: "bg-yellow-100 text-yellow-800",
  Rejected: "bg-red-100 text-red-800",
  // Add more statuses as needed
};

export const TicketCard: React.FC<TicketCardProps> = ({ id, status, summary, onApprove, onView }) => {
  return (
    <div className="w-full max-w-sm rounded-lg shadow-md p-4 bg-white flex flex-col gap-2 border border-gray-200 hover:shadow-lg transition">
      <div className="flex items-center justify-between">
        <span className={`px-2 py-1 rounded text-xs font-semibold ${statusColors[status] || "bg-gray-100 text-gray-800"}`}>{status}</span>
        <button
          className="text-blue-600 hover:underline text-xs"
          onClick={() => onView && onView(id)}
        >
          View
        </button>
      </div>
      <div className="text-gray-900 font-medium text-base truncate">{summary}</div>
      {onApprove && (
        <button
          className="mt-2 bg-blue-500 hover:bg-blue-600 text-white py-1 px-3 rounded text-sm self-end"
          onClick={() => onApprove(id)}
        >
          Approve
        </button>
      )}
    </div>
  );
};
