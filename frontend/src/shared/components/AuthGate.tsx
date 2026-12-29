"use client";

import { ReactNode, useEffect, useRef } from "react";
import { useAuth } from "@disconnect/utils/auth-context";
import { Loader2 } from "lucide-react";

/**
 * AuthGate – SSO authentication boundary.
 *
 * Renders children ONLY when the user is fully authenticated.
 * During initializing/authenticating states, shows a smooth loading indicator.
 * When unauthenticated, automatically triggers the SSO login redirect.
 *
 * This prevents any flash of unauthenticated content (flicker-free).
 */
export default function AuthGate({ children }: { children: ReactNode }) {
  const { status, login } = useAuth();
  const loginAttempted = useRef(false);

  // Trigger login redirect once when unauthenticated
  useEffect(() => {
    if (status === "unauthenticated" && !loginAttempted.current) {
      loginAttempted.current = true;
      login();
    }
  }, [status, login]);

  // Still initializing MSAL / processing redirect — show spinner
  if (status === "initializing" || status === "authenticating") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-sky-50">
        <div className="text-center">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-600">
            {status === "authenticating" ? "Signing in..." : "Initializing..."}
          </p>
        </div>
      </div>
    );
  }

  // Not authenticated — show spinner while redirect fires
  if (status === "unauthenticated") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-sky-50">
        <div className="text-center">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-600">Redirecting to sign-in...</p>
        </div>
      </div>
    );
  }

  // Authenticated — render children
  return <>{children}</>;
}