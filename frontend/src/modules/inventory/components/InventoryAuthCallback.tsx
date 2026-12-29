"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  consumeInventoryPostLoginPath,
  createInventoryMsalInstance,
  INVENTORY_CLIENT_ID,
  inventoryLoginRequest,
} from "@/modules/inventory/utils/moduleAuthConfig";

export default function InventoryAuthCallback({ redirectTo }: { redirectTo: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const retrySignIn = async () => {
    setRetrying(true);
    try {
      const instance = await createInventoryMsalInstance();
      window.history.replaceState(window.history.state, "", window.location.pathname);
      await instance.loginRedirect({ scopes: [...inventoryLoginRequest.scopes] });
    } catch (error) {
      console.error("[Inventory Auth] Sign-in retry failed:", error);
      setRetrying(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const completeSignIn = async () => {
      try {
        const instance = await createInventoryMsalInstance();
        const result = await instance.handleRedirectPromise({
          navigateToLoginRequestUrl: false,
        });
        if (result?.account?.idTokenClaims?.aud === INVENTORY_CLIENT_ID) {
          instance.setActiveAccount(result.account);
        }
      } catch (error) {
        if (!cancelled) {
          console.error("[Inventory Auth] Callback failed:", error);
          setFailed(true);
        }
        return;
      }

      if (!cancelled) {
        router.replace(consumeInventoryPostLoginPath(redirectTo));
      }
    };

    void completeSignIn();
    return () => {
      cancelled = true;
    };
  }, [redirectTo, router]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-sky-50">
      <p className="text-sm text-slate-600" role={failed ? "alert" : "status"}>
        {retrying
          ? "Starting a new Inventory sign-in..."
          : failed
            ? "Inventory sign-in failed. Start a new sign-in to continue."
            : "Completing Inventory sign-in..."}
      </p>
      {failed && !retrying && (
        <button className="mt-4 rounded bg-sky-700 px-4 py-2 text-sm text-white" onClick={() => void retrySignIn()}>
          Try sign-in again
        </button>
      )}
    </div>
  );
}