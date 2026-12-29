"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { AccountInfo } from "@azure/msal-browser";
import {
  ASKOPS_ORDER_ENTRY_RETURN_SELECTION_KEY,
  ASKOPS_SELECTED_AGENT_STORAGE_KEY,
} from "@shared/constants/askopsAgentSelection";
import { isOrderEntryAssignmentError } from "@shared/utils/orderEntryAuthConfig";
import OrderEntryAccessRequired from "@/app/askops/components/OrderEntryAccessRequired";
import {
  createOrderEntryMsalInstance,
  loadOrderEntryAuthSettings,
  orderEntryLoginRequest,
} from "@order-entry/utils/moduleAuthConfig";
import type { OrderEntryAuthSettings } from "@order-entry/utils/serverAuthConfig";

type CallbackState = "completing" | "denied" | "failed";

export default function OrderEntryAuthCallbackPage() {
  const router = useRouter();
  const [state, setState] = useState<CallbackState>("completing");
  const [settings, setSettings] = useState<OrderEntryAuthSettings | null>(null);
  const [retrying, setRetrying] = useState(false);

  const returnToPreviousAssistant = () => {
    const storedSelection = sessionStorage.getItem(ASKOPS_ORDER_ENTRY_RETURN_SELECTION_KEY);
    sessionStorage.removeItem(ASKOPS_ORDER_ENTRY_RETURN_SELECTION_KEY);

    let selection = {
      agentId: "askops-agent",
      runtimeUrl: "/api/copilotkit/askops",
      path: ["askops"],
    };

    try {
      const parsed = storedSelection ? JSON.parse(storedSelection) : null;
      if (
        parsed?.agentId &&
        typeof parsed.runtimeUrl === "string" &&
        parsed.runtimeUrl.startsWith("/api/copilotkit") &&
        Array.isArray(parsed.path) &&
        parsed.path.every((part: unknown) => typeof part === "string")
      ) {
        selection = parsed;
      }
    } catch {
      // Return to AskOps home if the saved selection is malformed.
    }

    localStorage.setItem(ASKOPS_SELECTED_AGENT_STORAGE_KEY, JSON.stringify(selection));
    router.replace("/home");
  };

  const retrySignIn = async () => {
    setRetrying(true);
    try {
      const instance = await createOrderEntryMsalInstance();
      window.history.replaceState(window.history.state, "", window.location.pathname);
      await instance.loginRedirect({ scopes: [...orderEntryLoginRequest.scopes] });
    } catch (error) {
      console.error("[Order Entry Auth] Sign-in retry failed:", error);
      setRetrying(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const completeSignIn = async () => {
      try {
        const authSettings = await loadOrderEntryAuthSettings();
        if (cancelled) return;
        setSettings(authSettings);

        const instance = await createOrderEntryMsalInstance();
        const result = await instance.handleRedirectPromise({
          navigateToLoginRequestUrl: false,
        });
        if (cancelled) return;

        const account: AccountInfo | null = [
          result?.account,
          instance.getActiveAccount(),
          ...instance.getAllAccounts(),
        ].find((candidate) =>
          (candidate?.idTokenClaims as { aud?: string } | undefined)?.aud?.toLowerCase() ===
          authSettings.clientId.toLowerCase(),
        ) ?? null;

        if (!account) throw new Error("No account was issued for the Order Entry client ID.");

        instance.setActiveAccount(account);
        router.replace("/home");
      } catch (error) {
        console.error("[Order Entry Auth] Callback failed:", error);
        if (!cancelled) {
          setState(isOrderEntryAssignmentError(error) ? "denied" : "failed");
        }
      }
    };

    void completeSignIn();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (state === "denied") {
    return (
      <OrderEntryAccessRequired
        accessClaims={settings?.accessClaims ?? []}
        onBack={returnToPreviousAssistant}
      />
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-sky-50">
      <section className="text-center">
        <p className="text-sm text-slate-600" role={state === "failed" ? "alert" : "status"}>
          {retrying
            ? "Starting a new Order Entry sign-in..."
            : state === "failed"
              ? "Order Entry sign-in failed. Start a new sign-in to continue."
              : "Completing Order Entry sign-in..."}
        </p>
        {state === "failed" && !retrying && (
          <button
            className="mt-4 rounded bg-sky-700 px-4 py-2 text-sm text-white"
            onClick={() => void retrySignIn()}
          >
            Try sign-in again
          </button>
        )}
      </section>
    </main>
  );
}
