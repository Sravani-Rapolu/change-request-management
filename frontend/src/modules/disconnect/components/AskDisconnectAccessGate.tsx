"use client";

import { useCheckRole } from "@disconnect/hooks/useIsAdmin";

/**
 * AskDisconnectAccessGate provides role-based access control for AskDisconnect module.
 * This follows the same pattern as InventoryAccessGate for consistency.
 * 
 * Currently, AskDisconnect is accessible to users with "user" or "admin" appRole.
 * If role restrictions are needed in the future, add them here.
 */
export default function AskDisconnectAccessGate({
  children,
  embedded = false,
}: {
  children: React.ReactNode;
  embedded?: boolean;
}) {
  const { role } = useCheckRole();

  // Allow access if user has either "user" or "admin" role
  const hasAccess = role === "user" || role === "admin";

  if (!hasAccess) {
    return (
      <main className={`flex items-center justify-center px-6 py-12 ${embedded ? "min-h-full" : "min-h-screen bg-sky-50"}`}>
        <section className="w-full max-w-xl rounded-xl border border-sky-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">
            AskDisconnect access required
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Your account does not have access to this AskDisconnect page.
            {" "}
            Please contact your administrator to request access.
          </p>
        </section>
      </main>
    );
  }

  return <>{children}</>;
}
