"use client";

/**
 * Network Planning OAuth Redirect Callback Page
 * 
 * This page handles the OAuth redirect from Azure Entra after the user logs in.
 * - Completes the MSAL login flow by calling handleRedirectPromise()
 * - Sets session flag to indicate login is complete
 * - Redirects back to Network Planning module
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createNetworkPlanningMsalInstance } from "@network-planning/utils/moduleAuthConfig";

export default function NetworkPlanningAuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    const completeSignIn = async () => {
      try {
        // Get Network Planning MSAL instance
        const instance = await createNetworkPlanningMsalInstance();
        
        // Handle the OAuth redirect promise to complete login
        const result = await instance.handleRedirectPromise({
          navigateToLoginRequestUrl: false,
        });

        const account = result?.account ?? null;
        if (account) {
          instance.setActiveAccount(account);
          sessionStorage.setItem("network-planning-auth-complete", "1");
        }
        
        // Redirect back to Network Planning module
        if (!cancelled) {
          router.replace("/network-planning");
        }
      } catch (error) {
        console.error("[Network Planning Auth] Callback failed:", error);
        if (!cancelled) {
          router.replace("/network-planning");
        }
      }
    };

    void completeSignIn();
    
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-sky-50">
      <p className="text-sm text-slate-600">
        Completing Network Planning sign-in...
      </p>
    </div>
  );
}
