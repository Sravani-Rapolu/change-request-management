"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  createImChangeMsalInstance,
  getImChangeClientId,
} from "@im-change-ui/utils/moduleAuthConfig";

export default function ImChangeAuthCallback({ redirectTo }: { redirectTo: string }) {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    const completeSignIn = async () => {
      try {
        const instance = await createImChangeMsalInstance(redirectTo);
        const result = await instance.handleRedirectPromise({
          navigateToLoginRequestUrl: false,
        });
        if (result?.account?.idTokenClaims?.aud === getImChangeClientId(redirectTo)) {
          instance.setActiveAccount(result.account);
        }
      } catch (error) {
        console.error("[IM Change Auth] Callback failed:", error);
      }

      if (!cancelled) {
        router.replace(redirectTo);
      }
    };

    void completeSignIn();
    return () => {
      cancelled = true;
    };
  }, [redirectTo, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-sky-50">
      <p className="text-sm text-slate-600">Completing sign-in...</p>
    </div>
  );
}