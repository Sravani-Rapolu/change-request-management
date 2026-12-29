"use client";

import { ListChecks, ShieldAlert } from "lucide-react";
import { useCheckRole } from "@disconnect/hooks/useIsAdmin";
import ReasonConfigPanel from "@disconnect/components/ReasonConfigPanel";

export default function ReasonConfigurationPage() {
  const { role } = useCheckRole();
  const isAdmin = role === "admin";

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-3">
            <ListChecks className="w-7 h-7 text-blue-600" />
            Status Reasons
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage the reasons available for the ticket status destinations configured by the backend.
          </p>
        </div>
        {isAdmin && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-50 border border-blue-200 text-blue-700 rounded-lg">
            <ShieldAlert className="w-3.5 h-3.5" />
            Admin only
          </span>
        )}
      </div>

      {isAdmin ? (
        <ReasonConfigPanel />
      ) : (
        <div className="bg-white border border-sky-200 rounded-xl p-10 shadow-sm flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mb-3">
            <ShieldAlert className="w-5 h-5 text-amber-500" />
          </div>
          <p className="text-sm font-semibold text-slate-900">Admin access required</p>
          <p className="text-xs text-slate-500 mt-1 max-w-sm">
            Only administrators can manage status reasons. Contact your administrator if a reason
            needs to be added or changed.
          </p>
        </div>
      )}
    </div>
  );
}
