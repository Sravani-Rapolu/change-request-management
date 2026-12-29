"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ASKOPS_CLIENT_ID, askopsLoginRequest, createAskOpsMsalInstance } from "@shared/utils/askopsAuthConfig";
import { useAuthStore } from "@disconnect/store/authStore";
import { buildAuthAccount } from "@disconnect/store/authStore";

export default function AskOpsAuthCallbackPage() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const setDisconnectAccount = useAuthStore((s) => s.setAccount);

  const retrySignIn = async () => {
    setRetrying(true);
    try {
      const instance = await createAskOpsMsalInstance();
      window.history.replaceState(window.history.state, "", window.location.pathname);
      await instance.loginRedirect({ scopes: [...askopsLoginRequest.scopes] });
    } catch (error) {
      console.error("[AskOps Auth] Sign-in retry failed:", error);
      setRetrying(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const completeSignIn = async () => {
      try {
        const instance = await createAskOpsMsalInstance();
        const result = await instance.handleRedirectPromise({
          navigateToLoginRequestUrl: false,
        });
        if (cancelled) return;

        const account = [result?.account, instance.getActiveAccount(), ...instance.getAllAccounts()]
          .find((candidate) => candidate?.idTokenClaims?.aud === ASKOPS_CLIENT_ID);
        if (!account) throw new Error("No account was issued for the AskOps client ID.");

        instance.setActiveAccount(account);
        
        // Store the account in disconnect auth store for use in modules
        // Role permissions will be checked at module level
        const authAccount = buildAuthAccount(account as Parameters<typeof buildAuthAccount>[0]);
        setDisconnectAccount(authAccount);
        
        // Immediately redirect to home without role checks
        // Individual modules (AskInventory, AskOrderEntry, AskDisconnect) will handle their own permission checks
        router.replace("/home");
      } catch (error) {
        console.error("[AskOps Auth] Callback failed:", error);
        if (!cancelled) {
          setFailed(true);
        }
      }
    };

    void completeSignIn();
    return () => {
      cancelled = true;
    };
  }, [router, setDisconnectAccount]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-sky-50">
      <p className="text-sm text-slate-600" role={failed ? "alert" : "status"}>
        {retrying
          ? "Starting a new AskOps sign-in..."
          : failed
            ? "AskOps sign-in failed. Start a new sign-in to continue."
            : "Completing AskOps sign-in..."}
      </p>
      {failed && !retrying && (
        <button className="mt-4 rounded bg-sky-700 px-4 py-2 text-sm text-white" onClick={() => void retrySignIn()}>
          Try sign-in again
        </button>
      )}
    </main>
  );
}