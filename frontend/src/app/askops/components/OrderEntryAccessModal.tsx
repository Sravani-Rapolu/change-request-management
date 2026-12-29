/**
 * Order Entry Access Denied Modal
 * Displays when user attempts to access Order Entry without required role
 * Shows the environment-specific Azure AD roles required for access
 */

"use client";

import React from "react";
import { AlertCircle, ExternalLink, X } from "lucide-react";
import { INVENTORY_MYACCESS_URL } from "@/modules/inventory/utils/moduleAuthConfig";
import { getAllOrderEntryEnvironmentRoles, ORDER_ENTRY_CONFIG } from "@shared/utils/orderEntryAuthConfig";

interface OrderEntryAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function OrderEntryAccessModal({
  isOpen,
  onClose,
}: OrderEntryAccessModalProps) {
  if (!isOpen) return null;

  const environmentRoles = getAllOrderEntryEnvironmentRoles();

  const handleRequestAccess = () => {
    window.open(INVENTORY_MYACCESS_URL, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-2xl rounded-lg border border-amber-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="mb-4 flex items-start justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-amber-100 p-2">
              <AlertCircle className="h-5 w-5 text-amber-600" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Access Required
              </h2>
              <p className="text-sm text-slate-500">
                Order Entry Assistant
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="mb-6 space-y-4">
          <p className="text-sm leading-6 text-slate-600">
            Your account does not have access to the {ORDER_ENTRY_CONFIG.displayName}.
            To use this feature, request membership in one of the roles listed below in MyAccess:
          </p>

          {/* Environment-specific roles */}
          <div className="space-y-4">
            {environmentRoles.map((envConfig) => (
              <div key={envConfig.environment} className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-800">
                  {envConfig.environment}
                </h3>
                <div className="space-y-2 pl-2 border-l-2 border-amber-300">
                  {envConfig.roles.map((role) => (
                    <div
                      key={role}
                      className="rounded-lg bg-amber-50 px-4 py-2.5 flex items-center gap-2"
                    >
                      <span className="text-amber-600 font-semibold text-xs">•</span>
                      <p className="font-mono text-sm font-semibold text-amber-900">
                        {role}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs leading-5 text-slate-500">
            {ORDER_ENTRY_CONFIG.description}
          </p>

          <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
            <p className="text-xs font-medium text-blue-900">
              💡 Tip: Search for the role name from your required environment in MyAccess to request membership
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleRequestAccess}
            className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
          >
            <span>Request Access</span>
            <ExternalLink size={16} />
          </button>
        </div>

        {/* Footer Note */}
        <p className="mt-4 text-center text-xs text-slate-400">
          You&apos;ll be redirected to MyAccess to submit your request
        </p>
      </div>
    </div>
  );
}
