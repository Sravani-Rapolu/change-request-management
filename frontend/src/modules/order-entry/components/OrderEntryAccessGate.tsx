"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { AccountInfo } from "@azure/msal-browser";
import OrderEntryAccessRequired from "@/app/askops/components/OrderEntryAccessRequired";
import {
  createOrderEntryMsalInstance,
  loadOrderEntryAuthSettings,
  orderEntryLoginRequest,
} from "../utils/moduleAuthConfig";
import { hasOrderEntryAccess } from "../utils/access";
import type { OrderEntryAuthSettings } from "../utils/serverAuthConfig";
import { isOrderEntryAssignmentError } from "@shared/utils/orderEntryAuthConfig";

type AuthState = "idle" | "checking" | "authorized" | "denied" | "error";

export default function OrderEntryAccessGate({
  children,
  enabled = true,
  fallback,
  onBack,
  embedded = false,
}: {
  children: ReactNode;
  enabled?: boolean;
  fallback?: ReactNode;
  onBack?: () => void;
  embedded?: boolean;
}) {
  const [authState, setAuthState] = useState<AuthState>("idle");
  const [settings, setSettings] = useState<OrderEntryAuthSettings | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setAuthState("idle");
      return;
    }

    let cancelled = false;
    setAuthState("checking");

    const authenticate = async () => {
      try {
        const authSettings = await loadOrderEntryAuthSettings();
        if (cancelled) return;
        setSettings(authSettings);

        const instance = await createOrderEntryMsalInstance();
        await instance.handleRedirectPromise();
        if (cancelled) return;

        const account: AccountInfo | null = instance.getAllAccounts().find(
          (candidate) =>
            (candidate.idTokenClaims as { aud?: string } | undefined)?.aud?.toLowerCase() ===
            authSettings.clientId.toLowerCase(),
        ) ?? null;

        if (!account) {
          await instance.loginRedirect({ scopes: [...orderEntryLoginRequest.scopes] });
          return;
        }

        instance.setActiveAccount(account);
        const claims = account.idTokenClaims as Record<string, unknown> | undefined;
        const roles = Array.isArray(claims?.roles)
          ? claims.roles.filter((claim): claim is string => typeof claim === "string")
          : [];
        const groups = Array.isArray(claims?.groups)
          ? claims.groups.filter((claim): claim is string => typeof claim === "string")
          : [];

        if (!cancelled) {
          setAuthState(
            hasOrderEntryAccess(
              roles,
              groups,
              authSettings,
              typeof claims?.aud === "string" ? claims.aud : undefined,
            ) ? "authorized" : "denied",
          );
        }
      } catch (error) {
        console.error("[Order Entry Auth] Module sign-in failed:", error);
        if (!cancelled) {
          setAuthState(isOrderEntryAssignmentError(error) ? "denied" : "error");
        }
      }
    };

    void authenticate();
    return () => {
      cancelled = true;
    };
  }, [attempt, enabled]);

  if (!enabled) return <>{children}</>;

  if (authState === "authorized") return <>{children}</>;

  if (authState === "denied") {
    return fallback ? <>{fallback}</> : (
      <OrderEntryAccessRequired
        accessClaims={settings?.accessClaims ?? []}
        onBack={onBack}
        embedded={embedded}
      />
    );
  }

  if (authState === "error") {
    return (
      <main className="flex min-h-full items-center justify-center px-6 py-12">
        <section className="text-center">
          <p className="text-sm text-slate-600" role="alert">
            Order Entry sign-in could not be completed. Please try again.
          </p>
          <button
            type="button"
            onClick={() => setAttempt((current) => current + 1)}
            className="mt-4 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
          >
            Retry sign-in
          </button>
        </section>
      </main>
    );
  }

  return (
    <div className="flex min-h-full items-center justify-center px-6 py-12" role="status">
      <p className="text-sm text-slate-600">Verifying Order Entry access...</p>
    </div>
  );
}
