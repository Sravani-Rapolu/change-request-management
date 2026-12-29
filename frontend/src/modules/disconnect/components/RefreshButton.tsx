"use client";

import { Loader2, RotateCw } from "lucide-react";

interface RefreshButtonProps {
  onClick: () => void;
  isFetching: boolean;
}

/**
 * Shared refresh button used across queue pages (approval, completed, exceptions).
 */
export default function RefreshButton({ onClick, isFetching }: RefreshButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={isFetching}
      className="flex items-center gap-2 px-3 py-2 text-sm font-medium bg-white border border-sky-200 text-sky-700 rounded-lg hover:bg-sky-50 disabled:opacity-50 transition-colors"
    >
      {isFetching ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : (
        <RotateCw className="w-4 h-4" />
      )}
      Refresh
    </button>
  );
}
